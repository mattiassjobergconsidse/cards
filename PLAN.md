# PLAN.md — Browser multiplayer card-game engine (first game: Hollywood)

> **Name:** **Cards** in English, **Kort** in Swedish (owner, 2026-12-20). Repo `mattiassjobergconsidse/cards`; code IDs and storage keys use `cards` (e.g. `@cards/engine`, IndexedDB `cards`, localStorage `cards.*`).
> **Audience:** autonomous coding agents, each running one session at a time, plus the human owner.
> **Rule for agents:** read the **Agent session protocol** (§9) before doing anything.
> **Project root:** `C:\wamp64\www\cards` (Windows dev machine). All paths below are relative to it.
> **Sister project:** `C:\wamp64\www\brew` ("Brygd"), a finished serverless multiplayer board game by the same owner. This project **reuses its architecture, tooling and most of its network and app code** (§9b lists exactly what). When this plan says "port from brew", copy the brew file, rename `@brew/*` → `@cards/*` and `brygd` → `cards`, then adapt as described. Brew's `PLAN.md`, `AGENTS.md`, `docs/ARCHITECTURE.md` and its ADRs are required background reading for Phases 0, 2, 6 and 7.
> **Revision 1 (2026-12-20):** initial plan. The Hollywood rules below are the owner's text plus this plan's analysis; the open points in §9c become `docs/rules/hollywood/OPEN_QUESTIONS.md` in Phase 1, and the owner's answers there win over this file.

---

## Table of contents

1. Executive summary
2. Architecture decision (and why)
3. Tech stack
4. Repository layout
5. Engine design (a general card-game engine)
6. Network protocol
7. UX and visual direction
8. IP / legal guardrails
9. Agent session protocol
9b. What we take from brew
9c. Hollywood: rules analysis and open questions
10. Phases (the work list)
11. Human-input checklist
12. Plan change requests (agents append here)

---

## 1. Executive summary

- **One static web app on GitHub Pages, no backend** — exactly like brew. The host is player one's browser tab; other players scan a QR code and connect **peer-to-peer over WebRTC** (Trystero signalling, TURN fallback).
- **The difference from brew is the engine.** Brew's engine is built around chips, bags and cauldrons. Here the engine is **game-agnostic**: it knows about *cards*, *zones* (stock, discard pile, hands, table melds, tricks…), *seats*, *turns*, *rounds*, *prompts* and *visibility*. Each card game is a **game module** that plugs into it.
- **The lobby picks the game.** A game module declares its player count (Hollywood: 4–6), its options and house rules; the lobby shows them and validates the seat count.
- **The first game is Hollywood** (Swedish contract rummy, 6 rounds with a different contract each round, buying the discard with a penalty card, jokers, penalty points). Its rules are written up in our own words in Phase 1, with every ambiguity turned into a configurable house rule (the brew method).
- **A second, different game is planned (Phase 14)** purely to prove the engine is general (e.g. a trick-taking game). Until then, every engine API is designed against Hollywood *and* a small made-up test game, so Hollywood-specific ideas don't leak into the engine.
- **Everything that isn't game rules is ported from brew:** monorepo, tooling, CI/CD, purity and boundary checks, seeded RNG, step pipeline and prompts, transports, host/client runtimes, reconnection, IndexedDB persistence, host migration, lobby, join codes/QR, TV mode, PWA, i18n (sv/en), settings, sound, bots framework, simulation, golden replays, e2e harness.

---

## 2. Architecture decision

Same decision as brew (`brew/docs/adr/0001-browser-host-p2p.md`), for the same reasons, now proven in practice: browser-tab host + WebRTC P2P, static on GitHub Pages, with a hosted relay as a documented fallback behind the `Transport` interface.

| | A. Native app as server | **B. Browser-tab host + WebRTC P2P (chosen)** | C. Real backend |
|---|---|---|---|
| Install needed | Host installs an app | None | None |
| Works on iPhone hosts | No | Yes | Yes |
| Running cost | 0 | 0 (free signalling; Metered Open Relay TURN already set up for brew) | Free tier + an account |
| Status | — | **Running in production for brew** (two phones, same Wi-Fi, TURN verified 2026-12-20) | Fallback only |

**Card-game specific consideration:** card games have **more hidden information** than brew (every hand is secret, the stock order is secret). The host tab sees everything, as in brew; among friends that is accepted. All views sent over the network are redacted per player (§5.6), and the host-migration backup (which contains the full state) goes only to one designated successor — the same trade-off brew's owner accepted (brew ADR 0002).

Known risks and mitigations are inherited from brew PLAN §2 and already implemented there (wake lock, IndexedDB snapshots, reconnect by token, TURN, strategy fallback, build-hash check, host migration). One new risk:

6. **Reaction windows over the network.** Hollywood lets *other* players claim the discard while it is someone else's turn. That needs a short, fair "claim window" with a timeout. The engine stays pure: the timeout is a **host system action** in the action log (§5.4, §6.3), so replays remain exact.

---

## 3. Tech stack

**Use brew's stack and exact pinned versions as built** (`brew/docs/ARCHITECTURE.md` §8; copy `package.json` versions, `.npmrc` `save-exact=true`, `.nvmrc`, `pnpm-workspace.yaml`). Upgrade only if a newer stable version is needed, and record it in `docs/ARCHITECTURE.md`.

| Concern | Choice | Notes |
|---|---|---|
| Language | TypeScript strict (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) | as brew |
| Monorepo | pnpm workspaces (pnpm 10.28.0) | as brew |
| Build / dev | Vite, `base: '/cards/'` (repo `mattiassjobergconsidse/cards`) | |
| UI | React + Tailwind CSS v4 + CSS tokens | as brew |
| Drag & drop of cards | Pointer events, no library (brew's `PlayerList` drag handle is the pattern) | Hand sorting, dragging cards onto melds |
| Engine immutability | Immer | as brew |
| Validation | Zod | as brew |
| P2P | Trystero (`@trystero-p2p/*`, Nostr then MQTT) | port brew `net/src/trystero*.ts` |
| QR | `uqr` (as brew) | |
| Persistence | IndexedDB (as brew's `store.ts`) | |
| PWA | Own small service worker (brew ADR 0002) | |
| i18n | Typed sv/en dictionaries (brew `apps/web/src/i18n`) | Swedish default |
| Sound | Synthesised Web Audio (brew `sound/sounds.ts`): card snap, shuffle, deal | |
| Lint/format | Biome | as brew |
| Tests | Vitest, fast-check 5, Playwright, axe-core | as brew |
| CI/CD | GitHub Actions: `ci.yml`, `deploy.yml`, `e2e.yml` | port brew `.github/` |
| Routing | Hash-based, own `router.ts` | as brew |

---

## 4. Repository layout

```
/
├─ PLAN.md                     ← this file (agents tick boxes here)
├─ AGENTS.md                   ← conventions & commands (Phase 0, ported from brew)
├─ docs/
│  ├─ ARCHITECTURE.md          ← living description of the system
│  ├─ PROGRESS.md              ← append-only session log
│  ├─ adr/                     ← 0001-reuse-brew-architecture.md, 0002-generic-card-engine.md, …
│  ├─ rules/
│  │  ├─ hollywood/RULES_SPEC.md      ← rules in our own words, rule IDs R-HW-…
│  │  ├─ hollywood/OPEN_QUESTIONS.md  ← ambiguities, owner answers, house-rule table
│  │  └─ <next-game>/…
│  ├─ design/STYLE_GUIDE.md    ← binding visual direction (Phase 8)
│  └─ testing/DEVICE_TEST.md   ← ported from brew, adapted
├─ packages/
│  ├─ engine/      ← pure TS: state, zones, cards, step pipeline, prompts, RNG, views, replay. NO game rules, NO DOM, NO network.
│  ├─ cardlib/     ← pure TS helpers shared by games: deck builders, card ranks/values, meld validation (sets/runs/jokers), trick helpers (later), scoring helpers
│  ├─ games/       ← game modules: hollywood/, later <game2>/; each = data + steps + actions + house rules + view hook
│  ├─ bots/        ← bot framework (ported), per-game bots, simulation, invariants, golden replays
│  ├─ protocol/    ← Zod schemas, lobby (incl. game choice), messages, room codes (ported)
│  └─ net/         ← Transport + implementations, HostRuntime, ClientRuntime, migration, store (ported)
└─ apps/
   └─ web/         ← React app: home, game picker, lobby, per-game table screens, TV mode, PWA
```

**Dependency rule:** `engine` ← `cardlib` ← `games` ← `bots`; `engine` ← `protocol` ← `net` ← `web`. `web` may import everything. `net` runtime code must not import `games` or `bots` (the app injects the game registry and bot moves, as brew does with `botMove`); `net` tests may. Enforce with brew's `scripts/check-boundaries.mjs`.

> **Repo (2026-12-20):** one repo at the project root, remote `https://github.com/mattiassjobergconsidse/cards.git`. Branch `main` (brew's workflows deploy from `main`); first commit pushed 2026-12-20 (`PLAN.md`, `.gitattributes`, `.editorconfig`). Pages source = GitHub Actions and TURN secrets set by the owner 2026-12-20. Pages URL will be `https://mattiassjobergconsidse.github.io/cards/`.

---

## 5. Engine design

### 5.1 Principles (brew's, generalised)

1. **Pure and deterministic.** `(state, action) → (state', events)`. No I/O, no clocks, no `Math.random`.
2. **State is plain JSON.** Persistable, sendable, diffable, replayable.
3. **Seeded RNG in state** (port brew `rng.ts`, xoshiro128**). Every shuffle advances it. `replay(setup, seed, log)` reproduces the state exactly (tested).
4. **The engine knows no game.** It provides cards, zones, seats, rounds, steps, prompts, events and views. A **game module** supplies rules. If a game needs something new, add a *generic* primitive to the engine kernel (with a test against the made-up test game), never a game-specific branch.
5. **Cards are records, zones hold IDs.** `cards: Record<CardId, CardRecord>`; zones are ordered `CardId[]`. Every card is in exactly one zone (invariant). Card records are immutable once created.
6. **Visibility is declared, not coded.** Each zone has a visibility rule (§5.3). `viewFor` builds views from these rules plus a game's `view` hook (whitelist), so a new zone is hidden unless declared otherwise.
7. **Choices are prompts, not callbacks** (port brew `prompts.ts`), extended with card-selection kinds.
8. **Domain events drive the UI** (`cardsDealt`, `cardDrawn`, `cardDiscarded`, `discardClaimed`, `meldLaid`, `cardLaidOff`, `roundEnded`, …). Events that reveal hidden cards are redacted per viewer (`eventsFor`).
9. **Seat order is first-class** (port brew `seats.ts`): `leftOf`, `rightOf`, turn-order iterator, distance in turn order (Hollywood's "nearest in turn order wins"), rotating dealer/start player.
10. **Simultaneity and reactions are first-class.** Besides brew's `auto`/`simultaneous`/`sequential`/`lockstep` step kinds, a **reaction window**: during one player's turn, a set of other players may each answer (claim / pass); it closes when all answered or when the host sends a `closeWindow` system action (timeout).

### 5.2 Core types (final shapes decided in Phase 2)

```ts
// packages/engine
type CardId = string;                         // "c1", "c2", … (creation order)
interface CardRecord { readonly deck: number; readonly face: Json }   // face is game/deck-defined; cardlib's standard deck uses { suit, rank } | { joker: n }

type ZoneId = string;                         // "stock", "discard", "hand:p1", "meld:7", "trick", …
interface Zone {
  readonly id: ZoneId;
  readonly owner: PlayerId | null;
  readonly visibility: Visibility;
  cards: CardId[];                            // order matters (top = last)
  data: Record<string, Json>;                 // e.g. a meld's kind + joker assignments
}

type Visibility =
  | { kind: "hidden" }                        // nobody sees faces; count is public (stock)
  | { kind: "owner" }                         // owner sees faces; others see count (hand)
  | { kind: "public" }                        // everyone sees all faces (melds)
  | { kind: "top" }                           // everyone sees the top card + count (discard pile)
  | { kind: "secret" };                       // not even the count is public

interface GameState {
  schemaVersion: 1; seed: string; rng: RngState;
  game: GameId; options: GameOptions;         // incl. houseRules from the module's schema
  status: "playing" | "roundOver" | "finished";
  round: number; rounds: number | null;       // Hollywood: 6
  seatOrder: PlayerId[]; dealer: PlayerId; turn: PlayerId | null;
  players: Record<PlayerId, PlayerState>;     // name, colour, score, prompts, data (JSON)
  cards: Record<CardId, CardRecord>;
  zones: Record<ZoneId, Zone>;
  step: StepState | null;                     // brew's step state + reaction window
  log: RoundSummary[];                        // per-round scores for the scoreboard
  counters: { card: number; prompt: number; zone: number };
  data: Record<string, Json>;                 // game-owned, never shown
}
```

### 5.3 Public API (same shape as brew)

```ts
const registry = buildRegistry([hollywood /*, game2 */]);
createGame(setup, registry, seed);           // setup.game selects the module
applyAction(state, action, registry);        // { ok, state, events } | { ok: false, error }
legalActions(state, playerId, registry);     // ActionDescriptor[] (what the UI may enable)
viewFor(state, playerId | "spectator", registry);
eventsFor(events, playerId | "spectator", state);
replay(setup, seed, log, registry);
```

### 5.4 Game modules (the plugin API)

```ts
interface GameModule {
  id: GameId;                                 // "hollywood"
  players: { min: number; max: number };      // 4..6
  optionsSchema: ZodLikeSchema;               // validated in protocol too
  houseRules: HouseRuleMeta[];                // key, type, allowed values, default, source (OQ id)
  setup(ctx: SetupContext): void;             // build decks, create zones, deal
  rounds: number | null;
  steps: StepDef[];                           // ordered pipeline per round (brew §5.3 style)
  actions: Record<ActionType, ActionDef>;     // validate(ctx, payload) + apply(ctx, payload)
  roundEnd(ctx): void;                        // scoring, cleanup, rotate dealer
  gameEnd(ctx): Ranking;                      // Hollywood: lowest total wins
  view?(state, viewer): JsonObject;           // public extras (current contract, who has melded…)
  bots?: BotFactory[];                        // registered by @cards/bots, not here
}
```

- **Actions are game-defined** (`draw`, `takeDiscard`, `claim`, `pass`, `meld`, `layOff`, `discard`, `goOut`, `sortHand`…). The engine checks shape (as brew Phase 6: JSON-only, own-key player lookup, `MALFORMED_ACTION`), routes to the module, and rejects with `RuleViolation(code)` errors.
- **System actions** (`player: "@host"`): `closeWindow` (claim timeout) and future timer-driven actions. Only the host runtime may send them; they are logged and replayed like any action. The engine never reads a clock.
- **Kernel mutators** (the only code that changes state; each emits its event): `createDeck(spec)`, `createZone`, `moveCards(ids, from, to, {position})`, `shuffle(zone)`, `deal(n, from, toZones)`, `refillStockFromDiscard({keepTop})`, `setZoneData`, `addScore`, `setTurn`, `nextTurn`, `openWindow(players, prompt)`, `raisePrompt`, `emit`.
- **Hand order is player-owned UI state, not rules.** Sorting/rearranging the hand is a free, always-legal `arrangeHand` action that only reorders the player's own zone (persisted so reloads keep the order; never affects play).

### 5.5 `@cards/cardlib` (pure helpers, reusable by every game)

- `standardDeck({ decks: 2, jokers: 4..6 })`, ranks A–K, suits ♠♥♦♣, joker records with an index.
- `cardValue(card, table)` — value tables per game (Hollywood penalty: A 15, 2–9 5, 10–K 10, joker 25).
- **Meld validation** (rummy family): `isSet(cards, rules)`, `isRun(cards, rules)`, joker assignment (`assignJokers`), extension checks (`canExtend(meld, card, end)`), with rule options: ace low/high/both, wrap-around, max jokers per set, jokers adjacent in runs, duplicates in sets, minimum lengths. Fully property-tested (fast-check): no valid meld is rejected, no invalid one accepted, against a brute-force reference.
- **Contract solver** for bots and hints: "can this hand satisfy contract X, and with which cards?" (backtracking; performance budget < 5 ms for an 18-card hand).
- Later: trick helpers (follow suit, trump, winner of trick) for the second game.

### 5.6 Views and hidden information

- **Hidden from everyone:** RNG state, seed, stock order, game `data`, the content of `hidden`/`secret` zones.
- **Hidden from other players:** a hand's cards (count shown), that player's prompts, whether they are *considering* a claim (only "answered / not yet" is shown during a window, like brew's lockstep commits).
- **Events:** `cardDrawn` from the stock shows the face only to the drawer; `discardClaimed` is public (the card was face up); the buyer's penalty card is hidden. Port brew's `eventsFor` pattern and its protocol test (a spectator never receives a player view).

### 5.7 Invariants (property-tested, port brew's simulation checks)

- **Card conservation:** every card is in exactly one zone; total = 104 + jokers (Hollywood) for the whole game.
- Hand sizes are consistent with the action history (draw +1, discard −1, buy +2, meld/lay-off −n).
- Melds on the table are always valid under the active house rules.
- A player who has not met the round's contract has no meld on the table and never laid off.
- JSON round-trip; `replay` equals the live state; RNG consumed only via `ctx.rng`.
- Scores are non-decreasing (penalty points only add).
- A reaction window never stays open after every invited player answered; no step completes with an open prompt.

---

## 6. Network protocol

**Port brew's protocol and runtimes** (`brew/packages/protocol`, `brew/packages/net`, design in brew PLAN §6, behaviour in brew ARCHITECTURE §5 and §6.4/§6.10). Changes:

1. **Join URL and code:** unchanged scheme (`#/join?r=<roomId>&k=<roomSecret>`, 16-character join code). Trystero app ID = this site's address, so brew and cards rooms never meet.
2. **Lobby settings become game-generic:** `{ game: GameId, options: <module schema>, houseRules: Partial<…>, startPlayer }`. The protocol validates `options`/`houseRules` with the selected module's schema (the module registry is injected into the protocol helpers by the app; `protocol` depends only on `engine` types). Start needs `players.min ≤ seated ≤ players.max`, all ready.
3. **Actions:** `intent` carries a game action `{ type, player, payload }`; the shape is checked by Zod, the rest by the engine (as brew).
4. **Reaction windows:** the host runtime watches the state; when a window opens it starts a timer (lobby setting `claimSeconds`, default from the module, e.g. 8 s; "wait for everyone" possible). On expiry it enqueues `{ type: "closeWindow", player: "@host" }`. Computer players answer immediately. Clients show a countdown from a `deadline` the host puts in the **message**, not the state (the state has no clock).
5. **Everything else as brew:** full redacted view per change (`state` message with view, events, legal actions), seq/ack with resends, reconnect by token, version reject, `watch` for TV mode, backups to the successor and `takeover` for host migration, `PROTOCOL_VERSION` + build ID.

---

## 7. UX and visual direction

Binding direction is written in Phase 8 as `docs/design/STYLE_GUIDE.md` (owner approves a style board, as in brew). Starting brief:

- **Tone:** a warm Swedish kitchen-table / card-club evening: green or deep-blue felt, wooden table edge, soft lamp light. Clean, very legible cards.
- **Cards:** our own SVG design (indices large enough for a phone; optional **four-colour suits** for accessibility; distinct joker art; own card back). Generated from data, no image files, rendered through an **art pack** like brew (`basic` first, illustrated looks later).
- **Phone portrait layout (Hollywood):** top: opponents (name, card count, "has melded" badge, penalty total); middle: stock + discard pile, the table melds grouped by player; bottom: your hand as an overlapping fan, sortable by suit/rank, drag to rearrange; the current contract always visible ("Runda 3: två stegar om 4, olika färg").
- **Meld builder:** tap cards to select, the app suggests valid groupings (from the cardlib solver) and shows which contract parts are satisfied; confirm lays them down. Lay-off: drag a card onto a meld, or tap card + tap meld; illegal targets are dimmed (from legal actions).
- **Claim window:** when someone draws from the stock, others get a large *Köp kortet (+1 straffkort)* / *Passa* bar with a countdown; who answered is shown, who won is announced.
- **TV mode:** table view with all melds large, opponents' card counts, the discard pile, the scoreboard; never any hand.
- **Language:** Swedish default, English second; Swedish card terms (triss, stege, joker, köpa, gå ut).

---

## 8. IP / legal guardrails

- Hollywood is a traditional rummy-family game; the rules are folk rules. We still write all rules **in our own words** (`RULES_SPEC.md`), as in brew.
- The standard French-suited deck is public domain. All card faces, backs, jokers and table art are **original SVG**; don't copy the art of commercial decks (e.g. specific court-card illustrations or branded jokers).
- No trademarks in the app name or icons. Fonts self-hosted with open licences (`docs/design/CREDITS.md`).
- Sounds are synthesised or CC0.

---

## 9. Agent session protocol

Every agent session MUST follow this (identical to brew's, which worked):

1. **Read** `PLAN.md`, `AGENTS.md`, `docs/ARCHITECTURE.md`, and the last ~5 entries of `docs/PROGRESS.md`. For porting phases also read the brew files named in that phase.
2. **Pick work:** the lowest-numbered phase whose status is not ✅ and whose dependencies are all ✅ (unless the owner has set a build order at the top of §10). One phase per session; if too large, complete a coherent subset, tick it, set 🟡 with a handoff note.
3. If the phase is 🧑 *needs human input* and the input is missing, **stop**; write exactly what is needed in §11 and `PROGRESS.md`.
4. Work directly on **`main`** (owner's choice in brew: no feature branches/PRs). Small conventional commits (`feat(engine): …`). Push only when the checks pass.
5. Before finishing, `pnpm check` (typecheck + lint + purity + boundaries + unit tests + coverage) **must pass**; UI phases also `pnpm build` and `pnpm e2e`.
6. Tick completed boxes here and update the phase **Status** line.
7. Append to `docs/PROGRESS.md`: date, phase, what was done, deviations, known issues, tips.
8. Update `docs/ARCHITECTURE.md` when structure or APIs change; record non-trivial decisions as ADRs.
9. Don't rewrite earlier acceptance criteria or delete unchecked items; propose changes in §12.
10. Never commit secrets. Never use `Math.random`/`Date.now`/DOM in `engine`, `cardlib`, `games`, `bots/src`.
11. **When porting from brew, don't "improve" working code on the way.** Port first with its tests, get them green, then adapt in separate commits, so regressions are traceable.

Status legend: ⬜ Not started · 🟡 In progress · ✅ Done · 🧑 Needs human input · ⛔ Blocked

---

## 9b. What we take from brew

| Area | brew source | Action here | Phase |
|---|---|---|---|
| Repo hygiene, editor, line endings | `.editorconfig`, `.gitattributes`, `.gitignore`, `.npmrc`, `.nvmrc`, `biome.json`, `tsconfig.base.json`, `tsconfig.json`, `vitest.config.ts`, `pnpm-workspace.yaml` | Copy | 0 |
| Check scripts | `scripts/` (purity, boundaries, repo) | Copy, adapt package names and banned-word lists | 0 |
| CI/CD | `.github/workflows/{ci,deploy,e2e}.yml` | Copy, change Pages base path and secrets (reuse `TURN_*`) | 0 |
| Agent docs | `AGENTS.md`, `docs/PROGRESS.md` format, ADR format | Adapt | 0 |
| RNG, seats | `engine/src/rng.ts`, `seats.ts` (+ tests) | Copy unchanged | 2 |
| Step pipeline, prompts, contexts/kernel pattern, engine entry points, action shape checks, `RuleViolation` | `engine/src/{registry,engine,prompts,contexts,kernel,types}.ts` | **Re-model** around cards/zones; keep step kinds, prompt queue, `sync`, patch mechanism, error model | 2 |
| Views and event redaction | `engine/src/view.ts` | Re-model on zone visibility | 2 |
| Mini test game | `engine/src/__tests__/miniBrew.ts` | Replace with a made-up card game ("miniCards") covering every step kind and visibility | 2 |
| Property tests | `engine/src/properties.test.ts` | Adapt to card conservation | 2 |
| House-rule triple sync (engine ↔ protocol ↔ OPEN_QUESTIONS.md) and spec-sync tests | `engine/houseRules.ts`, `protocol/houseRules.ts`, `content/base/specSync.test.ts` | Generalise per game module | 1, 4 |
| Bots framework, simulation, fuzzing, invariants, perf budget, CLI, golden replays | `packages/bots/**` | Port framework; write Hollywood bots | 5 |
| Protocol | `protocol/src/{messages,lobby,room}.ts` | Port; lobby settings become game-generic | 6 |
| Net | `net/src/**` (transports, host, client, store, timers, migration, peek) | Port; add reaction-window timer and system actions | 6 |
| Web shell | `apps/web/src/{router,session,settings,i18n,pwa,sound,theme,components,lobby,history,help}` and `sw/sw.js` | Port; lobby gains game picker | 7 |
| Art-pack architecture | `apps/web/src/art/{types,context,layout}` | Port the pattern, new card art | 8 |
| Game screen patterns | `game/screen/{GameScreen,PromptSheet,StatusBar,Opponents,model,prompts,fx}.tsx` | Use as templates for the card table | 9–10 |
| TV mode | `pages/TablePage.tsx`, `watch` protocol | Port, new table layout | 10b |
| E2E harness and suites | `apps/web/e2e/**`, `playwright.config.ts` | Port helpers (rooms, join, UI bot), new game specs | 13 |
| Device test script | `docs/testing/DEVICE_TEST.md` | Adapt | 12 |
| Lessons recorded in brew's AGENTS.md | e.g. await `fc.assert`, Immer draft hot paths, purity-banned words in comments, `[&>*]:shrink-0` in scrolling sheets, `bringToFront()` before screenshots | Keep in AGENTS.md | 0 |

**Not taken:** everything chip/cauldron/fortune/recipe-book specific (`packages/content/**`, brew art, brew rules docs).

**Shared code later (optional, §12 proposal welcome):** once both projects are stable, the identical `net`, `protocol` room code, RNG and web-shell modules could move to a shared package. Not now: copying keeps both projects independent while this one is young.

---

## 9c. Hollywood: rules analysis and open questions

This is the input for Phase 1. Rule IDs below are provisional; Phase 1 writes the final `RULES_SPEC.md`.

### Rules as given (summarised, with IDs)

- **R-HW-SETUP-1** 4–6 players. Two 52-card decks plus 4–6 jokers.
- **R-HW-SETUP-2** Each player gets 10 cards. The rest is the face-down **stock**; its top card is turned to start the **discard pile** (the "visible card").
- **R-HW-ROUND** 6 rounds, each with its own **contract** (cards needed: 6-7-8-9-9-10):

| Round | Contract | Cards |
|---|---|---|
| 1 | Two sets (triss) | 6 |
| 2 | One set + one run of 4 (same suit) | 7 |
| 3 | Two runs of 4, the two runs in different suits | 8 |
| 4 | Three sets | 9 |
| 5 | Three runs of 3, each run in its own suit, all three suits different | 9 |
| 6 | Two sets + one run of 4 (same suit), **and the meld must use the whole hand (going out)** | 10 |

- **R-HW-DRAW** On your turn take either the visible discard or the top stock card.
- **R-HW-BUY** If the player in turn does not take the visible card, the other players may take it, but must also take a **penalty card** from the stock. If several want it, the one **nearest in turn order** (after the player in turn) gets it.
- **R-HW-MELD** When your hand holds the round's contract you may lay it down in front of you, on your turn.
- **R-HW-LAYOFF** After you have laid down your contract you may add cards to anyone's melds (your own included): sets grow to four, five of a kind etc.; runs extend at either end; the ace is low (1) or high (14).
- **R-HW-JOKER** A joker stands for any card, but a set may not contain two jokers, and two jokers may not lie next to each other in a run.
- **R-HW-OUT** The round ends when a player has got rid of all cards. Everyone else scores penalty points for the cards in their hand: **A 15, 2–9 5, 10–K 10, joker 25**.
- **R-HW-R6** In round 6 the contract must cover the whole hand, and the last card must have been taken from the discard pile or the stock (you go out right after drawing). Everyone else scores all cards in hand (since nobody else can have melded in round 6, that is their whole hand).
- **R-HW-END** After round 6 the lowest total penalty wins.

### Open questions (each becomes a house rule with the proposed default, unless the owner decides otherwise)

| OQ | Question | Proposed default | House-rule key |
|---|---|---|---|
| HW-1 | Number of jokers: fixed, or tied to the player count? | Same as the number of players (4/5/6); selectable 4–6 | `jokers` |
| HW-2 | The text says the first discard is placed "baksidan nedåt" (face down). Assume a typo for face **up**, since it is "the visible card"? | Face up | — (fix in spec) |
| HW-3 | Does a turn end with a **discard** (classic rummy)? The text doesn't say. | Yes: draw → optionally meld/lay off → discard one card | — |
| HW-4 | Rounds 1–5: may you go out by **discarding** your last card, or must the last card be melded/laid off? | Either is fine | `goOutByDiscard` |
| HW-5 | Round 6 "the last card must be taken from the piles": you lay down all 11 cards (10 + the drawn one) with **no discard**? | Yes: draw, then meld the whole hand, no discard. Hand must be ≥ 10 cards and every card used | `round6NoDiscard` |
| HW-6 | May the contract melds be **larger** than required at the first meld (e.g. four of a kind, a run of 5)? | Yes (required in round 6 anyway) | `contractMeldsMayBeLonger` |
| HW-7 | May you lay down **extra melds** beyond the contract at the first meld? | No; extra cards go only by laying off | `extraMeldsAtFirstMeld` |
| HW-8 | May you **lay off in the same turn** as you lay down your contract? | Yes | `layOffSameTurn` |
| HW-9 | After laying down, may you later lay down **new** melds, or only extend existing ones? | Only extend | `newMeldsAfterContract` |
| HW-10 | Is the claim order "nearest **after** the player in turn"? And does the player in turn draw the stock card **before** the buyer takes the penalty card? | Yes; turn player first takes the top stock card, then the buyer takes the discard + the next stock card | — |
| HW-11 | Limit on buys per player per round? | Unlimited | `maxBuysPerRound` (0 = unlimited) |
| HW-12 | May a player who has already laid down still buy? | Yes | `buyAfterMeld` |
| HW-13 | May the player whose discard it is buy it back? (Normally irrelevant: they are last in turn order.) | No | — |
| HW-14 | May the player in turn take the discard and discard the same card again? | No | `rediscardTaken` |
| HW-15 | Joker limit for sets: "never two jokers in one set" even when the set grows to 5–8 cards? | Never two jokers in a set | `maxJokersPerSet` |
| HW-16 | Runs: jokers may not be adjacent. Any other limit (e.g. at most one joker per run)? | Only the adjacency rule | `maxJokersPerRun` (0 = no limit) |
| HW-17 | Sets with two decks: may a set hold two identical cards (e.g. 7♥ 7♥ 7♠)? | Yes | `duplicatesInSets` |
| HW-18 | Ace in runs: either end, but no wrap-around (K-A-2)? May one run hold an ace at both ends (A-2-…-K-A, 14 cards)? | No wrap; both ends allowed | `runWrap` |
| HW-19 | **Joker swap**: may a player replace a joker on the table with the card it stands for, and take the joker? | No | `jokerSwap` |
| HW-20 | Is a joker's meaning in a run fixed when laid (e.g. stands for 5♥), and may a meld lay off "through" the joker? | Fixed when laid; the player chooses its meaning if ambiguous | — |
| HW-21 | Minimum number of natural cards per meld? The joker rules alone allow a run like joker–7♥–joker (one natural card, jokers not adjacent). | At least 2 natural cards in every meld | `minNaturalCards` |
| HW-22 | Penalty for a joker on the table if the round ends? (Only hand cards score.) | Only hand cards score | — |
| HW-23 | Stock runs out: reshuffle the discard pile (except its top card) into a new stock? If that is also empty? | Reshuffle, keep the top; if impossible, the round ends and everyone scores their hand | `stockEmpty` |
| HW-24 | Dealer and start player: who deals round 1, and does it rotate? Who starts? | Random first dealer; the player left of the dealer starts; the dealer passes left each round | `startPlayer` (lobby) |
| HW-25 | Is the discard pile below the top card visible (spread), or only the top? | Only the top (+ count) | `discardVisible` |
| HW-26 | Round 3 and 5 "different suit": in round 2 and 6 there is one run, any suit — confirm. | Confirmed as written | — |
| HW-27 | Tie-break at the end of the game? | Shared place; optional tie-break: fewer penalty points in round 6, then round 5 … | `tieBreak` |
| HW-28 | Variant: does going out in round 6 give a bonus or does the winner of each round get a reward (some families play −points)? | No bonus | `goOutBonus` |
| HW-29 | Claim window timing in the app (not a table rule): how long may others think? | 8 s, and closes early when all have answered; host can choose "wait for everyone" | lobby `claimSeconds` |

**Verification:** Phase 1 also compares with published Swedish descriptions of Hollywood/"Kontrakt" rummy, notes differences (without copying text), and the owner confirms the final table.

---

## 10. Phases

> **Build order:** numbers in order, except that Phases 1 and 2 can run in parallel, Phase 3 needs only 2, and Phase 6 can start as soon as 2 is done (against the mini test game). The owner may reorder here, as in brew.

### Phase 0 — Bootstrap from brew: tooling, CI/CD, deploy skeleton
**Status:** 🟡 Built 2026-12-20 (`pnpm check`, `pnpm build` and the e2e smoke tests green in the cloud workspace); the owner runs `pnpm install` + `pnpm check` on Windows and pushes, then checks the Pages deploy · **Depends on:** — · Repo exists (`mattiassjobergconsidse/cards`, see §4 note) · Title: Cards / Kort · GitHub repo, Pages (GitHub Actions) and TURN secrets set up by the owner 2026-12-20

- [x] One repo at the project root (owner removed the nested `cards/cards/.git`, 2026-12-20)
- [x] Branch `main`, first push done (2026-12-20); `core.autocrlf false` set in the repo
- [x] Copy brew's root config (§9b row 1)
- [x] pnpm workspace with `packages/{engine,cardlib,games,bots,protocol,net}` and `apps/web` (empty but buildable), project references per package
- [x] Port `scripts/` checks: purity (engine, cardlib, games, bots/src), boundaries per §4, repo hygiene (no `docs/images/`, no secrets)
- [x] Vitest config with one trivial test per package; coverage thresholds as brew (engine ≥ 90 %, games 100 % functions)
- [x] Vite + React + Tailwind in `apps/web`, `base` = the Pages sub-path; hash routes `#/`, `#/host`, `#/join`, `#/game`, `#/table`, `#/gallery`, `#/rules`
- [x] Placeholder home page on a felt background (temporary tokens), as a smoke test
- [x] Root scripts as brew: `dev`, `build`, `test`, `lint`, `typecheck`, `check`, `e2e` — `sim`, `perf`, `golden` come with their code in Phase 5
- [x] Port `.github/workflows/` (`ci.yml`, `deploy.yml`, `e2e.yml` disabled until Phase 13); TURN secrets `TURN_URLS`, `TURN_USERNAME`, `TURN_CREDENTIAL` (same Metered account as brew is fine)
- [x] Create `AGENTS.md` (brew's, adapted: package names, "how to add a game module", card-specific rules of thumb), `docs/ARCHITECTURE.md` (§§2–6 + 9b of this plan), `docs/PROGRESS.md`, `docs/adr/0001-reuse-brew-architecture.md`
- [x] Record pinned versions in ARCHITECTURE.md
- [ ] 🧑 Owner: `pnpm install` + `pnpm check` green on Windows; push; the **Deploy to GitHub Pages** workflow is green and the site shows the placeholder

**Acceptance:** `pnpm check` and `pnpm build` green locally (Windows) and in CI; the Pages URL shows the placeholder; a push to `main` redeploys.

---

### Phase 1 — Hollywood rules spec and owner review
**Status:** ⬜ · **Depends on:** 0 (docs only; can start immediately) · **🧑 Needs:** the owner answers `OPEN_QUESTIONS.md`

- [ ] `docs/rules/hollywood/RULES_SPEC.md` in our own words with rule IDs (`R-HW-…`): components, setup, turn structure, the 6 contracts as a data table, buying, melding, laying off, jokers, aces, going out, round 6, scoring table, stock exhaustion, dealer rotation, end and ranking; rulebook-style worked examples (at least: a legal/illegal joker set; a run with a high and a low ace; a buy contested by two players; a round-6 go-out; a scoring example)
- [ ] `docs/rules/hollywood/OPEN_QUESTIONS.md` from §9c (one section per OQ: question, options, proposed default, owner's answer), ending with the **house-rule key table** (key, type, allowed values, default, OQ id) in the format brew's spec-sync tests parse
- [ ] Compare with public descriptions of Hollywood/contract rummy; list the differences as extra OQs or alternative values
- [ ] 🧑 Owner answers every OQ (or accepts the defaults)
- [ ] Encode the data in `packages/games/src/hollywood/data/` (`contracts.ts`, `penalties.ts`, `deck.ts`) + house-rule defaults + Zod schema
- [ ] Spec-sync tests: contract table, card counts 6-7-8-9-9-10, penalty table, deck size, house-rule table ↔ code

**Acceptance:** every OQ answered; data encoded and spec-sync-tested; no copied rule text.

---

### Phase 2 — Generic card engine core
**Status:** ⬜ · **Depends on:** 0 · *Read first:* brew `ARCHITECTURE.md` §4, `engine/src/*`

- [ ] Port `rng.ts`, `seats.ts` with tests unchanged; add `distanceAfter(seating, from, to)` (turn-order distance) and dealer rotation
- [ ] Types per §5.2: `CardRecord`, `Zone`, `Visibility`, `GameState`, `PlayerState`, `StepState` (+ reaction window), `Prompt`, `Action`, `ActionDescriptor`, `GameEvent`, `EngineError`, `PlayerView`
- [ ] `GameModule` interface and `buildRegistry` (validation: duplicate game IDs, step orders, house-rule metadata, player ranges)
- [ ] Kernel + contexts with the mutators of §5.4; each emits its event; no other code mutates state
- [ ] Step pipeline ported from brew (`auto`, `simultaneous`, `sequential`, `lockstep`, `sync`, insert/replace/wrap patches), plus **turn loop** helpers (current turn, next turn, turn phases) and **reaction windows** (open for a player set, collect answers, close on all-answered or `closeWindow` system action, resolve by turn-order distance)
- [ ] Prompts ported, new kinds: `chooseCards(zone, min, max, filter)`, `chooseZone(candidates)`, `chooseOne`, `confirm`
- [ ] `createGame`, `applyAction` (shape checks + `MALFORMED_ACTION`/`UNKNOWN_PLAYER`/`NOT_YOUR_TURN`/…), `legalActions`, `viewFor` (visibility-driven), `eventsFor`, `replay`; system-actor rules (`@host` only for system actions)
- [ ] `arrangeHand` as a generic always-legal action on owner-visible zones
- [ ] **miniCards** test game (made up, not a real game) exercising: deal, hidden stock, top-visible discard, public table zones, a reaction window with a timeout, a simultaneous step, a prompt raised and resolved, a round loop and game end
- [ ] Property tests: JSON round-trip, replay determinism, RNG isolation, card conservation, visibility (no viewer ever sees a card it shouldn't — checked by walking every view)
- [ ] ADR `0002-generic-card-engine.md` (zones + visibility + game modules, and what stayed from brew)

**Acceptance:** engine API documented in ARCHITECTURE.md; ≥ 90 % coverage; the mini game plays to the end in tests; no game rules in `packages/engine`.

---

### Phase 3 — `cardlib`: decks, values, melds, contract solver
**Status:** ⬜ · **Depends on:** 2

- [ ] Standard deck builder (n decks, k jokers), card naming (`"7♥"`, `"joker#2"`), sort helpers (by suit then rank; by rank)
- [ ] Value tables (Hollywood penalties as data from Phase 1, generic API)
- [ ] `isSet`, `isRun`, `assignJokers`, `canExtend`, `extend` with every rule option from HW-15…HW-21 and HW-18
- [ ] Contract model: a contract = list of meld requirements (`set(min 3)`, `run(min 4, suitGroup)` with "different suit" constraints)
- [ ] Solver: `findContract(hand, contract, rules)` → a valid assignment or none; `bestPartial(hand, contract)` (for bots/hints: how close, which cards are useless)
- [ ] Property tests against a brute-force reference on small hands; unit tests for every edge case in RULES_SPEC examples
- [ ] Performance budget: solver < 5 ms median for 10–18 card hands (`pnpm perf`)

**Acceptance:** 100 % function coverage; fast-check finds no disagreement with the reference in 10,000 runs.

---

### Phase 4 — Hollywood game module
**Status:** ⬜ · **Depends on:** 1, 3

- [ ] Setup per R-HW-SETUP: decks, jokers (HW-1), shuffle, deal 10 each from the dealer's left, turn the first discard (HW-2), dealer/start (HW-24)
- [ ] Turn: draw (stock or discard) → claim window when the stock is chosen (R-HW-BUY, HW-10…HW-14) → meld / lay off → discard; go out (HW-4)
- [ ] Contract melding per round (HW-6…HW-9); lay off on any meld after own contract (HW-8, HW-9); jokers (HW-15…HW-21)
- [ ] Round 6 rules (R-HW-R6, HW-5)
- [ ] Stock exhaustion (HW-23)
- [ ] Round end scoring (R-HW-OUT), per-round log, dealer rotation; game end and ranking (R-HW-END, HW-27, HW-28)
- [ ] `view` hook: round, contract, who has melded, buys this round, current window (who answered, not what), round scores
- [ ] Every house-rule key implemented with ≥ 1 test for default and alternative
- [ ] Scripted rule tests named after rule IDs, incl. all RULES_SPEC examples; a full 6-round scripted game for 4, 5 and 6 players

**Acceptance:** a full Hollywood game plays end-to-end through the engine API in tests; every rule ID and content ID is named in a test.

---

### Phase 5 — Bots, simulation, hardening
**Status:** ⬜ · **Depends on:** 4 · *Port:* brew `packages/bots/**`

- [ ] Port the bot contract, `RandomBot`, simulation runner, invariant checker, fuzzing, report, CLI (`pnpm sim`), perf budget (`pnpm perf`)
- [ ] `HollywoodBot` (easy/normal): draw/take by solver gain, buy when the card completes or nearly completes a contract part (risk-weighted by penalty), meld as soon as possible, lay off greedily, discard the least useful high-value card; answers every prompt
- [ ] Invariants of §5.7 after every action; replay check at the end
- [ ] 10,000 simulated games (4–6 players, random house rules) locally, 100 in CI, zero violations; report: average game length, buys per round, rounds where the stock ran out, average penalty
- [ ] Golden replays: record ~12 complete games (`packages/bots/golden/`), checked by `pnpm check`

**Acceptance:** zero invariant violations; `applyAction` < 1 ms median; a full game < 100 ms.

---

### Phase 6 — Protocol and network runtimes (port)
**Status:** ⬜ · **Depends on:** 2 (start against miniCards; Hollywood once 4 is done) · *Port:* brew `packages/protocol`, `packages/net`

- [ ] Port protocol: messages, room codes/join code, lobby types; make `LobbySettings` game-generic (§6.2); validate module options/house rules with injected schemas; `PROTOCOL_VERSION` 1
- [ ] Port transports (loopback, BroadcastChannel, Trystero + strategies, combine), timers, store (IndexedDB db name changed), migration
- [ ] Port `HostRuntime`/`ClientRuntime`; inject the game registry; seat range from the module; **reaction-window timer** emitting `closeWindow` system actions; `deadline` in `state` messages
- [ ] Port integration tests; add: a full Hollywood bot game over loopback with 6 devices incl. contested buys and window timeouts, disconnect/rejoin mid-window, host restart mid-window, host migration mid-game; spectator never receives a hand (raw-message capture as in brew)

**Acceptance:** an integration test plays a full Hollywood game through the runtimes with disconnects and a host takeover injected.

---

### Phase 7 — App shell, game picker and lobby (port)
**Status:** ⬜ · **Depends on:** 6 · *Port:* brew `apps/web/src/{session,lobby,pages,components,i18n,settings,pwa}`

- [ ] Port session, identity, router, i18n (sv/en, key-parity tests), settings, wake lock, beforeunload warning, diagnostics, QR/invite panel, TV invite, PWA service worker and update notice
- [ ] Home: *Create game* (→ **game picker**: Hollywood now, more later, with player range and a one-line description) / *Join with code* / history / rules
- [ ] Lobby: player list with seat order (drag), start player/dealer (random or chosen), Hollywood options (jokers, claim seconds), **house-rules panel** generated from the module's house-rule metadata (with *Reset to standard*), add computer players (host), *Start* enabled for 4–6 ready players
- [ ] All new strings in sv + en

**Acceptance:** on the deployed site, 4 devices (or tabs with `net=tabs`) can create and join a Hollywood lobby and start a game (the table may still be a placeholder).

---

### Phase 8 — Design system and card art
**Status:** ⬜ · **Depends on:** 0 · **🧑 Needs:** the owner approves `docs/design/style-board.html`

- [ ] `docs/design/STYLE_GUIDE.md`: tone, palette tokens, fonts, card anatomy and sizes, layout per screen size, motion, sound
- [ ] Style board (rendered HTML) with 2–3 proposals: felt colour, card face style, card back, joker
- [ ] 🧑 Owner approves a direction
- [ ] Art-pack architecture ported (`ArtPack`, `useArt`, defs, gallery); `<Card face size selected dimmed faceDown>` generated from data: all 52 faces + joker + back, pips/indices legible at 44 px width, optional four-colour suits, ARIA label ("hjärter sju")
- [ ] Components: `<Hand>` (overlapping fan, select, drag to reorder), `<Pile>` (stock/discard with count), `<Meld>` (set/run layout with joker meaning shown), `<ContractBadge>`, `<OpponentSeat>`, `<ScoreSheet>`
- [ ] Tokens + felt/wood surfaces (CSS + SVG noise, no images); synthesised sounds: deal, draw, snap, shuffle, buy, go out
- [ ] Gallery `#/gallery` with every component and state, greyscale and colour-blind simulations (port brew `colorBlind.ts`), contrast tests

**Acceptance:** approved board; gallery renders everything; suits distinguishable without colour (four-colour mode and shapes); WCAG AA text contrast.

---

### Phase 9 — Game UI: Hollywood turn play
**Status:** ⬜ · **Depends on:** 4, 7, 8

- [ ] Table layout per STYLE_GUIDE (phone portrait first, then tablet/desktop): opponents, piles, table melds, own hand, contract badge, status line ("Annas tur", "Du är på tur")
- [ ] Draw from stock / take discard, driven by legal actions
- [ ] Claim window: *Köp* / *Passa* bar with countdown for others; "x has answered"; result announcement; the buyer's two cards animate in
- [ ] Meld builder: select cards, solver suggestions, contract checklist, confirm; joker meaning chooser when ambiguous
- [ ] Lay off: tap/drag a card onto a meld; legal targets highlighted, others dimmed
- [ ] Discard; going out (incl. round 6 whole-hand meld)
- [ ] Hand sorting buttons (suit / rank) + drag reorder (`arrangeHand`)
- [ ] Event-driven animations (deal, draw, buy, meld, lay off, discard); waiting state for other players' turns
- [ ] Prompt sheet for any remaining prompt kinds

**Acceptance:** a full round is playable by 4–6 players on phones from 360×640 to tablet without layout breakage; every button comes from legal actions.

---

### Phase 10 — Game UI: round end, scoreboard, end screen
**Status:** ⬜ · **Depends on:** 9

- [ ] Round end: who went out, every player's remaining hand revealed with penalty per card and total; next contract preview; *Next round* (host or auto after N s)
- [ ] Score sheet (rounds × players, totals), available from the menu at any time
- [ ] End screen: ranking (lowest wins), tie-break explanation, *Play again* (same lobby)
- [ ] Game history in IndexedDB (port brew `history/`): games, wins, average penalty, best game

**Acceptance:** a complete 6-round game is playable by 4–6 real players over the network.

---

### Phase 10b — TV mode
**Status:** ⬜ · **Depends on:** 10 · *Port:* brew Phase 11b

- [ ] `#/table` join by its own QR; takes no seat; spectator views only
- [ ] Landscape: all table melds large, opponents with card counts and "has melded", piles, contract, score sheet, round-end reveal animation
- [ ] Protocol test: a TV never receives a hand, a stock card or a buyer's penalty card

**Acceptance:** a TV follows a real game live and the protocol test passes.

---

### Phase 11 — Polish: sound, haptics, accessibility, i18n, rules screen
**Status:** ⬜ · **Depends on:** 10

- [ ] All strings sv + en; sound and vibration toggles; reduced-motion class (as brew)
- [ ] Accessibility: focus order, screen-reader names for cards and melds, keyboard play on desktop (select with arrows/space), axe scans
- [ ] Rules quick reference from our RULES_SPEC wording; the contract table always one tap away
- [ ] Performance: Lighthouse mobile ≥ 90; smooth hand fan with 18+ cards on a mid-range Android

**Acceptance:** the owner signs off after a real play session.

---

### Phase 12 — PWA and device robustness
**Status:** ⬜ · **Depends on:** 7 (finish after 10)

- [ ] Verify the ported service worker, install prompt, update flow (never mid-game) with the new app's own name and icons
- [ ] Verify host survival paths (screen off/on, app switch, reload, Wi-Fi drop) during a claim window and during a meld
- [ ] TURN configured; diagnostics show relayed vs direct
- [ ] `docs/testing/DEVICE_TEST.md` adapted (4–6 phones; one on cellular; host backgrounding; host migration)

**Acceptance:** 🧑 the owner runs DEVICE_TEST on real phones and records the results in PROGRESS.md.

---

### Phase 13 — End-to-end test suite
**Status:** ⬜ · **Depends on:** 10 · *Port:* brew `apps/web/e2e/**`

- [ ] Port helpers (rooms, join, `net=tabs`, UI bot) and adapt the UI bot to play Hollywood from visible buttons (draw, buy sometimes, meld when suggested, lay off, discard)
- [ ] Suites: smoke, lobby + game picker, computer players, a whole 4-player game (`@long`), claim window contested by two tabs, round-6 go-out, TV, accessibility, resilience (version mismatch, player reload, host reload, host takeover)
- [ ] Pixel- and iPhone-class projects + desktop; `e2e.yml` enabled in CI with traces on failure

**Acceptance:** green in CI in < 10 min.

---

### Phase 14 — Second game: prove the engine is general
**Status:** ⬜ · **Depends on:** 5, 10 · **🧑 Needs:** the owner picks the game and provides its rules (suggestion: a trick-taking game such as *Whist*/*Plump*, or a shedding game such as *Vändåtta* — something structurally unlike rummy)

- [ ] Rules spec + open questions for the chosen game (Phase 1 method)
- [ ] List every engine change it needs; each must be generic (no game names in `packages/engine`); golden replays of Hollywood must still match
- [ ] Game module, bots, table UI, simulation run
- [ ] ADR: final game-module API

**Acceptance:** both games play over the network from the same app; Hollywood's golden replays are unchanged.

---

### Phase 15 — Optional extras (owner picks)
**Status:** ⬜ · **Depends on:** 10

- [ ] Illustrated art looks (as brew Phase 19), owner-approved board first
- [ ] Hints toggle ("you can lay off on Anna's run") for beginners
- [ ] Per-device statistics per game
- [ ] Hosted relay `Transport` as a P2P alternative
- [ ] Shared package with brew for net/protocol/shell code (§9b note)

---

## 11. Human-input checklist (owner)

| When | What | Status |
|---|---|---|
| Phase 0 | Create the GitHub repo (✅ 2026-12-20, `mattiassjobergconsidse/cards`, nested repo removed); set Pages source to GitHub Actions; title: **Cards** (en) / **Kort** (sv); Pages source = GitHub Actions ✅ 2026-12-20 | ✅ |
| Phase 0 | Add TURN secrets to the new repo (brew's Metered credentials can be reused) | ✅ 2026-12-20 (owner) |
| Phase 1 | Answer `docs/rules/hollywood/OPEN_QUESTIONS.md` (or accept defaults) | ⬜ |
| Phase 8 | Approve the style board (felt, card faces, back, joker) | ⬜ |
| Phase 11 | Sign off after a real play session | ⬜ |
| Phase 12 | Run the real-device test script with 4–6 phones | ⬜ |
| Phase 14 | Choose the second game and provide its rules | ⬜ |

*Agents: when blocked, add a dated line here describing exactly what you need.*

---

## 12. Plan change requests

*Agents append proposals here (date, phase, proposal, reason). The owner accepts or rejects them by editing the plan.*
