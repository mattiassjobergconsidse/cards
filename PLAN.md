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
9d. Skitgubbe (second game): rules analysis and open questions
9e. Vändåtta: rules analysis and open questions
9f. Hjärter: rules analysis and open questions
9g. Plump: rules analysis and open questions
9h. Engine needs of the later games (summary)
9i. 31: rules analysis and open questions
9j. Byggkasino: rules analysis and open questions
10. Phases (the work list)
11. Human-input checklist
12. Plan change requests (agents append here)

---

## 1. Executive summary

- **One static web app on GitHub Pages, no backend** — exactly like brew. The host is player one's browser tab; other players scan a QR code and connect **peer-to-peer over WebRTC** (Trystero signalling, TURN fallback).
- **The difference from brew is the engine.** Brew's engine is built around chips, bags and cauldrons. Here the engine is **game-agnostic**: it knows about *cards*, *zones* (stock, discard pile, hands, table melds, tricks…), *seats*, *turns*, *rounds*, *prompts* and *visibility*. Each card game is a **game module** that plugs into it.
- **The lobby picks the game.** A game module declares its player count (Hollywood: 4–6), its options and house rules; the lobby shows them and validates the seat count.
- **The first game is Hollywood** (Swedish contract rummy, 6 rounds with a different contract each round, buying the discard with a penalty card, jokers, penalty points). Its rules are written up in our own words in Phase 1, with every ambiguity turned into a configurable house rule (the brew method).
- **The second game is Skitgubbe** (owner, 2026-12-20; Phase 14), a shedding game for 2–4 players that is structurally unlike Hollywood: no melds, no jokers, a single 52-card deck, face-down table cards nobody may look at, a play pile that is burned by tens or four of a kind, and players who leave the game as they finish. From Phase 2 on, every engine API is designed against **Hollywood, Skitgubbe and a small made-up test game**, so no game's ideas leak into the engine. Its rules analysis is §9d.
- **Three more games are planned (owner, 2026-12-21):** **Vändåtta** (Swedish Crazy Eights, 2+ players), **Hjärter** (Hearts, a trick-avoidance game, 4 players, 3–5 as variants) and **Plump** (a bid-exactly trick game, 2+ players). Rules analyses in §9e–§9g; what they add to the engine in §9h and Phase 2b; they are built in Phases 14b–14d.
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
4. **The engine knows no game.** It provides cards, zones, seats, rounds, steps, prompts, events and views. Every primitive is checked against both planned games (Hollywood §9c, Skitgubbe §9d). A **game module** supplies rules. If a game needs something new, add a *generic* primitive to the engine kernel (with a test against the made-up test game), never a game-specific branch.
5. **Cards are records, zones hold IDs.** `cards: Record<CardId, CardRecord>`; zones are ordered `CardId[]`. Every card is in exactly one zone (invariant). Card records are immutable once created.
6. **Visibility is declared, not coded.** Each zone has a visibility rule (§5.3). `viewFor` builds views from these rules plus a game's `view` hook (whitelist), so a new zone is hidden unless declared otherwise.
7. **Choices are prompts, not callbacks** (port brew `prompts.ts`), extended with card-selection kinds.
8. **Domain events drive the UI** (`cardsDealt`, `cardDrawn`, `cardDiscarded`, `discardClaimed`, `meldLaid`, `cardLaidOff`, `roundEnded`, …). Events that reveal hidden cards are redacted per viewer (`eventsFor`).
9. **Seat order is first-class** (port brew `seats.ts`): `leftOf`, `rightOf`, turn-order iterator, distance in turn order (Hollywood's "nearest in turn order wins"), rotating dealer/start player.
10. **Simultaneity and reactions are first-class.** Besides brew's `auto`/`simultaneous`/`sequential`/`lockstep` step kinds, a **reaction** (a "reaction window"; called *reaction* in code because the purity check bans the word for the browser global): during one player's turn, a set of other players may each answer (claim / pass); it closes when all answered or when the host sends a `closeReaction` system action (timeout).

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
  | { kind: "blind" }                         // has an owner, but nobody sees faces, not even the owner (Skitgubbe's face-down table cards)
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
- **System actions** (`player: "@host"`): `closeReaction` (claim timeout) and future timer-driven actions. Only the host runtime may send them; they are logged and replayed like any action. The engine never reads a clock.
- **Kernel mutators** (the only code that changes state; each emits its event): `createDeck(spec)`, `createZone`, `moveCards(ids, from, to, {position})`, `shuffle(zone)`, `deal(n, from, toZones)`, `refillStockFromDiscard({keepTop})`, `setZoneData`, `addScore`, `setTurn`, `nextTurn`, `openWindow(players, prompt)`, `raisePrompt`, `emit`.
- **Hand order is player-owned UI state, not rules.** Sorting/rearranging the hand is a free, always-legal `arrange` action that only reorders the player's own zone (persisted so reloads keep the order; never affects play).

### 5.5 `@cards/cardlib` (pure helpers, reusable by every game)

- `standardDeck({ decks: 2, jokers: 4..6 })`, ranks A–K, suits ♠♥♦♣, joker records with an index.
- `cardValue(card, table)` — value tables per game (Hollywood penalty: A 15, 2–9 5, 10–K 10, joker 25).
- **Meld validation** (rummy family): `isSet(cards, rules)`, `isRun(cards, rules)`, joker assignment (`assignJokers`), extension checks (`canExtend(meld, card, end)`), with rule options: ace low/high/both, wrap-around, max jokers per set, jokers adjacent in runs, duplicates in sets, minimum lengths. Fully property-tested (fast-check): no valid meld is rejected, no invalid one accepted, against a brute-force reference.
- **Contract solver** for bots and hints: "can this hand satisfy contract X, and with which cards?" (backtracking; performance budget < 5 ms for an 18-card hand).
- Trick helpers (follow suit, legal cards, winner of a trick with or without trumps, first-played wins between equal cards with two decks) and shedding helpers (matches suit or rank, wild cards) for Hjärter, Plump and Vändåtta.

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
4. **Reaction windows:** the host runtime watches the state; when a window opens it starts a timer (lobby setting `claimSeconds`, default from the module, e.g. 8 s; "wait for everyone" possible). On expiry it enqueues `{ type: "closeReaction", player: "@host", reaction }`. Computer players answer immediately. Clients show a countdown from a `deadline` the host puts in the **message**, not the state (the state has no clock).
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
| HW-1 | Number of jokers: fixed, or tied to the player count? | Same as the number of players (4/5/6); selectable 4–6 ✔ *sources: 4–6 "depending on the player count"* | `jokers` |
| HW-2 | The text says the first discard is placed "baksidan nedåt" (face down). Assume a typo for face **up**, since it is "the visible card"? | Face up ✔ *verified: the original sheet has the same wording; other Swedish write-ups turn it face up* | — (fix in spec) |
| HW-3 | Does a turn end with a **discard** (classic rummy)? The text doesn't say. | Yes: draw → optionally meld/lay off → discard one card ✔ *verified (three Swedish write-ups)* | — |
| HW-4 | Rounds 1–5: may you go out by **discarding** your last card, or must the last card be melded/laid off? | Either is fine | `goOutByDiscard` |
| HW-5 | Round 6 "the last card must be taken from the piles": you lay down all 11 cards (10 + the drawn one) with **no discard**? | Yes: draw, then meld the whole hand, no discard. Hand must be ≥ 10 cards and every card used | `round6NoDiscard` |
| HW-6 | May the contract melds be **larger** than required at the first meld (e.g. four of a kind, a run of 5)? | Yes (required in round 6 anyway) | `contractMeldsMayBeLonger` |
| HW-7 | May you lay down **extra melds** beyond the contract at the first meld? | No; extra cards go only by laying off | `extraMeldsAtFirstMeld` |
| HW-8 | May you **lay off in the same turn** as you lay down your contract? | Yes ✔ *one source says so explicitly* | `layOffSameTurn` |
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
| HW-23 | Stock runs out: reshuffle the discard pile (except its top card) into a new stock? If that is also empty? | Reshuffle, keep the top ✔ *verified*; if impossible, the round ends and everyone scores their hand | `stockEmpty` |
| HW-24 | Dealer and start player: who deals round 1, and does it rotate? Who starts? | Random first dealer; the player left of the dealer starts; the dealer passes left each round | `startPlayer` (lobby) |
| HW-25 | Is the discard pile below the top card visible (spread), or only the top? | Only the top (+ count) | `discardVisible` |
| HW-26 | Round 3 and 5 "different suit": in round 2 and 6 there is one run, any suit — confirm. | Confirmed as written | — |
| HW-27 | Tie-break at the end of the game? | Shared place; optional tie-break: fewer penalty points in round 6, then round 5 … | `tieBreak` |
| HW-28 | Variant: does going out in round 6 give a bonus or does the winner of each round get a reward (some families play −points)? | No bonus | `goOutBonus` |
| HW-29 | Claim window timing in the app (not a table rule): how long may others think? | 8 s, and closes early when all have answered; host can choose "wait for everyone" | lobby `claimSeconds` |

**Verification:** done 2026-12-20, see below. Phase 1 turns this into `OPEN_QUESTIONS.md`, and the owner confirms the final table.

### Verification against outside sources (researched 2026-12-20)

**Origin of the owner's text:** it is word for word a one-page sheet, "Kortspelet Hollywood, kortfattade regler" (Björn Sölving, 2013-06-01), published by a Swedish veterans' club and copied on other Swedish sites. That sheet has no more detail than the owner's text, so the open questions are genuinely open in the original too. Longer Swedish write-ups of the same game (4–6 players, two decks + 4–6 jokers, 10 cards, 6 contracts, penalties A 15 / 2–9 5 / 10–K 10 / joker 25) were compared. So were the general **contract rummy** family (Contract rummy, Liverpool, "May I?"), which shares the buying mechanism.

| OQ | What the sources say | Effect |
|---|---|---|
| HW-1 | 4–6 jokers "depending on the number of players" | default confirmed |
| HW-2 | Other write-ups turn the first card face up to start the discard pile | **resolved: face up** |
| HW-3 | Every turn: draw (stock or discard), lay out if possible, **end by discarding** | **resolved** |
| HW-4 | Not stated for Hollywood; in rummy generally you may go out by melding, laying off or discarding the last card | default kept (option) |
| HW-5 | The sheet: in round 6 the goal must use the whole hand and the last card must come from the piles; another write-up: in round 6 the whole combination must be in hand before anything is laid out | default confirmed (no discard in round 6) |
| HW-6/7/9 | One write-up: nothing may be laid out until the whole contract can be; afterwards you extend your own and others' melds | defaults kept |
| HW-8 | One write-up: after laying out the goal you may keep building on melds for the rest of the turn | default confirmed |
| HW-10 | Contract-rummy family: if the player in turn declines the discard, the others in rotation order may claim it, taking a penalty card from the stock; the nearest to the player in turn has priority; the chance to buy ends when the player in turn draws from the stock | default kept; ordering detail (who takes the top stock card first) remains our choice |
| HW-11 | Some contract-rummy variants limit buys (e.g. 3 per round) or allow them only in later rounds; nothing for Hollywood | default kept (unlimited), option |
| HW-15/16 | The sheet: two jokers may not be in the same set or next to each other in a run | as written |
| HW-18 | The sheet: ace is 1 or 14; "round the corner" runs (K-A-2) are unusual in rummy | default confirmed (no wrap) |
| HW-19 | Contract rummy often allows swapping a joker in a run for the real card once you have melded; no Hollywood source mentions it | default kept (no), option |
| HW-23 | Shuffle the discard pile except its top card into a new stock and play on | **resolved** |
| HW-24 | One write-up: everyone draws a card, highest deals first; rotation not stated | random first dealer (equivalent); dealer passes left |
| HW-27 | Not stated anywhere | default kept |
| Other | Some sites use "Hollywood" for other games: *Hollywood Gin* (2 players, gin rummy), a no-joker variant where the ace scores 20 and you may not take from the discard pile after melding, and a 12-card contract variant. None is the owner's game; their rules are **not** used. | — |


---

## 9d. Skitgubbe (second game): rules analysis and open questions

The owner's text (2026-12-20), summarised in our own words with provisional IDs.

> **Important finding (2026-12-20):** the game described is the one usually called **Vändtia** ("turn ten"), also known as **Spansk Skitgubbe** or simply Skitgubbe in southern Sweden. It is a different game from *classic* Skitgubbe (also called Mas), which has a trick-taking first phase. Vändtia is the probable ancestor of the international game *Shithead/Palace*. This plan keeps the owner's name, Skitgubbe; the app could show "Skitgubbe (Vändtia)" (SG-0). Phase 14 writes the final `docs/rules/skitgubbe/RULES_SPEC.md`; until then this section is the reference for designing the engine.

### Rules as given

- **R-SG-SETUP-1** 2–4 players (3 is ideal). One 52-card deck, no jokers. Suits don't matter.
- **R-SG-SETUP-2** Each player gets 9 cards: 3 face down on the table, 3 face up on top of those, 3 in hand. The rest is the face-down **stock**; its top card is turned face up beside it to start the **pile**.
- **R-SG-RANK** Order from low to high: 2, 3, 4, 5, 6, 7, 8, 9, J, Q, K, A. 10 is special (below).
- **R-SG-PLAY** Play starts with the player after the dealer and goes round. On your turn you play one or more cards **of the same rank** onto the pile; they must be **equal to or higher than** the top card.
- **R-SG-DRAW** After playing, draw from the stock until you hold 3 cards. If you already hold 3 or more, don't draw. When the stock is empty, nobody draws.
- **R-SG-TEN** A 10 may be played on anything and **burns** the pile (the pile is removed from the game). The player then plays again onto the empty space: any card(s).
- **R-SG-TWO** A 2 may be played on anything and "lowers" the pile: the player then plays a further card that only has to beat 2.
- **R-SG-FOUR** Four cards of the same rank in a row on the pile (whoever played them, or four at once) burn the pile; the player then plays again onto the empty space.
- **R-SG-CHANCE** If you can't play, you may **gamble**: turn up the top stock card. If it can be played, it goes on the pile and the turn passes; if not, you take the whole pile into your hand. Instead of gambling you may take the pile straight away.
- **R-SG-END** Players drop out when they have no cards left. The last player still holding cards is the **skitgubbe** (the loser).
- **R-SG-PHASES** The text describes the game in two parts: first you collect cards for the second part, then you try to get rid of all your cards as fast as possible (see SG-1).

### Open questions (each becomes a house rule with the proposed default, unless the owner decides otherwise)

| OQ | Question | Proposed default | House-rule key |
|---|---|---|---|
| SG-0 | **Name in the app.** The rules are Vändtia's (see the finding above). Call it "Skitgubbe", "Vändtia" or "Skitgubbe (Vändtia)"? | "Skitgubbe" (the owner's name), with "also called Vändtia" in the rules screen | — |
| SG-1 | **The two parts.** Classic Skitgubbe has a first part where cards are won in tricks, and a second part where you shed them. The rules given describe only shedding (with table cards, like the game often called *Vändtia*). Is part one simply "while there are cards in the stock", and part two "after the stock is empty"? | Yes: one continuous game; part 1 = drawing up to 3 while the stock lasts, part 2 = no more drawing ✔ *resolved: this is Vändtia, which has no trick phase; the "two parts" sentence comes from classic Skitgubbe* | — (spec) |
| SG-2 | **When are the table cards played?** The text deals them but never says. | When your hand is empty and the stock is empty, play from your 3 face-up cards; when those are gone, play the face-down ones **blind**, one at a time (turn it over: if it can't be played, take the pile plus that card) | `tableCards` |
| SG-3 | Before the first turn, may players swap cards between hand and face-up table cards? | **Yes** (changed: all Vändtia sources allow it); "no" as a house rule | `swapBeforeStart` |
| SG-4 | Dealer and first player: random first dealer, the player after the dealer starts; dealer rotates between games? | Yes | lobby `startPlayer` |
| SG-5 | The first turned card is a 10 or a 2 (or part of a later four of a kind)? | It is just the starting card: no burn, no "play again"; the first player plays on it normally (a 10 counts as rank 10 for beating, 2 as lowest) | `firstCardEffects` |
| SG-6 | After a **2**, must the same player play again, or may they stop (leaving the 2 for the next player)? And if they can't play anything above 2 (hand empty)? | **Changed:** the turn passes and the next player may play anything on the 2 (all sources); "the same player plays again" (one reading of the owner's text) as a house rule | `twoPlayAgain` |
| SG-7 | After a **burn** (10 or four of a kind), must the same player play again? If they have no cards left? | Must play if they have any card (hand, then table cards); if they have none, they have finished and the next player starts on the empty space | — |
| SG-8 | Ranks of 10 and 2 when something is played **on** them: what beats a 10 that was the starting card, and what may follow a 2? | A 2 on top means anything may follow; a 10 never stays on top except as the starting card (then it ranks between 9 and J) | — |
| SG-9 | Four of a kind: do 2s and 10s count? Does a burn by four 2s also let the player play again? | Any rank counts; every burn lets the player play again | — |
| SG-10 | **Gamble**: if the turned stock card is a 10, a 2 or completes four of a kind, do its effects apply (burn, play again)? | Yes, the effects apply; "the turn passes" only when no play-again effect applies | — |
| SG-11 | May you **take the pile** voluntarily even if you could play? | **Changed: yes** (sources: you pick up if you "can't or won't" play; the owner's text also says you may choose to take it directly) | `voluntaryPickUp` |
| SG-12 | After taking the pile, does the turn pass to the next player? | Yes | — |
| SG-13 | Gambling when the **stock is empty**? | Not possible: you must take the pile | — |
| SG-14 | Playing several equal cards **from hand and from the face-up table cards together** (e.g. the last hand card plus two face-up cards of the same rank)? | Not allowed; table cards only once the hand (and stock) is empty | `mixHandAndTable` |
| SG-15 | Must you play if you can? | Yes (or take the pile only if you can't) | — |
| SG-16 | Is the whole pile visible to everyone, or only the top card? | Everyone can look through the pile (it was played face up); the burned cards are out of play, count only | `pileVisible` |
| SG-17 | Ranking when several players finish: finish order 1st, 2nd, …; only the last is the skitgubbe. Keep a running tally of skitgubbe "losses" over several games in one session? | Finish order per game; a session tally shown in the lobby | — |
| SG-18 | When a burn happens with an **empty stock and an empty hand**, may the player continue from face-up table cards in the same turn? | Yes | — |
| SG-19 | *(new, from sources)* **7 as a special card** ("glass": the next player must beat the card below the 7). Several sources have it; the owner's text doesn't. | Off; on as a house rule | `sevenSpecial` |
| SG-20 | *(new, from sources)* **No going out on a 2 or a 10** (some sources also forbid an ace). The owner's text doesn't have it. | Off; options "2 and 10" / "2, 10 and ace" | `goOutRestriction` |
| SG-21 | *(new, from sources)* **Face-down cards:** sources differ: (a) when a face-up table card is played, the face-down card under it is turned up (pagat); (b) once the face-up cards are gone, turn a face-down card over and play it if you can (other sources) | (b), as SG-2 | `downCards` |
| SG-22 | *(new, from sources)* **Who starts:** sources: the player with the lowest card (normally a 3) leads onto an empty pile. The owner's text: the player after the dealer plays onto a card turned up from the stock | Owner's text; "lowest card starts" as a house rule | `firstPlay` |



### Verification against outside sources (researched 2026-12-20)

Sources: pagat.com (Vändtia, and Swedish and English classic Skitgubbe), the English Wikipedia article on Vändtia, which compares five Swedish rule sites, and Wikipedia on classic Skitgubbe and Shithead.

| OQ | What the sources say | Effect |
|---|---|---|
| SG-0/1 | Classic Skitgubbe is a two-phase game (cards won in tricks first, then shed). The described game, with 3 face-down + 3 face-up table cards and tens burning the pile, is **Vändtia** ("Spansk Skitgubbe"), a different, unrelated game | **resolved: one continuous game** |
| SG-2/21 | When stock and hand are empty, play from the face-up table cards; then turn over face-down cards (sources differ on exactly how, SG-21) | default kept |
| SG-3 | Swapping between hand and face-up table cards before play is allowed in all sources (some allow only hand ↔ face-up swaps; some let you stack equal cards on the table and redraw) | **default changed to yes** |
| SG-6 | A 2 may be played on anything, the pile stays, and the next player may play any card or set on it | **default changed** |
| SG-7/9 | A 10, or four equal cards in a row, removes the pile and the same player leads again | confirmed |
| SG-10/13 | If you can't play, sources differ: pick up straight away; draw one card from the stock first (the owner's "chansa"); or draw up to two. Once the stock is empty you must pick up | owner's version as default; others possible options |
| SG-11/12 | You pick up the pile if you can't **or won't** play; the next player then leads on an empty pile | **default changed (voluntary pick-up allowed)**; turn passes |
| SG-14 | Table cards only once the hand is empty | confirmed |
| SG-19/20 | Some sources make 7 special ("glass") and forbid going out on a 2 or 10 (or ace) | new options, off by default |
| SG-22 | Sources: the lowest card (normally a 3) starts the pile | new option |

**Engine needs this game adds** (checked in Phase 2 against the mini test game): a *blind* zone visibility; reveal-on-play; playing several cards in one action; the same player acting again within a turn; moving a whole zone (take/burn the pile); players finishing and leaving the turn order; ranking by finish order; a game that is one long round with no fixed round count.

---

## 9e. Vändåtta: rules analysis and open questions

The owner's text (2026-12-21), summarised in our own words. Compared with pagat.com's Vändåtta page (based on Swedish informants), a fan-wiki copy of it, and general Crazy Eights.

### Rules as given

- **R-VA-SETUP** 2+ players (best 3+). One 52-card deck. 7 cards each; the rest is the face-down **stock**; its top card is turned to start the **discard pile**, which sets the suit and rank to follow.
- **R-VA-PLAY** The player left of the dealer starts; play goes clockwise. Play a card of the same **suit** or the same **rank** as the top card (a same-rank card changes the suit).
- **R-VA-DRAW** If you can't play, draw from the stock, at most **3 cards**; stop as soon as you can play one. If you still can't after three, the turn passes.
- **R-VA-EIGHT** Eights are wild: play one on anything and name the suit to follow.
- **R-VA-ACE** When an ace is played, every other player draws one card, and the player of the ace then plays one more card **of the ace's suit**. So you may only play an ace if you also hold another card of that suit.
- **R-VA-BLOCK** Not allowed: 8 on 8, ace on 8, 8 on ace, ace on ace.
- **R-VA-LAPPEN** A player who has just got down to **one card** must say "lappen", or they may not go out on their next turn. You may not go out on an 8 or an ace, nor keep an ace plus another card of its suit to go out on both.
- **R-VA-SCORE** When someone goes out, the others score penalty points for their hand: **8 = 25, A = 15, 10 and court cards = 10, others = 5**.
- **R-VA-END** A player reaching **100** points is out of the game. The winner is the last player under 100.
- **Variants given:** *Varning*: with 3 cards left you must say "varning" too. *Jokers*: a red joker may be played on a red suit (hearts/diamonds) and reverses the direction of play, the red suit staying; the same for a black joker on black.

### Open questions

| OQ | Question | Proposed default | House-rule key |
|---|---|---|---|
| VA-1 | First turned card is an **8** or an **ace**? (pagat: an 8 goes back into the stock and the next card is turned; an ace stays and every player draws one) | As pagat | `firstCardSpecial` |
| VA-2 | May you **draw voluntarily** even if you could play? (pagat: "can't or won't") | Yes | `voluntaryDraw` |
| VA-3 | May you play **several cards of the same rank** at once? (pagat: yes, the first must match; the last sets the suit) | Yes | `multiPlay` |
| VA-4 | After an ace, if the player **can't** play a card of its suit (e.g. it was their last card of that suit by mistake): impossible by R-VA-ACE, so the ace may only be played together with a follow-up card. Confirm | The ace and its follow-up are one action | — |
| VA-5 | After an **8**, what may the next player play? (pagat: only an ordinary card of the named suit; no 8 or ace) | As R-VA-BLOCK: an ordinary card of the named suit | — |
| VA-6 | **Lappen in the app:** a "Lappen!" button that must be pressed (or ticked as part of the play that leaves you one card) before the next player acts. If not pressed: the owner's rule (may not go out next turn) or pagat's (draw 3 cards) | Owner's rule; pagat's as an option | `lappenPenalty` |
| VA-7 | Lappen with several **equal-rank** cards left (pagat variant: may go out on them without a call)? | Lappen needed only for exactly one card (owner's text) | — |
| VA-8 | Stock runs out: reshuffle the discard pile except its top? | Yes | — |
| VA-9 | Penalty values: owner (25/15/10/5) vs pagat (8 = 10, A = 5, others 1) | Owner's | `scoring` |
| VA-10 | Game length: elimination at **100** (owner) vs lowest total after an agreed number of deals (pagat) | Elimination at 100; "N deals" as an option | `gameEnd` |
| VA-11 | Exactly 100: out (≥ 100) or must exceed 100? | ≥ 100 is out ("comes up to 100") | — |
| VA-12 | Several players pass 100 in the same deal, leaving nobody under 100? | Lowest total among them wins | — |
| VA-13 | Jokers variant: how many jokers; may a joker be played on a joker; may you go out on a joker; joker penalty value; with 2 players reversing does nothing (treat as "play again"?) | 2 jokers (1 red, 1 black); not on a joker; can't go out on it; 25 points; 2 players: the same player plays again | `jokers` |
| VA-14 | *Varning* variant on/off | Off | `varning` |
| VA-15 | Players and deck: with more than 5 players, two decks (pagat)? Cards dealt with many players? | 2–5 with one deck; 6–8 with two decks | `decks` |
| VA-16 | Dealer rotation and who starts the next deal | Deal passes left; the player left of the dealer starts | — |

### What the sources say (researched 2026-12-21)

| OQ | Source | Effect |
|---|---|---|
| VA-1 | pagat: a turned-up 8 goes back into the pile; a turned-up ace stays and every player draws one | adopted as default |
| VA-2/3 | pagat: draw if you "can't or won't" play, up to three; several same-rank cards may be played if the first matches | adopted |
| VA-ACE | pagat: an ace must match the top card's suit; others draw one and you take another turn; pagat allows ace on ace (owner forbids it; pagat lists "no ace on ace" as a variant) | owner's rule kept |
| VA-6/7 | pagat: forgetting "lappen" costs **three penalty cards**; some only require it for one ordinary card | options |
| VA-9 | pagat scores 8 = 10, ace = 5, others 1, lowest after an agreed number of deals | option |
| VA-10/13 | pagat has no 100-point elimination and no jokers; those are the owner's rules | owner's kept |

---

## 9f. Hjärter: rules analysis and open questions

The owner's text (2026-12-21), summarised. **Owner's answers (2026-12-26):** all defaults, with the deal order of the owner's score sheet (10 → 1, four 1-card deals, 1 → 10) and the forehead 1-card deal for all four; the result is in `docs/rules/plump/`. Compared with pagat.com (Hearts), the Norwegian encyclopedia (Store norske leksikon: Hjerterfri / Spardame) and Wikipedia (Hearts, Black Lady).

### Rules as given

- **R-HJ-SETUP** 4 players, 52 cards, 13 each per deal. Ace high, no trumps.
- **R-HJ-POINTS** Each heart = 1 penalty point, queen of spades = 13 (26 per deal).
- **R-HJ-PASS** Before play, each player passes 3 cards of their choice: deal 1 to the **right**, deal 2 to the **left**, deal 3 **across**, deal 4 no passing; then repeat.
- **R-HJ-LEAD** The holder of the **2 of clubs** leads the first trick. The first trick may not contain a point card (heart or queen of spades). The winner of each trick leads the next.
- **R-HJ-FOLLOW** You must follow suit if you can; otherwise play anything (e.g. get rid of hearts).
- **R-HJ-MOON** Taking all the point cards ("månen"): 0 for the taker, 26 for each other player.
- **R-HJ-END** The game ends when someone reaches **100**; lowest total wins.
- **R-HJ-3/5** With 3 or 5 players, the players with an extra card play two cards in the first trick, both at once and under the normal rules (follow suit, no point cards). More than 5 players: two decks; when two equal cards are played, the first one wins.

### Open questions

| OQ | Question | Proposed default | House-rule key |
|---|---|---|---|
| HJ-1 | **Breaking hearts:** may hearts be led before a heart has been played (owner silent)? pagat and many players: not until broken, unless you only have hearts | Hearts must be broken first; off as an option | `heartsBroken` |
| HJ-2 | First trick: a player who has **only** point cards (can't follow clubs): may they play one? | Yes (otherwise they couldn't play) | — |
| HJ-3 | May the queen of spades be **led** any time? | Yes | — |
| HJ-4 | **Pass order:** owner: right, left, across, hold; pagat: left, right, across, hold | Owner's | `passOrder` |
| HJ-5 | Passed cards are chosen face down and received only after passing (simultaneous) | Yes (simultaneous, hidden) | — |
| HJ-6 | Moon scoring: owner: 0 / +26 to others; pagat option: −26 to the shooter instead | Owner's; −26 as an option | `moon` |
| HJ-7 | Game end: "reaches 100" = ≥ 100 at the end of a deal; ties for lowest? (pagat: some play extra deals) | ≥ 100; ties share the win | `tieBreak` |
| HJ-8 | **3 players:** the owner's rule (one player gets 18 cards and plays two in trick 1) vs the common rule (remove the 2 of diamonds, 17 each); passing with 3 (no "across")? | Owner's rule; passing left, right, hold | `threePlayer` |
| HJ-9 | **5 players:** owner's rule (two players with 11 cards play two in trick 1) vs removing the 2 of clubs and 2 of diamonds (then the 3 of clubs leads)? Passing with 5? | Owner's rule; passing left, right, hold | `fivePlayer` |
| HJ-10 | 6+ players with two decks: duplicate queens of spades (26 + 26 hearts = 52 points per deal)? Moon then needs everything? | Supported later (Phase 15); not in the first version | — |
| HJ-11 | Who deals? (Irrelevant to play: 2 of clubs leads.) | Deal passes left | — |

### What the sources say (researched 2026-12-21)

| OQ | Source | Effect |
|---|---|---|
| HJ-1 | pagat: hearts can't be led until a heart has been played, unless the leader has only hearts; SNL: "some variants" require it | default "must be broken", option |
| HJ-2/R-HJ-LEAD | pagat's standard rules don't forbid points in the first trick; banning them, with an exception for hands of only point cards, is a variant (the owner's) | owner's rule + exception |
| HJ-4 | pagat: left, right, across, hold; SNL (Hjerterfri): left, right, across | owner's (right first) kept, option |
| HJ-6 | pagat: −26 to the shooter or +26 to each opponent; SNL: 0 to the shooter, 26 to the others | owner's kept |
| HJ-7 | pagat: ends at ≥ 100 at the end of a hand, lowest wins; ties not addressed | default |
| HJ-8/9 | pagat: 3 players remove ♦2 (17 each); 5 players remove ♣2 and ♦2 (3 of clubs leads). SNL: 3 players remove ♣2 (♣3 leads); 5 players remove ♣2 and ♦2 | options |
| Other | Some Norwegian variants score the jack of diamonds as −10 | possible later option, not planned |

---

## 9g. Plump: rules analysis and open questions

The owner's text (2026-12-21), summarised. **Owner's answers (2026-12-26):** all defaults, with the deal order of the owner's score sheet (10 → 1, four 1-card deals, 1 → 10) and the forehead 1-card deal for all four; the result is in `docs/rules/plump/`. Compared with a Swedish pensioners' association's Plump rules (SPF Seniorerna) and the general "Oh Hell!" family.

### Rules as given

- **R-PL-SETUP** 2+ players, 52 cards, a score sheet ("protokoll").
- **R-PL-DEAL** Deal 1: **10 cards** each; each following deal **one card fewer**, down to 1.
- **R-PL-BID** After the deal, players in turn (clockwise) say how many tricks they will take, 0 to the number of cards. The total of the bids may **never equal** the number of tricks available: the last bidder may be blocked from one number.
- **R-PL-PLAY** Follow suit if you can, otherwise play anything. The highest card of the suit led wins the trick. No trumps.
- **R-PL-SCORE** A player who takes **exactly** their bid scores "a 1 in front of" the number of tricks (i.e. 10 + tricks); a miss is a **plump** (no score).
- **R-PL-ONE** The 1-card deal is played in one of three ways: (a) look at your card as normal; (b) hold your card to your forehead: you see everyone else's card but not your own; (c) nobody looks: everyone guesses 0 or 1.
- **R-PL-END** After the last deal, the highest total wins.

### Open questions

| OQ | Question | Proposed default | House-rule key |
|---|---|---|---|
| PL-1 | Deals: 10 down to 1 (owner) vs 10 down to 1 and back up to 10 (SPF) | Down only; "down and up" as an option | `sequence` |
| PL-2 | Many players: 10 cards each needs ≤ 5 players; with more, start at ⌊52 / players⌋? | Start at min(10, ⌊52 / players⌋) | — |
| PL-3 | **Bid order and dealer:** who bids first and last; does the deal rotate? (SPF: in turn with the dealer last, or everyone at once on "1-2-3") | Player left of the dealer bids first, the dealer last; the deal passes left | `bidding` (`inTurn` / `simultaneous`) |
| PL-4 | With **simultaneous** bids, who adjusts if the total equals the tricks? (SPF: the dealer changes their bid) | The dealer | — |
| PL-5 | **Who leads** the first trick? (SPF: the highest bidder; ties: the first of them after the dealer) | SPF rule; "left of the dealer" as an option | `firstLead` |
| PL-6 | Scoring a successful **zero** bid: 10 ("a 1 in front of 0", owner) vs 5 (SPF) | 10 | `zeroBidScore` |
| PL-7 | Trumps: none (owner, SPF). Some Oh Hell! variants turn up a trump card | None; turned-up trump as a later option | — |
| PL-8 | The 1-card deal variant (a, b or c), chosen in the lobby | (b) forehead, the fun one | `oneCardRound` |
| PL-9 | In the forehead deal, do players see others' cards **during bidding** only, or all along? (Your own card is revealed when played.) | All along | — |
| PL-10 | Ties for the highest total? | Shared win | — |
| PL-11 | The score sheet: show bids publicly during the deal (yes, they are spoken aloud) and a running table of plumps | Yes | — |

### What the sources say (researched 2026-12-21)

| OQ | Source (SPF Seniorerna's Plump rules) | Effect |
|---|---|---|
| PL-1 | Down from 10 to 1, then back up to 10 | option |
| PL-3/4 | Bids in turn with the dealer last, or all at once on a count of three; if the total equals the tricks, the dealer changes their bid | adopted (both modes) |
| PL-5 | The highest bidder leads any card; ties: the one nearest after the dealer | adopted |
| PL-6 | A met bid scores 10 + tricks; a met zero bid scores 5 | owner's 10 kept; 5 as option |
| PL-7 | Trumps not mentioned; only following suit | confirmed |
| PL-8 | Only the "1 in front" scoring variant is described; the forehead and blind deals are the owner's | owner's kept |

---

## 9h. Engine needs of the later games (summary)

Checked against the Phase 2 engine (ADR 0002). Most fits as built: tricks are a public `trick` zone in a `turns` step whose leader is set by the step; passing cards is a `simultaneous` step whose free-form action moves 3 cards into a private zone; bids are a `sequential` step (in turn) or a `lockstep` step (simultaneous); the 8's suit is a `chooseOne` prompt; "lappen" is a step action. **Four additions** are needed; they are generic and go into **Phase 2b**:

| Need | Game(s) | Engine addition |
|---|---|---|
| A card everybody but its owner can see (forehead deal) | Plump | Visibility **`others`** |
| Reversing the direction of play | Vändåtta (jokers) | **`direction`** in state; `reverseDirection()`; `turnOrder`, `nextActive`, `nearestAfter` follow it |
| Players knocked out of a multi-deal game, ranked from the bottom (first out = last place) | Vändåtta (100 points) | **`eliminatePlayer()`**: places counted from the bottom, removed from all later deals; distinct from `finishPlayer` (places from the top, within a deal) and reset of finishes between deals |
| Simultaneous hidden choices with free-form payloads (choose 3 cards to pass, secret bids) | Hjärter, Plump | **Free-form lockstep commits** validated by the step (`validateCommit`) instead of listed `commitOptions` |
| Deal count that depends on the number of players | Plump | Already possible (`rounds: null` + `isGameOver`) — no change |
| Trick helpers (follow suit, winner of a trick, first-played wins ties with two decks) | Hjärter, Plump | `@cards/cardlib` (Phase 3), not the engine |

---

## 9i. 31: rules analysis and open questions

Added at the owner's request (2026-12-26: "analyse and add the new card game 31"); the owner gave no rules text, so this starts from the common rules. **Owner's answers (2026-12-26):** their own rules text (take from the stock or the pile, then discard; 3 points each; a 31 shown at once costs everyone else a point; after a knock everyone else has one more turn; the lowest lose a point; the last one left takes the pot), three of a kind = 30, the knocker risks more (TT-2/3 as proposed), and every other default. The result is in `docs/rules/trettioett/`. Sources: pagat.com (*31 / Scat*, and *Schwimmen*, the German relative), a Nordic rules page (nordiccardgames), Wikipedia (*Thirty-one*). Rule IDs `R-TT-…` (Trettioett), open questions `TT-n`.

### Rules as commonly played (pagat's Scat, the Nordic page agrees on the core)

- **R-TT-SETUP** 2 or more players (3–6 best), one 52-card pack. Each player gets **3 cards**; the next card is turned face up to start the **discard pile**; the rest is the face-down **stock**.
- **R-TT-VALUE** Ace = 11, K/Q/J = 10, others their number. A hand is worth the **total of its cards in one suit** (the best suit); 31 is the most (ace + two 10-point cards of one suit).
- **R-TT-TURN** From the dealer's left: take the top card of the stock or the discard pile, then discard one card face up (not the card just taken from the discard pile).
- **R-TT-KNOCK** Instead of drawing, a player may **knock**: every other player gets **one more turn**, then all hands are shown. The lowest hand **loses a life**.
- **R-TT-31** A player who makes **31** shows it at once: the deal ends and **everyone else loses a life**. 31 in the dealt hand: everyone else loses a life (and a new deal).
- **R-TT-LIVES** Everyone starts with **3 lives**. With none left a player is still in ("on the county" / "on the brink"); the next loss knocks them out. The last player left wins.

### Open questions

| OQ | Question | Proposed default | House-rule key |
|---|---|---|---|
| TT-1 | **What a turn is:** draw from the stock or the discard pile (pagat's Scat, the Nordic page), or exchange with **three face-up cards on the table** (Schwimmen; no stock) | Draw from stock or discard | `style` |
| TT-2 | **Knocker strictly lowest:** loses 2 lives (pagat) or 1 (the Nordic page) | 2 | `knockerPenalty` |
| TT-3 | **Tie for lowest involving the knocker:** the knocker is safe and the others lose (pagat), or all tied lose (Nordic) | Knocker safe | `knockerTie` |
| TT-4 | **Three of a kind:** no special value (pagat, Nordic), worth 30, or 30½ (beats everything but 31) | 30½ | `threeOfAKind` |
| TT-5 | **Aces in any suit** (the Nordic page: two aces of different suits add up, A♠ A♣ 9♦ = 31) | No (one suit only) | `acesAnySuit` |
| TT-6 | Lives: 3 plus "on the brink" before being out | Yes | `lives` |
| TT-7 | May you knock on the very first turn? A minimum score to knock (17, 19, 21 in some houses)? | Yes; no minimum | `knockMinimum` |
| TT-8 | 31 after someone knocked: still everyone else loses (pagat), or the knocker loses 2 | Everyone else loses 1 | — |
| TT-9 | Stock runs out | Pagat: play goes on while players take the discard; when one won't, the hands are scored | — |
| TT-10 | Players and packs | 2–8, one pack | — |
| TT-11 | Who deals next | The deal passes left (the Nordic page: the loser deals) | — |

### What the sources say (researched 2026-12-26)

| OQ | Source | Effect |
|---|---|---|
| TT-1 | pagat Scat and the Nordic page: draw from stock or discard; pagat Schwimmen: exchange with three table cards | default draw, Schwimmen as an option |
| TT-2/3 | pagat: knocker lowest loses two, ties favour the knocker; variants: one life, or only the knocker loses; Nordic: ties all lose one | pagat's as default, options |
| TT-4 | pagat: not standard; variants value it 30 or 30½ | proposed 30½ (needs the owner) |
| TT-5 | Nordic page only | option, off |
| TT-6 | pagat: "on the county" then out; Nordic: "on the brink" then out | default |

---

## 9j. Byggkasino: rules analysis and open questions

Added at the owner's request (2026-12-26: "analyse the rules for Byggkasino (https://unoregler.net/byggkasino-regler/) carefully and add that as a new phase"). The owner's source is the unoregler.net page; it was compared with pagat.com (*Nordic Casino*: Swedish Kasino, Finnish Kasino, Mulle) and Wikipedia (*Byggkasino*, a stub that names Glimne's *Kortspelshandboken* as a source). Rule IDs `R-BK-…`, open questions `BK-n`. Byggkasino is a **fishing game**: you capture cards from the table, not tricks — new ground for this project. **Owner's answers (2026-12-26):** BK-1 yes, BK-2 11/12/13, BK-6 1 point for the last take, BK-8 2 points for most spades, BK-9 to 16; the rest as proposed. The result is in `docs/rules/byggkasino/`.

### Rules as the owner's source gives them

- **R-BK-SETUP** 2–4 players (best with two); four may play as two partnerships, partners opposite. One 52-card pack.
- **R-BK-DEAL** 4 cards to each player and 4 face up on the table; the rest is the stock. When everyone has played their four cards, 4 more each — but **no new table cards**. Play starts left of the dealer and goes clockwise. (By the arithmetic: 6 deals of hands with 2 players, 4 with 3, 3 with 4 — pagat gives the same numbers.)
- **R-BK-VALUE** 2–10 count their number. The **ace** is 1 when taking and **14** when building. **Kings, queens and jacks** have no number: they can only be taken by a card of the same rank (pairing), never by adding up or building. **Spader 2** ("lilla kasino") is 2, or **15** in building; **ruter 10** ("stora kasino") is 10, or **16** in building.
- **R-BK-TURN** Each turn you play **exactly one card** from your hand and either:
  - **take**: the table cards of the same rank, and/or groups of table cards that **add up** to your card's value, all in one move; your card and the taken cards go face down to your pile;
  - **build**: put your card on one or more table cards and **say the total**, holding another card of that value to take it later; anyone with a card of that value may take the build first;
  - **lay out** your card face up on the table (not allowed while a build of yours lies on the table: then you must take or build).
- **R-BK-BUILD** You may only build to a value you hold in hand, and you may not play away the last card that can take your own build. A build can be added to (a **double build**: a loose card or a pair that also makes the value, the value said again); the value then stays fixed and only a card of that value takes it. You may build on an opponent's build if you hold the right card.
- **R-BK-SWEEP** Clearing the whole table in one move is a **sweep** ("sopa"; *tabbe* elsewhere): 1 point each.
- **R-BK-LAST** When all cards are played, the player who **took last** gets the cards left on the table (no point for that on this page; pagat's Swedish Kasino gives 1, "sistan").
- **R-BK-SCORE** Per deal of the whole pack: most cards 1, most spades 1 (ties: nobody), each ace 1, ruter 10 2, spader 2 1, each sweep 1. Without sweeps a pack is worth 9 points.
- **R-BK-END** One pack, or packs until someone reaches a target, often **16** or **21**; the first past it wins.

### What is unclear or missing in the source (the open questions)

| OQ | Question | Proposed default | House-rule key |
|---|---|---|---|
| BK-1 | **High values:** may an ace, spader 2 or ruter 10 played **from the hand** count as 14/15/16 to take (a build of 14 taken by an ace, as in Finnish Kasino), or only when building? A table ace is always 1? | From the hand: either value (1 or 14, 2 or 15, 10 or 16); on the table: the low value. This is the only way a build of 14–16 can ever be taken | — |
| BK-2 | **Picture cards:** only pairing, as the page says (and never in a build), or the common Swedish values J 11, Q 12, K 13 (pagat) | The page: pairing only; 11/12/13 as an option | `courtValues` |
| BK-3 | **Must you take** when you can? The page doesn't say so | No: taking, building and laying out are free choices (except R-BK-BUILD) | — |
| BK-4 | **Raising a build:** may a build's value be changed (e.g. add a 2 to a 5-build and call it 7)? The page says the value stays fixed once set | No raising; double builds only | `raise` |
| BK-5 | **A build at the end of your cards:** "a build must be taken before your hand runs out" — your own last card of the round, or the end of the pack? | You must keep a card that takes it while your build lies there (R-BK-BUILD); since you then can't lay out, it is always taken at the latest with that card | — |
| BK-6 | **Last cards:** a point for the last take ("sistan", pagat) or none (the page) | None (the page); 1 as an option | `lastPoint` |
| BK-7 | **A sweep with the very last card of the pack** | Counts as a sweep (pagat: sistan + tabbe) | — |
| BK-8 | **Most spades:** 1 point (the page) or 2 (pagat) | 1 | `spadesPoints` |
| BK-9 | **Game length:** one pack, or to 16 / 21 | To 16 (pagat's common target); one pack and 21 as options | `target` |
| BK-10 | **Several reach the target in the same pack** | The highest total wins; a tie: most spades in that pack, then another pack | — |
| BK-11 | **Partnerships with 4 players** | Offered: partners opposite pool their piles and score together; individual play with 4 as an option | `partners` |
| BK-12 | **Who deals** each pack | The deal passes left | — |
| BK-13 | **Multiple builds** on the table by the same player at once | Allowed, each needing its own card in hand | — |
| BK-14 | **Building with a picture card** | Not allowed (they have no value), unless `courtValues` | — |

### What the sources say (researched 2026-12-26)

| OQ | Source | Effect |
|---|---|---|
| BK-1 | unoregler.net: ace 1 when taking, 14 when building; ♠2 15, ♦10 16 in building. pagat (Finnish Kasino): 14/15/16 **from the hand**, 1/2/10 on the table; an ace can't take a single ace | proposed default follows pagat's Finnish reading |
| BK-2 | unoregler.net: pictures only pair. pagat (Swedish Kasino): J 11, Q 12, K 13 | option |
| BK-3 | both: taking is optional | default |
| BK-6, BK-8 | pagat (Swedish Kasino): sistan 1, most spades 2, total 11 per pack; unoregler.net: neither, 9 per pack | options |
| BK-9, BK-10 | pagat: commonly 16; also 11, 21, 50; ties: highest, then most spades | default 16 |
| BK-11 | unoregler.net: two pairs possible; pagat: not covered for Swedish Kasino | default partnerships |

### Engine needs

None expected: table cards are a public zone; builds are table zones with data (value, owner) created and removed per deal (`createZone`/`removeZone`, `setZoneData`); captures are `turns` actions listing (card, the table groups it takes); piles per player (or per partnership) are hidden zones whose counts are public. The new parts are game-side: the capture/build move generator (subset sums of table cards — at most 4 + laid-out cards, so small) and a UI that lets a player tap a hand card and the table cards to take or build on.

---

## 10. Phases

> **Build order:** numbers in order, except that Phases 1 and 2 can run in parallel, Phase 3 needs only 2, and Phase 6 can start as soon as 2 is done (against the mini test game). The owner may reorder here, as in brew.

### Phase 0 — Bootstrap from brew: tooling, CI/CD, deploy skeleton
**Status:** ✅ Done 2026-12-20 (checks green; deployed, live at https://mattiassjobergconsidse.github.io/cards/) · **Depends on:** — · Repo exists (`mattiassjobergconsidse/cards`, see §4 note) · Title: Cards / Kort · GitHub repo, Pages (GitHub Actions) and TURN secrets set up by the owner 2026-12-20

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
- [x] 🧑 Owner: pushed from Windows; the **Deploy to GitHub Pages** workflow is green and the site shows the placeholder (2026-12-20)

**Acceptance:** `pnpm check` and `pnpm build` green locally (Windows) and in CI; the Pages URL shows the placeholder; a push to `main` redeploys.

---

### Phase 1 — Hollywood rules spec and owner review
**Status:** ✅ Done 2026-12-21 (owner accepted all proposed defaults) · **Depends on:** 0 (docs only; can start immediately) · **🧑 Needs:** the owner answers `OPEN_QUESTIONS.md`

- [x] `docs/rules/hollywood/RULES_SPEC.md` in our own words with rule IDs (`R-HW-…`): components, setup, turn structure, the 6 contracts as a data table, buying, melding, laying off, jokers, aces, going out, round 6, scoring table, stock exhaustion, dealer rotation, end and ranking; rulebook-style worked examples (at least: a legal/illegal joker set; a run with a high and a low ace; a buy contested by two players; a round-6 go-out; a scoring example)
- [x] `docs/rules/hollywood/OPEN_QUESTIONS.md` from §9c (decision table: question, decision, where it lives), ending with the **house-rule key table** (key, values, default, OQ id) that the spec-sync tests parse
- [x] Compare with public descriptions of Hollywood/contract rummy (done 2026-12-21, see PROGRESS: sources verification); differences became alternative values
- [x] 🧑 Owner answers every OQ (or accepts the defaults) — all defaults accepted 2026-12-21
- [x] Encode the data in `packages/games/src/hollywood/data/` (`contracts.ts`, `penalties.ts`, `houseRules.ts`). No `deck.ts` (cardlib's `standardDeck`) and no Zod schema (the engine's `resolveHouseRules` checks values against the house-rule metadata): see §12, 2026-12-21
- [x] Spec-sync tests (`hollywood/specSync.test.ts`): contract table and card counts 6-7-8-9-9-10, penalty table, house-rule table ↔ code (keys, values, defaults, OQ), decision table ↔ keys; deck size in the setup tests

**Acceptance:** every OQ answered; data encoded and spec-sync-tested; no copied rule text.

---

### Phase 2 — Generic card engine core
**Status:** ✅ Done 2026-12-20 (80 tests, coverage 97.6 % statements / 100 % functions; ADR 0002) · **Depends on:** 0 · *Read first:* brew `ARCHITECTURE.md` §4, `engine/src/*`

- [x] Port `rng.ts`, `seats.ts` with tests unchanged; add `distanceAfter(seating, from, to)` (turn-order distance) and dealer rotation
- [x] Types per §5.2: `CardRecord`, `Zone`, `Visibility`, `GameState`, `PlayerState`, `StepState` (+ reaction window), `Prompt`, `Action`, `ActionDescriptor`, `GameEvent`, `EngineError`, `PlayerView`
- [x] `GameModule` interface and `buildRegistry` (validation: duplicate game IDs, step orders, house-rule metadata, player ranges)
- [x] Kernel + contexts with the mutators of §5.4; each emits its event; no other code mutates state
- [x] Step pipeline ported from brew (`auto`, `simultaneous`, `sequential`, `lockstep`, `sync`, insert/replace/wrap patches), plus **turn loop** helpers (current turn, next turn, turn phases) and **reaction windows** (open for a player set, collect answers, close on all-answered or `closeReaction` system action, resolve by turn-order distance)
- [x] Prompts ported, new kinds: `chooseCards(cards, min, max)`, `chooseZone(zones)`, plus `chooseOne`, `chooseNumber`, `confirm`
- [x] `createGame`, `applyAction` (shape checks + `MALFORMED_ACTION`/`UNKNOWN_PLAYER`/`NOT_YOUR_TURN`/…), `legalActions`, `viewFor` (visibility-driven), `eventsFor`, `replay`; system-actor rules (`@host` only for system actions)
- [x] `arrange` (hand sorting) as a generic always-legal action on owner-visible zones
- [x] **miniCards** test game (made up, not a real game) exercising: deal, hidden stock, top-visible discard, public table zones, a reaction window with a timeout, a simultaneous step, a prompt raised and resolved, a round loop and game end
- [x] Skitgubbe needs covered generically (also in miniCards): a **blind** zone (owned, nobody sees its faces) whose card is revealed when played; playing several cards at once (`moveCards` takes any number; free-form step payloads); the same player acting again in one turn; moving a whole zone (pick up the pile, burn the pile); players **finishing** and leaving the turn order; a ranking by finish order
- [x] Property tests: JSON round-trip, replay determinism, RNG isolation, card conservation, visibility (no viewer ever sees a card it shouldn't — checked by walking every view)
- [x] ADR `0002-generic-card-engine.md` (zones + visibility + game modules, and what stayed from brew)

**Acceptance:** engine API documented in ARCHITECTURE.md; ≥ 90 % coverage; the mini game plays to the end in tests; no game rules in `packages/engine`.

---

### Phase 2b — Engine additions for the later games
**Status:** ✅ Done 2026-12-21 (93 tests in the repo; ADR 0002 amended) · **Depends on:** 2 · *Read first:* §9h

- [x] Visibility `others` (everyone but the owner sees the faces); views, `seenAt`, events and the privacy property test cover it
- [x] `direction` (clockwise / counter-clockwise) in state; `reverseDirection()` with an event; `turnOrder`, `nextActive`, `nearestAfter`, `endTurn` and step `involved` order follow it; dealing and the dealer still pass left
- [x] `eliminatePlayer()`: out of the game for good, place counted from the bottom; `resetFinished()` for games where finishing is per deal (called by the game, e.g. at round start); rankings combine both
- [x] Lockstep `validateCommit(ctx, player, payload)` for free-form hidden commits (descriptor without a `payloads` list), as for step actions
- [x] miniCards exercises all four (forehead cards, a 6 reverses play, the worst player of round 1 is knocked out, a hidden one-card swap); property tests still green; ADR 0002 amended

**Acceptance:** `pnpm check` green; no game names in `packages/engine`.

---

### Phase 3 — `cardlib`: decks, values, melds, contract solver
**Status:** ✅ Done 2026-12-21 (55 cardlib tests; 10,000-run brute-force comparisons clean) · **Depends on:** 2

- [x] Standard deck builder (n decks, k jokers, alternating red/black jokers), card naming (`"7♥"`, `"Joker 2"`), parsing of codes for tests (`"10S"`, `"JK1"`), sort helpers (by suit then rank; by rank; ace high/low; suit order)
- [x] Value tables: generic API (`valueTable`, `cardValue`, `handValue`); each game keeps its table as data (Hollywood's in Phase 4)
- [x] `isSet`, `isRun`, `setLayout`, `runLayouts` (every joker meaning / ace position), `extendMeld` (laying off), `isValidLayout` (check a layout a player sent), with every rule option from HW-15…HW-21 and HW-18 (`MeldRules`)
- [x] Contract model: parts (`set`/`run` with a minimum size), `runsDistinctSuits`, `useAllCards`
- [x] Trick helpers: `legalFollow`, `ledSuit`, `trickWinner` (trumps; first played wins between equal cards); shedding helpers: `matches`, `playable` (wild ranks, named suit)
- [x] Solver: `findContract(hand, contract, rules)`; `missingCards(hand, contract, rules, max)` (how many cards short, with placeholders, and the useless cards) in place of `bestPartial`
- [x] Property tests against brute-force references on small hands (run layouts, extension, contracts, missing cards); Hollywood examples for each round
- [x] Performance budget (in `perf.test.ts`): `findContract` median 0.09 ms, max 25 ms for 10–18-card hands; `missingCards` rounds 1–5 median 0.8 ms. With `useAllCards` (round 6) `missingCards` can take up to ~1 s for 18 cards: noted for Phase 5 (bots use `findContract` there)

**Acceptance:** 100 % function coverage; fast-check finds no disagreement with the reference in 10,000 runs.

---

### Phase 4 — Hollywood game module
**Status:** ✅ Done 2026-12-21 · **Depends on:** 1, 3

- [x] Setup per R-HW-SETUP: decks, jokers (HW-1), shuffle, deal 10 each from the dealer's left, turn the first discard (HW-2), dealer/start (HW-24)
- [x] Turn: draw (stock or discard) → buy reaction when the stock is chosen (R-HW-BUY, HW-10…HW-14) → meld / lay off → discard; go out (HW-4)
- [x] Contract melding per round (HW-6…HW-9); lay off on any meld after own contract (HW-8, HW-9); jokers (HW-15…HW-21)
- [x] Round 6 rules (R-HW-R6, HW-5)
- [x] Stock exhaustion (HW-23; the round also ends when the stock can't give a card even after reshuffling, so one card can't circulate forever)
- [x] Round end scoring (R-HW-OUT), per-round log, dealer rotation; game end and ranking (R-HW-END, HW-27, HW-28)
- [x] `view` hook: round, contract, phase, who has melded, buys this round, last discarder, who went out (who answered a buy shows in the engine's reaction view)
- [x] Every house-rule key implemented with ≥ 1 test for default and alternative (a test checks the list against `HOUSE_RULES`)
- [x] Scripted rule tests named after rule IDs, incl. the RULES_SPEC examples; full 6-round games for 4, 5 and 6 players with replay check; move-by-move invariants
- [x] Found on the way: round 6's whole-hand solver took up to 12 s on big hands; two prunings in cardlib bring the worst case to ~21 ms (perf test added)

**Acceptance:** a full Hollywood game plays end-to-end through the engine API in tests; every rule ID and content ID is named in a test.

---

### Phase 5 — Bots, simulation, hardening
**Status:** ✅ Done 2026-12-23 (10,000 games with random house rules: 0 violations; `applyAction` median 0.13 ms; game median 0.52 s) · **Depends on:** 4 · *Port:* brew `packages/bots/**`

- [x] Port the bot contract, `RandomBot`, simulation runner, invariant checker, fuzzing, report, CLI (`pnpm sim`, with `--workers`), perf budget (`pnpm perf`); made game-generic (bots get the player's view, not the state)
- [x] `HollywoodBot` (easy/normal): draw/take by solver gain, buy when the card fills a gap in the best partial contract (hand-size limit as the risk weight), meld as soon as possible, lay off greedily (most expensive first), discard the least useful high-value card; answers every prompt (random fallback). Not done: extra melds with `newMeldsAfterContract`
- [x] Invariants of §5.7 after every action (hand sizes per action, card and zone accounting, melds, lay-offs, scores, reactions and prompts, JSON, hidden information); replay check at the end
- [x] 10,000 simulated games (4–6 players, random house rules) locally, 100 in CI (`ci.yml` and `deploy.yml`, a new seed per run), zero violations; report: game length, buys per round, rounds where the stock ran out, average penalty
- [x] Golden replays: 12 complete games (`packages/bots/golden/`), checked by `pnpm check`
- [x] Found on the way and fixed: rounds that could never end (HW-30), buys without a penalty card (HW-31), slow round-6 hints (cardlib `leaveExactly`, a hint cache), slow `viewFor`

**Acceptance:** zero invariant violations; `applyAction` < 1 ms median; a full game < ~~100 ms~~ 1 s (PLAN §12, 2026-12-23).

---

### Phase 6 — Protocol and network runtimes (port)
**Status:** ✅ Done 2026-12-24 · **Depends on:** 2 (start against miniCards; Hollywood once 4 is done) · *Port:* brew `packages/protocol`, `packages/net`

- [x] Port protocol: messages, room codes/join code, lobby types; make `LobbySettings` game-generic (§6.2): `{ game, houseRules, dealer, claimSeconds }`, checked against the injected registry (`settingsProblem`; the game's house-rule metadata takes the place of a module Zod schema); `PROTOCOL_VERSION` 1. No player colours; no `lockstep` message (lockstep steps use `commit` intents); clients may also send `react` and `arrange`
- [x] Port transports (loopback, BroadcastChannel, Trystero + strategies, combine), timers, store (IndexedDB db `cards`), migration (backup kind `cards-backup`); brew's 13 transport tests pass unchanged
- [x] Port `HostRuntime`/`ClientRuntime`; inject the game registry; seat range from the module; **reaction timer** emitting `closeReaction` system actions (logged, so replays match; restarts with full time after a restore or takeover); `deadline` (ms left) in `state` messages, held by the client on its own clock; computer players get their **view** and answer reactions after 300 ms; a bot that fails falls back to a safe listed move
- [x] Port integration tests; add: a full Hollywood bot game over loopback with 6 devices incl. contested buys and window timeouts, disconnect/rejoin mid-window, host restart mid-window, host migration mid-game (mid-window, with host bots); spectator never receives a hand (raw-message capture as in brew)

**Acceptance:** an integration test plays a full Hollywood game through the runtimes with disconnects and a host takeover injected.

---

### Phase 7 — App shell, game picker and lobby (port)
**Status:** ✅ Done 2026-12-24 · **Depends on:** 6 · *Port:* brew `apps/web/src/{session,lobby,pages,components,i18n,settings,pwa}`

- [x] Port session, identity, router, i18n (sv/en, key-parity tests), settings, wake lock, beforeunload warning, diagnostics, QR/invite panel, TV invite, PWA service worker and update notice
- [x] Home: *Create game* (→ **game picker**: Hollywood now, more later, with player range and a one-line description) / *Join with code* / history / rules
- [x] Lobby: player list with seat order (drag), start player/dealer (random or chosen), Hollywood options (jokers, claim seconds), **house-rules panel** generated from the module's house-rule metadata (with *Reset to standard*), add computer players (host), *Start* enabled for 4–6 ready players
- [x] All new strings in sv + en

**Acceptance:** on the deployed site, 4 devices (or tabs with `net=tabs`) can create and join a Hollywood lobby and start a game (the table may still be a placeholder).
*Checked 2026-12-24 with four `net=tabs` tabs in Playwright (phone, iPhone and desktop profiles); the four-phone check on the deployed site is the owner's.*

---

### Phase 8 — Design system and card art
**Status:** ✅ Done 2026-12-24 · **Depends on:** 0 · **🧑 Needs:** the owner approves `docs/design/style-board.html`

- [x] `docs/design/STYLE_GUIDE.md`: tone, palette tokens, fonts, card anatomy and sizes, layout per screen size, motion, sound
- [x] Style board (rendered HTML) with 2–3 proposals: felt colour, card face style, card back, joker
- [x] 🧑 Owner approves a direction (2026-12-24: S default, A/B/C selectable looks; letters by language; four-colour off by default)
- [x] Art-pack architecture ported (`ArtPack`, `useArt`, defs, gallery); `<Card face size selected dimmed faceDown>` generated from data: all 52 faces + joker + back, pips/indices legible at 44 px width, optional four-colour suits, ARIA label ("hjärter sju")
- [x] Components: `<Hand>` (overlapping fan, select, drag to reorder), `<Pile>` (stock/discard with count), `<Meld>` (set/run layout with joker meaning shown), `<ContractBadge>`, `<OpponentSeat>`, `<ScoreSheet>`
- [x] Tokens + felt/wood surfaces (CSS + SVG noise, no images); synthesised sounds: deal, draw, snap, shuffle, buy, go out
- [x] Gallery `#/gallery` with every component and state, greyscale and colour-blind simulations (port brew `colorBlind.ts`), contrast tests

**Acceptance:** approved board; gallery renders everything; suits distinguishable without colour (four-colour mode and shapes); WCAG AA text contrast.
*Checked 2026-12-24: the gallery draws all 54 faces and backs in all four looks (e2e on phone, iPhone and desktop); four distinct suit silhouettes and four-colour inks apart under three simulated deficiencies (tests); WCAG AA for every text pair and card ink in every look (tests).*

---

### Phase 9 — Game UI: Hollywood turn play
**Status:** ✅ Done 2026-12-24 · **Depends on:** 4, 7, 8

- [x] Table layout per STYLE_GUIDE (phone portrait first, then tablet/desktop): opponents, piles, table melds, own hand, contract badge, status line ("Annas tur", "Du är på tur")
- [x] Draw from stock / take discard, driven by legal actions
- [x] Claim window: *Köp* / *Passa* bar with countdown for others; "x has answered"; result announcement; the buyer's two cards animate in
- [x] Meld builder: select cards, solver suggestions, contract checklist, confirm; joker meaning chooser when ambiguous
- [x] Lay off: tap/drag a card onto a meld; legal targets highlighted, others dimmed
- [x] Discard; going out (incl. round 6 whole-hand meld)
- [x] Hand sorting buttons (suit / rank) + drag reorder (`arrange`)
- [x] Event-driven animations (deal, draw, buy, meld, lay off, discard); waiting state for other players' turns
- [x] Prompt sheet for any remaining prompt kinds

**Acceptance:** a full round is playable by 4–6 players on phones from 360×640 to tablet without layout breakage; every button comes from legal actions.
*Checked 2026-12-24: Playwright plays a whole round with four tabs through the UI only (draws, buy answers, contracts laid down with the builder's suggestion, lay-offs, discards) until round 2 begins; the table fits 360×640 and 820×1180 with no sideways overflow; a buy goes through; every button is derived from the player's legal actions (`game/hollywood/model.ts`, unit-tested against real games). Lay-off is by tap (card, then meld), not drag: see §12.*

---

### Phase 10 — Game UI: round end, scoreboard, end screen
**Status:** ✅ Done 2026-12-24 · **Depends on:** 9

- [x] Round end: who went out, every player's remaining hand revealed with penalty per card and total; next contract preview; *Next round* (host or auto after N s)
- [x] Score sheet (rounds × players, totals), available from the menu at any time
- [x] End screen: ranking (lowest wins), tie-break explanation, *Play again* (same lobby)
- [x] Game history in IndexedDB (port brew `history/`): games, wins, average penalty, best game

**Acceptance:** a complete 6-round game is playable by 4–6 real players over the network.
*Checked 2026-12-24: Playwright plays a whole six-round game with four tabs over BroadcastChannel through the UI only, then the end screen, Spela igen back to the lobby and the game in the history (`e2e/fullgame.spec.ts`, `@long`). Real phones over the internet: the owner's check. The round summary closes by itself after 20 s or on a tap while the next round has already begun (no host step): see §12.*

---

### Phase 10b — TV mode
**Status:** ✅ Done 2026-12-25 · **Depends on:** 10 · *Port:* brew Phase 11b

- [x] `#/table` join by its own QR; takes no seat; spectator views only
- [x] Landscape: all table melds large, opponents with card counts and "has melded", piles, contract, score sheet, round-end reveal animation
- [x] Protocol test: a TV never receives a hand, a stock card or a buyer's penalty card

**Acceptance:** a TV follows a real game live and the protocol test passes.
*Checked 2026-12-25: Playwright opens the host's TV link in its own tab; the TV shows the join QR code, takes no seat (the host sees "En TV visar spelet", still 1 of 6 players), then follows the game: contract, seats, piles, the buy question (read only) and the next player's turn, with no hand and no button to play (`e2e/tv.spec.ts`). `integration.test.ts` checks every raw message to the TV in a six-player game: no hand or stock card is shown or named, and every buy's penalty card reaches the TV as a count only; giving the TV a player's events makes it fail. On a real TV over the internet: the owner's check.*

---

### Phase 11 — Polish: sound, haptics, accessibility, i18n, rules screen
**Status:** ✅ Done 2026-12-25 (owner signed off after playing) · **Depends on:** 10

- [x] All strings sv + en; sound and vibration toggles; reduced-motion class (as brew)
- [x] Accessibility: focus order, screen-reader names for cards and melds, keyboard play on desktop (select with arrows/space), axe scans
- [x] Rules quick reference from our RULES_SPEC wording; the contract table always one tap away
- [x] Performance: Lighthouse mobile ≥ 90; smooth hand fan with 18+ cards on a mid-range Android

**Acceptance:** the owner signs off after a real play session.
*Checked 2026-12-25: axe-core (WCAG 2 A/AA) finds nothing on any screen (start, rules, gallery, history, host form, lobby, join form, game table, menu, round summary, end screen, TV lobby and game) on phone, iPhone and desktop. One exception, scoped: the "label in name" check is skipped for card controls, whose drawn rank letters are a picture (§12). Keyboard: the hand is one tab stop, arrows/Home/End move, Space/Enter chooses, Alt+arrows reorder; the menu takes the focus, Escape closes it and focus returns. Lighthouse mobile (simulated slow 4G and CPU): start 94, host 92, rules 96 (accessibility 100 on all); the gallery, a design-check page that draws ~130 cards at once, 89. An 18-card hand dragged with the CPU slowed 4× averages 40–50 fps (`e2e/perf.spec.ts`; this container has no GPU, so a phone should do better). On a real mid-range Android: the owner's play session.*

---

### Phase 11b — Visual polish: lifelike cards and table
**Status:** ✅ Done 2026-12-25 (owner approved the board) · **Depends on:** 8, 9, 10 (polish what exists) · **🧑 Needs:** the owner approves a before/after board · *Owner request 2026-12-24*

Make the cards and the whole UI more lifelike and pleasant to look at, behind the same art-pack and component APIs (no game or layout code changes), as brew's illustrated looks did.

- [x] Cards: paper texture and print grain on the face, a soft bevel and edge highlight, real-feeling shadows that follow the card's height (lying, lifted, held); richer court figures and joker in the S look (shading, costume detail, gilt), still our own drawings
- [x] Backs: finer engraving-like patterns and a subtle sheen
- [x] Table: felt with a real weave (SVG noise), a lamp-light pool and vignette, a wooden rail with grain and a polished edge; the same for each look's table
- [x] Motion: dealing, drawing, discarding and melding animate along natural arcs with a little rotation; selected cards lift; all respect *less motion*
- [x] Panels, buttons and badges in the same material language (wood, brass, felt, paper)
- [x] Performance: a 13-card hand fan and a full table stay smooth on a mid-range phone (no full-page repaints, filters cached or pre-rendered); budget measured in the e2e run
- [x] Before/after board (`docs/design/style-board-polish.html`) for the owner; gallery updated; contrast and colour-blind checks still pass

**Acceptance:** owner approves the board; indices and pips stay legible at 44 px; WCAG AA text contrast; no frame drops in the hand fan on the test phone profile.
*Checked 2026-12-25: the owner approved `docs/design/style-board-polish.html` (screenshots of the app before and after, every look). Indices and pips unchanged (the material lies over them, light); contrast and colour-blind tests pass; axe scans pass on every screen. `e2e/perf.spec.ts` now drags the 18-card hand next to the full table panel with the CPU slowed 4×: 25–34 ms per frame, the same as before the polish when the two builds are measured alternately (the machine's own speed drifts between runs). What it took: no per-shape transforms in repeated art (each engraving is one path), each look's back drawn once into the page and reused (`<use>`), box-shadows with the card's corners instead of drop-shadow filters, the felt as the page's own background.*

---

### Phase 12 — PWA and device robustness
**Status:** 🧑 Built 2026-12-25; waiting for the owner's device test · **Depends on:** 7 (finish after 10)

- [x] Verify the ported service worker, install prompt, update flow (never mid-game) with the new app's own name and icons
- [x] Verify host survival paths (screen off/on, app switch, reload, Wi-Fi drop) during a claim window and during a meld
- [x] TURN configured; diagnostics show relayed vs direct
- [x] `docs/testing/DEVICE_TEST.md` adapted (4–6 phones; one on cellular; host backgrounding; host migration)
- [x] Stand-ins (owner decision 2026-12-25, §12): a computer plays the seat of a person away for 2 minutes, when the host chooses, until they're back; the host notices silent devices

**Acceptance:** 🧑 the owner runs DEVICE_TEST on real phones and records the results in PROGRESS.md.
*Checked 2026-12-25 in the browser tests: the manifest says Kort with its own icons and the app starts offline (`pwa.spec`); updates are offered only outside a room (`mayOfferUpdate`, unit-tested). `resilience.spec`: a device on another version is turned away; a player's tab and the host's tab reload during a buy question and play goes on in the same seats; the host's page frozen during a buy question (as Android does) settles it on return; the host reloads while a player has the meld builder open, the meld still lands and survives another reload; the host's tab closes for good and the successor's phone takes over mid-game, says so on the game screen, and the others reconnect; a player's tab leaves without a word, the host notices the silence, lets the computer play her seat through her turn, and hands it back when she returns. Unit tests cover the 2-minute limit, host-only, stopping, a silent-but-connected device, a restored host and a handover. A real Wi-Fi drop, TURN routes and screen-off on a real phone: the owner's device test. TURN servers come from the GitHub secrets at build time (`deploy.yml`); the route (direct or relayed) is in **Anslutning**, now also in the game menu.*

---

### Phase 13 — End-to-end test suite
**Status:** ✅ Done 2026-12-25 (the first CI run after the push confirms the time) · **Depends on:** 10 · *Port:* brew `apps/web/e2e/**`

- [x] Port helpers (rooms, join, `net=tabs`, UI bot) and adapt the UI bot to play Hollywood from visible buttons (draw, buy sometimes, meld when suggested, lay off, discard)
- [x] Suites: smoke, lobby + game picker, computer players, a whole 4-player game (`@long`), claim window contested by two tabs, round-6 go-out, TV, accessibility, resilience (version mismatch, player reload, host reload, host takeover)
- [x] Pixel- and iPhone-class projects + desktop; `e2e.yml` enabled in CI with traces on failure

**Acceptance:** green in CI in < 10 min.
*Checked 2026-12-25: the suite without `@long` takes 5.9 min locally with CI's settings (two workers, one retry), all three profiles; `e2e.yml` runs it on every push to main and every pull request, and the `@long` tests (a whole round, the six-round game, the host reloading mid-meld, the takeover) nightly and by hand. New: `buy.spec` (Di and Cyrillia both buy; the seat order decides), `round6.spec` (the whole hand goes down and the game ends), `bots.spec` (three computer players play their turns). Round 6 and the contested buy start from a saved game built by the engine's bots and restored by the host page (`e2e/scenario.ts`), so they take seconds instead of a whole game. The UI bot buys on every fourth question.*

---

### Phase 14 — Second game: Skitgubbe / Vändtia (proves the engine is general)
**Status:** ✅ 2026-12-25 (🧑 the owner confirms SG-23, found by simulation) · **Depends on:** 5, 10 · Game chosen by the owner 2026-12-20 (rules in §9d); all defaults accepted 2026-12-25 (the turn passes after a 2; named "Skitgubbe", "also called Vändtia" on the rules screen)

- [x] `docs/rules/skitgubbe/RULES_SPEC.md` + `OPEN_QUESTIONS.md` from §9d (Phase 1 method); 🧑 owner answers (all defaults, 2026-12-25); data and house rules encoded with spec-sync tests
- [x] Ranking for games where players finish one by one (finish order; the last player is the loser), alongside Hollywood's points: `finishPlayer` and `ranking` from Phase 2 were enough
- [x] List every engine change it needs: **none**; `packages/engine` is unchanged and Hollywood's golden replays match
- [x] Game module, bots (easy/normal), table UI (phones and TV), quick reference, simulation run (10,000 games, 0 violations), 12 golden replays, browser tests (a whole game over the network)
- [x] ADR: final game-module API (ADR 0003)

**Acceptance:** both games play over the network from the same app; Hollywood's golden replays are unchanged.

---

### Phase 14b — Vändåtta
**Status:** ✅ 2026-12-26 (🧑 the owner may review VA-17…VA-20, settled while writing the spec) · **Depends on:** 2b, 3, 10 · All defaults accepted 2026-12-26; *lappen* is a button with the owner's penalty; with two players a joker gives another turn

- [x] `docs/rules/vandatta/RULES_SPEC.md` + `OPEN_QUESTIONS.md` from §9e; data and house rules with spec-sync tests
- [x] Game module: deal, matching plays, draw up to 3, eights (the suit is part of the play), aces (others draw, follow-up card in the same action), blocked combinations, lappen (+ varning option), scoring, elimination at 100, jokers variant (reverse direction). **No engine change.**
- [x] Bots (easy/normal), simulation (2,400 games with random house rules and 300 fuzzed, 0 violations), 12 golden replays; table UI (hand, discard pile, the suit to follow, Lappen button, draw counter, scores and eliminations, deal summaries), TV, quick reference, browser tests

**Acceptance:** a full game to the last player under 100, 2–5 players (6–8 with two decks), over the network.

---

### Phase 14c — Hjärter
**Status:** ✅ 2026-12-26 (🧑 the owner may review HJ-12 and HJ-13, settled while writing the spec) · **Depends on:** 2b, 3, 10 · All defaults accepted 2026-12-26, including the owner's rule for 3 and 5 players

- [x] `docs/rules/hjarter/RULES_SPEC.md` + `OPEN_QUESTIONS.md` from §9f; data and house rules with spec-sync tests
- [x] Game module: deal, passing cycle (hidden simultaneous), 2 of clubs leads, first-trick restriction, following suit, breaking hearts (option), trick taking, scoring and the moon, end at 100; 3 and 5 players per the chosen rule (extra cards played two at once in the first trick; pagat's removed 2s as options). **No engine change.**
- [x] Bots (pass high cards and the queen; avoid points; spot moon attempts), simulation (10,000 games with random house rules and 500 fuzzed, 0 violations), 12 golden replays; table UI (passing panel, trick in the middle with the last trick shown, taken points per player, deal summary with the score sheet), TV, quick reference, browser tests

**Acceptance:** a full game to 100 with 4 players (and 3/5 per the house rule) over the network.

---

### Phase 14d — Plump
**Status:** ✅ 2026-12-26 · **Depends on:** 2b, 3, 10 · All defaults accepted 2026-12-26, with the deal order of the owner's score sheet (10 → 1, four 1-card deals, 1 → 10) and the forehead 1-card deal

- [x] `docs/rules/plump/RULES_SPEC.md` + `OPEN_QUESTIONS.md` from §9g; data and house rules (`sequence`, `bidding`, `firstLead`, `zeroBidScore`, `oneCardRound`) with spec-sync tests
- [x] Game module: deal sequence by player count (the score sheet's 22 deals with 10 cards), bidding in turn or simultaneous with the "never even" rule (the dealer changes after simultaneous bids that add up), the highest bidder leads, tricks without trumps, scoring (10 + tricks, zero bid per house rule), plumps, the 1-card deal variants (forehead uses `others` visibility, blind uses `blind`). **No engine change.**
- [x] Bots (bid by aces, guarded kings and long suits; play to hit the bid exactly; in the forehead deal bid 1 when the cards they see are low), simulation (10,000 games, 3,000 with random house rules, and 300 fuzzed: 0 violations), 12 golden replays; table UI (bid panel showing the forbidden number, trick area, the forehead cards above the seats, the deal summary and the score sheet with the cards per deal and plumps), TV, quick reference, browser tests

**Acceptance:** a full game (all deals) for 2–6 players over the network, including a forehead deal. ✅ (whole 3-player game in the browser tests; 2–8 players simulated)

---

### Phase 14e — 31 (Trettioett)
**Status:** ✅ 2026-12-26 (🧑 the owner may review TT-13 and TT-14, settled while writing the spec) · **Depends on:** 2b, 3, 10 · Answered 2026-12-26: the owner's rules text, three of a kind = 30, the knocker risks more, every other default

- [x] `docs/rules/trettioett/RULES_SPEC.md` + `OPEN_QUESTIONS.md` from §9i; data and house rules (`knockerPenalty`, `knockerTie`, `threeOfAKind`, `brink`, `knockMinimum`, `lives`) with spec-sync tests
- [x] Game module: deal, draw from the stock or the pile and discard (not the card just taken), knocking and the last round of turns, the last round when the stock runs out, 31 at once (also dealt), points and "on the brink", elimination, a replay when everyone would go out, the last player wins the pot. Schwimmen's table exchange (TT-1) is not offered. **No engine change.**
- [x] Bots (take the pile's card when it helps, throw the card that leaves the best three, knock earlier as the stock runs down), simulation (10,000 games, 3,000 of them with random house rules, and 300 fuzzed: 0 violations), 12 golden replays; table UI (hand with its value, stock and pile, *Knacka*, points and notes per player, the deal's end with every hand), TV, quick reference, browser tests

**Acceptance:** a full game to the last player over the network, 2–8 players.

---

### Phase 14f — Byggkasino
**Status:** ✅ 2026-12-26 · **Depends on:** 2b, 3, 10 · Answered 2026-12-26: high values from the hand, picture cards 11/12/13, 1 point for the last take, 2 for most spades, play to 16; other defaults

- [x] `docs/rules/byggkasino/RULES_SPEC.md` + `OPEN_QUESTIONS.md` from §9j; data and house rules (`courtValues`, `lastPoint`, `spadesPoints`, `target`, `partners`) with spec-sync tests
- [x] Game module: deal (4 + 4 on the table, then 4 each until the stock is out), take by pairing and adding up (several disjoint groups in one move, high values from the hand), builds as their own table zones (own value in hand, double builds, building on others' builds, no laying out or throwing away the last card for your own build), laying out, sweeps, the last cards and *sistan*, scoring per pack, game to the target with the spades tie-break, partnerships. **No engine change.**
- [x] Bots (take the most valuable cards and sweeps, build when holding the card, lay out the cheapest card), simulation (10,000 games, 3,000 with random house rules, and 300 fuzzed: 0 violations), 12 golden replays; table UI (loose cards and builds with value and owners as buttons; choose a hand card and table cards, then *Ta*, *Bygg n* or *Lägg ut*; taken counts and sweeps per seat; the pack's score table and score sheet), TV, quick reference, browser tests

**Acceptance:** a full game to the target over the network, 2–4 players (4 in partnerships). ✅ (whole 2-player game and a 4-player partnership pack in the browser tests; 2–4 players simulated)

---

### Phase 15 — Optional extras (owner picks)
**Status:** ✅ 2026-12-26 · **Depends on:** 10 · The owner picked 1, 2 and 3 (illustrated looks, hints, statistics), in the order statistics, hints, illustrated; the relay and the shared package are skipped

- [x] Per-device statistics per game: the history page picks all games or one; current and longest win streak; best and average totals only per game (lowest in Hollywood, Vändåtta and Hjärter; none for Skitgubbe)
- [x] Hints toggle for beginners (a setting, off by default, also in the game menu): what the normal computer player would do now, in words, from the player's own view; all seven games
- [x] Illustrated art look *Svensk klassisk, illustrerad* (as brew Phase 19), the default look since 2026-12-26 (owner): the owner approved `docs/design/style-board-illustrated.html` (2026-12-26); the whole deck (with the jester joker), a fifth look in the picker and the gallery, larger court indices for a fanned hand, contrast checks
- ~~Hosted relay `Transport` as a P2P alternative~~ (skipped by the owner, 2026-12-26)
- ~~Shared package with brew for net/protocol/shell code~~ (skipped by the owner, 2026-12-26)
---

## 11. Human-input checklist (owner)

| When | What | Status |
|---|---|---|
| Phase 0 | Create the GitHub repo (✅ 2026-12-20, `mattiassjobergconsidse/cards`, nested repo removed); set Pages source to GitHub Actions; title: **Cards** (en) / **Kort** (sv); Pages source = GitHub Actions ✅ 2026-12-20 | ✅ |
| Phase 0 | Add TURN secrets to the new repo (brew's Metered credentials can be reused) | ✅ 2026-12-20 (owner) |
| Phase 1 | Answer `docs/rules/hollywood/OPEN_QUESTIONS.md` (or accept defaults) | ✅ 2026-12-21 (all defaults accepted) |
| Phase 5 | Confirm two Hollywood rules found by simulation: HW-30 (the stock is rebuilt at most 3 times per round, then the round ends) and HW-31 (no buy when there's no penalty card left), in `docs/rules/hollywood/OPEN_QUESTIONS.md` | ✅ 2026-12-24 (owner confirmed both) |
| Phase 8 | Approve the style board (felt, card faces, back, joker) | ✅ 2026-12-24: **S · Svensk klassisk** is the default look; A, B, C selectable; index letters follow the language; four-colour suits a setting, off by default |
| Phase 11b | Approve the polished look (before/after board) | ✅ 2026-12-25 (owner: "looks ok") |
| Phase 11 | Sign off after a real play session | ✅ 2026-12-25 (owner: "11 is ok") |
| Phase 12 | Run the real-device test script with 4–6 phones (`docs/testing/DEVICE_TEST.md`, ready 2026-12-25) | ⬜ |
| Phase 13 | Copy `.github/workflows/e2e.yml` into the repository by hand (the workflows folder is protected) | ✅ 2026-12-26 |
| Phase 14 | Choose the second game and provide its rules (✅ 2026-12-20: Skitgubbe); answer its open questions in §9d | ✅ 2026-12-25 (all defaults accepted) |
| Phase 14b | Answer Vändåtta's open questions (§9e) | ✅ 2026-12-26 (all defaults; lappen button with your rule; 2 players: a joker gives another turn) |
| Phase 14b | Optional: review VA-17…VA-20, settled while writing the spec (forgotten call lasts one turn; a deal nobody can finish ends and everyone scores; every deal starts clockwise; no joker after an 8) in `docs/rules/vandatta/OPEN_QUESTIONS.md` | ⬜ |
| Phase 14c | Answer Hjärter's open questions (§9f) | ✅ 2026-12-26 (all defaults; your rule for 3 and 5 players) |
| Phase 14c | Optional: review HJ-12 (the extra cards go to the first players left of the dealer) and HJ-13 (the queen of spades doesn't break hearts) in `docs/rules/hjarter/OPEN_QUESTIONS.md` | ⬜ |
| Phase 14d | Answer Plump's open questions (§9g) | ✅ 2026-12-26 (all defaults; your score sheet's deal order; forehead 1-card deals, all four the lobby's way) |
| Phase 14e | Answer 31's open questions (§9i) | ✅ 2026-12-26 (your rules text; three of a kind = 30; the knocker risks more; other defaults) |
| Phase 14e | Optional: review TT-13 (the card taken from the pile can't go straight back) and TT-14 (a deal that would put everyone out is played again) in `docs/rules/trettioett/OPEN_QUESTIONS.md` | ⬜ |
| Phase 14f | Answer Byggkasino's open questions (§9j, BK-1…14) | ✅ 2026-12-26 (high values from the hand; pictures 11/12/13; sistan 1; spades 2; to 16; other defaults) |
| Phase 15 | Approve the illustrated look's style board (`docs/design/style-board-illustrated.html`) or say what to change | ✅ 2026-12-26 ("looks good") |
| Phase 14 | Confirm SG-23, found by simulation: with `goOutRestriction` on, two players could pass the same cards round for ever, so once the restriction has made you take the pile it no longer applies to you (`docs/rules/skitgubbe/OPEN_QUESTIONS.md`) | ⬜ |
| Phases 14b–14d | Rules given for Vändåtta, Hjärter and Plump (✅ 2026-12-21); answer their open questions in §9e–§9g | 🟡 |

*Agents: when blocked, add a dated line here describing exactly what you need.*

---

## 12. Plan change requests

*Agents append proposals here (date, phase, proposal, reason). The owner accepts or rejects them by editing the plan.*

- **2026-12-24, Phase 10:** the round summary is shown to each player when a round ends and closes on a tap or after 20 s, while the next round has already started underneath, instead of a *Next round* step the host (or a timer) must pass. *Reason:* no game state is needed for it, nobody waits for anybody, and the player who starts the next round can close it and play. If the owner wants everyone to pause, a "ready" reaction at round end can be added to the module later. Applied. The module now shows every counted hand (faces only) as the view extra `lastRound` (R-HW-SCORE).
- **2026-12-25, Phase 10b:** the TV shows only what is public (melds, the discard pile, card counts, who has melded, scores, the contract, whose turn it is, the buy question and the counted hands at round end) and never a hand, even with everyone in one room (owner question, answered in chat). *Reason:* a TV in the room would otherwise show everyone's cards to everyone. The TV table is scaled up on big screens (CSS `zoom` 1.5 from 1600 px wide, 2.25 from 2400 px), so the phone components can be reused as they are. Applied.
- **2026-12-25, Phase 11:** (1) The in-game *Regler* button became a *Meny*: the contract table (current round marked), the card points, this room's house rules, this device's settings (sound, vibration, motion, look, language) and the rules in brief; the contract badge opens it too. *Reason:* without it a player had to leave the game to turn the sound off. (2) The axe "label in name" check (WCAG 2.5.3) is skipped for card controls (`data-card-control`): the letters drawn on a card face are part of a picture, and the spoken name already names the card in full ("hjärter tre"); every other check runs on them. (3) Vibration: your turn, a buy question for you, a round's end, the game's end. Applied.
- **2026-12-25, Phase 11b:** the polish is a shared material (`art/material.tsx`) laid over every look's cards, plus richer S-look figures and engraved backs, all behind the same art-pack API; the shared gradients and patterns, and each look's back, are put into the page once and referred to by id (each reference names a flat fallback colour, so a card drawn without them still looks right). Held cards keep a fairly tight shadow, as every card in the hand is its own layer. Raster art was not needed. Applied.
- **2026-12-25, Phase 12:** (1) The host-handover notices ("this phone now holds the game", "another phone took over") and a failed save are shown on the game screen too, not only in the lobby — a handover nearly always happens mid-game. (2) **Anslutning** (diagnostics) is in the in-game menu as well. Applied. (3) **Stand-ins (owner: yes, 2026-12-25):** in a turn-based game a player whose phone is gone for good would stall the game on their turn. After a person has been away for 2 minutes mid-game, the host gets *Låt datorn spela för …*; a computer (normal level) then plays that seat until the person is back, when it stops by itself (their seat and hand stay theirs); the host can also stop it. The seat shows *datorn spelar* on every screen and the TV. It is saved with the game and survives a host reload and a handover. (4) **The host now notices a silent player:** a seated device that sends nothing for 12 s (players ping every 3 s) counts as gone, and is back the moment it speaks again; before, the host relied on the connection reporting a leave, which a frozen phone with an open connection never does. Applied.

- **2026-12-26, Phase 14c:** (1) Passing is a hidden `lockstep` step with free-form commits (three of your own cards); the hint, a valid commit, is your three highest cards. (2) A play is the listed set of card IDs: one card, or two in the first trick for a player with an extra card. (3) HJ-12 and HJ-13 settled while writing the spec (see §11). (4) When a trick has just been taken, the table shows it faded with who took it, so everyone sees its last card. (5) `ScoreSheet` takes a `roundLabel` ("Giv" for Hjärter). Applied.
- **2026-12-26, Phase 15 (2):** The illustrated look is the default look (owner). Devices that already chose a look keep their choice. Applied.
- **2026-12-26, Phase 15:** (1) Hints are the normal computer player's move put into words, rather than hand-written tips per game: every game gets them at once, and they never use more than the player's own view. (2) The history's best and average totals are shown only for one game at a time, and the low-wins games are now Hollywood, Vändåtta and Hjärter (older records saved Vändåtta and Hjärter wrongly; stats now go by the game). (3) The illustrated look is a draft outside the look picker until the owner approves its board. Applied.
- **2026-12-26, Phase 14f:** (1) The owner's answers replace two of the source page's rules: picture cards count 11/12/13 (the page: pairing only, kept as `courtValues: pairOnly`) and there is a point for the last take (the page: none). (2) Builds are table zones of their own (`build:<n>`, zone data value and owners), created and removed during play. (3) The UI is "a hand card, then table cards": the buttons are enabled only for a listed move that matches the choice exactly. Applied.
- **2026-12-26, Phase 14d:** (1) The owner's score sheet sets the default deal order: 10 down to 1, three more 1-card deals, back up to 10 (22 deals; `sequence`), with "down only" and SPF's "down and up" as options; all 1-card deals use the lobby's variant (PL-12). (2) Bids made at once that add up are changed by the dealer in a short `adjust` step. (3) `ScoreSheet` takes `rowLabels` (the cards in each deal, as on the owner's sheet) and `zeroText` ("plump"). Applied.
- **2026-12-26, Phase 14e:** (1) Where the owner's pasted rules and their explicit answers differ, the answers win (the knocker risks more, "on the brink", 2–8 players); the plain showdown from the text ("the lowest lose one each") is the house rules `knockerPenalty` 1 + `knockerTie` "loses". (2) A player's engine score is their points left, never below 0; the deal's losses go into the results as negative numbers. (3) The stock running out starts a last round with no knocker (TT-9), so every deal ends. (4) TT-13 and TT-14 settled while writing the spec (see §11). (5) Aces in any suit (TT-5) and Schwimmen (TT-1) are not offered. Applied.
- **2026-12-26, Phase 14b:** (1) The suit chosen for an 8, the ace's follow-up and the *lappen* call are part of the play itself (`{ cards, suit, call }`), not separate prompts: only the player in turn may act in a `turns` step, so "lappen" can't be said after the turn has passed. The *Lappen!* button marks the next play as said; playing without pressing it is forgetting. (2) VA-17…VA-20 settled while writing the spec (see §11). (3) The simulation never seats a table of only random players for Vändåtta (one becomes easy): random players draw whenever drawing is allowed, so such games ran past 20,000 actions and measured nothing about the rules. (4) Pagat's scoring (1 point a card) with "out at 100" makes very long games; both stay selectable, and the house-rule help says what each does. Applied.
- **2026-12-25, Phase 14:** (1) **SG-23** (awaits the owner): with the off-by-default `goOutRestriction`, the simulation found two players who could never finish (one's last card was a forbidden 2, which sent them to the pile every time). Once the restriction has made a player take the pile, it no longer applies to them. Also, the forbidden cards may always go when the pile can't be taken (it is empty, or the player must play again after a burn or a 2), which the first version missed and left a player with no legal move. (2) A **glass 7** (`sevenSpecial`) goes on anything, as "glass" means in the sources; the first version only let it beat lower cards. (3) The house-rule table in `OPEN_QUESTIONS.md` uses Hollywood's machine-checked form (values, default, question, meaning) instead of bold labels, so a spec-sync test compares it with the code. (4) Choosing cards: tap cards of one rank to play several together; a card of another rank starts a new choice; *Lägg* plays what is chosen. Hidden cards are turned by tapping them. Applied.

- **2026-12-24, Phase 9:** laying off is tap-based (select a card, tap a highlighted meld; a chooser appears when the card fits both ends or can swap a joker) instead of dragging a card onto a meld. *Reason:* the hand already uses drag for reordering, and on a phone a drag from the fan up to a small meld is easy to miss; tapping works the same with a keyboard and a screen reader. Dragging onto melds can come with Phase 11b's motion work if wanted.

- **2026-12-24, Phase 8:** four looks instead of one: **S · Svensk klassisk** (default; our own deck in the style of the classic Swedish pattern, from the owner's reference photos) plus A *Klassisk klubb*, B *Midnattsblå* and C *Köksbordet*, selectable in the settings like brew's looks. New Phase 11b *Visual polish* (owner request) makes cards and UI more lifelike after the game UI exists. Applied.

- **2026-12-24, Phase 7:** no player colours, and only brew's device settings that card games use (sound, vibration, less motion; brew's art looks and scoring-story switch are left out). House-rule texts live in the web dictionaries as `hr.<game>.<rule>.title|help|<value>`, with a test that every rule and every non-boolean value of every game has them. A game may *feature* rules among the main settings (`apps/web/src/games.ts`; Hollywood: jokers); *Reset to standard* in the house-rules panel leaves those alone. Until the table exists (Phase 9) a started game shows the round and whose turn it is in the lobby page. Applied.

- **2026-12-21, Phase 1:** drop `hollywood/data/deck.ts` and the Zod house-rule schema. *Reason:* cardlib's `standardDeck({ decks, jokers })` already builds the deck (its size is tested in the setup tests), and the engine's `resolveHouseRules` already rejects unknown keys and values outside each rule's `values`. Applied; revert by adding them back if the lobby needs a schema of its own (Phase 6).
- **2026-12-24, Phase 6:** lobby settings carry no module `options` (no game has any yet); the game's house-rule metadata validates the house rules instead of a per-module Zod schema; settings are `{ game, houseRules, dealer, claimSeconds }` (brew's `startPlayer` became `dealer`, which card games use). Applied.
- **2026-12-23, Phase 5:** performance budget for a whole game raised from 100 ms to **1 s** (median, engine + bots, no checks). *Reason:* the 100 ms came from brew, whose games are a few hundred actions; a Hollywood game is 1,000–1,900 actions (most of them answers to buy questions) and measures ~0.5 s here. Live play waits for people, not the CPU; `applyAction` stays well under its 1 ms budget (~0.15 ms). Applied (`packages/bots/src/report.ts`).
- **2026-12-23, Phase 5:** two Hollywood rules proposed after simulation, applied; confirmed by the owner 2026-12-24: HW-30 (at most 3 stock rebuilds per round; some house-rule combinations otherwise never end) and HW-31 (no buy without a penalty card).
- **2026-12-23, Phase 5:** the simulation checks views for leaks after every fourth action (one viewer in rotation) instead of after every action for every viewer. *Reason:* views were most of the checking time; each viewer is still checked hundreds of times per game. Every other invariant runs after every action.
- **2026-12-21, Phase 4:** a `meld` is offered only when the contract solver finds a way to lay down; a meld that can't exist is refused as `ACTION_NOT_ALLOWED` before its payload is checked. *Reason:* the solver is exact, so this loses nothing, and the UI can grey out "lay down" from `legalActions`. Applied.
