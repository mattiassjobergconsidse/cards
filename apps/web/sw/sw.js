/**
 * The service worker (PLAN.md Phase 7, ported from brew). Generated into
 * dist/sw.js by the `cards-sw` plugin in vite.config.ts, which fills in BUILD and PRECACHE.
 *
 * - Pages: network first (a fresh visit gets the newest version, so players
 *   rarely end up on different builds), the cached page when offline or slow.
 * - Files: cache first (they are content-hashed), stored as they're fetched.
 * - A new version waits until the page asks for it (`SKIP_WAITING`), which the
 *   app only does when the player taps "Update" outside a game.
 */
const BUILD = "__CARDS_BUILD__";
const PRECACHE = /* __CARDS_PRECACHE__ */ [];
const CACHE = `cards-${BUILD}`;
const PAGE_TIMEOUT_MS = 4000;

const scoped = (path) => new URL(path, self.registration.scope).href;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE.map(scoped))));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith("cards-") && key !== CACHE) await caches.delete(key);
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

async function page(request) {
  const cache = await caches.open(CACHE);
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PAGE_TIMEOUT_MS);
    const response = await fetch(request, { signal: controller.signal });
    clearTimeout(timer);
    return response;
  } catch {
    return (
      (await cache.match(scoped("./"), { ignoreVary: true })) ||
      (await cache.match(request, { ignoreVary: true })) ||
      Response.error()
    );
  }
}

async function file(request) {
  const cache = await caches.open(CACHE);
  // ignoreVary: module scripts are requested with an Origin header that the
  // precached copies don't have; servers may answer "Vary: Origin".
  const hit = await cache.match(request, { ignoreVary: true });
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !request.url.startsWith(self.registration.scope))
    return;
  if (url.pathname.endsWith("/sw.js")) return;
  event.respondWith(request.mode === "navigate" ? page(request) : file(request));
});
