# AGENTS.md — how to work in this repo

Read this before changing anything. Then follow the **Agent session protocol** in `PLAN.md` §9.

This project (**Cards** / **Kort**) is built on the architecture of its sister project **brew** ("Brygd", `C:\wamp64\www\brew`). Much of the code is ported from there (`PLAN.md` §9b). When a phase says "port from brew": copy the brew file, rename `@brew/*` → `@cards/*` and `brygd` → `cards`, get its tests green, and only then adapt it, in separate commits.

## 1. Read first (every session)

1. `PLAN.md`: the phase list. Do the lowest-numbered phase that is not done and whose dependencies are done.
2. `docs/ARCHITECTURE.md`: how the system fits together (keep it current).
3. The last ~5 entries of `docs/PROGRESS.md`: what the previous session did and left for you.
4. `docs/rules/<game>/RULES_SPEC.md` (from Phase 1): **the** rules and data tables of a game (rule IDs `R-HW-…` for Hollywood). `OPEN_QUESTIONS.md` next to it holds the house-rule options and their defaults.
5. `docs/design/STYLE_GUIDE.md` (from Phase 8): the binding visual direction, before any UI work.
6. For porting phases: the brew files the phase names, and brew's `docs/ARCHITECTURE.md` section for them.

## 2. Commands

All commands run from the repo root.

| Command | What it does |
|---|---|
| `pnpm install` | Install everything (first time and after pulling) |
| `pnpm dev` | Dev server at http://localhost:5173/cards/ |
| `pnpm --filter @cards/web dev:lan` | Same, reachable from phones on your Wi-Fi (`http://<your-PC-IP>:5173/cards/`) |
| `pnpm check` | **Must pass before you finish:** lint + typecheck + purity + boundaries + repo hygiene + unit tests with coverage |
| `pnpm test` / `pnpm test:watch` | Unit tests (Vitest) only |
| `pnpm test:coverage` | Tests with the coverage gates (part of `pnpm check`) |
| `pnpm format` | Auto-fix formatting and import order (Biome) |
| `pnpm build` | Production build into `apps/web/dist` |
| `pnpm preview` | Serve the production build at http://localhost:4173/cards/ |
| `pnpm e2e` | Playwright smoke tests (builds first). One-time setup: `pnpm --filter @cards/web exec playwright install chromium`, or set `PW_CHROMIUM_EXECUTABLE` to an installed Chrome |

| `pnpm sim` | Play bot games with every invariant checked; prints a report, exits 1 on any violation. `--games N`, `--house-rules random`, `--fuzz 0.05`, `--workers 2`, `--seed S`, `--players 4,6`, `--bots normal,easy`, `--help` |
| `pnpm perf` | 200 games without checks against the performance budget (`packages/bots/src/report.ts`) |
| `pnpm golden` | Replay the recorded games in `packages/bots/golden/` (also part of `pnpm check`); `pnpm golden --record` re-records them |

## 3. Windows dev setup (owner's machine)

Same as brew:
- **Node.js ≥ 22** (the owner uses Node 26 from a zip in `C:\Development\node-v26.15.1-win-x64`, on PATH; CI uses the version in `.nvmrc`).
- **pnpm 10.28.0:** `npm install -g pnpm@10.28.0` (Node 25+ ships no corepack).
- **PowerShell script policy:** `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned` once.
- **Git** is PortableGit at `C:\PortableGit\bin` (Git Bash and Git Gui are there too).
- WAMP is **not** needed; Vite serves the app. The project lives in `C:\wamp64\www\cards` only for convenience.
- Line endings are LF everywhere (`.gitattributes`, `.editorconfig`). The repo has `git config core.autocrlf false`.

## 4. Repository layout and dependency rule

```
packages/engine    generic card-game engine (state, zones, steps, prompts, RNG, views)
packages/cardlib   helpers shared by games: decks, values, meld validation, contract solver
packages/games     game modules: hollywood/ (Phase 4), later more
packages/bots      computer players, simulation, invariants, golden replays
packages/protocol  network message schemas, lobby, room codes
packages/net       transports, HostRuntime, ClientRuntime, migration
apps/web           React app (UI, PWA)
scripts/           repo check scripts (plain Node, cross-platform)
```

Allowed internal dependencies (enforced by `pnpm check:boundaries`):

| Package | May import |
|---|---|
| `@cards/engine` | nothing internal |
| `@cards/cardlib` | engine |
| `@cards/games` | engine, cardlib |
| `@cards/bots` | engine, cardlib, games |
| `@cards/protocol` | engine |
| `@cards/net` | engine, protocol |
| `@cards/web` | everything |

- **Test-only exception:** `@cards/net` tests (`*.test.ts`, `__tests__/`) may import `@cards/cardlib`, `@cards/games` and `@cards/bots`, declared as `devDependencies`, so the runtimes can be tested with real games. Runtime code may not: the app injects the game registry and bot moves.
- Import other packages by name (`@cards/engine`), never by relative path.
- Declare every internal dependency in that package's `package.json` as `"workspace:*"`, plus a matching `references` entry in its `tsconfig.json`.
- Internal packages export TypeScript source directly (`"exports": { ".": "./src/index.ts" }`); there is no per-package build step.

## 5. Purity rules (engine, cardlib, games, bots)

`packages/engine`, `packages/cardlib`, `packages/games` and `packages/bots/src` must be **pure and deterministic** (bots too, so a seed always replays the same game). `pnpm check:purity` fails on:
- `Math.random`, `crypto.getRandomValues`, `crypto.randomUUID`: use the seeded RNG stored in game state;
- `Date.now`, `new Date`, `performance.now`, `setTimeout`, `setInterval`: no clocks or timers (a timeout, like the claim window's, is a host **system action** in the action log; `PLAN.md` §5.4);
- `window`, `document`, `localStorage`, `indexedDB`, `fetch(`: no DOM or I/O;
- Node built-ins outside `*.test.ts`.

Also, by design (code review, not a script):
- Game state is plain JSON: no classes, Maps, Sets or functions inside state.
- Game modules never mutate state directly; they use the kernel's context mutators (`PLAN.md` §5.4).
- **No game rules in `packages/engine`.** If a game needs something new, add a generic primitive with a test against the made-up test game (`miniCards`).
- Every ambiguous rule reads its `houseRules` key. Never hard-code a house-rule default.
- The banned words match anywhere in pure source, **comments included** (brew lesson): pick another word than `window` for the claim window in code (e.g. "claim span" / `claim`), or keep such words out of those packages.

## 6. Coding conventions

- **TypeScript strict** with `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes` (`tsconfig.base.json`). No `any`; use `unknown` and narrow.
- **Formatting and lint:** Biome (`biome.json`): 2-space indent, LF, 100 columns, double quotes. Run `pnpm format` before committing. Markdown is excluded from Biome on purpose (it would rewrite PLAN.md tables).
- **Rules data** lives in `packages/games/src/<game>/data/`. Spec-sync tests compare it with that game's `RULES_SPEC.md` (and the house rules with `OPEN_QUESTIONS.md`), so change the doc and the data together.
- **Property tests** use fast-check 5: `import * as fc from "fast-check"` and always `await fc.assert(...)` inside an `async` test. Otherwise failures show as unhandled errors while the test passes.
- **Tests** live next to code as `*.test.ts`. Name rule tests after their rule ID, e.g. `it("R-HW-BUY: the nearest player in turn order gets the card", …)`.
- **UI strings:** Swedish is the default language. Until i18n is ported (Phase 7) the placeholder pages hold Swedish text inline; from Phase 7 on, every string goes through the sv/en dictionaries.
- **Styling:** design tokens (`apps/web/src/theme/tokens.css`) via Tailwind utilities (`bg-felt-900`, `text-brass-400`, `font-display`, …). No raw hex colours in components. The Phase 0 tokens are temporary; Phase 8 replaces them.
- **Art:** from Phase 8, components render cards and pieces through the active **art pack**; game code never imports SVG or image assets directly.
- **Commits:** small, conventional (`feat(engine): …`, `fix(web): …`, `docs: …`, `chore: …`).

## 7. Engine rules of thumb (lessons carried over from brew)

- **Change state only through contexts.** If you need a new kind of change, add a kernel method that emits an event.
- **Reject a player action** by throwing `RuleViolation(code, message)`; a plain `Error` is for programming mistakes only. A rejected action never changes state.
- **Keep it JSON.** Store anything a step or module needs to remember in step data or game data.
- **Randomness** only through `ctx.rng`. Shuffles are the only random events in most card games; they must be replayable.
- **Hidden information:** every new zone or event must be classified (who may see it). `viewFor`/`eventsFor` are whitelists; add a test that the hidden part never reaches another player or a spectator.
- **Hot paths:** reading through Immer drafts is slow; read immutable card records from the un-drafted state and build new arrays once rather than splicing drafts many times.
- **Reactions, not "windows":** claims out of turn are *reactions* in code (`openReaction`, `closeReaction`, `onReactionClosed`); the word "window" is banned by the purity check.
- **List every step action in `actions()`.** The engine rejects step actions that `actions()` doesn't list for that player (with that payload, unless the descriptor has no `payloads`, meaning free-form). Legal actions are the only source of truth for UIs and bots.
- **Card IDs are secret too.** Never put a card ID into game data that views show (zone data, `view()` extras, events without `only`) unless every viewer can see that card.
- **Test a game with random play first:** `packages/engine/src/__tests__/play.ts` (`playRandom`, `allMoves`) and the checks in `properties.test.ts` find stuck states and leaks quickly; the test game `miniCards` shows every engine feature in use.
- **After any rule change, run a simulation** (`pnpm sim --games 500 --house-rules random --workers 2`). A violation prints the game seed (`sim#123`), which reproduces it exactly: `runGame(gameConfig("sim", 123, { houseRules: "random" }))`.
- **Golden replays changed?** If `pnpm golden` (or `pnpm check`) reports a changed game, a game's behaviour changed. That is a bug unless the rules or the bots were changed on purpose: then re-record with `pnpm golden --record`, say why in the commit message, and review the JSON diff (one action per line shows where the game went another way).
- **Game buttons come from legal actions.** A table screen shows a move only if the player's legal actions list it, and sends the payload exactly as listed (`payload: null` where `[null]` is listed). Game-specific screens put their logic in a pure, tested model (`apps/web/src/game/<game>/model.ts`); the components stay thin.
- **Cards are drawn by the art pack, never by hand.** Use `<Card face>` (and the other components in `apps/web/src/cards/`); a new look is a new pack in `src/art/`, not changes in game screens. Every look must keep the slots (250 × 350 box, index in the corners), four distinct suit silhouettes, legibility at 44 px, and WCAG AA (the tests check). Art is our own: never trace a real deck (PLAN §8, `docs/design/CREDITS.md`).
- **The lobby knows no game.** Everything game-specific in the app comes from the registry (player range, house-rule metadata) or the dictionaries by key (`game.<id>.*`, `hr.<id>.<rule>.*`). Adding a game means adding its texts, not lobby code; the i18n test lists what's missing.
- **The host's clock never enters the game state.** Time limits (the buy question's `claimSeconds`) live in the host runtime; when time runs out the host applies a `closeReaction` system action, which is logged like any other move. Clients get the time left in each `state` message.
- **Bots see only their own view.** A bot gets `viewFor(state, player)`, never the state, so it can't cheat. New prompts and steps need bot support (`packages/bots/src/hollywood.ts`, and `randomAction` for any descriptor), or simulations stall.
- **Make every round end.** A game must not be able to loop forever on legal moves, under any house-rule combination. Simulations flag "unfinished after N actions": find which rules allow the loop and add an end condition (Hollywood: the round ends when the stock can't give a card, and the stock is rebuilt at most 3 times per round, HW-30).
- **Offer a free-form action only when it can succeed**, with a hint holding a valid payload (Hollywood's `meld`); bots send the hint as is, so test that it passes under every house rule.

## 7b. Network and app rules of thumb (from Phase 6/7 on; brew lessons)

- **Every message is validated** with the Zod schemas in `@cards/protocol`; bump `PROTOCOL_VERSION` for incompatible changes.
- **The host is the only authority.** Clients send intents; the host checks `action.player`. Only the host runtime may send `@host` system actions.
- **Never send the full state:** only `viewFor` per player and `eventsFor` per player.
- **Test several players in one browser with `net=tabs`** (BroadcastChannel). Real phones are tested on the deployed HTTPS site.
- **Scrolling sheets:** a `flex flex-col overflow-y-auto` container must also have `[&>*]:shrink-0`, or panels get squeezed on short phones.
- **Browser tests:** tabs in one context only animate in the front tab, so `bringToFront()` before screenshots.
- **Card controls** (a button or tap target showing a card face) carry `data-card-control` and draw their cards with `decorative`; the control's own `aria-label` names the card. The axe scans skip only "label in name" for them.
- **Modal sheets** use `components/useDialog.ts` (focus in, Escape closes, focus back) with `role="dialog"`, `aria-modal` and a labelled heading.
- **Moving cards:** position with `transform` only (never `left`/`top`), so a drag repaints nothing; `e2e/perf.spec.ts` guards an 18-card hand next to a full table.
- **Card art stays cheap:** no transform per repeated shape (draw engravings as one path), shared fills from `art/material.tsx` with a fallback colour, shadows as box-shadows (never filters). Compare a change's speed by running the old and new builds alternately; this machine's timings drift.
- **Computer players run on the host** and are lobby seats, never engine state; so do stand-ins for absent people (`standIn` on the player record).
- **Host migration:** anything new in the host snapshot must survive backup/adopt; never send a token in clear to another player.

## 8. How to add a game module (from Phase 4 on)

1. Write `docs/rules/<game>/RULES_SPEC.md` and `OPEN_QUESTIONS.md` (our own words; every ambiguity a house rule with a default).
2. Create `packages/games/src/<game>/` exporting a `GameModule` (`PLAN.md` §5.4): data tables in `data/`, steps, actions, house-rule metadata, round/game end, `view` hook.
3. Reuse `@cards/cardlib` for decks, values and melds; add generic helpers there rather than in the game.
4. ≥ 1 test per rule ID and per house-rule value; a scripted full game; a simulation run with bots. Stack a table by card code rather than hunting for seeds (see `packages/games/src/hollywood/__tests__/harness.ts`, `rig`), and add a spec-sync test for the rules tables.
5. Register the module in `packages/games/src/index.ts` (`GAME_IDS` and the registry list).

## 9. Hard rules

- **Never commit `docs/images/`** (reference photos) or `.env` files. `pnpm check:repo` and CI enforce it.
- Never paste rulebook text or published card art into the repo.
- Never commit secrets (TURN credentials go in GitHub secrets or a local `.env`, which is gitignored).
- Don't change earlier phases' acceptance criteria. Propose changes in `PLAN.md` §12.
