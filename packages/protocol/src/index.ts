/** @cards/protocol: Network message schemas, lobby and room codes (PLAN.md §6, Phase 6). */
import { ENGINE_API_VERSION } from "@cards/engine";

/** Bumped on every incompatible message change (Phase 6 starts at 1). */
export const PROTOCOL_VERSION = 0;

export const PROTOCOL_ENGINE_API = ENGINE_API_VERSION;
