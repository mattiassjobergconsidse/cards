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
- Built and tested in the cloud workspace (Linux) and copied into the owner's folder; the owner runs `pnpm install` + `pnpm check` on Windows and pushes.

**Next**
- Phase 1 (Hollywood rules spec) needs the owner's answers to `PLAN.md` §9c; Phase 2 (engine core) can start in parallel.
