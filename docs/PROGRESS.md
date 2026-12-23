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

