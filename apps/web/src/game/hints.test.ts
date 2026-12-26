/** Hints for beginners (Phase 15): every game, every kind of move gets a sentence. */
import {
  type Action,
  applyAction,
  createGame,
  type GameState,
  legalActions,
  type PlayerId,
  viewFor,
} from "@cards/engine";
import { describe, expect, it } from "vitest";
import { GAMES, playerRange, REGISTRY } from "../games";
import { translate } from "../i18n";
import { computerPlayers } from "../session/session";
import { describeHint, hintAction } from "./hints";

const sv = (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) =>
  translate("sv", k, v);

describe("hints", () => {
  it.each(GAMES.map((g) => [g]))("%s: a hint in words for every move of a game", (game) => {
    const n = Math.max(3, playerRange(game).min);
    const players = Array.from({ length: Math.min(n, playerRange(game).max) }, (_, i) => ({
      id: `p${i + 1}`,
      name: `P${i + 1}`,
    }));
    let s: GameState = createGame({ game, players, dealer: "p1" }, REGISTRY, `hint-${game}`);
    const move = computerPlayers("HINTS");
    const kinds = new Set<string>();
    for (let i = 0; i < 600 && s.status === "playing"; i++) {
      const actor = s.seatOrder.find((p) =>
        legalActions(s, p, REGISTRY).some((a) => a.type === "step" || a.type === "commit"),
      ) as PlayerId | undefined;
      if (!actor) {
        // A reaction window (Hollywood's buying): answer with the bots, no hint needed.
        const reactor = s.seatOrder.find((p) =>
          legalActions(s, p, REGISTRY).some((x) => x.type !== "arrange"),
        );
        if (!reactor) break;
        const a = move({
          game,
          view: viewFor(s, reactor, REGISTRY),
          player: reactor,
          level: "normal",
          actions: legalActions(s, reactor, REGISTRY).filter((x) => x.type !== "arrange"),
        }) as Action;
        const r = applyAction(s, a, REGISTRY);
        if (!r.ok) throw new Error(r.error.message);
        s = r.state;
        continue;
      }
      const view = viewFor(s, actor, REGISTRY);
      const actions = legalActions(s, actor, REGISTRY);
      const hint = hintAction(view, actor, actions);
      expect(hint, `${game} move ${i}`).not.toBeNull();
      const text = describeHint(sv, view, hint as Action);
      expect(text).not.toMatch(/hint\./);
      expect(text.length).toBeGreaterThan(2);
      kinds.add(hint?.type === "step" ? hint.name : "commit");
      const r = applyAction(s, hint as Action, REGISTRY);
      if (!r.ok) throw new Error(`${game}: ${r.error.message}`);
      s = r.state;
    }
    expect(kinds.size).toBeGreaterThan(0);
  });

  it("no hint without a move", () => {
    const s = createGame(
      {
        game: "plump",
        players: [1, 2, 3].map((i) => ({ id: `p${i}`, name: `P${i}` })),
        dealer: "p1",
      },
      REGISTRY,
      "x",
    );
    expect(hintAction(viewFor(s, "p1", REGISTRY), "p1", [])).toBeNull();
    expect(
      describeHint(sv, viewFor(s, "p1", REGISTRY), {
        type: "step",
        player: "p1",
        name: "bid",
        payload: 2,
      }),
    ).toBe("bjud 2");
  });
});
