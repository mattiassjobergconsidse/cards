/**
 * Art packs (STYLE_GUIDE §2, ported from brew): components take data props
 * only and ask the active pack for the drawing, so a look can change (or be
 * replaced by illustrated art, Phase 11b) without touching game or layout
 * code.
 *
 * Every card is drawn in a fixed logical box: viewBox 0 0 250 350 (poker
 * ratio 63 × 88), corners rounded r = 16, the corner index in the left 80
 * units and its mirror in the right 80.
 */
import type { StandardFace } from "@cards/cardlib";

export const CARD_W = 250;
export const CARD_H = 350;

/** The looks (owner 2026-12-24); the illustrated S is the default since 2026-12-26 (owner). */
export const LOOKS = ["classic", "club", "midnight", "kitchen", "illustrated"] as const;
export type Look = (typeof LOOKS)[number];
export const DEFAULT_LOOK: Look = "illustrated";

/** Index letters follow the language: E Kn D K in Swedish, A J Q K in English. */
export type Letters = "sv" | "en";

export interface FaceArt {
  readonly face: StandardFace;
  readonly letters: Letters;
  /** Four-colour suits (♦ blue, ♣ green): a setting, off by default. */
  readonly fourColor: boolean;
  /** Unique per drawn card, for ids inside its SVG (clip paths). */
  readonly uid: string;
}

export interface ArtPack {
  readonly id: Look;
  /** A card face as SVG markup inside the 250 × 350 box. */
  face(p: FaceArt): string;
  /** The card back as SVG markup inside the 250 × 350 box. */
  back(): string;
  /** The look's main colours, for previews (the settings, the gallery). */
  readonly swatch: { readonly felt: string; readonly rail: string; readonly accent: string };
}
