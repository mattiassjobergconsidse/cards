/**
 * A meld on the table (PLAN.md Phase 8): a set or a run as a row of
 * overlapping cards. A joker shows the card it stands for underneath
 * ("= 7♥"), as the rules fix its meaning when laid (R-HW-JOKER).
 */
import type { Rank, StandardFace, Suit } from "@cards/cardlib";
import type { ReactNode } from "react";
import { indexOf } from "../art/standard";
import type { Letters } from "../art/types";
import { useT } from "../i18n";
import { Card } from "./Card";
import { cardName, rankPlural, suitName } from "./names";

export interface MeldCard {
  readonly id: string;
  readonly face: StandardFace;
  /** For a joker: the card it stands for (suit null in a set). */
  readonly standsFor?: { readonly rank: Rank; readonly suit: Suit | null };
}

const SYMBOL: Record<Suit, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };

export function Meld({
  kind,
  cards,
  size = 44,
  onDrop,
  highlight = false,
  dimmed = false,
}: {
  kind: "set" | "run";
  cards: readonly MeldCard[];
  size?: number;
  /** Lay off here (tap target), when allowed. */
  onDrop?: () => void;
  highlight?: boolean;
  dimmed?: boolean;
}): ReactNode {
  const { t, lang } = useT();
  const first = cards.find((c) => !("joker" in c.face)) ?? cards[0];
  const what =
    kind === "set"
      ? t("meld.set", {
          rank: first && !("joker" in first.face) ? rankPlural(t, first.face.rank) : "",
        })
      : t("meld.run", {
          suit: first && !("joker" in first.face) ? suitName(t, first.face.suit) : "",
        });
  const label = `${what}: ${cards.map((c) => (c.standsFor ? t("meld.jokerAs", { card: jokerMeaning(c, lang as Letters) }) : cardName(t, c.face))).join(", ")}`;
  const row = (
    <span className="flex items-start">
      {cards.map((c, i) => (
        <span
          key={c.id}
          className="flex flex-col items-center"
          style={{ marginLeft: i ? -size * 0.48 : 0, zIndex: i }}
        >
          <Card face={c.face} size={size} dimmed={dimmed} decorative />
          {c.standsFor ? (
            <span
              aria-hidden
              className="joker-tag mt-0.5 rounded px-1 font-ui text-[11px] leading-tight font-bold"
            >
              = {jokerMeaning(c, lang as Letters)}
            </span>
          ) : null}
        </span>
      ))}
    </span>
  );
  return onDrop ? (
    <button
      data-card-control
      type="button"
      aria-label={t("meld.layOff", { meld: label })}
      onClick={onDrop}
      className={`rounded-lg border-0 bg-transparent p-1 ${highlight ? "meld-target" : ""}`}
      data-testid="meld"
    >
      {row}
    </button>
  ) : (
    <div role="img" aria-label={label} className="p-1" data-testid="meld">
      {row}
    </div>
  );
}

function jokerMeaning(c: MeldCard, letters: Letters): string {
  const s = c.standsFor;
  if (!s) return "";
  return `${indexOf(s.rank, letters)}${s.suit ? SYMBOL[s.suit] : ""}`;
}
