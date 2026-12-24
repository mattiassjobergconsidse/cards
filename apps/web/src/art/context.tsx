/**
 * The active art pack (ported from brew). Components call `useArt()` and draw
 * through it; game code never imports SVG drawings directly. The app draws
 * with the look chosen in the settings (default S, *Svensk klassisk*);
 * `ArtProvider` lets a preview (the gallery, the settings) show another look.
 */
import { createContext, type ReactNode, useContext } from "react";
import { useLook } from "../settings/settings";
import { ART_PACKS } from "./packs";
import type { ArtPack } from "./types";

const ArtContext = createContext<ArtPack | null>(null);

export function ArtProvider({ pack, children }: { pack: ArtPack; children: ReactNode }): ReactNode {
  return <ArtContext.Provider value={pack}>{children}</ArtContext.Provider>;
}

export function useArt(): ArtPack {
  const chosen = ART_PACKS[useLook()];
  return useContext(ArtContext) ?? chosen;
}
