/**
 * Saved games for browser tests (Phase 13): a Hollywood game played to a
 * chosen moment by the engine's own computer players, stored on the host tab
 * exactly as the app saves a game, so the host page restores it and every
 * player's tab rejoins its seat by itself (as after a reload). This reaches
 * moments a UI-driven test can't afford to play to, such as round 6.
 */
import { createBot } from "@cards/bots";
import {
  type Action,
  applyAction,
  createGame,
  type GameEvent,
  type GameSetup,
  type GameState,
  legalActions,
  type PlayerId,
  viewFor,
} from "@cards/engine";
import { createRegistry } from "@cards/games";
import { defaultLobbySettings } from "@cards/protocol";
import { type BrowserContext, expect, type Page } from "@playwright/test";
import { NAMES } from "./helpers";

const REG = createRegistry();
const ROOM_ID = "R6TESTRMQZ";
const SECRET = "R6TESTRMQZWXYZ23";
const tokenOf = (i: number) => `e2e-token-${i}-0123456789abcdef`;

interface Played {
  readonly setup: GameSetup;
  readonly seed: string;
  readonly log: readonly Action[];
  readonly state: GameState;
  /** Who makes the next move (the go-out). */
  readonly next: PlayerId;
}

/**
 * Bots play four-player games (seed by seed) until one ends with a round-6
 * go-out; the game is returned just before that move.
 */
export function beforeRound6GoOut(): Played {
  const players = NAMES.slice(0, 4).map((name, i) => ({ id: `p${i + 1}`, name }));
  for (let attempt = 0; attempt < 50; attempt++) {
    const seed = `round6-${attempt}`;
    const setup: GameSetup = {
      game: "hollywood",
      players,
      dealer: "p1",
      options: { houseRules: {} },
    };
    let state = createGame(setup, REG, seed);
    const bots = Object.fromEntries(
      players.map((p) => [p.id, createBot("hollywood", "normal", p.id)]),
    );
    const log: Action[] = [];
    for (let n = 0; n < 20_000 && state.status === "playing"; n++) {
      const reactor = players
        .map((p) => p.id)
        .find((id) => legalActions(state, id, REG).some((a) => a.type === "react"));
      const who = (reactor ?? state.turn) as PlayerId;
      const actions = legalActions(state, who, REG).filter((a) => a.type !== "arrange");
      const action = bots[who]?.decide({ view: viewFor(state, who, REG), player: who, actions });
      if (!action) break;
      const r = applyAction(state, action, REG);
      if (!r.ok) break;
      const out = (r.events as GameEvent[]).some((e) => e.type === "wentOut");
      if (out && state.round === 6 && action.type === "step" && action.name === "meld")
        return { setup, seed, log, state, next: who };
      log.push(action);
      state = r.state;
    }
  }
  throw new Error("no bot game ended round 6 with a go-out");
}

/** A new four-player game, before the first move: Ada (p1) deals, so Bo (p2) plays first. */
export function gameStart(): Played {
  const players = NAMES.slice(0, 4).map((name, i) => ({ id: `p${i + 1}`, name }));
  const setup: GameSetup = {
    game: "hollywood",
    players,
    dealer: "p1",
    options: { houseRules: {} },
  };
  const seed = "fresh-game";
  const state = createGame(setup, REG, seed);
  return { setup, seed, log: [], state, next: state.turn as PlayerId };
}

/** The host snapshot (as `IndexedDbHostStore` keeps it) for a played game. */
function snapshotOf(played: Played) {
  return {
    schema: 1,
    roomId: ROOM_ID,
    secret: SECRET,
    hostToken: tokenOf(0),
    players: played.setup.players.map((p, i) => ({
      id: p.id,
      token: tokenOf(i),
      name: p.name,
      ready: true,
      host: i === 0,
    })),
    settings: { ...defaultLobbySettings("hollywood"), dealer: "p1" },
    nextPlayer: played.setup.players.length + 1,
    game: {
      setup: played.setup,
      seed: played.seed,
      log: played.log,
      state: played.state,
      version: played.log.length,
    },
    acks: {},
    savedAt: Date.now(),
    epoch: 0,
  };
}

/**
 * Opens the saved game: the host tab restores it from IndexedDB, the three
 * players' tabs rejoin their seats. Returns the tabs in seat order (host first).
 */
export async function openSavedGame(context: BrowserContext, played: Played): Promise<Page[]> {
  const snapshot = snapshotOf(played);
  const pages: Page[] = [];
  for (let i = 0; i < 4; i++) {
    const page = await context.newPage();
    await page.goto("./#/rules");
    // This tab's own identity, as the app keeps it in test mode (net=tabs). In-page code
    // is a string: the browser tests are compiled without the DOM types.
    await page.evaluate(`(() => {
      sessionStorage.setItem("cards.token", ${JSON.stringify(tokenOf(i))});
      sessionStorage.setItem("cards.joined", ${JSON.stringify(ROOM_ID)});
      localStorage.setItem("cards.profile", ${JSON.stringify(JSON.stringify({ name: NAMES[i] }))});
    })()`);
    if (i === 0)
      await page.evaluate(`new Promise((done, fail) => {
        const r = indexedDB.open("cards", 1);
        r.onupgradeneeded = () => r.result.createObjectStore("hosts", { keyPath: "roomId" });
        r.onerror = () => fail(r.error);
        r.onsuccess = () => {
          const tx = r.result.transaction("hosts", "readwrite");
          tx.objectStore("hosts").put(${JSON.stringify(snapshot)});
          tx.oncomplete = () => { r.result.close(); done(); };
        };
      })`);
    const route = i === 0 ? "host" : "join";
    await page.goto(`./#/${route}?r=${ROOM_ID}&k=${SECRET}&net=tabs`);
    pages.push(page);
  }
  for (const p of pages) await expect(p.getByTestId("game-table")).toBeVisible({ timeout: 20_000 });
  return pages;
}
