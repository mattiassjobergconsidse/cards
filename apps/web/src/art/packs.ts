/** Every look's art pack (STYLE_GUIDE §2). */
import { classicPack } from "./classic";
import { illustratedPack } from "./illustrated";
import { CLUB, KITCHEN, MIDNIGHT, standardPack } from "./standard";
import type { ArtPack, Look } from "./types";

export const ART_PACKS: Readonly<Record<Look, ArtPack>> = {
  classic: classicPack,
  club: standardPack(CLUB),
  midnight: standardPack(MIDNIGHT),
  kitchen: standardPack(KITCHEN),
  illustrated: illustratedPack,
};
