# ADR 0003: The game-module API, final after a second game

- **Status:** Accepted (2026-12-25, Phase 14)
- **Deciders:** the implementing agent, under the owner's Phase 14 brief ("the second game proves the engine is general")

## Context

ADR 0002 designed the engine against Hollywood, Skitgubbe and a made-up test game, and Phase 2b added what the later games need. Until a second real game was written, the API was only a design. Phase 14 wrote Skitgubbe (Vändtia), which is unlike Hollywood in almost every way:

| | Hollywood | Skitgubbe |
|---|---|---|
| Players | 4–6 | 2–4 |
| Rounds | 6, scored | 1, no points |
| Deck | 2 packs + jokers | 1 pack |
| Structure | draw / play / discard turns, a buy question out of turn | play-or-take turns, a swap phase where everyone acts at once |
| Hidden cards | hands, the stock | hands, the stock, face-down table cards the owner can't see either |
| Ending | someone goes out each round; lowest total wins | players finish one by one; the last one is the loser |

## Decision

The game-module API stays as it is. **Skitgubbe needed no engine change**: `packages/engine` is byte for byte what it was before Phase 14, and Hollywood's twelve golden replays are unchanged. The API is now considered final for the games planned (14b–14d). Further changes need a new ADR.

A game module (`GameModule`, `packages/engine/src/registry.ts`) is:

- `id`, `players {min, max}`, `rounds` (a number, or null with `isGameOver`), and `houseRules` (`HouseRuleMeta`: key, allowed values, default, source question). The lobby builds its settings from these, and the web app needs only strings (`hr.<game>.<key>.*`).
- `setup(ctx)`: creates zones (with a visibility) and cards, once per game.
- `steps`: an ordered pipeline of `StepDef`s of the kinds `auto`, `simultaneous`, `sequential`, `lockstep` and `turns`. Each lists legal `actions(ctx, player)` as descriptors with explicit payloads, and handles `onAction`. `appliesTo` switches a step on or off by house rule (Skitgubbe's swap phase).
- Optional `roundStart`, `roundEnd`, `isGameOver`.
- `ranking(ctx)`: places, best first, ties allowed. Hollywood ranks by points; Skitgubbe by `finished` (set through `finishPlayer`).
- Optional `view(ctx, viewer)`: public extras for the UI (Hollywood: the contract; Skitgubbe: the phase, what must be beaten, each player's source, the skitgubbe).

What made a second game cheap, and should be kept:

1. **Legal actions with explicit payloads.** Every button in both UIs maps to a listed payload (`play` lists each legal card set). Bots, the fuzzer, the UI and the simulation all use the same lists, so none of them needs rules of its own.
2. **Visibility on zones, not on code paths.** `blind` (face down, unseen even by the owner) gave Skitgubbe's table cards without any special case, and the existing leak check (`leaks`) covered them at once.
3. **Per-game data in `playerData`, `stepData` and `gameData`.** Skitgubbe keeps its slot layout, the "play again" flag and the SG-23 exemption there.
4. **Generic tooling.** The simulation runner, invariants, fuzzing and golden replays took a new game by adding one entry each (`BOT_KINDS`, `GAME_INVARIANTS`, `goldenConfigs`). The web app took a table component, a TV component and strings (`TABLES`, `TablePage`, `rules/quickRef.ts`).

## Amendment (2026-12-26, Phase 14b)

Vändåtta, the third game, needed no engine change either: elimination at 100 (`eliminatePlayer`), endless deals (`rounds: null` with `isGameOver`), the jokers' change of direction (`reverseDirection`) and blocking all came from Phase 2b's additions. One pattern is worth noting for later games: because only the player in turn may act in a `turns` step, choices that belong to a move (the suit for an 8, the ace's follow-up, saying "lappen") travel in the move's payload, and the module lists every combination.

## Amendment (2026-12-26, Phase 14c)

Hjärter, the fourth game, needed no engine change either. Its passing is a `lockstep` step with free-form commits (`validateCommit` + `commitHint`, from Phase 2b), the first step of that kind in a real game: cards chosen by everyone at once and unseen, moved only when all have committed. Endless deals (`rounds: null`), ranking with shared places, and the trick loop as a `turns` step with `setTurn` to the trick's winner came from the existing API.

## Amendment (2026-12-26, Phase 14e)

31, the fifth game, needed no engine change. Points that run down ("lives") are the engine score counted down from the start value set in `setup`; knock-outs use `eliminatePlayer`, as in Vändåtta. The last round after a knock is step data (who still has a turn) in a `turns` step, and a 31 in the dealt hand skips the play step through `appliesTo`.

## Amendment (2026-12-26, Phase 14d)

Plump, the sixth game, needed no engine change. It is the first game to use `others` visibility (the forehead deal: everyone but the owner sees the card) and to switch a zone's visibility per deal (`setVisibility` in the deal step). Simultaneous bids are a `lockstep` step with listed commits, followed by a `turns` step that runs only when the dealer must change their bid (`appliesTo`).

## Amendment (2026-12-26, Phase 14f)

Byggkasino, the seventh game and the first fishing game, needed no engine change either. Builds are zones created and removed during play (`createZone`, `setZoneData`, `removeZone`), with their value and owners as zone data; captures are step actions whose listed payloads are objects (the hand card and the table items taken), compared as JSON.

## Consequences

- A new game is a module in `packages/games/src/<game>/` plus RULES_SPEC and OPEN_QUESTIONS, spec-sync tests, a bot, a table and TV view, strings and a quick reference. No engine, protocol or network code changes.
- Shared web pieces moved to `apps/web/src/game/shared.tsx` (`TableProps`, the host's stand-in controls). `Pile` got an optional `caption` for games whose words differ.
- The simulation found four Skitgubbe problems that unit tests had missed: a go-out restriction that left a player with no legal action; an endless loop that the same restriction allowed between two players (fixed by SG-23, which awaits the owner); a glass 7 that couldn't be played on higher cards; and computer players passing the same cards round for ever (fixed in the bot). For the next games, run at least 10,000 simulated games with random house rules before building the UI.
