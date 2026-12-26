# ARCHITECTURE.md — living system description

> Keep this file current. When structure, APIs or tool versions change, update it in the same session. Decisions with trade-offs get an ADR in `docs/adr/`.
> **Status:** Phases 0–10 done: tooling and CI/CD (Pages live), the game-agnostic engine (§3, with the additions for Vändåtta, Hjärter and Plump; games in §3c–§3h), the card library (§3b), the first game, Hollywood (§3c), computer players with the simulation, invariant checks and golden replays (§3d), the network protocol and runtimes (§4), tested with whole games over an in-memory network, the app shell with the game picker and the lobby, and the card art in four looks, and the Hollywood game table with round summaries, the end screen and the game history (§5).

## 1. Big picture

- **Cards** (Swedish: **Kort**) is a static web app on GitHub Pages (`https://mattiassjobergconsidse.github.io/cards/`). There is no backend.
- It is a **general card-game engine** with one module per game; the first game is **Hollywood** (Swedish contract rummy, 4–6 players), the second **Skitgubbe** (shedding, 2–4 players).
- **Player one's browser tab is the host.** It runs the authoritative engine and also player one's own UI. Other players scan a QR code and connect **peer-to-peer over WebRTC** (Trystero signalling; TURN fallback).
- The host sends each player a redacted view (their own hand, everyone's card counts, the table). Players send back intents (actions).
- The whole approach is inherited from the sister project **brew** ("Brygd"), where it runs in production: `docs/adr/0001-reuse-brew-architecture.md`, and brew's `docs/adr/0001-browser-host-p2p.md`.

```
 ┌──────────── host phone (browser tab) ────────────┐      ┌──── other phones ────┐
 │  apps/web UI ──loopback──► HostRuntime (net)     │◄────►│  apps/web UI         │
 │                             │ applyAction()      │WebRTC│  ClientRuntime (net) │
 │                             ▼                    │      └──────────────────────┘
 │             engine + cardlib + game modules      │
 │                   (pure, deterministic)          │
 │                   IndexedDB snapshot + action log│
 └──────────────────────────────────────────────────┘
```

## 2. Packages

| Package | Role | Status |
|---|---|---|
| `@cards/engine` | Pure, deterministic, game-agnostic engine: cards, zones with visibility, seats/turns/rounds, step pipeline, reactions, prompts, events, `viewFor`/`eventsFor`, `replay` (`PLAN.md` §5) | done (Phase 2, §3) |
| `@cards/cardlib` | Helpers shared by games: standard decks with jokers, card values, set/run validation with jokers, contract solver, trick and shedding helpers (`PLAN.md` §5.5) | done (Phase 3, §3b) |
| `@cards/games` | Game modules: data tables, steps, actions, house rules, view hooks. `GAMES`, `GAME_IDS`, `createRegistry()` | Hollywood done (Phase 4, §3c) |
| `@cards/bots` | Bot contract, `RandomBot`, `HollywoodBot` (easy/normal), simulation runner, invariants, fuzzing, report, golden replays; CLI `pnpm sim`/`perf`/`golden` | done (Phase 5, §3d) |
| `@cards/protocol` | Zod schemas for network messages, game-generic lobby, room codes (ported from brew) | done (Phase 6, §4) |
| `@cards/net` | `Transport` + Loopback / BroadcastChannel / Trystero, `HostRuntime`, `ClientRuntime`, store, migration (ported from brew) | done (Phase 6, §4) |
| `@cards/web` | React UI, hash routing, theme, art packs, PWA | placeholder home page + placeholder routes |

The dependency rule is in `AGENTS.md` §4 and is enforced by `scripts/check-boundaries.mjs`:
`engine ← cardlib ← games ← bots`; `engine ← protocol ← net ← web`; `web` may use everything. `net` runtime code never imports games or bots (the app injects the game registry and bot moves); its tests may.

Internal packages export TypeScript source directly; Vite and Vitest compile it. `tsc -b` type-checks via project references (declarations go to the gitignored `dist-types/`).

## 3. Engine (`@cards/engine`, Phase 2; ADR 0002)

### 3.1 Public API

```ts
const registry = buildRegistry([hollywood, skitgubbe], extensions?); // validates modules once
const state = createGame(setup, registry, seed);   // setup = { game, players, dealer?, options: { houseRules?, settings? } }
const r = applyAction(state, action, registry);    // { ok, state, events } | { ok: false, error } — never throws on bad input
legalActions(state, playerId | "@host", registry); // what a player (or the host) may do now
viewFor(state, playerId | "spectator", registry);  // redacted PlayerView
eventsFor(events, playerId | "spectator");         // redacted events
replay(setup, seed, log, registry);
cardProblems(state);                               // card conservation check (tests, simulation)
```

- `ENGINE_API_VERSION = 1`. States are frozen (Immer); a rejected action changes nothing.
- **Actions:** `step` (a named step action with a JSON payload), `commit` (lockstep; listed via `commitOptions`, or free-form checked by `validateCommit` with an optional `commitHint`), `answerPrompt`, `react` (answer a reaction), `arrange` (reorder your own hand; always allowed), and the host-only `closeReaction` (`player: "@host"`, a timeout).
- A step action is accepted only if the step's `actions()` lists it for that player, with that payload (or without a payload list, for free-form payloads the step validates itself).
- An action must be a plain object with only its type's fields and JSON values (otherwise `MALFORMED_ACTION`), so every accepted action, and so the action log, is plain JSON.
- Errors are `RuleViolation(code)`: `MALFORMED_ACTION`, `UNKNOWN_PLAYER`, `GAME_FINISHED`, `NOT_YOUR_TURN`, `ACTION_NOT_ALLOWED`, `INVALID_PAYLOAD`, `PROMPT_PENDING`, `NO_SUCH_PROMPT`, `INVALID_ANSWER`, `REACTION_OPEN`, `NO_SUCH_REACTION`, `HOST_ONLY`, or a game's own code.

### 3.2 State (`types.ts`, plain JSON)

- **Game:** `seed`, `rng`, `game`, `options` (`houseRules` with defaults filled in, `settings`), `status`, `round`/`rounds` (null = the game decides), `seatOrder`, `dealer` (always passes left each round), `direction` (1 = play goes left, −1 = right), `turn`, `step`, `reaction`, `results` (per-round points), `ranking` (places, ties allowed), `data` (game-owned, never shown).
- **Cards:** `cards` (ID → `{ face }`, immutable; IDs `c1…` in creation order), `zones` (ID → `{ owner, visibility, cards (bottom first), data }`), `where` (card → zone).
- **Players:** `name`, `score`, `finished` (place in the current deal, from the top, or null), `eliminated` (knocked out of the game, place from the bottom, or null), `prompts` (queue), `data` (never shown). Active = neither finished nor eliminated.

### 3.3 Visibility (`kernel.ts` `seenAt`, `view.ts`)

| Visibility | Faces seen by | Count shown | Example |
|---|---|---|---|
| `hidden` | nobody | yes | stock |
| `owner` | the owner | yes | hand |
| `blind` | nobody (not even the owner) | yes | Skitgubbe's face-down table cards |
| `public` | everyone | yes | melds, Skitgubbe's play pile |
| `top` | everyone, top card only | yes | Hollywood's discard pile |
| `others` | everyone except the owner, spectators included | yes | Plump's forehead card |
| `secret` | nobody | no | burned cards |

Views list each zone's cards bottom first, with `null` for cards the viewer can't see; **card IDs are hidden together with faces**. Card moves emit `cardsMoved { from, to, cards, faces, seenBy }`, where `seenBy` is everyone who could see the card before or after the move (`"all"`, or a list of viewers that may include `"spectator"`, which is therefore not allowed as a player ID); `eventsFor` keeps IDs and faces only for those viewers (others get `{ from, to, count }`). Events with `only: [players]` go only to those players (prompts, "arranged"). Step data, game data, player data and lockstep commits never appear in views; reaction answers only after the reaction closes.

### 3.4 Rounds, steps, turns, reactions (`engine.ts`)

- Each round: `roundStart` hook → the pipeline's steps in `order` (those whose `appliesTo` is true) → `roundEnd` hook → game over if `round = rounds` or `isGameOver()`; then `ranking()`. Otherwise the deal passes left.
- `involved` players of a step = active players, in play order starting with the dealer's neighbour in the direction of play, filtered by `involves`.
- **Step kinds:** `auto` (done after `enter`), `simultaneous`, `sequential` (each once, in turn order, `onTurn`), `lockstep` (hidden commits resolved together in `onCommits`), and **`turns`**: an open-ended turn loop. The turn starts with the dealer's neighbour in the direction of play (unless `enter` sets it); the game calls `endTurn()` (next active player in the direction of play) and `completeStep()`.
- A step completes when its players are done (or, for `turns`, when completed) **and** no prompt or reaction is open.
- **Reactions:** `openReaction({ topic, from, invited, options, data })`. While open, only invited players may `react` (step actions get `REACTION_OPEN`). It closes when all have answered or the host sends `closeReaction` (unanswered = the first option, the "pass"); then the step's `onReactionClosed(ctx, reaction, answers)` runs. `nearestAfter(from, claimants)` picks the nearest in turn order.
- **Prompts:** `chooseOne`, `chooseNumber`, `confirm`, `chooseCards`, `chooseZone`; queued per player, answers validated (`prompts.ts`) and routed to the raising step's `onPrompt`. A player with an open prompt can't take step actions.
- `settle()` loops (reactions → `sync` → lockstep ticks → sequential turns → step completion) until the game waits for input; more than 10,000 transitions throws (a step that never completes).

### 3.5 Game modules and the kernel (`registry.ts`, `contexts.ts`, `kernel.ts`)

- `GameModule`: `id`, `players {min,max}`, `rounds`, `houseRules` (key, allowed values, default, source), `setup`, `steps`, `roundStart?`, `roundEnd?`, `isGameOver?`, `ranking`, `view?` (public extras).
- `GameExtension` (a variant): insert, replace or wrap steps of one game; the registry checks unique step IDs and orders.
- Modules change state only through a `StepContext` (the kernel): zones (`createZone`, `removeZone`, `createCards`, `moveCards`, `moveTop`, `moveAll`, `shuffle`, `deal`, `setVisibility`, `setZoneData`), turns and players (`setTurn`, `endTurn`, `reverseDirection`, `setDirection`, `addScore`, `finishPlayer`, `resetFinished`, `eliminatePlayer`, `recordRound`), flow (`done`, `completeStep`, `openReaction`, `prompt`), data and `emit`. Reading goes through `ReadContext` (also used, read-only, for legal actions and views).
- Seats (`seats.ts`): `leftOf`, `rightOf` (geometric), and `nextInDirection`, `turnOrder`, `distanceAfter`, `nearestAfter`, `nextActive`, which take the direction of play.

### 3.6 Testing

- `src/__tests__/miniCards.ts`: a **made-up** game covering every visibility, every step kind, a claim reaction with a penalty house rule, both prompt kinds the real games need, blind cards revealed by playing them, burning a pile and playing again, refilling the stock from the discard, players finishing one by one, and (Phase 2b) forehead cards (`others`), a card that reverses the direction, a knockout after round 1 and a hidden free-form "swap" commit. `__tests__/play.ts` plays random legal games.
- `properties.test.ts` (fast-check, 40 random games per run): after every move, JSON round trip, card conservation, non-decreasing scores, no stuck reactions, somebody can always act, distinct finishing and elimination places, eliminated players never act again, a valid direction; **no view or event ever gives a viewer a card ID it may not see**; the whole game replays exactly. A coverage test checks that random games really reach reactions, timeouts, reversals, knockouts, finishes, burns and commits. Mutation-checked: making hands public, a stale `where`, unredacted events, forehead cards shown to their owner, a direction ignored by `nextActive` and knocked-out players still active each fail the suite.
- Coverage (Phase 2b): 97.8 % statements, 94.3 % branches, 100 % functions (93 tests in the repo).

## 3b. Card library (`@cards/cardlib`, Phase 3)

Pure helpers; games pass cards as `Card = { id, face }` with `StandardFace = { suit: "S"|"H"|"D"|"C", rank: 1–13 } | { joker: n, color: "red"|"black" }` (ace = 1).

| Module | What it offers |
|---|---|
| `cards.ts` | `standardDeck({ decks, jokers })`, `isJoker`, `cardName` ("7♥"), `parseCard`/`cardsOf` (codes like "10S", "JK1" for tests), `sortCards` (by suit or rank, ace high/low, suit order, jokers last, stable), `rankValue`, `suitColor`/`colorOf`, `sameFace`, `asFace` (narrow an engine face) |
| `values.ts` | `valueTable({ 1: 15, "2-9": 5, "10-13": 10 }, { joker: 25 })`, `cardValue`, `handValue` |
| `melds.ts` | `MeldRules` (ace low/high, wrap, joker limits per set/run, jokers adjacent, minimum naturals, duplicates in sets, minimum sizes); layouts: `SetMeld`, `RunMeld` (start position; 14 = high ace), `PlacedCard` (a joker carries the card it stands for); `setLayout`, `runLayouts` (all possible layouts), `isSet`, `isRun`, `meldLayouts`, `extendMeld` (laying off at either end), `isValidLayout`, `rankAt` |
| `contract.ts` | `Contract` (parts `set`/`run` with a minimum size; `runsDistinctSuits`; `useAllCards`; `leaveExactly`: the melds leave exactly k cards, e.g. 1 for round 6 with a final discard), `findContract` → melds + unused cards, `missingCards` → how many cards short (placeholders marked `missing`; counts only cards that go into melds) |
| `tricks.ts` | `ledSuit`, `legalFollow`, `trickWinner` (trumps; first played wins between equal cards) |
| `shedding.ts` | `matches` (suit or rank, wild ranks, named suit), `playable` |

**Solver (`contract.ts`).** Depth-first search over the contract's parts on *counts* of identical faces (two decks hold every card twice), so equal cards are never tried twice. Four cuts keep it fast, each proved safe and checked against brute force: (1) unless the whole hand must be used, melds are never longer than needed: any longer valid meld can be shrunk, except a run with exactly the minimum number of naturals, which is at most that plus the jokers long; (2) a placeholder ("missing") card is only used where the hand has no such card; (3) identical consecutive parts are searched in one order; (4) failed positions are remembered. When all but k cards must be used (`useAllCards`, `leaveExactly`), two more prunings apply at every level (Phases 4–5): at most k natural cards left may fit no set or run of a remaining part (counting only the cards left; with wrapping runs only sets are checked card by card); and the cards left, minus k, must not outnumber what the remaining parts could hold. Measured: `findContract` median 0.09 ms, max 25 ms for 10–18-card Hollywood hands; whole-hand (round 6) median 0.2 ms, max 21 ms on clustered and near-miss hands of up to 24 cards (it was up to 12 s on a 33-card hand from play); `missingCards` median 0.8 ms (rounds 1–5).

**Tests.** Examples for every Hollywood round (fixtures in `src/__tests__/fixtures.ts` match the accepted HW defaults; the game's own data is in `packages/games/src/hollywood/data/`); brute-force references for run layouts (all orderings), extension, contracts (all assignments of cards to parts) and missing cards (all additions from a small universe); 10,000-run comparisons clean (2026-12-21); planted bugs (adjacent jokers allowed, too small a size bound, sets without placeholders) are caught.

## 3c. Hollywood (`@cards/games`, Phases 1 and 4)

Rules: `docs/rules/hollywood/RULES_SPEC.md` (rule IDs `R-HW-…`) and `OPEN_QUESTIONS.md` (decisions HW-1…29, house-rule table). Code in `packages/games/src/hollywood/`.

| File | What it holds |
|---|---|
| `data/contracts.ts` | `CONTRACTS` (rounds 1–6), `ROUNDS`, `cardsNeeded`, `contractCode` (the spec table's form) |
| `data/penalties.ts` | `PENALTIES` value table (A 15, 2–9 5, 10–K 10, joker 25) |
| `data/houseRules.ts` | `HOUSE_RULES` (20 keys, default first) and `meldRules(ctx)` → cardlib `MeldRules` |
| `melding.ts` | Checking proposed melds: `resolveMeld` (card IDs, or a full layout when a joker could mean two things), `resolveMelds`, `fulfils` (melds ↔ contract parts) |
| `index.ts` | The `hollywood` module |

**Zones.** `stock` (hidden), `discard` (`top`, or `public` with `discardVisible: "all"`), `hand:<player>` (owner), and one public zone per meld on the table, `meld:<n>`, owned by the player who laid it and holding its layout (joker meanings) in zone data. The layout is authoritative for drawing a meld; the zone's card order is kept in run order where cheap, not guaranteed.

**Steps.** `deal` (auto: 10 each from the dealer's left, turn one card), `play` (turns, with a `phase` in step data: `draw` then `play`), `score` (auto). `roundStart` gathers every card back into the stock, removes the meld zones and resets per-player data (`melded`, `buys`).

**A turn.** Draw phase: `takeDiscard` or `drawStock`. `drawStock` opens a `buy` reaction for the eligible players (not the player in turn, not whoever threw the card, within `maxBuysPerRound`, `buyAfterMeld`); when it closes, the player in turn takes the stock card first, then the nearest buyer after them takes the discard plus a penalty card. Play phase: `meld` (free-form `{ melds: [...] }`, offered only when the solver finds a way; its hint is a solution, valid under all house rules; hints are cached per hand, since the engine asks for legal actions both to list and to check them), `layOff` / `swapJoker` (listed payloads), `newMeld` (house rule), then `discard` (listed: not the card just taken, unless it's the only one; not the last card when going out by discarding isn't allowed) or `endTurn` (when nothing may be thrown). Going out (empty hand after any action) ends the step.

**Stock.** An empty stock is refilled from the discard pile minus its top, at most `MAX_REFILLS` (3) times per round (HW-30, found by simulation: with some house rules nobody can ever go out). When a turn starts and the stock can't give a card (or `stockEmpty: "endRound"` and it's empty), the round ends with nobody out (`roundStuck`).

**Scoring and end.** Penalty points for cards in hand; the player who went out scores 0 − `goOutBonus`. Six rounds; ranking by lowest total, ties shared or broken by the last rounds (`tieBreak`).

**View extras.** `contract` (round, parts, distinct suits, whole hand), `phase`, `melded` and `buys` per player, `lastDiscarder`, `wentOut`, `lastRound` (the last scored round: who went out, every hand left as faces only — card IDs are reused by the next shuffle — and the points; Phase 10). Hands stay private; melds and the discard top are public.

**Events.** `melded`, `laidOff`, `bought`, `buyRefused` (no penalty card left), `jokerSwapped`, `stockRefilled`, `wentOut`, `roundStuck` (all about public cards).

**Tests.** `hollywood.test.ts` (one `describe` per rule ID, every house rule in default and alternative, full 6-round games for 4, 5 and 6 players with replay, move-by-move invariants); `specSync.test.ts` (docs ↔ data); `__tests__/harness.ts` stacks tables by card code (`rig`) and plays whole games with simple deterministic players (`playGreedy`) until the Phase 5 bots exist.

## 3e. Skitgubbe (`@cards/games`, Phase 14; ADR 0003)

Rules: `docs/rules/skitgubbe/RULES_SPEC.md` (rule IDs `R-SG-…`; the game is the one usually called Vändtia) and `OPEN_QUESTIONS.md` (decisions SG-0…23, house-rule table). Code in `packages/games/src/skitgubbe/`; **no engine changes were needed**.

| File | What it holds |
|---|---|
| `data/houseRules.ts` | `HOUSE_RULES` (10 keys, default first): `swapBeforeStart`, `firstCardEffects`, `twoPlayAgain`, `voluntaryPickUp`, `mixHandAndTable`, `pileVisible`, `sevenSpecial`, `goOutRestriction`, `downCards`, `firstPlay` |
| `index.ts` | The `skitgubbe` module and the helpers the bot and UI share (`value`: ace 14; `hand`/`up`/`down` zone names) |

**Zones.** `stock` (hidden), `pile` (`public`, or `top` with `pileVisible: "top"`), `burned` (hidden), and per player `hand:<p>` (owner), `up:<p>` (public) and `down:<p>` (`blind`: nobody sees them, the owner neither). Player data `slots` pairs each face-up card with the hidden card under it (for `downCards: "turnUp"`); `goOutFreed` marks a player SG-23 has exempted.

**Steps.** `deal` (auto: 3 down, 3 up, 3 in hand each; one card turned to start the pile, or none with `firstPlay: "lowestCard"`), `swap` (simultaneous, only with `swapBeforeStart`: `swap` [hand, face-up] pairs, then `ready`), `play` (turns). One round; no points.

**A turn.** `play` lists every legal card set (n cards of one rank, n = 1…all, from the player's current source: hand, then face-up, then face-down; R-SG-SOURCES), `playBlind` a face-down card, `chance` (stuck with a stock left: turn its top card), `pickUp`. After a play: burn on a 10 or four of a rank on top (the same player plays again; no `chance` or `pickUp` then), draw back up to three while the stock lasts, finish when out of cards. `mustBeat` skips glass 7s and is 0 on an empty pile or a 2. `goOutRestriction` lifts when the player has no other way (the pile can't be taken) or has already been made to take the pile by it (SG-23).

**End.** `finishPlayer` per player out of cards; the last player left is finished last, recorded as `skitgubbe` in game data and an event. `ranking` = finishing order.

**View extras.** `phase`, `mustBeat`, `again`, `sources` and `finished` per player, `skitgubbe`.

**Events.** `played` (rank, count, source), `burned` (ten or four), `pickedUp`, `chance` and `blind` (rank, whether it fit), `skitgubbe`; plus the engine's `playerFinished` and `turnChanged`.

**Tests.** `skitgubbe.test.ts` (one `describe` per rule group; every house rule; a simulation over 2–4 players × house-rule mixes × seeds); `specSync.test.ts` (the house-rule table ↔ `HOUSE_RULES`, decisions ↔ keys, rule IDs unique); `__tests__/harness.ts` (`rig` by card code, `playOut` with random players).

## 3f. Vändåtta (`@cards/games`, Phase 14b; ADR 0003)

Rules: `docs/rules/vandatta/RULES_SPEC.md` (rule IDs `R-VA-…`) and `OPEN_QUESTIONS.md` (decisions VA-1…20, house-rule table). Code in `packages/games/src/vandatta/`; **no engine changes were needed**.

| File | What it holds |
|---|---|
| `data/houseRules.ts` | `HOUSE_RULES` (9 keys, default first): `firstCardSpecial`, `voluntaryDraw`, `multiPlay`, `lappenPenalty`, `scoring`, `gameEnd`, `jokers`, `varning`, `decks` |
| `index.ts` | The `vandatta` module; `playOptions`, `following` (suit, rank and kind of the top card), `points`, the `PlayPayload` type |

**Zones.** `stock` (hidden), `discard` (`top`), `hand:<p>` (owner). One pack for 2–5 players, two for 6–8 (`decks`), jokers with `jokers`. Game data `suit` (the suit to follow, also after an 8 or a joker), `wentOut`, `lastDeal` (every hand and its points, faces only), `over`; player data `noGoOut` (`"armed"` when a call was forgotten, `"now"` during the next turn), `called`, `outRound`.

**Steps.** `deal` (auto: 7 each from the dealer's left among players still in; the first card: an 8 or a joker goes back, an ace makes everyone draw), `play` (turns), `score` (auto: penalty points, `recordRound`, elimination at 100 — if everyone left would go, the lowest stays and the game ends). `roundStart` gathers the cards, shuffles and turns play clockwise again. `rounds: null`; `isGameOver`: one player left, or 5/10 deals with `gameEnd`.

**A turn.** `play` lists every legal move as `{ cards, suit, call }`: ordinary cards matching the suit or rank, several of one rank (each distinct way once; identical cards from two packs are interchangeable), an 8 once per suit, an ace with each possible follow-up, a joker on its colour; nothing that would go out on an 8, ace or joker, or while `noGoOut` is `"now"`; plays leaving 1 card (3 with `varning`) are listed with and without `call`. `draw` (up to 3 a turn; reshuffles the discard under its top when the stock is empty), `pass` (after three draws or with nothing to draw). A joker reverses the direction, or with two players gives another turn. Everyone passing with nothing to draw ends the deal (`stuck`).

**View extras.** `phase`, `suit`, `topKind`, `direction`, `draws`, `called` and `noGoOut` per player, `lastDeal`, `deals`, `limit`.

**Events.** `played` (faces, suit, kind), `called`, `forgot`, `drew`, `passed`, `reshuffled`, `wentOut`, `stuck`, `playAgain`, `firstCardBack`, `firstAce`; plus the engine's `playerEliminated`, `roundScored`, `directionChanged`.

**Tests.** `vandatta.test.ts` (one `describe` per rule ID, every house rule, whole games for 2–8 players × four house-rule mixes), `specSync.test.ts`, `__tests__/harness.ts` (`rig` by card code, `playCodes`, `playOut`).

## 3g. Hjärter (`@cards/games`, Phase 14c; ADR 0003)

Rules: `docs/rules/hjarter/RULES_SPEC.md` (rule IDs `R-HJ-…`) and `OPEN_QUESTIONS.md` (decisions HJ-1…13, house-rule table). Code in `packages/games/src/hjarter/`; **no engine changes were needed**.

| File | What it holds |
|---|---|
| `data/houseRules.ts` | `HOUSE_RULES` (6 keys, default first): `heartsBroken`, `passOrder`, `moon`, `tieBreak`, `threePlayer`, `fivePlayer` |
| `index.ts` | The `hjarter` module; `playOptions`, `passDirection`, `leadCard`, `pointsOf` |

**Zones.** `deck` (hidden, between deals), `out` (hidden: 2s removed by pagat's 3/5-player rules), `trick` (public), per player `hand:<p>` (owner) and `taken:<p>` (hidden; the points in it are public through the view). 3–5 players, one pack.

**Steps.** `deal` (auto: one at a time from the dealer's left; with 3 or 5 players the first one or two get an extra card, player data `extra`), `pass` (lockstep, skipped on hold deals: free-form commits of three own cards, validated; hint = the three highest; `onCommits` moves them all at once — right, left, across, hold with 4 players, left, right, hold with 3 or 5), `play` (turns: `setTurn` to the holder of the lowest club, then to each trick's winner), `score` (auto: points taken, the moon, `recordRound`). `rounds: null`; `isGameOver`: a total of 100 or more (with `tieBreak: playOn`, only once one total is lowest); `ranking` by total, equal totals share.

**A turn.** `play` lists sorted card-ID sets: the opening club (plus a second card for an extra card), then following suit (for two cards: as many of the led suit as possible), no point cards in the first trick while there is another choice, no heart lead before hearts are broken unless only hearts are left. The highest card of the led suit takes the trick to `taken:<winner>`; player data `points` counts what was taken.

**View extras.** `phase`, `pass` (direction), `trickNo`, `plays` (the trick so far, faces), `broken`, `points` per player, `lastTrick` (winner, points, plays), `lastDeal` (taken, points, moon), `limit`.

**Events.** `dealt` (pass direction), `cardsPassed`, `played`, `heartsBroken`, `trickWon`, `moon`; plus the engine's `roundScored`.

**Tests.** `hjarter.test.ts` (one `describe` per rule ID, every house rule, whole games for 3–5 players), `specSync.test.ts`, `__tests__/harness.ts` (`passAll`, `rig` by card code, `playCodes`, `playOut`).

## 3h. 31 (`@cards/games`, Phase 14e; ADR 0003)

Rules: `docs/rules/trettioett/RULES_SPEC.md` (rule IDs `R-TT-…`) and `OPEN_QUESTIONS.md` (decisions TT-1…14, house-rule table). Code in `packages/games/src/trettioett/`; **no engine changes were needed**.

| File | What it holds |
|---|---|
| `data/houseRules.ts` | `HOUSE_RULES` (6 keys, default first): `knockerPenalty`, `knockerTie`, `threeOfAKind`, `brink`, `knockMinimum`, `lives` |
| `index.ts` | The `trettioett` module; `handValue`, `bestThree`, `cardValue`, `tripleValue`, `discardOptions`, `losses` |

**Zones.** `stock` (hidden), `discard` (top card only), per player `hand:<p>` (owner). 2–8 players, one pack.

**Points.** A player's engine score is their points left (3 at setup, or 5); it never goes below 0. `brink` in the view marks a player at 0 who is still in. Players are knocked out with `eliminatePlayer` (player data `outRound`).

**Steps.** `deal` (auto: 3 each from the dealer's left to the players still in, one card to the pile; a dealt 31 sets game data `ended` and the play step is skipped), `play` (turns, `appliesTo` = no 31 dealt: step data `phase` draw/discard, `took` = the card just taken from the pile, `final` = players with a last turn left; game data `knocker`), `score` (auto: `losses` — everyone else 1 after a 31, otherwise the lowest, with the knocker's 2 alone or safe on a tie; out below 0 on the brink, at 0 without; a replay when everyone still in would be out; `recordRound` with negative losses; `lastDeal`). `rounds: null`; `isGameOver`: one player left; `ranking`: the last player, then by `outRound`, later first, the same deal sharing.

**A turn.** `draw` with payload `"stock"` or `"discard"`, then `discard` with a card ID (not `took`); or `knock` instead of drawing (while no last round is on, and the hand is at least `knockMinimum`). After a discard: 31 ends the deal; otherwise the player leaves `final`, or, when the stock is empty and no last round is on, `final` becomes everyone else; an empty `final` ends the deal.

**View extras.** `phase`, `turnPhase`, `took`, `knocker`, `final`, `brink` per player, `lives`, `pot`, `triple` (what three of a kind is worth), `lastDeal` (reason, the 31 holders, knocker, hands, values, lost, out, replay).

**Events.** `dealt`, `drew` (the card only when taken from the pile), `discarded`, `knocked`, `thirtyOne`, `stockOut`, `replay`; plus the engine's `roundScored` and `playerEliminated`.

**Tests.** `trettioett.test.ts` (one `describe` per rule ID, every house rule, whole games for 2–8 players), `specSync.test.ts`, `__tests__/harness.ts` (`rig` by card code with a stacked stock, `turn`, `playOut`).

## 3i. Plump (`@cards/games`, Phase 14d; ADR 0003)

Rules: `docs/rules/plump/RULES_SPEC.md` (rule IDs `R-PL-…`) and `OPEN_QUESTIONS.md` (decisions PL-1…12, house-rule table). Code in `packages/games/src/plump/`; **no engine changes were needed**.

| File | What it holds |
|---|---|
| `data/houseRules.ts` | `HOUSE_RULES` (5 keys, default first): `sequence`, `bidding`, `firstLead`, `zeroBidScore`, `oneCardRound` |
| `index.ts` | The `plump` module; `dealSizes`, `cardsThisDeal`, `forbiddenBid`, `bidOptions`, `playOptions`, `scoreFor` |

**Zones.** `deck` (hidden: cards not dealt), `trick` (public), `won` (hidden), per player `hand:<p>` (owner; set to `others` for the forehead 1-card deal, `blind` for the blind one, at each deal). 2–8 players, one pack.

**Steps.** `deal` (auto: sets the hands' visibility, deals `cardsThisDeal` from the dealer's left), `bid` (turns, unless `bidding: simultaneous`: from the dealer's left, the dealer last, who may not say the number that makes the bids add up), `bidAll` (lockstep with listed commits, for `simultaneous`; bids shown together), `adjust` (turns, only when simultaneous bids add up: the dealer changes), `play` (turns: the highest bidder (or left of the dealer) leads; follow suit; the highest card of the led suit wins; `setTurn` to the winner), `score` (auto: 10 + tricks for an exact bid, a met zero per `zeroBidScore`, otherwise a plump; player data `plumps`; `recordRound`). `rounds: null`; `isGameOver` after the last deal of `dealSizes`; `ranking` by total, highest first, equal totals share.

**View extras.** `phase`, `cards`, `deals`, `sizes`, `bids` (once public), `forbidden` (for the bidder on turn), `tricks`, `plumps`, `trickNo`, `plays`, `lastTrick`, `lastDeal` (bids, tricks, points, plumps), `oneCard`.

**Events.** `dealt`, `bid`, `bidsEven`, `played`, `trickWon`, `plumps`; plus the engine's `roundScored`.

**Tests.** `plump.test.ts` (one `describe` per rule ID, every house rule, whole games for 2–8 players), `specSync.test.ts`, `__tests__/harness.ts` (`bidInTurn`, `rig` by card code, `playOut`).

## 3j. Byggkasino (`@cards/games`, Phase 14f; ADR 0003)

Rules: `docs/rules/byggkasino/RULES_SPEC.md` (rule IDs `R-BK-…`) and `OPEN_QUESTIONS.md` (decisions BK-1…14, house-rule table). Code in `packages/games/src/byggkasino/`; **no engine changes were needed**. The first fishing game: cards are captured from the table, not won in tricks.

| File | What it holds |
|---|---|
| `data/houseRules.ts` | `HOUSE_RULES` (5 keys, default first): `courtValues`, `lastPoint`, `spadesPoints`, `target`, `partners` |
| `index.ts` | The `byggkasino` module; `tableValue`, `handValues`, `buildsOf`, `movesOf`, `packScore`, `sidesOf` |

**Zones.** `stock` (hidden), `table` (public: loose cards), one public zone per build `build:<n>` (zone data `value`, `owners`; created when built, removed when taken), per player `hand:<p>` (owner) and `pile:<p>` (hidden; the count is public). 2–4 players, one pack.

**Steps.** `deal` (auto: 4 each from the dealer's left and 4 to the table), `play` (turns: actions `take` {card, items}, `build` {card, cards, onto, value}, `lay` card; when every hand is empty, 4 more each from the stock, or — with the stock out — the rest goes to the last taker and the step completes), `score` (auto: `packScore` per side — partners opposite with 4 players — most cards, most spades, aces, the casinos, sweeps, the last take; `recordRound`; game data `packSpades` for ties). `rounds: null`; `isGameOver`: a side at the target with a unique lead after the spades tie-break (or one pack); `ranking` by total, then spades in the last pack, partners sharing a place.

**Moves.** `movesOf`: takes are every union of disjoint groups worth one of the card's hand values (subsets of loose cards adding up, builds of that value; a "pair only" picture takes single cards of its rank), found by growing a set of bitmasks; builds are the card with any subset of loose cards (a new build, value ≤ 16) or adding up to an existing build's value, only when another hand card can take the value; a move may not play away the last card for one of your own builds unless it takes that build; no laying out while you own a build.

**View extras.** `phase`, `builds` (id, value, owners), `sweeps`, `lastTaker`, `partners`, `target`, `lastPack` (sides with cards, spades, aces, casinos, sweeps, last, points), `court`.

**Events.** `dealt`, `took` (the card, the loose faces, build values), `built`, `laid`, `sweep`; plus the engine's `roundScored`.

**Tests.** `byggkasino.test.ts` (one `describe` per rule ID, every house rule, whole games for 2–4 players), `specSync.test.ts`, `__tests__/harness.ts` (`rig` with builds and piles by code, `moveCodes`/`move` by short strings, `playOut`).

## 3d. Bots and simulation (`@cards/bots`, Phase 5)

Ported from brew and made game-generic. Pure code in `src/` (purity-checked; clocks are injected), Node-only CLI in `cli/`.

| File | What it holds |
|---|---|
| `types.ts` | The contract: `Bot.decide({ view, player, actions })` → one legal `Action`. A bot gets its player's **view** (`viewFor`), never the state, so it can't cheat. `botRng(seed)`: a bot's own seeded randomness |
| `answers.ts` | Building actions from descriptors (`randomAction`, `randomAnswer` for every prompt kind, `isMove`: listed payloads or a free-form action with a hint; `arrange` doesn't count) |
| `random.ts` | `RandomBot`: any game, any legal move, now and then a hand sort |
| `hollywood.ts` | `HollywoodBot` easy/normal. Normal judges cards with cardlib's `missingCards` (up to 2 cards short; farther hands fall back to a pairing guess): takes or buys the discard when it fills a gap in the best partial contract (buys stop at 12 cards), lays down at once, lays off the most expensive card first, swaps jokers back, throws a spare card (expensive and unpaired first). The solution of the hand before drawing is reused for the discard (cached per hand). Easy uses the pairing guess throughout and buys more loosely. Both never take the discard two turns running, so the stock always gets used and rounds end. Neither lays extra melds (`newMeldsAfterContract`) |
| `skitgubbe.ts` | `SkitgubbeBot` easy/normal (Phase 14). Normal puts its strongest cards face up before the start (10s, 2s, high ranks), sheds every copy of its lowest ordinary rank, keeps 10s and 2s for when it is stuck (a 10 early only on a pile of 6+), plays its highest rank on its last cards, takes a chance before taking the pile and never takes the pile while it could play. Easy is ready at once and makes normal's choice half the time, any legal play otherwise. Both remember the positions they decided in and play at random on a repeat, which breaks the cycles two players can fall into |
| `vandatta.ts` | `VandattaBot` easy/normal (Phase 14b). Normal goes out when it can, else an ace with its follow-up, then a joker, then the ordinary play shedding the most points (ending on its longest suit); 8s only when nothing else fits, naming its longest suit; always says lappen; never draws while it could play. Easy plays at random (8s less often) and forgets the call one time in four |
| `hjarter.ts` | `HjarterBot` easy/normal (Phase 14c). Normal passes the queen of spades, the ace and king of spades (unless it holds the queen) and high hearts; in play it scores each legal play by whether it would end up winning the trick and what that costs (ducking, dumping the queen and high hearts when void, leading low); when one opponent holds every point taken so far (16+), it takes a point to stop the moon. Easy passes its highest three and plays normal's choice half the time |
| `trettioett.ts` | `TrettioettBot` easy/normal (Phase 14e). Normal takes the pile's top card when a hand with it (it can't go straight back) is worth more, otherwise draws from the stock; throws the card that leaves the best three, the lowest card on a tie; knocks at 27 while the stock holds over 30 cards, 25 over 15, otherwise 23, and 2 more when it has 1 point or none. Easy draws at random half the time, knocks with 21+ now and then, throws a random card half the time |
| `plump.ts` | `PlumpBot` easy/normal (Phase 14d). Normal estimates its tricks (aces, kings in a suit of two or more, queens in three or more, scaled down with more than four players, plus long suits) and bids the nearest allowed number; plays to win while it needs tricks (the cheapest winner when last, the highest otherwise, leading high) and to lose once it has its bid (the highest card that doesn't win, leading low); in the forehead deal it bids 1 when every card it sees is 9 or lower, blind 0. Easy bids one off now and then and plays a random card half the time |
| `byggkasino.ts` | `ByggkasinoBot` easy/normal (Phase 14f). Normal takes the move that brings home the most (`worth`: the 10 of diamonds, the 2 of spades, aces, spades, every card, and a sweep); with nothing to take it builds (the build gathering most cards, then the highest value), otherwise lays out its least valuable card. Easy makes a random legal move half the time |
| `invariants.ts` | `checkTransition(before, after, events, registry, viewer?, action?)`: plain JSON; card conservation; zone sizes change only by card-move events; nothing hidden visible in a view (checked from zone visibility, independent of `viewFor`); `only` events reach no one else; no reaction open after all answered; no prompt outliving its step; rounds forward; full ranking at the end. `GAME_INVARIANTS.hollywood`: hand sizes per action (take +1, draw +1, buy +2, meld −n, lay off −1, discard −1), valid melds owned by players who laid down, no lay-off before laying down, buy limits, scores never down (unless a going-out bonus) and equal to the round log, six rounds. `GAME_INVARIANTS.skitgubbe`: burned cards never come back, face-down cards only go, face-up cards grow only in the swap, three in hand while the stock lasts, finished players hold nothing (but the skitgubbe), the last place is the skitgubbe. `GAME_INVARIANTS.vandatta`: at most 3 draws a turn, the suit to follow is a suit, nobody in the game on an empty hand during play, players out of the game hold nothing and are never on turn, totals never go down, nobody out under 100. `GAME_INVARIANTS.hjarter`: hand sizes stay within the extra cards, a trick never holds more than one trick can, every deal hands out 26 points (or a moon's share), points taken never go down within a deal. `GAME_INVARIANTS.trettioett`: 3 cards in every hand during play (4 between drawing and throwing), players out hold nothing and are never on turn, points never go up or below 0, no deal costs more than 2. `GAME_INVARIANTS.plump`: hands within one card of each other during play, fewer cards in the trick than players, never more tricks taken than the deal has, bids that never add up to the tricks once all are in, totals never down, and every deal scoring 0, 5 or 10–20. `GAME_INVARIANTS.byggkasino`: hands of at most 4, builds worth 2–16 with an owner who still holds a card to take them, piles never shrinking within a pack, totals never down, pack scores 0–40 |
| `fuzz.ts` | `junkAction`: malformed and near-miss actions; the engine must refuse them without throwing or changing state |
| `sim.ts` | `gameConfig(seed, i, options)` (player count, house rules, dealer, bots: all from the seed), `runGame` (bots act in random order, the host closes 20 % of buy questions as timeouts, optional fuzzing, invariants after every action, views checked after every fourth action with one viewer at a time in rotation, replay check at the end), `runSimulation`, `mergeReports` |
| `report.ts` | `formatReport` (win rates per bot, actions per game, average points, buys per round, rounds with a stock rebuild or nobody out), `BUDGET`, `overBudget`, `percentile` |
| `golden.ts` | 84 recorded games, 12 per game (Hollywood 4–6 players, Skitgubbe 2–4, Vändåtta 3, 5, 8, Hjärter 3–5, 31 2, 4, 7, Plump 3, 4, 6, Byggkasino 2–4 × normal, mixed, easy, random house rules) in `packages/bots/golden/`; `checkGolden` replays them and compares fingerprints of every event and the final state |

**CLI.** `pnpm sim` (`cli/sim.ts`; `--workers N` splits the games over processes by index, so the games and the results are the same), `pnpm perf`, `pnpm golden [--record]`. CI and the deploy workflow run 100 games with random house rules, a new seed per run.

**Hjärter (2026-12-26).** 10,000 games with random house rules and 500 fuzzed: 0 violations, all finished (normal wins 38.9 % of seats, easy 29.4 %, random 7.4 %); `applyAction` median ~0.11 ms; a game ~100 ms median, 470–720 actions by player count.

**31 (2026-12-26).** 10,000 games (3,000 with random house rules) and 300 fuzzed: 0 violations, all finished (normal wins about 48–50 % of seats, easy about 10 %, random about 2 %); `applyAction` median ~0.09 ms; a game ~50 ms median, 70–520 actions by player count (2–8).

**Plump (2026-12-26).** 10,000 games (3,000 with random house rules) and 300 fuzzed: 0 violations, all finished (normal wins about 38 % of seats, easy about 21 %, random about 5 %); `applyAction` median ~0.11 ms; a game ~100 ms median, 270–680 actions by player count.

**Byggkasino (2026-12-26).** 10,000 games (3,000 with random house rules) and 300 fuzzed: 0 violations, all finished; normal wins about two thirds of its seats against mixed tables; `applyAction` median ~0.4 ms (the move lists are the heaviest of the games), p99 ~2.7 ms; a game ~80 ms median.

**Vändåtta (2026-12-26).** 2,400 games with random house rules and 300 fuzzed: 0 violations, all finished (normal wins 44.7 % of seats, easy 13.3 %, random 2.8 %); `applyAction` median ~0.2 ms; a game ~340 ms median, 1,400–2,400 actions by player count. A table of only random players is never seated for Vändåtta (`gameConfig` makes one of them easy): random players draw whenever they may, so such games run past 20,000 actions.

**Skitgubbe (2026-12-25).** 10,000 games with random house rules: 0 violations, all finished (normal wins 49.6 % of seats, easy 36.8 %, random 13.1 %); 1,000 fuzzed games: 0 violations. `applyAction` median ~0.13 ms; a game ~21 ms median, 167–247 actions by player count.

**Results (2026-12-23).** 10,000 games with random house rules: 0 violations; 300 fuzzed games: 0 violations. **Performance (2-core cloud machine).** `applyAction` median ~0.13 ms (budget 1 ms). A whole game with bots ~0.5 s median (budget 1 s, PLAN §12: a Hollywood game is 1,000–1,900 actions, most of them answers to buy questions). Phase 5 sped up `viewFor` (copies plain data directly, asks `seenAt` once per zone) and caches Hollywood's meld hints.

## 4. Network (`@cards/protocol`, `@cards/net`, Phase 6)

Ported from brew (`PLAN.md` §6): a star around the host's device over a `Transport`; join link `#/join?r=<roomId>&k=<roomSecret>` and a 16-character join code; the full redacted view per change; seq/ack with resends; reconnect by token; build-ID check; TV spectators (`watch`); a lobby `peek`; backups and takeover for host migration. What changed for card games:

**Protocol (`packages/protocol/src/`).** `room.ts` as brew. `lobby.ts`: `LobbySettings = { game, houseRules, dealer, claimSeconds }` (`defaultLobbySettings(game)`: no changed rules, random dealer, 8 s); `settingsProblem(settings, registry)` checks the shape, a known game and its house rules against the game's metadata (via the engine's `resolveHouseRules`), so the protocol needs only engine types and functions; `seatRange` gives the chosen game's players. Lobby players have no colours. Bots: `easy` / `normal`. `messages.ts`: `PROTOCOL_VERSION` 1. Client actions are `step`, `commit`, `answerPrompt`, `react` and `arrange` (closing a reaction is the host's own); `state` messages carry `deadline: { reaction, msLeft } | null`.

**Runtimes (`packages/net/src/`).** Transports, timers, store (IndexedDB database `cards`), migration (`cards-backup`), peek and combine as brew. `HostRuntime` takes the registry; the game, seat range and house rules come from the lobby settings; `startGame` builds a `GameSetup` with the dealer and house rules.

- **Reaction timer:** after every change, a newly opened reaction (Hollywood's buy question) gets a timer of `claimSeconds` (none if null: "wait for everyone"); when it runs out the host applies `{ type: "closeReaction", player: "@host" }` through the same queue, so it is logged and replays match. Every `state` message carries the time left; `ClientRuntime` stores it as `deadline.at` on its own clock (no clock comparison between devices). A restored host or a successor taking over starts an open reaction's timer from the full time.
- **Computer players:** `botMove({ game, view, player, level, actions })`: the bot gets its player's view, never the state. The app keeps one bot instance per seat (bots may remember things). Reactions are answered after `botReactDelayMs` (300 ms), other moves after `botDelayMs` (900 ms). A bot that throws or picks an illegal move gets a safe fallback (the first listed option: for a buy question, "pass").

**Tests.** `transports.test.ts` (brew's, unchanged); `runtime.test.ts` (lobby, intents, reactions and deadlines, computer players, reconnects, migration, persistence); `integration.test.ts`, the Phase 6 acceptance: a whole six-player Hollywood game with a TV, contested buys, buy questions that time out, a player dropping and rejoining mid-question, and the host restarting mid-question; and a whole game with a host takeover mid-question and two host-run bots. Every raw message the TV receives is checked: no hand or stock card is ever shown or named.

## 5. Web app

Ported from brew's `apps/web` (Phase 7) and made game-generic.

- **Routing:** hash-based (`router.ts`, brew's): `#/`, `#/host`, `#/join`, `#/game`, `#/table`, `#/rules`, `#/history`, `#/gallery`; GitHub Pages has no SPA fallback, hence the hash. `App.tsx` lazy-loads the host and join pages (they bring the engine and the network code); the rules, history, gallery and TV pages are lazy-loaded too; an unknown route shows a "not found" page.
- **Games** (`games.ts`): the registry (`createRegistry()` from `@cards/games`), each game's player range and house-rule metadata, and the rules a game *features* among the main settings (Hollywood: `jokers`). Nothing in the lobby is game-specific: names, descriptions and rule texts come from the dictionaries by key.
- **Session** (`session/`): `session.ts` keeps the one network session outside React (`useSession()`): `startHosting` (a new room for the chosen game, or a resumed one from IndexedDB; the host's own UI is a client on a loopback, so host and players render the same lobby), `joinRoom`, `peekRoom` (the lobby before joining, for taken names), `watchRoom` (TV), host migration (`takeOverHosting`, `yieldHosting`). Computer players: `computerPlayers(roomId)` plugs `@cards/bots` `createBot(game, level, seed)` into the host's `botMove`, one brain per seat. `config.ts`: `net=tabs` (BroadcastChannel, for tests and development) or WebRTC with TURN from build-time env. `identity.ts`: the device's player token (per tab with `net=tabs`), the last name, the joined room. `prefs.ts`: the last settings per game (not the dealer), validated against the registry when read. `hooks.ts`: snapshots, wake lock, leave warning. `route.ts`: direct or TURN-relayed.
- **Lobby** (`lobby/`): `LobbyScreen` (status, notices, invite, players, settings, house rules, start bar), `PlayerList` (seat order by drag or arrows, remove), `AddBot`, `SettingsPanel` (game, first dealer, time to answer a buy, featured rules), `HouseRulesPanel` (generated from the game's metadata; standard marked; *Reset to standard*), `InvitePanel` + `TvInvite` (QR, code, copy/share), `DiagnosticsPanel` (signaling, peers, routes, wake lock, build). Pure helpers in `model.ts` (rule values and labels, answer-time choices, `canStart`, links) and `reorder.ts`.
- **i18n** (`i18n/`): typed sv/en dictionaries (Swedish default, choice in localStorage); tests check key and placeholder parity and that every game and rule has its texts. Keys: `game.<id>.name|blurb`, `hr.<id>.<rule>.title|help|<value>` (booleans use On/Off).
- **Device settings** (`settings/settings.ts`): sound, vibration, less motion (also from the system setting; puts `reduce-motion` on `<html>`), four-colour suits, hints for beginners (`cards.hints`, off by default; Phase 15), and the look (`cards.look`, default `illustrated`; puts `data-look` on `<html>`).
- **PWA** (`pwa/`, `sw/sw.js`, `public/manifest.webmanifest`, `public/icons/`): brew's service worker, generated by the `cards-sw` Vite plugin with the build ID and the precache list (pages network-first, files cache-first); the update notice shows only outside a game; install offer on the start page.
- **Art packs** (`art/`, Phase 8; ported design from brew, STYLE_GUIDE §2–3): `types.ts` (`ArtPack { face(), back(), swatch }`, the 250 × 350 card box, `LOOKS`), `suits.ts` (our four suit silhouettes and the pip layout), `classic.ts` (S, the default: cream cards, serif index, half-figure courts, jester), `standard.ts` (A, B, C from one `DeckStyle` each: jumbo index, emblem courts, own back and joker; also `indexOf` for E/Kn/D/K vs A/J/Q/K and `suitColor` for four-colour suits), `packs.ts` (`ART_PACKS`), `context.tsx` (`useArt()` = the look from the settings, or an `ArtProvider` override for previews). Packs return SVG markup strings, rendered once per card by `<Card>`.
- **Card components** (`cards/`): `Card` (`face size selected dimmed faceDown`, spoken name from `names.ts`), `Hand` (fan that fits its width, tap to select, drag or Alt+arrows to move, arrows to move the focus; cards placed by transform only, a dragged card moved without a render; `handSpacing`, `slotAtX`, `keyTarget`), `Pile` (stock/discard with count and stack height), `Meld` (set/run, joker meaning under the joker, tap target for laying off), `ContractBadge` (`contractText` builds "två stegar om fyra (olika färger)" from the contract data), `OpponentSeat`, `ScoreSheet`.
- **Theme:** `theme/tokens.css` holds the table tokens per look (`[data-look=…]` blocks; S and A share the root values), mapped into Tailwind v4 utilities in `index.css` together with the component classes (card shadow and selection, piles, badges, seats, score sheet). `theme/colorBlind.ts` (brew's) simulates colour-vision deficiencies for the gallery and tests; `theme/contrast.test.ts` checks WCAG AA per look. Fonts are self-hosted (`@fontsource`). UI primitives in `components/ui.tsx`.
- **Sound** (`sound/sounds.ts`, brew's engine): synthesised deal, draw, snap, shuffle, buy, goOut; plays only with the *Ljud* setting on.
- **Game screen** (`game/`, Phase 9): `GameScreen` replaces the lobby on the host and join pages once the game has started and picks the game's table (`hollywood/HollywoodTable`, `skitgubbe/SkitgubbeTable`, `vandatta/VandattaTable`, `hjarter/HjarterTable`; `GenericTable` lists legal actions as buttons for games without a table yet); `PromptSheet` answers any engine prompt. Hollywood: `hollywood/model.ts` (pure, tested against real games) turns the player's view and legal actions into the table (`tableOf`: hand, piles, seats, melds from zone layouts, contract, phase, what the player may do, the buy question), plus meld drafts (`layoutsOf`, `chosenLayout`, `draftsFromHint`), the contract checklist and hand sorting; `MeldBuilder` (drafts from selected cards or the engine's suggestion, joker meaning chooser, checklist), `BuyBar` (Köp/Passa with the countdown from the client's `deadline`), `events.ts` (announcements and sounds from events), `RoundEnd` (the last round's hands with a penalty per card, the next contract; closes on a tap or after 20 s), `EndScreen` (places with shared ties, the tie-break rule, the last round, the score sheet, *Spela igen* for the host = the `playAgain` lobby change). Every button maps to a listed action; listed payloads are sent as listed (`null` for draws).
- **Skitgubbe table** (`game/skitgubbe/`, Phase 14): `model.ts` (pure, tested against real games: `tableOf` = hand, seats with face-up cards and hidden counts, the pile, stock and burned counts, what must be beaten, the legal plays; `toggleCard` groups cards of one rank, `playFor`/`swapFor` match a selection to a listed payload, `sortedOrder` low to high as the game counts), `SkitgubbeTable` (others on top, stock / pile / burned in the middle, own face-up and hidden cards and the hand at the bottom; *Byt*/*Klar* in the swap, *Lägg*, *Chansa*, *Ta upp högen* in play; hidden cards are buttons when they are to be turned), `EndScreen` (finishing order, the skitgubbe), `SkitgubbeTv`, `events.ts`. Shared by both tables: `game/shared.tsx` (`TableProps`, the host's `StandIns`).
- **Vändåtta table** (`game/vandatta/`, Phase 14b): `model.ts` (pure, tested against real games: `tableOf`, `playsFor` = the listed plays for the cards chosen in tapped order and the *Lappen!* state, `callDue`, `lastDealOf` → Hollywood's `RoundSummary`, `sortedOrder`), `VandattaTable` (opponents via `OpponentSeat` with `badges`, `Middle` = stock, discard and the suit to follow with the direction; *Lappen!* toggle, *Lägg*, a suit chooser for an 8, *Dra (n/3)*, *Passa*; each deal's summary through `hollywood/RoundEnd` with its `title`/`continueLabel`), `EndScreen` (the engine's ranking with totals), `VandattaTv`, `events.ts`.
- **Hjärter table** (`game/hjarter/`, Phase 14c): `model.ts` (pure, tested against real games: `tableOf`, `passTarget`, `playFor`, `cardsToPlay`, `ledSuit`, `sortedOrder`), `HjarterTable` (opponents with points taken this deal as badges, `TrickView` = the trick with each card under its player's name, or the last trick faded; the passing panel *Ge bort (n/3)* that commits three chosen cards; *Lägg*), `DealEnd` (points taken and scored, the moon, the score sheet), `EndScreen`, `HjarterTv`, `events.ts`.
- **31 table** (`game/trettioett/`, Phase 14e): `model.ts` (pure, tested against real games: `tableOf` with the hand value, the draw/knock/discard choices and the seats' notes, `lastDealOf`, `valueText` for 30½, `sortedOrder`), `TrettioettTable` (opponents with points and *knackade*, *på gränsen*, *ute* as badges; `Middle` = stock, pile and the last turns left; *Dra från talongen*, *Ta från högen*, *Knacka*, *Kasta* with one chosen card; the hand's value over the hand), `DealEnd` (why the deal ended, every hand face up with its value, who lost and who is out), `EndScreen` (the pot), `TrettioettTv`, `events.ts`.
- **Plump table** (`game/plump/`, Phase 14d): `model.ts` (pure, tested against real games: `tableOf` with bids, tricks, plumps, the forbidden number, the forehead cards (`shown`) and my unseen card (`hidden`), `lastDealOf`, `ledSuit`, `sortedOrder`), `PlumpTable` (opponents with *bud n · m stick*, forehead cards under the seats, `TrickView`, the bid panel 0…n with the forbidden number disabled and named, *Lägg* or *Lägg ditt kort*), `DealEnd` (bids, tricks, points and plumps, the score sheet with the cards per deal as row labels and "plump" for a 0), `EndScreen`, `PlumpTv`, `events.ts`. `ScoreSheet` gained `rowLabels` and `zeroText`.
- **Byggkasino table** (`game/byggkasino/`, Phase 14f): `model.ts` (pure, tested against real games: `tableOf` with loose cards, builds and the listed moves; `takeFor`, `buildsFor`, `mayLay` match a chosen hand card and table items to exactly one listed move; `usable` dims table items no move with that card uses; `playable`, `lastPackOf`, `sortedOrder`), `ByggkasinoTable` (`TableView`: loose cards and builds as `data-card-control` buttons while a hand card is chosen; *Ta*, *Bygg n* (one per value), *Lägg ut*), `PackEnd` (`PackTable`: cards, spades, aces, casinos, sweeps, last take and points per side; the score sheet), `EndScreen`, `ByggkasinoTv`, `events.ts`.
- **History** (`history/history.ts`, `#/history`; ported from brew, game-generic): every finished game this device played (game, players, totals, places, bots, this player) in IndexedDB `cards-history`, saved once by `GameScreen`; stats (played, wins, win rate, average place, the current and the longest win streak; best total — lowest in Hollywood, Vändåtta and Hjärter — and average only for one game at a time and never for Skitgubbe), over all games or one game picked with a row of buttons (Phase 15); at most 200 games.
- **Hints** (`game/hints.tsx`, Phase 15): with the setting on, `HintLine` under each table's status asks the normal computer player (`createBot`) what it would do from this player's own view and legal actions, and `describeHint` puts the move into words per game (`hint.*` strings). Nothing is hinted that the player couldn't see.
- **Illustrated look** (`art/illustrated.ts`, Phase 15): *Svensk klassisk, illustrerad*, the fifth entry of `LOOKS` and `DEFAULT_LOOK` since 2026-12-26 (table colours as S) — worn paper, engraved pips with a sheen, shaded court figures in a gilt frame with indices sized for a fanned hand, the wreathed aces, the S jester as joker. Approved on `docs/design/style-board-illustrated.html`, made from the real packs by `apps/web/scripts/style-board-illustrated.ts`.
- **Liveness and stand-ins** (host runtime, Phase 12): the host tracks when it last heard from each peer; a seated device silent for `playerTimeoutMs` (12 s; clients ping every 3 s) counts as disconnected until it speaks again. A person away mid-game for `standInAfterMs` (2 min) gets `canStandIn` in the lobby view; the host's `standIn` lobby change puts `standIn: "normal"` on their player record, and the bot loop plays that seat like a computer player's until they're back (hello or any message) or the host stops it. The record is saved and backed up; `adoptBackup` clears it on the new host's own seat.
- **Robustness on the game screen** (Phase 12): `GameScreen` shows the reconnect notice, the host-handover note (`session.note`, dismissable) and the host's save error over the table, and passes **Anslutning** (`DiagnosticsPanel`) into the game menu (`TableProps.menuExtra`). Updates are offered only where `mayOfferUpdate(route)` allows (never in a room).
- **Card material** (`art/material.tsx`, Phase 11b): the shared finish laid over every face and back in `Card`; `ensureCardDefs` puts the gradients and patterns into the page once and `backSymbol` draws each look's back once as a `<symbol>` that every back `<use>`s (outside a browser, cards draw everything themselves).
- **Rules and menu** (`rules/quickRef.ts`, `help/Help.tsx`, `#/rules`; Phase 11): the rules in brief per game and language (our own words; same sections in sv and en, tested), `ContractTable` and `PointsTable` built from the game's data, `ChangedRules` from the room's house rules, and `HelpSheet`, the in-game menu (a modal dialog using `components/useDialog.ts`: focus in, Escape, focus back) that also holds the device settings.
- **Accessibility** (Phase 11): card drawings inside a named control are `decorative` (hidden); card controls carry `data-card-control` (the one scoped exception in the axe scans, `e2e/axe.ts`); the hand is one tab stop with arrow keys (`keyTarget`). Vibration patterns live in `HollywoodTable` (turn, buy question, round end, game end).
- **TV mode** (`#/table`, `pages/TablePage.tsx`, Phase 10b; brew's): `TablePage` reads the room from the link and calls `watchRoom` once; `TableScreen` shows the join QR code and the players before the start, then the game's TV table (`game/hjarter/HjarterTv.tsx`: seats with points taken, the trick large, deal summaries; `game/vandatta/VandattaTv.tsx`: seats, the discard pile and suit large, each deal's hands revealed; `game/skitgubbe/SkitgubbeTv.tsx`: every seat's table cards large, the pile, what happened; `game/hollywood/HollywoodTv.tsx`: the phones' table model with no seat, so nothing to press; round summary with a card-by-card reveal; end screen without *Spela igen*). The host sends a TV the spectator view and spectator-redacted events only (§3.3). `.tv-zoom` scales the table on big screens.
- **Gallery** (`#/gallery`, `pages/GalleryPage.tsx`): every card and table piece in every look, with look and four-colour switches and greyscale/CVD views.
- **Build ID:** `src/build.ts` reads `__CARDS_BUILD__` (the commit in CI, one ID per dev-server start); clients of another build are turned away ("version").
- **Tests:** unit tests render components to static markup (`react-dom/server`) in Node; Playwright (`e2e/`) runs the built site on phone, iPhone and desktop profiles: four `net=tabs` tabs make a Hollywood room, change settings and house rules, and start; whole rounds and a six-round game played by the UI bot (`e2e/play.ts`: only visible buttons; buys every fourth question); computer players; a contested buy; round 6; TV; axe scans; resilience (reloads, a frozen host, takeover, stand-ins); speed (`perf.spec`). `e2e/scenario.ts` opens a saved game at a chosen moment (built by the engine's bots, restored by the host page from IndexedDB), for moments a UI-driven test can't afford to play to. `e2e/skitgubbe.spec` (with the driver `e2e/sg.ts`): three tabs swap and play, a TV follows a game, and (`@long`) a whole game to the skitgubbe; `e2e/vandatta.spec` (driver `e2e/va.ts`) the same for Vändåtta; `e2e/hjarter.spec` (driver `e2e/hj.ts`) for Hjärter, with a 3-player game checking the two-card first trick; `e2e/trettioett.spec` (driver `e2e/tt.ts`) for 31: three tabs draw, discard and knock to the deal's end; `e2e/plump.spec` (driver `e2e/pl.ts`) for Plump: three tabs bid (the dealer's forbidden number is checked) and play, and a whole game with the forehead deals; `e2e/byggkasino.spec` (driver `e2e/bk.ts`: a hand card, then table items one at a time and together, until *Ta* or *Bygg* is enabled) for Byggkasino: two tabs take and build, a TV, a whole game to 16 and a 4-player partnership pack. `@long` tests run on desktop only.

## 6. Quality gates

| Gate | Tool | Where |
|---|---|---|
| Lint + format | Biome | `pnpm lint` |
| Types | TypeScript `tsc -b` (strict) | `pnpm typecheck` |
| Purity (engine, cardlib, games, bots) | `scripts/check-engine-purity.mjs` (also bans timers) | `pnpm check:purity` |
| Package boundaries | `scripts/check-boundaries.mjs` | `pnpm check:boundaries` |
| Repo hygiene (no `docs/images/`, no `.env`) | `scripts/check-repo.mjs` | `pnpm check:repo` |
| Unit tests | Vitest (root `vitest.config.ts`: `packages` and `web` projects) | `pnpm test` |
| Coverage | `@vitest/coverage-v8`: ≥ 90 % lines/statements/functions, ≥ 85 % branches overall; cardlib and games 100 % functions | `pnpm test:coverage` (part of `pnpm check`) |
| E2E | Playwright against `vite preview` (Pixel 7, iPhone 14 in Chromium, desktop) | `pnpm e2e` |

**CI:** `.github/workflows/ci.yml` runs `check` and `build` on pull requests and non-main branches. `deploy.yml` runs `check` and `build` on `main` (with the `TURN_*` secrets as `VITE_TURN_*`), then deploys `apps/web/dist` to GitHub Pages. `e2e.yml` runs the browser tests without `@long` on every push to main and every pull request (under 10 minutes), and all of them nightly and by hand.

## 7. Pinned tool versions (Phase 0, 2026-12-20)

Same versions as brew. Exact versions are pinned in the `package.json` files (`.npmrc` sets `save-exact=true`); `pnpm-lock.yaml` locks the rest.

| Tool | Version |
|---|---|
| Node.js | 24 LTS (`.nvmrc`; ≥ 22 supported) |
| pnpm | 10.28.0 (`packageManager`) |
| TypeScript | 7.1.2 (native compiler) |
| Vite | 8.4.4 |
| @vitejs/plugin-react | 6.3.1 |
| React / React DOM | 19.3.1 |
| Tailwind CSS (+ @tailwindcss/vite) | 4.3.5 |
| Biome | 2.6.11 |
| Vitest (+ @vitest/coverage-v8) | 5.1.2 |
| fast-check | 5.0.1 |
| Immer (engine) | 11.2.15 |
| tsx | 4.23.16 |
| Playwright | 1.66.1 |
