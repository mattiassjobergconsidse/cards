# ADR 0001: Reuse brew's architecture: browser-tab host, WebRTC P2P, static on GitHub Pages

- **Status:** Accepted (2026-12-20, Phase 0)
- **Deciders:** the owner, with the planning agent

## Context

The owner wants a general engine for multiplayer card games, played on phones around a table, starting with Hollywood (4–6 players). The same owner's board game **brew** ("Brygd", `mattiassjobergconsidse/brew`) already solved the hard, game-independent problems: hosting without a backend, joining by QR code, peer-to-peer play, reconnection, persistence, host migration, a TV view, an installable app, bots, simulation and browser tests. Its decision record is brew's `docs/adr/0001-browser-host-p2p.md`; its follow-up is brew's ADR 0002 (own service worker, host migration).

## Options

1. **Start fresh** with a different stack or a hosted backend.
2. **Reuse brew's architecture, tooling and game-independent code**, and write a new, game-agnostic engine.
3. **Extend brew itself** into a multi-game app.

## Decision

**Option 2.**
- Same topology: player one's browser tab is the authoritative host; others connect over WebRTC (Trystero signalling, TURN fallback); static hosting on GitHub Pages; a hosted relay stays a possible `Transport` later.
- Same stack and pinned versions, same monorepo layout, check scripts, CI/CD, test strategy and agent workflow (`PLAN.md` §9).
- Brew's network, protocol and web-shell code is **copied and adapted** (`PLAN.md` §9b), not shared as a package, so both projects can change independently while this one is young. Sharing can be revisited later (`PLAN.md` Phase 15).
- The engine is **new** (`PLAN.md` §5): brew's is built around chips, bags and cauldrons; card games need zones with declared visibility, turns, and reaction windows (claiming a discard during another player's turn). Brew's engine *patterns* (pure reducer, seeded RNG in state, step pipeline, prompts, kernel-only mutation, whitelisted views, replay) are kept.

Option 3 was rejected: brew is finished and in use; mixing a second engine into it would risk the working game and blur its rules-specific code.

## Consequences

- Most risks and mitigations are already known and implemented in brew (wake lock, IndexedDB snapshots, reconnect by token, TURN, strategy fallback, build-ID check, host migration).
- Card games hide more information than brew (every hand). The host tab sees everything and the migration backup holds the full state, which is accepted among friends, as in brew. Every network view is redacted per player.
- Fixes to shared logic (e.g. a transport bug) may need to be made in both repos until a shared package exists.
