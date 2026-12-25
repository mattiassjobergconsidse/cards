/**
 * One playing card (PLAN.md Phase 8): `<Card face size selected dimmed
 * faceDown>`, drawn by the active art pack from the face data. Its spoken
 * name follows the language ("hjärter sju", "seven of hearts"); a face-down
 * card says only that it is a card.
 */
import type { StandardFace } from "@cards/cardlib";
import { memo, type ReactNode, useId } from "react";
import { useArt } from "../art/context";
import { BACK_FINISH, backSymbol, ensureCardDefs, FACE_FINISH } from "../art/material";
import { CARD_H, CARD_W, type Letters } from "../art/types";
import { type Translate, useT } from "../i18n";
import { useSetting } from "../settings/settings";
import { cardName } from "./names";

export interface CardProps {
  /** The face, or null for a card whose face this player can't see. */
  readonly face: StandardFace | null;
  /** Width in CSS pixels (the height follows the 63 × 88 ratio). */
  readonly size?: number;
  /** Lifted and outlined (chosen in a hand). */
  readonly selected?: boolean;
  /** Greyed out (not playable now). */
  readonly dimmed?: boolean;
  /** Show the back even when the face is known (e.g. the stock). */
  readonly faceDown?: boolean;
  readonly className?: string;
  /** Overrides the spoken name (e.g. a joker that stands for a card). */
  readonly label?: string;
  /** Hidden from screen readers: the button or group around it carries the name. */
  readonly decorative?: boolean;
}

/** Height for a card `width` pixels wide. */
export const cardHeight = (width: number): number => Math.round((width * CARD_H) / CARD_W);

const Drawing = memo(function Drawing({ markup }: { markup: string }): ReactNode {
  // The markup is built by our own art packs from card data, never from user input.
  // biome-ignore lint/security/noDangerouslySetInnerHtml: art-pack SVG, see above
  return <g dangerouslySetInnerHTML={{ __html: markup }} />;
});

export const Card = memo(function Card({
  face,
  size = 64,
  selected = false,
  dimmed = false,
  faceDown = false,
  className = "",
  label,
  decorative = false,
}: CardProps): ReactNode {
  const art = useArt();
  const { lang, t } = useT();
  const fourColor = useSetting("fourColor");
  const uid = `c${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const hidden = faceDown || face === null;
  // Every look gets the same material on top: paper, grain and bevel; a sheen on backs (Phase 11b).
  // A back is drawn once into the page and referred to (`backSymbol`); faces are drawn per card.
  ensureCardDefs();
  const backId = hidden ? backSymbol(art.id, art.back) : null;
  const markup = hidden
    ? backId
      ? `<use href="#${backId}" width="250" height="350"/>`
      : art.back() + BACK_FINISH
    : art.face({ face, letters: lang as Letters, fourColor, uid }) + FACE_FINISH;
  const name = label ?? (hidden ? t("card.back") : cardName(t, face));
  return (
    <svg
      role={decorative ? "presentation" : "img"}
      aria-label={decorative ? undefined : name}
      aria-hidden={decorative || undefined}
      viewBox={`0 0 ${CARD_W} ${CARD_H}`}
      width={size}
      height={cardHeight(size)}
      data-card={hidden ? "back" : undefined}
      data-selected={selected || undefined}
      className={`card block shrink-0 ${selected ? "card-selected" : ""} ${dimmed ? "card-dimmed" : ""} ${className}`}
    >
      <Drawing markup={markup} />
    </svg>
  );
});

export type { Translate };
