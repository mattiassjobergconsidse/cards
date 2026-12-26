# PROGRESS.md — session log (append-only, newest at the bottom)

Each session adds one entry: date, phase, what was done, deviations from the plan, known issues, tips for the next agent.

---

## 2026-12-20 — Planning (before Phase 0)

- Studied brew (`C:\wamp64\www\brew`): PLAN, AGENTS, ARCHITECTURE, ADRs, engine, protocol, net, bots and web structure.
- Wrote `PLAN.md`: a game-agnostic card engine (cards, zones with visibility, game modules, reaction windows), what is ported from brew (§9b), the Hollywood rules analysis with 29 open questions (§9c), phases 0–15.
- Owner: name **Cards** (en) / **Kort** (sv); repo `mattiassjobergconsidse/cards`, branch `main`; Pages source = GitHub Actions; TURN secrets added (same Metered relay as brew). The nested `cards/cards/.git` was removed.

## 2026-12-20 — Phase 0 (bootstrap from brew)

**Done**
- pnpm workspace with `packages/{engine,cardlib,games,bots,protocol,net}` and `apps/web`. Each package has a placeholder export (imported along the dependency chain, so the wiring is real) and a test.
- Ported from brew: `.editorconfig`, `.gitattributes`, `.gitignore`, `.npmrc`, `.nvmrc`, `biome.json`, `tsconfig.base.json`, `pnpm-workspace.yaml`, `scripts/lib.mjs`, `CLAUDE.md`, the three workflows, `router.ts` (+ test), `build.ts` (+ test, constant renamed `__CARDS_BUILD__`), `vite-env.d.ts`, Playwright config.
- Adapted check scripts:
  - `check-engine-purity.mjs`: engine, cardlib, games, bots; additionally bans `setTimeout`/`setInterval` (timeouts are host system actions);
  - `check-boundaries.mjs`: the §4 rule, `net` tests may use cardlib/games/bots;
  - `check-repo.mjs`: no `docs/images/` and no `.env` files tracked.
  - Purity and boundaries were verified to fail on a planted `Math.random` and a planted `engine → net` import.
- `vitest.config.ts`: coverage over all packages; cardlib and games need 100 % functions.
- `apps/web`: Vite 8 + React 19 + Tailwind 4, `base: '/cards/'`; temporary felt tokens; placeholder home page (title "Kort", three fanned cards, *Skapa spel* / *Gå med i spel*); placeholder pages for every route; own SVG favicon.
- Playwright smoke tests (home page, routes, 404) on phone, iPhone and desktop: 6 passing.
- `pnpm check` and `pnpm build` green (12 unit tests, 100 % coverage of the skeletons).
- Docs: `AGENTS.md` (brew's, adapted), `docs/ARCHITECTURE.md`, `docs/adr/0001-reuse-brew-architecture.md`, this file.

**Deviations / notes**
- `pnpm sim`, `pnpm perf` and `pnpm golden` are **not** in the root scripts yet: their code (brew's `packages/bots/cli`) is ported in Phase 5, which adds the scripts.
- Fonts: no `@fontsource` packages yet; the temporary tokens use system fonts. Phase 8 chooses fonts with the style guide.
- `e2e.yml` only runs by hand (`workflow_dispatch`) until Phase 13 restores its push/pull-request triggers.
- No service worker yet (brew's `sw/sw.js` and its Vite plugin come with the app shell port in Phase 7).
- Built and tested in the cloud workspace (Linux) and copied into the owner's folder; the owner pushed from Windows.

**Verified**
- The owner moved the protected files (`.github/workflows/*.yml`, `.npmrc`) from `_setup/` into place, pushed, and the Pages deploy went green; the live site shows the placeholder (checked 2026-12-20). Note for agents: remote tools can't write `.github/workflows/` or `.npmrc` in the owner's folder; hand such files over through `_setup/` with move instructions.

**Next**
- Phase 1 (Hollywood rules spec) needs the owner's answers to `PLAN.md` §9c; Phase 2 (engine core) can start in parallel.

## 2026-12-20 — Second game chosen: Skitgubbe

- Owner gave the rules of **Skitgubbe** (2–4 players, shedding) as the second game. `PLAN.md`: §1 updated, new **§9d** (rules summarised in our own words, 18 open questions SG-1…SG-18 with proposed defaults, and the engine needs it adds), Phase 14 is now "Skitgubbe", Phase 2 got a checklist item for those needs, `blind` zone visibility added to §5.2.
- The biggest open point is **SG-1**: the text says the game has two parts but only describes shedding (with table cards, like *Vändtia*); the classic first part (winning cards in tricks) isn't described. Proposed default: one continuous game. The owner should confirm before Phase 14.

## 2026-12-20 — Phase 2 (generic card engine core)

**Done**
- `packages/engine`: `types.ts`, `rng.ts` (brew, unchanged, with its test), `seats.ts` (brew's, now taking the seat order directly; added `distanceAfter`, `nearestAfter`, `nextActive`), `contexts.ts`, `registry.ts`, `kernel.ts`, `prompts.ts`, `engine.ts`, `view.ts`, `index.ts`. API and design in `docs/ARCHITECTURE.md` §3 and `docs/adr/0002-generic-card-engine.md`.
- Zones with six visibilities (`hidden`, `owner`, `blind`, `public`, `top`, `secret`); card IDs are hidden together with faces; card-move events carry `seenBy` and are redacted by `eventsFor`.
- Step kinds `auto`, `simultaneous`, `sequential`, `lockstep` (ported) and the new `turns`; reactions (claims out of turn) closed by the players or a host `closeReaction` timeout; prompts `chooseOne`, `chooseNumber`, `confirm`, `chooseCards`, `chooseZone`; `arrange` for hand sorting; finishing players and rankings with ties; game extensions (insert/replace/wrap steps).
- `src/__tests__/miniCards.ts`: a made-up test game covering every feature Hollywood and Skitgubbe need; `__tests__/play.ts` plays random legal games.
- Tests: 81 in total (engine 76): unit tests per module plus `properties.test.ts` (40 random games per run: invariants after every move, privacy of every view and event, exact replay). Mutation-checked with three planted bugs, each caught. Coverage 97.6 % statements, 93 % branches, 100 % functions.

**Deviations / notes**
- **"Reaction", not "reaction window", in code:** the purity check bans the word `window` anywhere in engine source (comments too; a brew lesson), so the concept is `reaction` / `openReaction` / `closeReaction` / `REACTION_OPEN`. `PLAN.md` updated (`closeWindow` → `closeReaction`, `arrangeHand` → `arrange`).
- Event audience field is `only` (not `to`, which card moves use for the destination zone).
- A new step kind `turns` was added (not in brew) for "your turn" loops; brew's `sequential` remains for each-player-once steps.
- Step actions are only accepted when the step's `actions()` lists them (with the payload, or without a payload list for free-form payloads). This is stricter than brew and makes `legalActions` the single source of truth.
- The property test found a real hole in the test game (a player could give away their last card and be left with no move); fixed in `miniCards`, not the engine.

**Tips for the next agent**
- Phase 3 (`cardlib`) can start now; Phase 1 (Hollywood rules) needs the owner's answers to §9c.
- A new game: copy the shape of `miniCards` (zones in `setup`, gather + shuffle in `roundStart`, a `turns` step with a `phase` in step data) and play it with `__tests__/play.ts`-style random games before writing UI.

## 2026-12-20 — Open questions checked against outside sources

- **Hollywood (§9c):** the owner's text is word for word a 2013 one-page sheet from a Swedish veterans' club, so it can't answer more than it says. Longer Swedish write-ups and the contract-rummy family confirm: the first card is turned **face up** (HW-2), every turn **ends with a discard** (HW-3), a joker count of 4–6 by player count (HW-1), laying off in the same turn (HW-8), an empty stock is refilled from the discard pile keeping its top (HW-23), no round-the-corner runs (HW-18). Buying out of turn with a penalty card and nearest-in-rotation priority matches the contract-rummy "May I?" rule (HW-10). The rest have no source and keep their proposed defaults.
- **Skitgubbe (§9d):** the rules described are **Vändtia** ("Spansk Skitgubbe"), not classic two-phase Skitgubbe, which **resolves SG-1** (one continuous game, no trick phase). Defaults changed to match the sources: swapping hand ↔ face-up cards before play allowed (SG-3); after a 2 the next player plays anything (SG-6); taking the pile voluntarily allowed (SG-11). New options from the sources: 7 "glass" (SG-19), no going out on 2/10 (SG-20), how face-down cards are turned (SG-21), lowest card starts (SG-22); naming question SG-0.
- The owner still confirms both tables in Phase 1 / Phase 14.

## 2026-12-21 — Three more games planned: Vändåtta, Hjärter, Plump

- Owner gave rules for **Vändåtta** (Swedish Crazy Eights), **Hjärter** (Hearts) and **Plump** (bid-exactly tricks). `PLAN.md`: new §9e–§9g (rules in our own words, open questions VA-1…16, HJ-1…11, PL-1…11 with proposed defaults, and what pagat.com, Store norske leksikon, Wikipedia and SPF Seniorerna's Plump rules say), §9h (engine needs), **Phase 2b** (engine additions), Phases **14b–14d** (one per game), Phase 3 now includes trick and shedding helpers.
- Engine gaps found (Phase 2b): an `others` visibility (Plump's forehead deal), reversing the direction of play (Vändåtta jokers), eliminating players from a multi-deal game with places from the bottom (Vändåtta at 100), and free-form hidden lockstep commits (passing 3 cards in Hjärter, secret bids in Plump). Everything else fits the Phase 2 engine.
- Notable differences between the owner's rules and the sources: Vändåtta penalty values (owner 25/15/10/5 vs pagat 10/5/1) and game end (owner: out at 100; pagat: N deals); Hjärter pass order (owner right-first, pagat left-first) and breaking hearts (not in the owner's text); Plump zero-bid score (owner 10, SPF 5) and deal sequence (owner 10→1, SPF 10→1→10). Owner's versions are the defaults, the others options.

## 2026-12-21 — Phase 2b (engine additions for the later games)

**Done**
- `others` visibility (everyone but the owner, spectators included); `"spectator"` is now a reserved viewer ID, rejected as a player ID.
- Direction of play: `direction` in state, `reverseDirection()`/`setDirection()`; `turnOrder`, `nextActive`, `nearestAfter`, `distanceAfter`, `endTurn` and step `involved` order follow it (new `nextInDirection` in `seats.ts`); `leftOf`/`rightOf` and the passing of the deal stay geometric (left).
- Knockouts: `eliminatePlayer()` (place from the bottom, never active again), `resetFinished()`; `PlayerState.eliminated`, shown in views.
- Free-form lockstep commits: `validateCommit` + optional `commitHint` (the commit descriptor then has a `hint` instead of `payloads`).
- miniCards uses all four: a forehead card each, a 6 reverses play, the worst player of round 1 is knocked out, a hidden one-card swap step. Existing tests adapted to the extra step and cards.
- New tests: seats in both directions, kernel tests per addition, free-form commits, forehead views and events, property invariants (eliminated players never act, distinct places, valid direction), and a coverage test that random games really reach every feature. Mutation-checked with three more planted bugs, each caught.
- `pnpm check` green: 93 tests, 97.8 % statements, 94.3 % branches, 100 % functions.

**Notes**
- The dealer always passes to the left even when play is reversed (as at a real table); a game that wants otherwise can set the direction in `roundStart`.
- miniCards resets the direction and finishing places at each round start; real games decide for themselves.

## 2026-12-21 — Phase 3 (`@cards/cardlib`)

**Done**
- `cards.ts` (deck, names, codes, sorting), `values.ts` (value tables), `melds.ts` (sets, runs, jokers, layouts, laying off, layout validation; every Hollywood meld option HW-15…HW-21, HW-18 as `MeldRules`), `contract.ts` (`findContract`, `missingCards`), `tricks.ts` (follow suit, trick winner), `shedding.ts` (Vändåtta-style matching). API in `docs/ARCHITECTURE.md` §3b.
- Tests: 55 in cardlib (147 in the repo): Hollywood examples for each round, brute-force references (run layouts by trying every ordering, contracts by trying every assignment of cards to parts, missing cards by trying every addition), a speed budget test. 10,000-run comparisons clean. Planted bugs caught (3 of 4; the 4th, the memo ignoring used suits, is equivalent in practice and the key is kept anyway).
- `pnpm check` green: statements 98.1 %, branches 94.9 %, functions 100 %.

**Deviations / notes**
- `bestPartial` became `missingCards` (how many cards short, with placeholders showing which cards, and which hand cards are useless).
- `assignJokers`/`canExtend`/`extend` became `runLayouts` (all layouts, i.e. all joker meanings), `extendMeld` and `isValidLayout`.
- Performance: the first version took up to 8 s in `missingCards`; four proved-safe cuts (size bound, placeholders only where no real card, one order for identical parts, failure memo) brought `findContract` to median 0.09 ms / max 25 ms and `missingCards` to median 0.8 ms for rounds 1–5. With `useAllCards` (round 6) `missingCards` can still take ~1 s for 18-card hands: Phase 5's bots should use `findContract` there, or this gets optimised then.
- The speed budget lives in `src/perf.test.ts`, timed with Node's clock declared locally (the purity check bans other clocks); no separate `pnpm perf` script until Phase 5 ports brew's.
- The Hollywood rules and contracts used in tests are the *proposed* defaults (`src/__tests__/fixtures.ts`); the real data moves into the Hollywood module after Phase 1.

## 2026-12-21 — Phases 1 and 4 (Hollywood rules and game module)

**Done**
- Phase 1: `docs/rules/hollywood/RULES_SPEC.md` (rule IDs, contract and penalty tables, worked examples) and `OPEN_QUESTIONS.md` (all 29 decisions, owner accepted the defaults; house-rule table). Data in `packages/games/src/hollywood/data/` (`contracts.ts`, `penalties.ts`, `houseRules.ts`). Spec-sync tests compare the tables with the data; planting a wrong joker penalty or a wrong default makes them fail.
- Phase 4: the `hollywood` module (setup, deal, draw, buying as a reaction, contract melds, laying off, jokers incl. the swap house rule, round 6, stock refills, scoring, ranking, view extras) registered in `@cards/games` (`GAMES`, `GAME_IDS`, `createRegistry`). Architecture in `docs/ARCHITECTURE.md` §3c.
- Tests: 75 in games (222 in the repo): one `describe` per rule ID, every house-rule key in default and alternative (a test checks the list is complete), full six-round games for 4, 5 and 6 players with replay, move-by-move invariants (conservation, hidden hands, buy limits). Planted bugs (wrong buyer order, discarder allowed to buy back, round 6 not needing the whole hand) are all caught.
- `pnpm check` green: statements 98.5 %, branches 95.2 %, functions 100 %.

**Found and fixed on the way**
- Round 6's whole-hand solver took up to 12 s per move once buying made hands big. Two prunings in cardlib (every card left must still fit some meld; the melds left must be able to hold all cards) bring the worst case to ~21 ms; a new perf test covers clustered and near-miss hands of up to 24 cards.
- A round could go on forever when everyone had laid down and one card went round the table with an empty stock. The rule now reads: the round ends when a turn starts and the stock can't give a card even after reshuffling (RULES_SPEC R-HW-STOCK and HW-23 updated to say so).

**Deviations / notes**
- No `deck.ts` and no Zod house-rule schema: cardlib's `standardDeck` and the engine's `resolveHouseRules` cover them (PLAN §12).
- `meld` is offered only when the contract can be laid down; an impossible meld is refused as `ACTION_NOT_ALLOWED` (PLAN §12).
- With unlimited buys (the default) simple players can bloat their hands; the test players stop buying at 14 cards. Phase 5's `HollywoodBot` should weigh buys properly, and the simulation report should show buys per round.
- After a joker swap, the meld zone's card order no longer follows the run; UIs draw melds from the layout in zone data.


## 2026-12-23 — Phase 5 (bots, simulation, hardening)

**Done**
- `@cards/bots`, ported from brew and made game-generic: the bot contract (a bot decides from its player's **view**, never the state), `RandomBot` (any game), `HollywoodBot` easy/normal, the simulation runner with per-action invariants, fuzzing, replay check and a report, `pnpm sim` (with `--workers N`), `pnpm perf`, `pnpm golden`. Architecture in `docs/ARCHITECTURE.md` §3d.
- Invariants of PLAN §5.7 after every action: plain JSON; card conservation and zone sizes that change only by card-move events; hidden cards never in another viewer's view (checked from zone visibility, independently of `viewFor`); `only` events; no reaction open after all answered; no prompt outliving its step. Hollywood: hand sizes per action (take +1, draw +1, buy +2, meld −n, lay off −1, discard −1), valid melds owned by players who laid down, no lay-off before laying down, buy limits, scores never down (without a going-out bonus) and equal to the round log, six rounds.
- 12 golden games (4–6 players × normal, mixed, easy, random house rules), replayed in `pnpm check`. CI and the deploy workflow run 100 games with random house rules (new seed per run).
- Bots behave sensibly: normal wins about 36 % of its seats, easy 23 %, random 1.5 % (40-game sample).
- **10,000 games** (seed `phase5`, 4–6 players, random house rules, mixed bots, every invariant): all finished, **0 violations**, 1.7 h on two processes. Normal bot wins 41.9 % of its seats, easy 18.7 %, random 0.5 %. 1,500–1,700 actions per game; 8.1 buys per round; the stock was rebuilt in 30.7 % of rounds; 48.9 % of rounds ended with nobody out (random house rules: `stockEmpty: endRound` half the time); 60.8 points per player and round. `applyAction` median 0.13 ms, p99 1.1 ms; a game median 0.52 s, p95 1.2 s.
- Default rules (`pnpm perf`, 200 games): 16 % of rounds end with nobody out, 13 buys per round, `applyAction` median 0.10 ms, game median 0.42 s: budget ✔.
- Fuzzing (300 games, 5 % junk actions): 0 violations after one fix: the engine accepted actions with extra fields (a junk `closeReaction` with an `answer` holding a `Map` went into the log). `applyAction` now refuses unknown fields and non-plain objects (`MALFORMED_ACTION`), so every accepted action is plain JSON.
- Planted bugs, each caught at once by a 3-game simulation: a discard that leaves the card in hand; views that show other hands; a lay-off that doesn't update the meld's layout.
- Tests: 282 in the repo; `pnpm check` green (statements 98.0 %, branches 93.5 %, functions 99.4 %).

**Found and fixed on the way**
- Rounds that never end: with `goOutByDiscard` and `newMeldsAfterContract` both off, every player can be left with cards that fit nowhere, and the stock cycled forever. New rule HW-30: the stock is rebuilt at most 3 times per round; then the round ends with nobody out (R-HW-STOCK). In default games the stock was rebuilt only 1–6 times per *game*.
- Buys without a penalty card: when the stock couldn't give the penalty card, the buyer got the discard for free. New rule HW-31: no buy then (R-HW-BUY). Found by the new hand-size invariant.
- Both are proposed rules: the owner should confirm them (PLAN §11).
- Bots passing cards in a ring: with some house rules (`stockEmpty: endRound`, `rediscardTaken`), four easy bots kept taking the discard and never touched the stock, so the round never ended (game `phase5#972`). Bots now never take the discard two turns running. People could do the same, but they'd stop.
- Speed: round 6 with a final discard and wrapping runs made the meld hint try every "card to keep" with weak pruning. cardlib's contract solver got `leaveExactly` (melds leave exactly k cards; the prunings work for any k and for wrapping runs), checked against brute force 10,000 times. Meld hints are cached per hand (the engine asks for legal actions both to list and to check them). `viewFor` copies plain data directly instead of a JSON round trip and asks visibility once per zone. The HollywoodBot caches solver results and reuses the hand's solution from before drawing. A game went from ~2 s to ~0.5 s.
- A runner patch that silently didn't apply (formatting had rewrapped the code) left the hand-size checks unused in early runs; found when the simulation didn't slow down as expected, fixed, and the 10,000-game run restarted on the final code.

**Deviations / notes**
- Game budget raised from 100 ms to 1 s (PLAN §12): Hollywood games are 1,000–1,900 actions. `applyAction` median ~0.15 ms (budget 1 ms).
- Views are checked for leaks after every fourth action, one viewer in rotation (PLAN §12).
- The bots don't lay extra melds under `newMeldsAfterContract`; worth adding if that house rule gets used.
- With unlimited buys (the default), buys per round are high in simulations: random bots buy carelessly. The normal bot stops buying at 12 cards.

## 2026-12-24 — Phase 6 (protocol and network runtimes)

**Done**
- Ported brew's `packages/protocol` and `packages/net`. Room codes, transports (loopback, BroadcastChannel, Trystero with Nostr and MQTT), timers, store, migration, peek and combine are brew's code with names changed (`brygd` → `cards`); brew's 13 transport tests pass unchanged.
- Game-generic lobby: `{ game, houseRules, dealer, claimSeconds }`, checked against the game registry; the seat range comes from the chosen game. No player colours, no Brygd-specific lockstep message; clients may send `react` (answer a buy question) and `arrange` (sort their hand).
- Host runtime: the reaction timer (default 8 s; "wait for everyone" possible) closes an unanswered buy question with a logged `closeReaction` system action; `state` messages carry the time left; restores and takeovers start an open question's timer again. Computer players decide from their own view and answer buy questions quickly; a failing bot falls back to a safe move.
- Acceptance tests (`integration.test.ts`): a whole six-player Hollywood game with a TV, contested buys, timeouts, a player dropping and rejoining mid-question (a buy sent while away is applied once), the host restarting mid-question; a whole game with a host takeover mid-question and host-run bots. The TV's raw messages never show or name a hand or stock card.
- Planted bugs, each caught: the TV given a player's view; no reaction timer; a client acting for another seat.
- Tests: 340 in the repo (protocol 14, net 46); `pnpm check` green (statements 97.6 %, branches 92.8 %, functions 98.6 %; net 96 %, protocol 100 %). The whole check takes about a minute; the two whole-game network tests take ~10 s each.

**Deviations / notes**
- Settings have no module `options` object: no game has options yet (Hollywood's choices are all house rules). Add one when a game needs it.
- The settings are validated with the engine's `resolveHouseRules` rather than a Zod schema per module (PLAN §12 already notes that the house-rule metadata replaces Zod schemas).
- An open buy question gets its full time again after a host restart or takeover (simplest; the state has no clock).

## 2026-12-24 — Phase 7 (app shell, game picker and lobby)

**Done**
- Ported brew's `apps/web` session, identity, prefs, hooks (wake lock, leave warning), connection route, i18n, device settings, PWA (service worker, manifest, update notice, install offer), QR code, invite and TV invite, diagnostics, player list with drag/arrow seat order, computer players, lobby screen, home, host and join pages. Names changed (`brygd` → `cards`); no player colours.
- New: the game picker (every registry game with its player range and a one-line description), a game-generic settings panel (game, first dealer, time to answer a buy, featured rules — Hollywood's jokers) and a house-rules panel generated from the game module's metadata, with *Reset to standard*. All texts in sv and en, rule texts in our own words; the host's last settings per game are remembered on the device.
- Computer players in the app: `@cards/bots` `createBot` behind the host's `botMove`.
- Until the table (Phase 9) a started game shows "Round 1 · Di to play" on every device.
- New app icons (two fanned cards on felt; placeholder until Phase 8).
- Tests: 378 unit tests in the repo (web 44); `pnpm check` green (statements 97.6 %, branches 92.8 %, functions 98.6 %). Playwright: 8 tests × 3 device profiles = 24 passing, including the acceptance flow with four `net=tabs` tabs. Planted bugs caught: starting with a player not ready; a missing rule text.

**Found and fixed on the way**
- On a phone the lobby's sticky *Start* bar covered the last controls of the house-rules panel when they scrolled into view (found by the phone e2e profile). Selects and buttons in panels now keep room for the bar (`scroll-margin-bottom`). A page-wide `scroll-padding` was tried first; it moved the sticky bar itself and broke clicking *Start*.

**Deviations / notes**
- See PLAN §12 (2026-12-24, Phase 7): no colours; fewer device settings; rule texts in the dictionaries; featured rules.
- Local e2e in this workspace used `PW_CHROMIUM_EXECUTABLE` (the config already supports it); on your machine run `pnpm --filter @cards/web exec playwright install chromium` once, then `pnpm e2e`.
- The four-phone check on the deployed site (PLAN Phase 7 acceptance) is for the owner: create a Hollywood room on one phone, join with three, start.
- The TV link opens a placeholder until Phase 10b.

## 2026-12-24 — Phase 8, part 1 (style board) — 🟡 waiting for the owner

**Done**
- `docs/design/style-board.html`: three directions – **A Klassisk klubb** (green felt, walnut, ivory cards, burgundy lattice back, jester-cap joker), **B Midnattsblå** (deep-blue felt, black leather, white cards with a sans-serif index, navy/gold sunburst back, crown-star joker; shown in four colours), **C Köksbordet** (light oak with a moss-green cloth, cream cards with a rounded index, folk-art flower back, rooster joker). Each has its palette, type, back, joker, aces and courts, the whole deck, the 44 px size, and a phone mock-up of a Hollywood round. Toggles: four-colour suits, index letters (E K D Kn / A K Q J), greyscale.
- Every card is drawn in code from rank and suit: our own suit shapes (distinct without colour), standard pip positions, jumbo corner indices (readable in an overlapping hand and at 44 px), simple double-ended court emblems (crown, coronet, feathered cap) – no traditional court art.

**Waiting for (PLAN §11):** the direction (or a mix), the index letters, four-colour suits on or off by default, and any changes. The rest of Phase 8 (style guide, art pack, components, gallery, sounds) starts after that.

**Notes**
- The board loads its preview fonts from jsDelivr; the app will self-host them through `@fontsource` (OFL).
- First draft had indices too small for a phone fan and court letters colliding in the middle; fixed before sending (indices now about a quarter of the card's width, pips moved inward).

## 2026-12-24 — Phase 8 (design system and card art) — done

**Owner decisions (PLAN §11):** the style board is approved with a new direction from the owner's two reference photos (a 1943 Swedish deck and a modern Swedish deck): **S · Svensk klassisk**, the default; A, B and C stay as selectable looks. Index letters follow the language; four-colour suits are a setting, off by default. New **Phase 11b** (visual polish: more lifelike cards and UI), owner request.

**Done**
- Style board: direction S added (our own deck in the style of the classic Swedish pattern; no figure traced from the photos).
- `docs/design/STYLE_GUIDE.md` (binding) and `docs/design/CREDITS.md`.
- Art packs in `apps/web/src/art/` (design ported from brew): four looks, all 52 faces + jokers + backs generated from data; our own suit silhouettes; index letters by language; four-colour suits.
- Components in `apps/web/src/cards/`: `Card` (spoken names "hjärter sju" / "seven of hearts"), `Hand` (fitting fan, tap to select, drag or Alt+arrows to move), `Pile`, `Meld` (joker meaning shown), `ContractBadge` (contract text from data, all six Hollywood rounds in both languages), `OpponentSeat`, `ScoreSheet`.
- Table colours per look (`tokens.css` `[data-look]`), self-hosted fonts (Playfair Display, Source Sans 3, Source Serif 4, Inter, Nunito; OFL), look and four-colour settings (start page and gallery).
- Synthesised sounds: deal, draw, snap, shuffle, buy, goOut.
- `#/gallery`: every card and piece in every look, look and four-colour switches, greyscale and simulated colour blindness.
- Tests: 438 unit tests in the repo (web 104: art packs for every face and look, pip counts, index letters, card names, components, contract wording, colour-blind safety, WCAG AA per look and card ink); `pnpm check` green. Playwright: 10 tests × 3 device profiles = 30 passing (new: the gallery and the hand). Planted bugs caught: two suits sharing a silhouette; a seven with six pips.

**Found and fixed on the way**
- Dragging a card in the hand lost the drop: the list reordered its DOM nodes during the drag, which releases the pointer capture. The list now keeps its order while dragging and only the positions follow (found by the new e2e test).
- C's lamp-lit cloth was darkened slightly (#6a8a5f → #4f6c45) so cream text on it passes WCAG AA.

**Notes for Phase 9**
- Use `<Hand>`, `<Pile>`, `<Meld>`, `<ContractBadge>`, `<OpponentSeat>`, `<ScoreSheet>` as they are; `Meld` takes `standsFor` for jokers (from cardlib's `PlacedCard`).
- Hook the sounds to game events (`playSound("draw")` etc.); motion per STYLE_GUIDE §7.

## 2026-12-24 — Phase 9 (game UI: Hollywood turn play)

**Done**
- `GameScreen` takes over the host and join pages when the game starts; the lobby's placeholder status is gone.
- The Hollywood table (phone portrait first): opponents with cards, scores, *utlagd* and turn marks; the contract badge; stock and discard pile (tap to take); the buy question for the others (*Köp* / *Passa*, countdown, who has answered); the melds on the table grouped by player with joker meanings; the status line ("Du är på tur – …", "Bo spelar", "Väntar på köpfrågan …"); action buttons; the hand with sort (*Färg* / *Valör*) and drag to reorder (sent as `arrange`).
- Meld builder: make melds from selected cards or take the engine's suggestion, a ✓ per contract part, a chooser when a joker could mean two things, *Lägg ut*. Also used for new melds after the contract (house rule).
- Lay off and joker swap: select a card, the melds it fits light up, tap one (a chooser for low/high end or swap when both apply). Discard (one selected card), end turn, going out.
- Announcements (read out by screen readers) and sounds from events: bought, melded, laid off, went out, stock rebuilt, round started, your turn; cards that arrive slide in, the discard lands; *less motion* fades instead.
- A score sheet on demand and a simple winner line when the game ends (Phase 10 makes the round and game ends proper).
- `GenericTable` and `PromptSheet` for games without their own table and for engine prompts.
- Tests: 447 unit tests in the repo (the table model against real games: drawing, buy question, discards, the engine's suggestion as drafts laid down for real, joker layouts, the checklist with distinct suits and lengths, lay-off targets). Playwright: 43 tests on three profiles, new: a whole round played by four tabs through the UI (1.2 min; ~30 draws, 60 buy answers, 3 contracts, 10 lay-offs, 30 discards), a buy going through, layout at 360×640 and 820×1180, sorting and the score sheet. A planted bug (drawing always allowed) was caught.

**Found and fixed on the way**
- The hand fan reached 15 px past a 360 px screen (the tilt at its ends): the fan now keeps room for it.
- "du drog från högen": sentences about yourself now start with a capital.
- The game's action buttons are a little smaller so the hand stays in view on a small phone.

**Deviations / notes**
- Lay-off is tap-based, not drag (PLAN §12).
- The full-round e2e test sets the house rule *När draghögen tar slut → Omgången tar slut* (through the lobby UI), so the round ends without depending on someone going out; it runs on the desktop profile only (`@long`).
- Tested with 4 players; 5 and 6 use the same layout (the opponents row scrolls sideways if needed).

## 2026-12-24 — Phase 10 (round end, scoreboard, end screen, history)

**Owner decisions:** HW-30 (at most 3 stock rebuilds per round) and HW-31 (no buy without a penalty card) confirmed (`OPEN_QUESTIONS.md`, PLAN §11).

**Done**
- Hollywood shows every counted hand when a round is scored: view extra `lastRound` (who went out, each hand as faces only, the points). Faces only, because card IDs are reused by the next round's shuffle. Module test; the 12 golden games were re-recorded (only their final-state fingerprints changed: the new game data; moves and events are identical).
- Round summary: who went out (or that nobody did), every player's remaining cards with the penalty for each and the round's points, the next round's contract; *Till nästa omgång* or closes by itself after 20 s.
- End screen: places (ties share a place), totals, "lowest total wins" and the tie-break rule in force, the last round, the score sheet; *Spela igen* for the host (back to the lobby with the same players and settings), a note for the others; links to the history and the start page.
- Score sheet from the *Poäng* button at any time (Phase 9).
- History (ported from brew, made game-generic): each finished game saved once per device; `#/history` with stats (played, wins, win rate, best = lowest total, average score, average place) and the list of games; clear.
- Tests: the history, places, the round summary and the end screen from games played by the app's computer players; the module's `lastRound`. Playwright: the round test now also checks the summary; new `fullgame.spec.ts` plays a whole six-round game through the UI, then *Spela igen* and the history (`@long`, desktop only; about 12 minutes).

**Found and fixed on the way**
- On a phone the hand's first card was partly cut off, so a tap on its left edge missed (found by the gallery e2e test on the phone profiles). The room kept for the fan's tilt is now computed from the real tilt of the outermost card (`fanOverhang`, unit-tested) instead of a fixed half card.

**Deviations / notes**
- The round summary doesn't pause the game (PLAN §12).
- The browser tests' UI bot moved to `e2e/play.ts` (shared by the round and whole-game tests).

## 2026-12-25 — Phase 10b (TV mode)

**Done**
- `#/table` (ported from brew's `TablePage`): the TV opens the host's TV link (*Visa spelet på en TV* → QR or *Kopiera TV-länk*) and joins as a spectator through `watchRoom`; it takes no seat and gets the spectator view only. Before the start: the join QR code and the code for players, and who is ready. In the game: sound and full-screen buttons and the game's TV table.
- Hollywood TV table (`game/hollywood/HollywoodTv.tsx`, built on the phones' table model): the contract, whose turn it is, the piles, the buy question as it runs (no buttons), every meld large and grouped by player, a short line of what just happened, every seat with card count, *utlagd*, dealer, turn and score, and the score sheet. At round end the summary turns each hand face up card by card (`card-reveal`; off with less motion); the end screen without *Spela igen*. Scaled up on big screens.
- Only the rules screen (Phase 11) is still a placeholder page.
- Tests: TV render tests (connecting, lobby, a game in progress from bots: every seat, the melds, one button, no hand); the protocol test now also checks that a buy's penalty card reaches the TV as a count only (mutation-checked: a TV given a player's events fails it); Playwright `tv.spec.ts`.

**Deviations / notes**
- The TV never shows hands (PLAN §12).

## 2026-12-25 — Phase 11 (polish: rules, menu, haptics, accessibility, performance)

**Done**
- Rules in brief (`rules/quickRef.ts`, sv + en, our own words from RULES_SPEC) on `#/rules`, with the contract table and the card points built from the game's data (`help/Help.tsx`). The last placeholder page is gone.
- In the game, *Meny* (and a tap on the contract badge) opens a modal sheet: the contracts with the current round marked, the points, the house rules this room changed, this device's settings and the rules in brief. Focus moves into it; Escape or *Stäng* closes it and focus goes back (`components/useDialog.ts`, brew's).
- Vibration (with the setting on) on your turn, a buy question for you, a round's end and the game's end.
- Keyboard play: the hand is one tab stop (roving tabindex); arrows, Home and End move between cards, Space/Enter chooses, Alt+arrows reorder. Dimmed cards stay reachable (`aria-disabled`).
- Screen readers: the card drawings inside buttons and melds are hidden, so each control is read once by its name; the card buttons in a prompt got names; the contract badge reads as a button with what it opens.
- axe-core scans (`e2e/a11y.spec.ts`, brew's `axe.ts`) on every screen, also the round summary and end screen inside the round and whole-game tests.
- Performance: hand cards move by transform only, each on its own layer; a dragged card follows the pointer without a React render; `Card` is memoised. The gallery hand has 18 cards; `e2e/perf.spec.ts` drags one with the CPU slowed 4×. Lighthouse figures in PLAN.

**Found and fixed on the way**
- Taps in an 18-card fan: the first card is tilted so far that the corner of its box is empty felt. The browser tests now find a point that really lands on a card (`visiblePoint`).
- Phase 10b's TV: the meld groups were meant to sit side by side but were still stacked (an edit had not applied), and its side column lacked the `[&>*]:shrink-0` that AGENTS asks of scrolling columns. Both fixed; the new menu sheet follows the rule too.
- A profile of the drag first blamed the app, but the time went to Playwright's own page walking for each mouse step; the perf test sends raw input events instead.

**Waiting for**
- The owner's sign-off after a real play session (PLAN §11).

## 2026-12-25 — Phase 11b (visual polish)

**Done** (owner approved the before/after board, `docs/design/style-board-polish.html`)
- Card material for every look (`art/material.tsx`): paper light and shade, print grain, a bevelled edge; a sheen on backs. Laid over each pack's drawing in `Card`, so no pack had to change for it.
- S look: folds and brocade on the robes, stitched sashes, gilt (gradient) crowns, sceptres and bells, shaded faces and jester; a guilloche rosette back with a wave-engraved border. The other looks' backs got a finer engraved layer each (lattice, rosette, linen).
- Table and UI: woven felt (SVG noise tile), lamp pool and vignette as the page background; panels framed in grained wood with a polished rim; brass buttons (`btn-brass`, `btn-outline`), brass plaques and badges, seats pressed into the felt.
- Shadows by height (lying, held, lifted) as box-shadows with the card's corners. Motion: arcs with a little turn and overshoot; a new deal staggered card by card; *less motion* unchanged.
- Tests: the material (every shared reference has a fallback, mutation-checked; a back draws itself in full outside a browser; rosette geometry). The perf test keeps the table panel too.

**Found and fixed on the way**
- The first polished build dragged a big hand clearly slower (about 43 against 26 ms per frame at 4×). Traces showed the browser's layer work growing, not paint: the engraved backs were dozens of separately rotated loops, repeated in every mini back in the seats. Each engraving is now one path (rotated elliptical arcs), each look's back is drawn once into the page and reused, and shadows are box-shadows instead of filters. Afterwards the two builds measure the same.
- Timings on this machine drift between runs (the same build measured 25 and 41 ms half an hour apart), so before/after comparisons were made alternately, run by run.

## 2026-12-25 — Phase 11 signed off

- The owner signed off Phase 11 after playing ("11 is ok"). PLAN: Phase 11 ✅; §11 row ✅.

## 2026-12-25 — Phase 12 (PWA and device robustness)

**Done**
- Verified the ported PWA: manifest and icons are Kort's own, the app starts offline once loaded; the "update only outside a room" rule moved into `pwa.ts` (`mayOfferUpdate`) and got a test.
- `e2e/resilience.spec.ts` (ported from brew, for Hollywood): another version turned away; a player's and the host's tab reloading during a buy question; the host frozen during a buy question; the host reloading while a player has the meld builder open; host migration mid-game.
- Game screen: the handover notices (with *Okej*) and the host's save error are shown during a game. **Anslutning** is in the game menu.
- `docs/testing/DEVICE_TEST.md` for Hollywood: 4–6 phones, one on mobile data, the host put away during a buy question and during a meld, Wi-Fi drops, host migration, updates, TV.

**Found on the way**
- The handover notices were only in the lobby, so after a mid-game takeover nobody would have seen them. Fixed.
- The meld-reload test stalled for 10 minutes in about half its runs. The game was fine: the shared UI bot (`e2e/play.ts`) called `isEnabled`/`isDisabled` with no time limit on a *Kasta* button or card that had just gone, and Playwright then waits forever. Those checks now have the bot's 3-second limit, and the config gives every action a 15-second ceiling (`actionTimeout`). Then 4 of 4 runs passed.
- A turn-based game waits for a player whose phone is gone for good. The owner said yes to a computer stand-in, so it is built (below).

**Waiting for**
- The owner's device test (PLAN §11).

### Phase 12, continued — stand-ins (owner: yes)
- Host runtime: a person away for 2 minutes mid-game (`standInAfterMs`) can, on the host's say, be played by a computer at the normal level (`standIn` on the player record, saved and backed up); it stops when they're back, or when the host says so. Protocol: `standIn`/`canStandIn` on lobby players, a `standIn` lobby change (host only).
- The host now treats a seated device that has sent nothing for 12 s as gone (`playerTimeoutMs`), and as back the moment it speaks. Found while writing the browser test: a tab that left without a word was never noticed, and a frozen phone with an open connection would have looked present forever.
- UI: the host sees *… har varit borta i över 2 minuter.* with *Låt datorn spela för …*, then *Datorn spelar för … tills … är tillbaka.* with *Sluta*; seats show *datorn spelar* (phones and TV).
- Tests: four runtime tests (limit, host-only, stop and restart, back on reconnect, a silent device, a restored host; mutation-checked), a handover test, and a browser test where Cyrillia's tab leaves, the computer plays her turn and she takes over again. `&standIn=<ms>` in the host page's link shortens the limit, test transport only.
- Also fixed: a scripted edit to the browser test had silently not matched after the formatter rewrapped the code, so a rerun tested the old version. Edits now assert that they matched.

## 2026-12-25 — Phase 13 (end-to-end test suite)

**Done**
- `e2e/scenario.ts`: a Hollywood game played to a chosen moment by the engine's computer players, written into the host tab's IndexedDB exactly as the app saves a game; the host page restores it and each player's tab rejoins its seat by itself. Used for:
  - `round6.spec`: opened just before a round-6 go-out; the player lays down the whole hand through the builder, and every tab shows the end screen with "… gick ut!" (4 s per profile).
  - `buy.spec`: Bo draws, Di and then Cyrillia press *Köp*; Cyrillia (nearest after Bo) gets the card and a penalty card, Di nothing.
- `bots.spec`: one person and three computer players; the computers take their turns until the discard pile has grown by two rounds of turns.
- The UI bot buys on every fourth buy question; the six-round test checks that it did.
- `e2e.yml`: the fast suite on every push and pull request (5.9 min locally with CI settings), the `@long` tests nightly and by hand.

**Found and fixed**
- "A buy through the UI" was flaky: it looked for the buy question on the other tabs without waiting for it, so a slow tab was never asked to answer and the test waited for the timer. It now waits; 15 of 15 runs passed.


## 2026-12-25 — Phase 14 (Skitgubbe / Vändtia)

**Owner decisions:** all defaults SG-1…SG-22 accepted; after a 2 the turn passes; the app says "Skitgubbe", with "also called Vändtia" on the rules screen.

**Done**
- Rules: `docs/rules/skitgubbe/RULES_SPEC.md` (R-SG-…, in our own words) and `OPEN_QUESTIONS.md` (SG-0…23 and the house-rule table, now machine-checked).
- Module `packages/games/src/skitgubbe/`: deal, swap (simultaneous), play (turns) with sources (hand → face-up → face-down), burning by 10s and four of a kind, chance cards, taking the pile, drawing back up, finishing one by one; 10 house rules. **No engine change**: `packages/engine` is untouched, and Hollywood's golden replays are byte for byte the same.
- Tests: 30 rule tests (every house rule) with a random-player simulation, spec sync, mutation checks on the rank rule, burning and four of a kind (all caught).
- Bots `packages/bots/src/skitgubbe.ts` (easy, normal), Skitgubbe invariants, 12 golden replays. Simulation: 10,000 games with random house rules, 0 violations, all finished; 1,000 fuzzed games clean; ~21 ms per game.
- Web: `game/skitgubbe/` (model with tests, table, end screen, TV view, events), sv/en strings, the quick reference on the rules page and in the menu, the game in the picker. `TableProps` and the stand-in controls moved to `game/shared.tsx`; `Pile` got a `caption`.
- Browser tests (`e2e/skitgubbe.spec.ts`, driver `e2e/sg.ts`): three tabs swap before the start and play (with axe scans), a TV follows the game, and (`@long`) a whole game over the network ends with a skitgubbe (2.2 min). `createRoom`/`fullRoom` take the game.
- ADR 0003: the game-module API is final.

**Found by the simulation and fixed**
- With `goOutRestriction`, a player whose only cards were forbidden, and who had to play again, was offered nothing. The forbidden cards may now go when the pile can't be taken.
- With the same rule, two players could pass the same cards round for ever. New rule SG-23 (awaits the owner): once the restriction has made you take the pile, it no longer applies to you.
- A glass 7 couldn't be played on higher cards; it now goes on anything.
- Normal bots passed the same cards back and forth in a third of games (every choice fixed). Bots now remember positions and play at random on a repeat. The browser-test driver had the same problem, and also took the pile instead of turning a hidden card. Both fixed.

**Waiting for**
- The owner confirms SG-23 (PLAN §11).

## 2026-12-26 — Phase 14b (Vändåtta)

**Owner decisions:** all defaults VA-1…VA-16 accepted; *lappen* is a button, and forgetting it means no going out on your next turn (pagat's "draw three" as a house rule); with two players a joker gives the same player another turn.

**Done**
- Rules: `docs/rules/vandatta/RULES_SPEC.md` (R-VA-…, our own words) and `OPEN_QUESTIONS.md` (VA-1…20 and the machine-checked house-rule table). VA-17…20 were settled while writing (how long a forgotten call lasts, a deal nobody can finish, clockwise each deal, no joker after an 8).
- Module `packages/games/src/vandatta/`: 2–8 players (two packs from 6), matching plays, several of one rank, draws up to 3 with reshuffles, eights naming a suit, aces with their follow-up, the blocks, lappen and varning, jokers reversing play, scoring, out at 100 or 5/10 deals. **No engine change**; ADR 0003 has an amendment.
- Tests: 54 (one `describe` per rule, every house rule, whole games 2–8 players), spec sync, three mutation checks (8 on 8, the ace's draws, the forgotten-call penalty; all caught).
- Bots `packages/bots/src/vandatta.ts` (easy, normal), Vändåtta invariants, 12 golden replays (Hollywood's and Skitgubbe's 24 byte for byte unchanged). Simulation: 2,400 games with random house rules and 300 fuzzed, 0 violations, all finished.
- Web: `game/vandatta/` (model with tests, table, end screen, TV, events), sv/en strings, the quick reference; `OpponentSeat` takes `badges`; `RoundEnd` takes a `title` and `continueLabel`.
- Browser tests (`e2e/vandatta.spec.ts`, driver `e2e/va.ts`): three tabs play (axe scans), a TV follows, and (`@long`) a whole game to the end.

**Found on the way**
- A joker stored no suit when the suit had never been stored, so the next player had nothing to follow. It now always stores the suit it leaves.
- Tables of only random players ran past 20,000 actions (they draw whenever they may): not a rule problem, so the simulation no longer seats them for Vändåtta. A first version of that change drew the bots before the dealer from the seed, which silently changed every simulated table and 21 recorded replays; caught by the checksum comparison and reverted to the original order.
- Pagat's scoring (1 a card) with "out at 100" makes very long games; noted in OPEN_QUESTIONS.
- Hollywood's TV browser test failed once in the full run: it stopped waiting as soon as the TV's status changed, and a buy question could open again before its last check. It now waits for another player's turn with no buy question open (3 of 3 runs passed). Also: deal summaries now say *Giv 2 är slut* / *Till nästa giv* instead of Hollywood's *Omgång*.

**Waiting for**
- Optional: the owner reviews VA-17…VA-20 (PLAN §11).

## 2026-12-26 — Phase 14c (Hjärter)

**Owner decisions:** all defaults HJ-1…HJ-11 accepted, including the owner's own rule for 3 and 5 players (the players with an extra card play two at once in the first trick).

**Done**
- Rules: `docs/rules/hjarter/RULES_SPEC.md` (R-HJ-…, our own words) and `OPEN_QUESTIONS.md` (HJ-1…13 and the machine-checked house-rule table). HJ-12 (who gets the extra cards) and HJ-13 (the queen of spades doesn't break hearts) were settled while writing.
- Module `packages/games/src/hjarter/`: 3–5 players, hidden simultaneous passing in the owner's cycle, the 2 of clubs leads, no points in the first trick, following suit (two cards at once for an extra card), breaking hearts, the moon, the end at 100 with shared places; 6 house rules. **No engine change**; ADR 0003 has an amendment.
- Tests: 25 (one `describe` per rule, every house rule, whole games 3–5 players), spec sync, three mutation checks (following suit, breaking hearts, the moon; all caught), and a mutation check that the new invariants run.
- Bots `packages/bots/src/hjarter.ts` (easy, normal), Hjärter invariants, 12 golden replays (the other 36 byte for byte unchanged). Simulation: 10,000 games with random house rules and 500 fuzzed, 0 violations, all finished.
- Web: `game/hjarter/` (model with tests, table with the passing panel and the trick, deal summary with the score sheet, end screen, TV, events), sv/en strings, the quick reference; `ScoreSheet` takes a `roundLabel`.
- Browser tests (`e2e/hjarter.spec.ts`, driver `e2e/hj.ts`): four tabs pass and play (axe scans), three players with the two-card first trick, a TV follows, and (`@long`) a whole game to the end.

**Found on the way**
- After a trick was taken the table went empty at once, so nobody saw the last card played. The trick area now shows the last trick, faded, with who took it, until the next card is played.
- The first version of "following with two cards" let any two cards through when a player had only one of the led suit; caught while writing the module, before the tests ran.
- The 3-player browser test failed once on the iPhone profile: the UI driver checked "stop after the first trick" only after every tab had moved, so the trick's winner could already lead the next one. The driver (`e2e/hj.ts`) now checks after each move.

**Waiting for**
- Optional: the owner reviews HJ-12 and HJ-13 (PLAN §11).

## 2026-12-26 — Phase 14e (31)

**Owner decisions:** the owner pasted their own rules (take from the stock or the pile, then discard; 3 points each; a 31 is shown at once and costs everyone else a point; after a knock everyone else has one more turn; the lowest hand loses a point; the last one left takes the pot) and answered: three of a kind = 30, the knocker risks more (pagat), every other default. Where the text and the answers differ, the answers win; the text's plain showdown is a house-rule setting.

**Done**
- Rules: PLAN §9i (analysis, TT-1…11, sources), `docs/rules/trettioett/RULES_SPEC.md` (R-TT-…, our own words) and `OPEN_QUESTIONS.md` (TT-1…14 and the machine-checked house-rule table). TT-13 (the card taken from the pile can't go straight back) and TT-14 (a deal that would put everyone out is played again) were settled while writing.
- Module `packages/games/src/trettioett/`: 2–8 players, draw and discard, knocking with the last round, the last round when the stock runs out, 31 at once (also when dealt), points and "on the brink", knock-outs, the pot; 6 house rules. **No engine change**; ADR 0003 has an amendment.
- Tests: 31 (one `describe` per rule, every house rule, whole games 2–8 players), spec sync, seven mutation checks (throwing back the pile's card, the knocker's penalty, 31, the brink, the empty stock, the knocker's tie, three of a kind; all caught), and a mutation check that the new invariants run (565 violations).
- Bots `packages/bots/src/trettioett.ts` (easy, normal), 31 invariants, 12 golden replays (the other 48 byte for byte unchanged). Simulation: 10,000 games (3,000 with random house rules) and 300 fuzzed, 0 violations, all finished; normal wins about half its seats against mixed tables.
- Web: `game/trettioett/` (model with tests, table with the hand's value, stock and pile, *Knacka* and *Kasta*, the deal's end with every hand, end screen with the pot, TV, events), sv/en strings, the quick reference.
- Browser tests (`e2e/trettioett.spec.ts`, driver `e2e/tt.ts`): three tabs draw, discard and knock to the deal's end (axe scans), a TV follows, and (`@long`) a whole game to the last player.

**Found on the way**
- The Vändåtta browser test expected 7 cards per hand at the start, but when the first card turned up is an ace everyone draws one (R-VA-FIRST), so it failed now and then. It now accepts 7 or 8.
- On the deal's end a hand's value read "10 p", easily taken for points lost; it now reads "värde 10".

**Waiting for**
- Optional: the owner reviews TT-13 and TT-14 (PLAN §11).

## 2026-12-26 — Phase 14d (Plump)

**Owner decisions:** all defaults PL-1…PL-11 accepted; when the owner pasted the rules again with the score sheet, its deal order (10 down to 1, four 1-card deals, back up to 10) became the default, with every 1-card deal played the lobby's way (forehead by default; PL-12).

**Done**
- Rules: `docs/rules/plump/RULES_SPEC.md` (R-PL-…, our own words) and `OPEN_QUESTIONS.md` (PL-1…12 and the machine-checked house-rule table).
- Module `packages/games/src/plump/`: 2–8 players, the deal sequences, bidding in turn with the "never even" rule (or everyone at once, the dealer changing when they add up), the highest bidder leads, tricks without trumps, 10 + tricks for an exact bid, plumps, the forehead (`others`), normal and blind 1-card deals; 5 house rules. **No engine change**; ADR 0003 has an amendment.
- Tests: 25 (one `describe` per rule, every house rule, whole games 2–8 players), spec sync, eight mutation checks (the forbidden bid, following suit, the trick's winner, the zero score, the first lead, the forehead deal, the score sheet's order, the dealer's change; all caught), and a mutation check that the new invariants run (2,434 violations).
- Bots `packages/bots/src/plump.ts` (easy, normal), Plump invariants, 12 golden replays (the other 60 byte for byte unchanged). Simulation: 10,000 games (3,000 with random house rules) and 300 fuzzed, 0 violations, all finished.
- Web: `game/plump/` (model with tests, table with the bid panel and the forbidden number, the trick, the forehead cards, the deal summary, end screen, TV, events), sv/en strings, the quick reference; `ScoreSheet` takes `rowLabels` (the cards per deal, as on the owner's sheet) and `zeroText` ("plump").
- Browser tests (`e2e/plump.spec.ts`, driver `e2e/pl.ts`): three tabs bid (the dealer's forbidden number is shown and disabled) and play (axe scans), a TV follows, and (`@long`) a whole 22-deal game with the forehead deals.

**Found on the way**
- In the forehead deal a player's own hand arrives as a count with no cards at all, not as cards without faces; the first computer player missed this and bid as if it held nothing. Fixed before the golden replays.
- The status line got too long on a phone with the bid in it; the bid moved to its own line above the hand.

## 2026-12-26 — Byggkasino analysed (Phase 14f planned)

- At the owner's request, the rules on unoregler.net (*Byggkasino regler*) were analysed and compared with pagat.com (*Nordic Casino*: Swedish and Finnish Kasino, Mulle) and Wikipedia. PLAN §9j holds the rules in our words (R-BK-…), 14 open questions with proposed defaults (BK-1…14) and the sources; Phase 14f is added. The biggest gaps in the source: whether the high values (ace 14, spader 2 15, ruter 10 16) can be used to take from the hand, whether picture cards can only be paired, the point for the last take, most spades 1 or 2, and how long a game is.

**Waiting for**
- The owner answers §9j before building (PLAN §11).

## 2026-12-26 — Phase 14f (Byggkasino)

**Owner decisions:** BK-1 the high values (ace 14, spader 2 15, ruter 10 16) also take from the hand; BK-2 picture cards 11/12/13; BK-6 1 point for the last take; BK-8 2 points for most spades; BK-9 play to 16; every other proposed default.

**Done**
- Rules: `docs/rules/byggkasino/RULES_SPEC.md` (R-BK-…, our own words) and `OPEN_QUESTIONS.md` (BK-1…14 and the machine-checked house-rule table).
- Module `packages/games/src/byggkasino/`: 2–4 players (partners with 4), the deal, taking by pairing and adding up (several groups at once), builds as table zones (double builds, building on others' builds, keeping a card for each of your builds), laying out, sweeps, *sistan*, scoring per pack, the game to 16 with the spades tie-break; 5 house rules. **No engine change**; ADR 0003 has an amendment.
- Tests: 25 (one `describe` per rule, every house rule, whole games 2–4 players), spec sync, nine mutation checks (the high values, disjoint groups, keeping a card for your build, laying out with a build, sweeps, the last taker, spades points, partners, the tie-break; all caught, two of them only after two more tests were added), and the invariants.
- Bots `packages/bots/src/byggkasino.ts` (easy, normal), Byggkasino invariants, 12 golden replays (the other 72 byte for byte unchanged). Simulation: 10,000 games (3,000 with random house rules) and 300 fuzzed, 0 violations, all finished.
- Web: `game/byggkasino/` (model with tests; the table with loose cards and builds as buttons — choose a hand card, then table cards, then *Ta*, *Bygg n* or *Lägg ut*; the pack's score table; end screen; TV; events), sv/en strings, the quick reference.
- Browser tests (`e2e/byggkasino.spec.ts`, driver `e2e/bk.ts`): two tabs take and build (axe scans), a TV follows, and (`@long`) a whole game to 16 and a 4-player partnership pack.

**Found on the way**
- The first whole-game browser test stopped with a player who had no legal move: they owned a 16-build and a 10-build and held only the 10 of diamonds, which can stand for either value but takes builds of one value at a time. The rule now asks for a different card for each value of your own builds (R-BK-BUILD, BK-5); a new invariant checks it, and the simulation was run again in full.
- The browser driver tried table cards one at a time and then all together, which missed moves needing exactly two items; it now also tries every pair.

## 2026-12-26 — Phase 15 (statistics, hints, illustrated look draft)

**Owner decisions:** of the optional extras, 1–3 (illustrated looks, hints, statistics), statistics first; the relay and the shared package with brew are skipped. The illustrated look: classic Swedish style.

**Done**
- Statistics per game (`history/history.ts`, `pages/HistoryPage.tsx`): a row of game buttons (all games or one), current and longest win streak; best and average totals only for one game (and not for Skitgubbe, which has no totals). Vändåtta and Hjärter now count as low-wins games, also for records saved before.
- Hints (`game/hints.tsx`): the setting *Tips för nybörjare* (off by default; start page and game menu) shows under the status what the normal computer player would do, in words, for all seven games. Tests: every move of a game in each of the seven games gets a sentence; a browser test turns hints on and off.
- Illustrated look draft (`art/illustrated.ts`) and its style board (`docs/design/style-board-illustrated.html`, made by `apps/web/scripts/style-board-illustrated.ts` from the real art packs, next to the current look S). Not selectable yet.
- Browser test of the history page with two games and the per-game filter (axe scans).

**Waiting for**
- The owner approves the illustrated look's style board or says what to change (PLAN §11).

## 2026-12-26 — Phase 15 (illustrated look added)

- The owner approved the illustrated style board ("looks good"). *Svensk klassisk, illustrerad* is now the fifth look (`LOOKS`, the settings' look picker, the gallery); it uses the green table of S. The joker is the S jester on the illustrated paper.
- **Found on the way:** in a fanned hand on a phone the draft's court indices were too small next to the number cards; the gilt frame moved in and the indices grew to the number cards' size. The style board was rendered again.
- Checks: every face in both languages and colour modes draws; the art and contrast tests run every look, now five.

## 2026-12-26 — The illustrated look becomes the default

- At the owner's request *Svensk klassisk, illustrerad* is now `DEFAULT_LOOK`. A device that already picked a look in the settings keeps it; new devices (and those that never chose) get the illustrated look.
- The owner copied `.github/workflows/e2e.yml` into the repository by hand, so the browser tests run in CI again (PLAN §11).

