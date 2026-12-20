# ARCHITECTURE.md — living system description

> Keep this file current. When structure, APIs or tool versions change, update it in the same session. Decisions with trade-offs get an ADR in `docs/adr/`.
> **Status:** Phase 0 done (workspace, tooling, checks, CI/CD, placeholder site). The packages exist as empty, wired-up skeletons; the engine arrives in Phase 2.

## 1. Big picture

- **Cards** (Swedish: **Kort**) is a static web app on GitHub Pages (`https://mattiassjobergconsidse.github.io/cards/`). There is no backend.
- It is a **general card-game engine** with one module per game; the first game is **Hollywood** (Swedish contract rummy, 4–6 players).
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
| `@cards/engine` | Pure, deterministic, game-agnostic engine: cards, zones with visibility, seats/turns/rounds, step pipeline, reaction windows, prompts, events, `viewFor`/`eventsFor`, `replay` (`PLAN.md` §5) | skeleton (Phase 2) |
| `@cards/cardlib` | Helpers shared by games: standard decks with jokers, card values, set/run validation with jokers, contract solver (`PLAN.md` §5.5) | skeleton (Phase 3) |
| `@cards/games` | Game modules: data tables, steps, actions, house rules, view hooks. Hollywood first | skeleton (Phase 4) |
| `@cards/bots` | Bot framework, per-game bots, simulation, invariants, fuzzing, golden replays (ported from brew) | skeleton (Phase 5) |
| `@cards/protocol` | Zod schemas for network messages, game-generic lobby, room codes (ported from brew) | skeleton (Phase 6) |
| `@cards/net` | `Transport` + Loopback / BroadcastChannel / Trystero, `HostRuntime`, `ClientRuntime`, store, migration (ported from brew) | skeleton (Phase 6) |
| `@cards/web` | React UI, hash routing, theme, art packs, PWA | placeholder home page + placeholder routes |

The dependency rule is in `AGENTS.md` §4 and is enforced by `scripts/check-boundaries.mjs`:
`engine ← cardlib ← games ← bots`; `engine ← protocol ← net ← web`; `web` may use everything. `net` runtime code never imports games or bots (the app injects the game registry and bot moves); its tests may.

Internal packages export TypeScript source directly; Vite and Vitest compile it. `tsc -b` type-checks via project references (declarations go to the gitignored `dist-types/`).

## 3. Engine (design; built in Phase 2)

See `PLAN.md` §5 for the full design. In short:
- `(state, action) → (state', events)`, plain-JSON state, seeded xoshiro128** RNG in state, `replay(setup, seed, log)` reproduces a game exactly.
- **Cards** are immutable records (`cards[id]`); **zones** (`stock`, `discard`, `hand:p1`, `meld:7`, …) hold ordered card IDs and declare a **visibility** (`hidden`, `owner`, `public`, `top`, `secret`). Views are built from these rules, so a new zone is hidden unless declared otherwise.
- A **game module** supplies setup, steps, actions, round/game end, house rules and a view hook. The engine contains no game rules.
- Brew's step kinds (`auto`, `simultaneous`, `sequential`, `lockstep`) plus **reaction windows** (others may claim during someone's turn). Timeouts are `@host` **system actions** in the log; the engine never reads a clock.

## 4. Network (design; ported in Phase 6)

Brew's protocol and runtimes (`PLAN.md` §6): star topology over a `Transport`; join link `#/join?r=<roomId>&k=<roomSecret>` and a 16-character join code; full redacted view per change; seq/ack with resends; reconnect by token; build-ID check; TV spectators (`watch`); backups and takeover for host migration. New: game-generic lobby settings (`game`, module options, house rules) and the reaction-window timer in the host runtime.

## 5. Web app

- **Routing:** hash-based (`apps/web/src/router.ts`, ported from brew unchanged): `#/`, `#/host`, `#/join`, `#/game`, `#/table`, `#/rules`, `#/history`, `#/gallery`; anything else is a 404 page. GitHub Pages has no SPA fallback, hence the hash.
- **Phase 0 pages:** `HomePage` (title, a sketch of three fanned cards, *Skapa spel* / *Gå med i spel*) and `PlaceholderPage` for every other route, inside `Shell`. Swedish text inline until i18n is ported (Phase 7).
- **Theme:** `src/theme/tokens.css` holds **temporary** tokens (felt greens, rail browns, card face, suit colours, brass accent, system fonts), mapped into Tailwind v4 utilities in `index.css` via `@theme inline`. The felt background is pure CSS gradients. Phase 8 replaces the tokens with the approved style guide's.
- **Build ID:** `src/build.ts` reads `__CARDS_BUILD__`, injected by `vite.config.ts` (the commit in CI, one ID per dev-server start); the network hello uses it from Phase 6.
- **Not yet ported:** service worker/PWA (Phase 7/12), i18n, settings, sound, session, lobby (Phase 7).

## 6. Quality gates

| Gate | Tool | Where |
|---|---|---|
| Lint + format | Biome | `pnpm lint` |
| Types | TypeScript `tsc -b` (strict) | `pnpm typecheck` |
| Purity (engine, cardlib, games, bots) | `scripts/check-engine-purity.mjs` (also bans timers) | `pnpm check:purity` |
| Package boundaries | `scripts/check-boundaries.mjs` | `pnpm check:boundaries` |
| Repo hygiene (no `docs/images/`, no `.env`) | `scripts/check-repo.mjs` | `pnpm check:repo` |
| Unit tests | Vitest (root `vitest.config.ts`: `packages` and `web` projects) | `pnpm test` |
| Coverage | `@vitest/coverage-v8`: ≥ 90 % overall; cardlib and games 100 % functions | `pnpm test:coverage` (part of `pnpm check`) |
| E2E | Playwright against `vite preview` (Pixel 7, iPhone 14 in Chromium, desktop) | `pnpm e2e` |

**CI:** `.github/workflows/ci.yml` runs `check` and `build` on pull requests and non-main branches. `deploy.yml` runs `check` and `build` on `main` (with the `TURN_*` secrets as `VITE_TURN_*`), then deploys `apps/web/dist` to GitHub Pages. `e2e.yml` runs only by hand until Phase 13 turns it on for every push.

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
| tsx | 4.23.16 |
| Playwright | 1.66.1 |
