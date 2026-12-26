/**
 * Another player at the table (PLAN.md §7): name, cards in hand (a small
 * fan of backs and the number), whether they have laid down their contract,
 * their score, whose turn it is, and whether a computer is standing in for
 * them while they're away (Phase 12).
 */
import type { ReactNode } from "react";
import { StatusDot } from "../components/ui";
import { useT } from "../i18n";
import { Card } from "./Card";

/** Keys for the little fan of backs (at most five). */
const BACKS = ["b1", "b2", "b3", "b4", "b5"];

export function OpponentSeat({
  name,
  cards,
  score,
  melded = false,
  turn = false,
  dealer = false,
  connected = true,
  standIn = false,
  badges = [],
}: {
  name: string;
  cards: number;
  score: number;
  melded?: boolean;
  turn?: boolean;
  dealer?: boolean;
  connected?: boolean;
  /** A computer is playing this seat until the person is back. */
  standIn?: boolean;
  /** Short game-specific notes under the seat ("lappen!", "out"). */
  badges?: readonly string[];
}): ReactNode {
  const { t } = useT();
  const shown = Math.min(cards, 5);
  return (
    <section
      aria-label={t("seat.label", { name, count: cards, score })}
      data-turn={turn || undefined}
      className={`seat flex min-w-24 flex-col items-center gap-1 rounded-xl px-2 py-2 text-center ${turn ? "seat-turn" : ""}`}
    >
      <span className="flex items-center gap-1 font-ui text-sm font-bold text-cream-100">
        <StatusDot online={connected} label={t(connected ? "lobby.online" : "lobby.offline")} />
        <span className="max-w-24 truncate">{name}</span>
        {dealer ? (
          <span
            className="rounded-full bg-cream-100/20 px-1.5 text-[10px]"
            title={t("seat.dealer")}
          >
            {t("seat.dealerShort")}
          </span>
        ) : null}
      </span>
      <span aria-hidden className="flex h-8 items-end">
        {BACKS.slice(0, shown).map((key, i) => (
          <span
            key={key}
            style={{
              marginLeft: i ? -14 : 0,
              transform: `rotate(${(i - (shown - 1) / 2) * 7}deg)`,
            }}
          >
            <Card face={null} size={20} />
          </span>
        ))}
      </span>
      <span className="font-ui text-xs text-cream-300" aria-hidden>
        {t("seat.cards", { count: cards })} · {t("seat.points", { score })}
      </span>
      {standIn ? (
        <span className="rounded-full bg-cream-100/85 px-2 font-ui text-[11px] font-bold text-felt-950">
          {t("seat.standIn")}
        </span>
      ) : null}
      {melded ? (
        <span className="melded-badge rounded-full px-2 font-ui text-[11px] font-bold">
          {t("seat.melded")}
        </span>
      ) : null}
      {badges.map((b) => (
        <span key={b} className="melded-badge rounded-full px-2 font-ui text-[11px] font-bold">
          {b}
        </span>
      ))}
    </section>
  );
}
