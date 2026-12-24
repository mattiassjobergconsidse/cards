/**
 * Network configuration for the app (PLAN.md §6).
 *
 * - `net=tabs` in a route's query uses BroadcastChannel instead of WebRTC:
 *   several tabs of one browser form a room (development and e2e tests).
 *   The host's join link carries it on, so joiners use the same transport.
 * - TURN servers come from build-time env (`VITE_TURN_URLS`, `VITE_TURN_USERNAME`,
 *   `VITE_TURN_CREDENTIAL`; GitHub secrets in CI, `.env.local` locally). They end
 *   up in the public bundle, so use credentials meant for that (e.g. a free
 *   relay plan), never anything private.
 */
import type { TurnServer } from "@cards/net";

export type NetMode = "p2p" | "tabs";

export function netModeFrom(params: URLSearchParams): NetMode {
  return params.get("net") === "tabs" ? "tabs" : "p2p";
}

/** Trystero app ID: the site's address, so every copy of this build meets in the same rooms. */
export function appId(location: { host: string; pathname: string }): string {
  return `cards:${location.host}${location.pathname}`;
}

export interface TurnEnv {
  readonly VITE_TURN_URLS?: string | undefined;
  readonly VITE_TURN_USERNAME?: string | undefined;
  readonly VITE_TURN_CREDENTIAL?: string | undefined;
}

/** TURN servers from the env; none when VITE_TURN_URLS is empty (Trystero's STUN defaults apply). */
export function turnServers(env: TurnEnv): TurnServer[] {
  const urls = (env.VITE_TURN_URLS ?? "")
    .split(",")
    .map((u) => u.trim())
    .filter((u) => u.length > 0);
  if (urls.length === 0) return [];
  return [
    {
      urls,
      ...(env.VITE_TURN_USERNAME ? { username: env.VITE_TURN_USERNAME } : {}),
      ...(env.VITE_TURN_CREDENTIAL ? { credential: env.VITE_TURN_CREDENTIAL } : {}),
    },
  ];
}
