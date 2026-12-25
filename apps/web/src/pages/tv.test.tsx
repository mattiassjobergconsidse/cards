/** Phase 10b: the TV renders the spectator view only, with nothing to press. */
import { createBot } from "@cards/bots";
import {
  applyAction,
  createGame,
  type GameState,
  legalActions,
  type PlayerId,
  viewFor,
} from "@cards/engine";
import type { ClientSnapshot } from "@cards/net";
import { defaultLobbySettings, type LobbyView } from "@cards/protocol";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { cardName } from "../cards/names";
import { REGISTRY } from "../games";
import { setLanguage, translate } from "../i18n";
import type { TvSession } from "../session/session";
import { TableScreen } from "./TablePage";

const PLAYERS = ["p1", "p2", "p3", "p4"].map((id, i) => ({
  id,
  name: ["Ada", "Bo", "Cia", "Dag"][i] as string,
}));
const ROOM = { roomId: "ABCDEFGHJK", secret: "ABCDEFGHJKMNPQRS" };
const t = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) =>
  translate("en", key, vars);

/** Bots play until somebody has melded (so the table has melds to show). */
function played(): GameState {
  let s = createGame(
    { game: "hollywood", players: PLAYERS, dealer: "p1", options: { houseRules: {} } },
    REGISTRY,
    "tv",
  );
  const bots = Object.fromEntries(
    PLAYERS.map((p) => [p.id, createBot("hollywood", "normal", p.id)]),
  );
  for (let i = 0; i < 3000; i++) {
    if (Object.values(s.players).some((p) => p.data["melded"] === true) && s.turn && !s.reaction)
      return s;
    const reactor = PLAYERS.map((x) => x.id).find((id) =>
      legalActions(s, id, REGISTRY).some((a) => a.type === "react"),
    );
    const p = (reactor ?? s.turn) as PlayerId;
    const actions = legalActions(s, p, REGISTRY).filter((a) => a.type !== "arrange");
    const action = bots[p]?.decide({ view: viewFor(s, p, REGISTRY), player: p, actions });
    if (!action) break;
    const r = applyAction(s, action, REGISTRY);
    if (!r.ok) throw new Error(r.error.message);
    s = r.state;
  }
  throw new Error("nobody melded");
}

const lobby = (started: boolean): LobbyView => ({
  players: PLAYERS.map((p, i) => ({
    id: p.id,
    name: p.name,
    ready: i === 0,
    connected: true,
    host: i === 0,
    bot: null,
  })),
  settings: defaultLobbySettings("hollywood"),
  started,
  minPlayers: 2,
  maxPlayers: 6,
  watchers: 1,
  successor: null,
  epoch: 0,
});

function session(snap: Partial<ClientSnapshot>): TvSession {
  const snapshot: ClientSnapshot = {
    status: "connected",
    rejectReason: null,
    seat: null,
    lobby: null,
    view: null,
    version: 4,
    actions: [],
    events: [],
    pending: 0,
    deadline: null,
    ...snap,
  };
  return {
    kind: "tv",
    room: ROOM,
    net: "tabs",
    client: { snapshot, subscribe: () => () => {} },
    close() {},
  } as unknown as TvSession;
}

afterEach(() => setLanguage("sv"));

describe("TV mode", () => {
  it("while connecting: a status line, nothing else", () => {
    setLanguage("en");
    const html = renderToStaticMarkup(<TableScreen session={session({})} />);
    expect(html).toContain(t("tv.connecting"));
  });

  it("before the start: the join QR code, the code and who is ready", () => {
    setLanguage("en");
    const html = renderToStaticMarkup(<TableScreen session={session({ lobby: lobby(false) })} />);
    expect(html).toContain(t("tv.lobby"));
    expect(html).toContain(t("tv.join"));
    expect(html).toContain("ABCD-EFGH");
    expect(html).toContain("Cia");
    expect(html).toContain(t("tv.ready"));
    expect(html).toContain(t("tv.notReady"));
  });

  it("in the game: every seat, the melds, the score sheet — no hand, no buttons to play", () => {
    setLanguage("en");
    const s = played();
    const view = viewFor(s, "spectator", REGISTRY);
    const html = renderToStaticMarkup(
      <TableScreen session={session({ lobby: lobby(true), view })} />,
    );
    expect(html).toContain('data-testid="tv-table"');
    for (const p of PLAYERS) expect(html).toContain(p.name);
    expect(html).toContain('data-testid="tv-melds"');
    expect(html).toContain("data-zone=");
    expect(html).toContain(
      t("tv.turn", { name: PLAYERS.find((p) => p.id === s.turn)?.name ?? "" }),
    );
    // Nothing of the phones' controls.
    expect(html).not.toContain('data-testid="hand"');
    expect(html).not.toContain(t("game.drawStock"));
    // The one button is the sound toggle (full screen needs a browser).
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toContain(t("tv.soundOn"));
    // No card in anybody's hand is named (the spectator view has no faces there).
    const face = (id: string) => s.cards[id]?.face as unknown as Parameters<typeof cardName>[1];
    const hands = PLAYERS.flatMap((p) => s.zones[`hand:${p.id}`]?.cards ?? []);
    expect(hands.length).toBeGreaterThan(0);
    const shown = new Set(
      Object.entries(s.zones)
        .filter(([z]) => !z.startsWith("hand:") && z !== "stock")
        .flatMap(([, zone]) => zone.cards.map((c) => cardName(t, face(c)))),
    );
    for (const c of hands) {
      const label = cardName(t, face(c));
      if (!shown.has(label)) expect(html).not.toContain(`title="${label}"`);
    }
  });
});
