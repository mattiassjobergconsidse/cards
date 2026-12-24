import { readFileSync } from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/**
 * Build ID for the network handshake (PLAN.md §6): a client from another
 * build is turned away with "version" and asked to reload. CI builds use the
 * commit; a local dev server gets one ID per start.
 */
const build = process.env["GITHUB_SHA"]?.slice(0, 12) ?? `dev-${Date.now().toString(36)}`;

/** Files from `public/` that the app needs offline (the build's own files are added). */
const PUBLIC_FILES = [
  "./",
  "favicon.svg",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon.svg",
];

/**
 * Writes dist/sw.js from sw/sw.js with this build's id and the list of files
 * to cache (ported from brew). Fonts: only Latin subsets are cached up front;
 * others are cached the first time a page needs them.
 */
function serviceWorker(): Plugin {
  return {
    name: "cards-sw",
    apply: "build",
    generateBundle(_options, bundle) {
      const files = Object.keys(bundle).filter(
        (f) =>
          !f.endsWith(".map") &&
          f !== "index.html" &&
          (!/\.woff2?$/.test(f) || /-latin-\d/.test(f)),
      );
      const source = readFileSync(new URL("./sw/sw.js", import.meta.url), "utf8")
        .replace("__CARDS_BUILD__", build)
        .replace("/* __CARDS_PRECACHE__ */ []", JSON.stringify([...PUBLIC_FILES, ...files].sort()));
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}

// The site is served from https://mattiassjobergconsidse.github.io/cards/
export default defineConfig({
  base: "/cards/",
  plugins: [react(), tailwindcss(), serviceWorker()],
  define: { __CARDS_BUILD__: JSON.stringify(build) },
  server: { port: 5173 },
  preview: { port: 4173 },
});
