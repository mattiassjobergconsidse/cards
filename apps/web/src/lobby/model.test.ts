import type { HouseRuleMeta } from "@cards/engine";
import { defaultLobbySettings, type LobbyPlayer, type LobbyView } from "@cards/protocol";
import { describe, expect, it } from "vitest";
import { featuredRules, houseRulesOf, listedRules } from "../games";
import { translate } from "../i18n";
import {
  CLAIM_CHOICES,
  canStart,
  changedRules,
  claimLabel,
  decodeChoice,
  encodeChoice,
  inviteLink,
  isStandard,
  ruleHelp,
  ruleTitle,
  ruleValue,
  tvLink,
  valueLabel,
  withoutRules,
  withRule,
} from "./model";
import { moved, slotAt } from "./reorder";

const t = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) =>
  translate("en", key, vars);
const rule = (key: string) => houseRulesOf("hollywood").find((r) => r.key === key) as HouseRuleMeta;

describe("house rules from the game's metadata", () => {
  it("reads values, marks the standard and counts changes", () => {
    const jokers = rule("jokers");
    expect(ruleValue({}, jokers)).toBe("players");
    expect(ruleValue({ jokers: 5 }, jokers)).toBe(5);
    expect(isStandard(jokers, "players")).toBe(true);
    expect(changedRules("hollywood", {})).toEqual([]);
    expect(changedRules("hollywood", { jokers: 5, runWrap: true })).toEqual(["jokers", "runWrap"]);
    expect(
      changedRules("hollywood", { jokers: 5, runWrap: true }, listedRules("hollywood")),
    ).toEqual(["runWrap"]);
  });

  it("drops a rule set back to standard, and resets only the listed ones", () => {
    const wrap = rule("runWrap");
    const changed = withRule({ jokers: 5 }, wrap, true);
    expect(changed).toEqual({ jokers: 5, runWrap: true });
    expect(withRule(changed, wrap, false)).toEqual({ jokers: 5 });
    expect(withoutRules(changed, listedRules("hollywood"))).toEqual({ jokers: 5 });
  });

  it("features jokers among the settings and lists the rest", () => {
    expect(featuredRules("hollywood").map((r) => r.key)).toEqual(["jokers"]);
    expect(listedRules("hollywood")).toHaveLength(houseRulesOf("hollywood").length - 1);
    expect(featuredRules("nope")).toEqual([]);
    expect(listedRules("nope")).toEqual([]);
  });

  it("labels rules and values in the chosen language", () => {
    expect(ruleTitle(t, "hollywood", rule("jokers"))).toBe("Jokers in the deck");
    expect(ruleHelp(t, "hollywood", rule("jokers"))).toContain("jokers");
    expect(valueLabel(t, "hollywood", rule("runWrap"), true)).toBe("On");
    expect(valueLabel(t, "hollywood", rule("runWrap"), false)).toBe("Off");
    expect(valueLabel(t, "hollywood", rule("jokers"), "players")).toBe("One per player");
    expect(valueLabel(t, "hollywood", rule("maxBuysPerRound"), 0)).toBe("As many as you like");
    // A rule without texts still shows something.
    const bare: HouseRuleMeta = { key: "bare", values: [1, 2], default: 1 };
    expect(ruleTitle(t, "hollywood", bare)).toBe("bare");
    expect(ruleHelp(t, "hollywood", bare)).toBe("");
    expect(valueLabel(t, "hollywood", bare, 2)).toBe("2");
  });

  it("carries values through <select> unchanged", () => {
    for (const v of [true, false, 0, 5, "players", null])
      expect(decodeChoice(encodeChoice(v))).toBe(v);
  });
});

describe("answer time", () => {
  it("offers the default and waiting for everyone", () => {
    expect(CLAIM_CHOICES).toContain(defaultLobbySettings("hollywood").claimSeconds);
    expect(CLAIM_CHOICES).toContain(null);
    expect(claimLabel(t, 8)).toBe("8 seconds");
    expect(claimLabel(t, null)).toBe("Wait for everyone");
  });
});

describe("start and links", () => {
  const player = (id: string, ready = true): LobbyPlayer => ({
    id,
    name: id,
    ready,
    connected: true,
    host: id === "p1",
    bot: null,
  });
  const lobby = (players: LobbyPlayer[]): LobbyView => ({
    players,
    settings: defaultLobbySettings("hollywood"),
    started: false,
    minPlayers: 4,
    maxPlayers: 6,
    watchers: 0,
    successor: null,
    epoch: 0,
  });

  it("starts with 4–6 players, all ready", () => {
    const four = ["p1", "p2", "p3", "p4"].map((id) => player(id));
    expect(canStart(lobby(four.slice(0, 3)))).toBe(false);
    expect(canStart(lobby(four))).toBe(true);
    expect(canStart(lobby([...four.slice(0, 3), player("p4", false)]))).toBe(false);
    const seven = ["p1", "p2", "p3", "p4", "p5", "p6", "p7"].map((id) => player(id));
    expect(canStart(lobby(seven))).toBe(false);
  });

  it("builds join and TV links, carrying net=tabs", () => {
    const room = { roomId: "ABCDEFGHJK", secret: "s3cret" };
    const page = "https://x.github.io/cards/#/host?r=1";
    expect(inviteLink(room, "p2p", page)).toBe(
      "https://x.github.io/cards/#/join?r=ABCDEFGHJK&k=s3cret",
    );
    expect(inviteLink(room, "tabs", page)).toMatch(/&net=tabs$/);
    expect(tvLink(room, "tabs", page)).toBe(
      "https://x.github.io/cards/#/table?r=ABCDEFGHJK&k=s3cret&net=tabs",
    );
  });

  it("reorders seats", () => {
    expect(moved(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moved(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(moved(["a", "b"], 5, 0)).toEqual(["a", "b"]);
    expect(slotAt(5, [10, 20, 30])).toBe(0);
    expect(slotAt(25, [10, 20, 30])).toBe(2);
    expect(slotAt(99, [10, 20, 30])).toBe(2);
  });
});
