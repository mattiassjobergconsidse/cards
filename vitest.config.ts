import { defineConfig } from "vitest/config";

// One Vitest run covers every workspace package (unit tests live next to the code as *.test.ts).
// Ported from brew.
export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: [
        "packages/engine/src/**/*.ts",
        "packages/cardlib/src/**/*.ts",
        "packages/games/src/**/*.ts",
        "packages/bots/src/**/*.ts",
        "packages/protocol/src/**/*.ts",
        "packages/net/src/**/*.ts",
      ],
      exclude: ["**/*.test.ts", "**/__tests__/**"],
      reporter: ["text-summary", "text"],
      thresholds: {
        // PLAN.md Phase 2 acceptance: ≥ 90 % line coverage on the engine core.
        lines: 90,
        statements: 90,
        functions: 90,
        branches: 85,
        // PLAN.md Phases 3–4: every card-library and game function runs in a test.
        "packages/cardlib/src/**/*.ts": { functions: 100, lines: 95, statements: 95, branches: 85 },
        "packages/games/src/**/*.ts": { functions: 100, lines: 95, statements: 95, branches: 85 },
      },
    },
    projects: [
      {
        test: {
          name: "packages",
          include: ["packages/*/src/**/*.test.ts", "packages/*/cli/**/*.test.ts"],
          environment: "node",
          // Property tests and whole simulated games take seconds; on a busy or slower machine
          // (coverage on, files in parallel) the default 5 s is too tight. A hang still fails.
          testTimeout: 30_000,
        },
      },
      {
        test: {
          name: "web",
          include: ["apps/web/src/**/*.test.{ts,tsx}"],
          environment: "node",
          // Let tests read CSS as text (`tokens.css?raw`).
          css: { include: [/tokens\.css/] },
        },
      },
    ],
  },
});
