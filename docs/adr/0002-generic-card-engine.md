# ADR 0002: A game-agnostic card engine: zones with declared visibility, game modules, turns and reactions

- **Status:** Accepted (2026-12-20, Phase 2)
- **Deciders:** the owner (asked for a general engine, Hollywood first, Skitgubbe second), with the implementing agent

## Context

Brew's engine is built around one game's components (chips, bags, cauldrons, a supply). This project needs one engine for several card games, starting with **Hollywood** (contract rummy, 4–6 players, claiming the discard out of turn) and **Skitgubbe** (shedding, 2–4 players, face-down table cards nobody may see, burning the pile, players finishing one by one). Card games hide far more than brew: every hand, the stock order, face-down cards.

## Decision

1. **Keep brew's engine patterns:** a pure reducer `(state, action) → (state', events)` with Immer; plain-JSON state; the seeded xoshiro128** RNG in state (`rng.ts` ported unchanged); a per-round step pipeline with `auto`, `simultaneous`, `sequential` and `lockstep` steps, `sync`, and insert/replace/wrap patches (now "extensions"); queued prompts routed to the step that raised them; a kernel as the only mutator, emitting an event per change; untrusted-input checks (`MALFORMED_ACTION`, own-key player lookup); `replay`.
2. **Cards and zones replace chips and player areas.** Cards are immutable records (`face` is game-defined JSON). Zones hold ordered card IDs and declare a **visibility**: `hidden`, `owner`, `blind`, `public`, `top`, `secret`. `where` maps each card to its zone (conservation is checked by `cardProblems`).
3. **Views and events are derived from visibility.** `seenAt(zone, index)` is the single rule; `viewFor` shows a card's ID and face only to viewers who may see it, and `cardsMoved`/`cardsRevealed` events carry a `seenBy` that `eventsFor` uses to strip IDs and faces. **Card IDs count as secret**, because they are assigned in creation order and would reveal faces.
4. **Game modules** (`GameModule`) supply setup, steps, round start/end, game-over and ranking, house-rule metadata (allowed values + default, from which lobby panels are generated) and a public view hook. The engine contains no game rules; `miniCards` (a made-up test game) exercises every feature both real games need.
5. **New step kind `turns`:** an open-ended turn loop for the classic "your turn" structure; the game passes the turn (`endTurn`, skipping finished players) and ends the step (`completeStep`). Brew's `sequential` (each player once) is kept.
6. **Reactions** (a "reaction window"): a step may invite players to answer during someone else's turn. Step actions wait until it closes; it closes when everyone answered or when the **host** sends `closeReaction` (a timeout). The timeout is an action in the log, so the engine never reads a clock and replays stay exact. It is called *reaction* in code because the purity check bans the word "window" (brew lesson).
7. **Finishing players and rankings:** `finishPlayer` records a place and removes the player from turns and future steps; `ranking` returns places with ties. Hollywood ranks by points, Skitgubbe by finish order.
8. **Hand order is free:** `arrange` reorders a player's own hand at any time and never affects play.

## Amendment (2026-12-21, Phase 2b)

Three more games (Vändåtta, Hjärter, Plump; `PLAN.md` §9e–§9h) needed four generic additions, now in the engine:

- **`others` visibility:** everyone except the owner (spectators included) sees the faces: Plump's "forehead" card. `seenBy` lists may therefore contain `"spectator"`, which is reserved and can't be a player ID.
- **Direction of play** (`direction`, `reverseDirection`, `setDirection`): turn order, `endTurn`, `nextActive`, `nearestAfter` and step `involved` order follow it; the deal itself still passes left. For Vändåtta's jokers.
- **Knockouts** (`eliminatePlayer`, places counted from the bottom; `resetFinished` for games where finishing is per deal): knocked-out players are never active again. For Vändåtta's 100-point limit.
- **Free-form lockstep commits** (`validateCommit` + optional `commitHint` instead of listing `commitOptions`): hidden simultaneous choices such as passing 3 cards in Hjärter or secret bids in Plump.

## Consequences

- Hollywood's claim (nearest in turn order, `nearestAfter`) and Skitgubbe's blind cards, pile burns and play-again map onto these primitives without engine changes; Phases 4 and 14 will confirm.
- The privacy guarantee is testable: the property tests walk every view and every event of random games and fail if any viewer gets a card ID it may not see. Three planted bugs (hands public, a stale `where`, unredacted events) were each caught.
- Step actions must be listed by `actions()` to be accepted (with their payloads, or free-form when a step validates them itself, e.g. a Hollywood meld). This doubles as the UI's and bots' source of truth.
- Events are game-defined beyond the engine's own; any event revealing hidden information must be addressed with `only` or go through a card move.
