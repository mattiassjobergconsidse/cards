import { defineConfig, devices } from "@playwright/test";

// Runs against the production build served by `vite preview` (base path /cards/).
// Locally: `pnpm --filter @cards/web exec playwright install chromium` once, then `pnpm e2e`.
// Three projects: a Pixel-class and an iPhone-class phone (both in Chromium, the
// only browser CI installs) and a desktop. Tests tagged @long (whole games) run
// on the desktop only. Ported from brew.
const executablePath = process.env["PW_CHROMIUM_EXECUTABLE"];

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  reporter: process.env["CI"] ? [["github"], ["list"]] : "list",
  retries: process.env["CI"] ? 1 : 0,
  ...(process.env["CI"] ? { workers: 2 } : {}),
  use: {
    baseURL: "http://localhost:4173/cards/",
    trace: "retain-on-failure",
    // No single action may wait forever (an unbounded isEnabled once froze a test for 10 min).
    actionTimeout: 15_000,
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"] }, grepInvert: /@long/ },
    {
      name: "iphone",
      use: { ...devices["iPhone 14"], browserName: "chromium" },
      grepInvert: /@long/,
    },
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    command: "pnpm build && pnpm preview --strictPort",
    url: "http://localhost:4173/cards/",
    reuseExistingServer: !process.env["CI"],
    timeout: 120_000,
  },
});
