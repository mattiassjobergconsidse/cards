/** Phase 10: history, the round summary and the end screen, from a whole game. */
import { applyAction, createGame, type GameState, legalActions, viewFor } from "@cards/engine";
import type { LobbyPlayer } from "@cards/protocol";
import { IDBFactory } from "fake-indexeddb";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { EndScreen } from "../game/hollywood/EndScreen";
import { lastRoundOf, placesOf } from "../game/hollywood/model";
import { RoundEnd } from "../game/hollywood/RoundEnd";
import { REGISTRY } from "../games";
import { setLanguage } from "../i18n";
import { HistoryList } from "../pages/HistoryPage";
import { computerPlayers } from "../session/session";
import {
  clearGames,
  type GameRecord,
  gamesIn,
  loadGames,
  MAX_GAMES,
  recordOf,
  saveGame,
  statsOf,
} from "./history";

afterEach(() => setLanguage("sv"));

const PLAYERS = [
  { id: "p1", name: "Ada" },
  { id: "p2", name: "Dator 1" },
  { id: "p3", name: "Dator 2" },
  { id: "p4", name: "Bo" },
];

/** Play with the app's computer players until `stop` (default: the end). */
function play(seed: string, stop = (s: GameState) => s.status === "finished"): GameState {
  let s = createGame(
    { game: "hollywood", players: PLAYERS, dealer: "p1", options: { houseRules: {} } },
    REGISTRY,
    seed,
  );
  const move = computerPlayers("ROOM");
  for (let n = 0; n < 30000 && !stop(s); n++) {
    const player =
      s.seatOrder.find((p) => legalActions(s, p, REGISTRY).some((a) => a.type === "react")) ??
      s.turn;
    if (!player) throw new Error("nobody to move");
    const actions = legalActions(s, player, REGISTRY).filter((a) => a.type !== "arrange");
    const action = move({
      game: "hollywood",
      view: viewFor(s, player, REGISTRY),
      player,
      level: "normal",
      actions,
    });
    if (!action) throw new Error("no move");
    const r = applyAction(s, action, REGISTRY);
    if (!r.ok) throw new Error(r.error.message);
    s = r.state;
  }
  return s;
}

const lobby: LobbyPlayer[] = PLAYERS.map((p) => ({
  id: p.id,
  name: p.name,
  ready: true,
  connected: true,
  host: p.id === "p1",
  bot: p.name.startsWith("Dator") ? "normal" : null,
}));

describe("a finished game", () => {
  const end = play("history");
  const view = viewFor(end, "p1", REGISTRY);

  it("is recorded with places (lowest total first), bots and this player", () => {
    const r = recordOf("ROOM", view, lobby, 1000);
    expect(r.game).toBe("hollywood");
    expect(r.rounds).toBe(6);
    expect(r.lowWins).toBe(true);
    expect(r.me).toBe("p1");
    expect(r.players).toHaveLength(4);
    expect(r.players[0]?.place).toBe(1);
    const scores = r.players.map((p) => p.score);
    expect(scores).toEqual([...scores].sort((a, b) => a - b));
    expect(r.players.filter((p) => p.bot)).toHaveLength(2);
    expect(recordOf("ROOM", view, lobby, 2000).id).toBe(r.id);
  });

  it("places follow the ranking; ties share a place", () => {
    const places = placesOf(view);
    expect(places.size).toBe(4);
    const tied = { ...view, ranking: [["p1"], ["p2", "p3"], ["p4"]] };
    expect([...placesOf(tied).values()]).toEqual([1, 2, 2, 4]);
  });

  it("the last round's summary lists every hand with its penalties", () => {
    const last = lastRoundOf(view);
    expect(last?.round).toBe(6);
    const total = (id: string) =>
      last?.players.find((p) => p.id === id)?.cards.reduce((n, c) => n + c.penalty, 0);
    for (const p of last?.players ?? [])
      if (p.id !== last?.wentOut) expect(total(p.id)).toBe(p.points);
    expect(lastRoundOf({ ...view, extras: {} })).toBeNull();
  });

  it("the end screen ranks the players and offers play again to the host only", () => {
    const names = (p: string) => view.players[p]?.name ?? p;
    const host = renderToStaticMarkup(
      <EndScreen view={view} me="p1" names={names} isHost onPlayAgain={() => {}} />,
    );
    expect(host).toContain("Spelet är slut");
    expect(host).toContain("1:a");
    expect(host).toContain("Spela igen");
    expect(host).toContain("Lägst poäng vinner.");
    expect(host).toContain("Lika poäng delar placeringen.");
    const player = renderToStaticMarkup(
      <EndScreen view={view} me="p4" names={names} isHost={false} onPlayAgain={() => {}} />,
    );
    expect(player).not.toContain("Spela igen");
    expect(player).toContain("Värden kan starta ett nytt spel");
    const lastRounds = { ...view, houseRules: { ...view.houseRules, tieBreak: "lastRounds" } };
    setLanguage("en");
    expect(
      renderToStaticMarkup(
        <EndScreen view={lastRounds} me="p1" names={names} isHost onPlayAgain={() => {}} />,
      ),
    ).toContain("whoever had the fewest points in the last round wins");
  });
});

describe("the round summary", () => {
  it("after round 1: who went out, the hands, the next contract", () => {
    const s = play("round1", (g) => g.round === 2);
    const view = viewFor(s, "p2", REGISTRY);
    const last = lastRoundOf(view);
    if (!last) throw new Error("no summary");
    expect(last.round).toBe(1);
    const html = renderToStaticMarkup(
      <RoundEnd
        summary={last}
        names={(p) => view.players[p]?.name ?? p}
        me="p2"
        next={{
          round: 2,
          rounds: 6,
          contract: {
            parts: [
              { kind: "set", min: 3 },
              { kind: "run", min: 4 },
            ],
          },
        }}
        onClose={() => {}}
      />,
    );
    expect(html).toContain("Omgång 1 är slut");
    expect(html).toContain(last.wentOut ? "gick ut!" : "Ingen gick ut");
    expect(html).toContain("Nästa: Omgång 2 av 6 · en triss och en stege om fyra");
    expect(html).toContain("Fortsätter om 20 s");
    for (const p of last.players)
      expect(html).toContain(
        `${view.players[p.id]?.name}: ${p.cards.length} kort kvar, ${p.points} straffpoäng`,
      );
  });
});

describe("stats and storage", () => {
  const game = (id: string, myScore: number, place: number, at = 0): GameRecord => ({
    id,
    game: "hollywood",
    finishedAt: at,
    rounds: 6,
    lowWins: true,
    me: "p1",
    players: [
      { id: "p1", name: "Ada", score: myScore, place, bot: false },
      { id: "p2", name: "Bo", score: 100, place: place === 1 ? 2 : 1, bot: true },
    ],
  });

  it("counts wins, the best (lowest) total and averages", () => {
    const s = statsOf([game("a", 40, 1, 3), game("b", 120, 2, 2), game("c", 80, 1, 1)]);
    expect(s).toEqual({
      played: 3,
      wins: 2,
      best: 40,
      average: 80,
      averagePlace: 4 / 3,
      streak: 1,
      longestStreak: 1,
    });
    expect(statsOf([])).toEqual({
      played: 0,
      wins: 0,
      best: null,
      average: null,
      averagePlace: null,
      streak: 0,
      longestStreak: 0,
    });
    expect(statsOf([{ ...game("x", 7, 2), me: null }]).played).toBe(0);
  });

  it("per game: high totals best in Plump, no best over mixed games or in Skitgubbe; streaks", () => {
    const plump = (id: string, score: number, place: number, at: number): GameRecord => ({
      ...game(id, score, place, at),
      game: "plump",
      lowWins: false,
    });
    const p = statsOf([plump("a", 120, 1, 3), plump("b", 90, 1, 2), plump("c", 150, 2, 1)]);
    expect(p).toMatchObject({ best: 150, streak: 2, longestStreak: 2 });
    const mixed = statsOf([plump("a", 120, 1, 3), game("h", 40, 1, 2)]);
    expect(mixed).toMatchObject({ played: 2, wins: 2, best: null, average: null });
    const sg = statsOf([{ ...game("s", 0, 1, 1), game: "skitgubbe" }]);
    expect(sg).toMatchObject({ played: 1, best: null, average: null });
    // Hjärter: low totals win, also for records saved before this was known.
    const hj = statsOf([
      { ...game("x", 30, 1, 2), game: "hjarter", lowWins: false },
      { ...game("y", 90, 2, 1), game: "hjarter", lowWins: false },
    ]);
    expect(hj.best).toBe(30);
    expect(gamesIn([plump("a", 1, 1, 1), game("b", 1, 1, 1), game("c", 1, 1, 1)])).toEqual([
      "hollywood",
      "plump",
    ]);
  });

  it("saves each game once, newest first, keeps at most MAX_GAMES, and clears", async () => {
    const idb = new IDBFactory();
    await saveGame(game("a", 40, 1, 1), idb);
    await saveGame(game("a", 40, 1, 1), idb);
    await saveGame(game("b", 50, 2, 2), idb);
    expect((await loadGames(idb)).map((g) => g.id)).toEqual(["b", "a"]);
    for (let i = 0; i < MAX_GAMES; i++) await saveGame(game(`g${i}`, i, 1, 10 + i), idb);
    const all = await loadGames(idb);
    expect(all).toHaveLength(MAX_GAMES);
    expect(all.some((g) => g.id === "a")).toBe(false);
    await clearGames(idb);
    expect(await loadGames(idb)).toEqual([]);
    expect(await loadGames(undefined)).toEqual([]);
    await saveGame(game("z", 1, 1), undefined);
    await clearGames(undefined);
  }, 30_000);

  it("the history page lists games and stats", () => {
    const html = renderToStaticMarkup(
      <HistoryList games={[game("a", 40, 1, Date.UTC(2026, 11, 24))]} />,
    );
    expect(html).toContain("Din statistik");
    expect(html).toContain("Hollywood");
    expect(html).toContain("Ada (du)");
    expect(html).toContain("Bo · Dator");
    expect(renderToStaticMarkup(<HistoryList games={[]} />)).toContain("Inga spel ännu");
    const two = [game("a", 40, 1, 2), { ...game("b", 12, 1, 1), game: "plump", lowWins: false }];
    const all = renderToStaticMarkup(<HistoryList games={two} />);
    expect(all).toContain("Alla spel");
    expect(all).toContain("Din statistik<");
    expect(all).not.toContain("Bästa resultat");
    const one = renderToStaticMarkup(<HistoryList games={two} initial="plump" />);
    expect(one).toContain("Din statistik i Plump");
    expect(one).toContain("Bästa resultat");
    expect(one).not.toContain("Hollywood,");
  });
});
