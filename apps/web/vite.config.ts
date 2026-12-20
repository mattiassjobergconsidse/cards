import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/**
 * Build ID for the network handshake (PLAN.md §6): a client from another
 * build is turned away with "version" and asked to reload. CI builds use the
 * commit; a local dev server gets one ID per start.
 */
const build = process.env["GITHUB_SHA"]?.slice(0, 12) ?? `dev-${Date.now().toString(36)}`;

// The site is served from https://mattiassjobergconsidse.github.io/cards/
// The service worker (brew's sw/sw.js + plugin) is ported in Phase 7.
export default defineConfig({
  base: "/cards/",
  plugins: [react(), tailwindcss()],
  define: { __CARDS_BUILD__: JSON.stringify(build) },
  server: { port: 5173 },
  preview: { port: 4173 },
});
