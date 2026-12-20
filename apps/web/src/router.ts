import { useSyncExternalStore } from "react";

/**
 * Minimal hash router (GitHub Pages has no SPA fallback, see PLAN.md §3).
 * Routes look like `#/join?r=ROOM&k=SECRET`.
 */
export type Route =
  "home" | "host" | "join" | "table" | "rules" | "history" | "game" | "gallery" | "notFound";

export interface Location {
  route: Route;
  params: URLSearchParams;
}

const ROUTES: Record<string, Route> = {
  "": "home",
  "/": "home",
  "/host": "host",
  "/join": "join",
  "/table": "table",
  "/rules": "rules",
  "/history": "history",
  "/game": "game",
  "/gallery": "gallery",
};

export function parseHash(hash: string): Location {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  const [path = "", query = ""] = raw.split("?", 2);
  return { route: ROUTES[path] ?? "notFound", params: new URLSearchParams(query) };
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

function getHash(): string {
  return window.location.hash;
}

export function useLocation(): Location {
  const hash = useSyncExternalStore(subscribe, getHash, () => "");
  return parseHash(hash);
}

export function href(
  route: Exclude<Route, "notFound">,
  params: Readonly<Record<string, string | undefined>> = {},
): string {
  const query = Object.entries(params)
    .filter((e): e is [string, string] => e[1] !== undefined)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&");
  const path = route === "home" ? "#/" : `#/${route}`;
  return query ? `${path}?${query}` : path;
}

/** Go to a route (adds a history entry, like following a link). */
export function navigate(
  route: Exclude<Route, "notFound">,
  params: Readonly<Record<string, string | undefined>> = {},
): void {
  window.location.hash = href(route, params);
}
