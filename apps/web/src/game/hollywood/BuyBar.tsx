/**
 * The buy question (R-HW-BUY; PLAN.md Phase 9): when someone draws from the
 * stock, the others may buy the discard with a penalty card. Invited players
 * get *Köp* / *Passa* with a countdown; everyone sees who has answered.
 */
import type { StandardFace } from "@cards/cardlib";
import type { PlayerId } from "@cards/engine";
import { type ReactNode, useEffect, useState } from "react";
import { Card } from "../../cards/Card";
import { cardName } from "../../cards/names";
import { Button } from "../../components/ui";
import { capitalize, useT } from "../../i18n";
import type { BuyQuestion } from "./model";

/** Whole seconds left until `at` (ms on this device's clock), never below 0. */
export function secondsLeft(at: number, now: number): number {
  return Math.max(0, Math.ceil((at - now) / 1000));
}

export function BuyBar({
  buy,
  names,
  deadline,
  onAnswer,
}: {
  buy: BuyQuestion;
  names: (p: PlayerId) => string;
  /** When the question closes on this device's clock, or null (wait for everyone). */
  deadline: number | null;
  onAnswer: (answer: "buy" | "pass") => void;
}): ReactNode {
  const { t } = useT();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadline === null) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [deadline]);
  const left = deadline === null ? null : secondsLeft(deadline, now);
  const face: StandardFace | null = buy.card;
  return (
    <section
      aria-label={t("buy.buy")}
      data-testid="buy-bar"
      className="buy-bar flex flex-col gap-2 rounded-2xl border-2 border-brass-400 bg-felt-950/90 p-3 font-ui text-cream-100"
    >
      <div className="flex items-center gap-3">
        {face ? <Card face={face} size={44} /> : null}
        <p className="m-0 flex-1 text-base" role="status">
          {buy.canAnswer && face
            ? t("buy.question", { card: cardName(t, face) })
            : capitalize(
                t("buy.waiting", {
                  from: names(buy.from),
                  done: buy.answered.length,
                  total: buy.invited.length,
                }),
              )}
        </p>
        {left !== null ? (
          <span className="rounded-full bg-brass-400 px-2 py-0.5 text-sm font-bold text-felt-950 tabular-nums">
            {t("buy.secondsLeft", { seconds: left })}
          </span>
        ) : null}
      </div>
      {buy.canAnswer ? (
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => onAnswer("buy")}>
            {t("buy.buy")}
          </Button>
          <Button className="flex-1" variant="secondary" onClick={() => onAnswer("pass")}>
            {t("buy.pass")}
          </Button>
        </div>
      ) : buy.mine !== null ? (
        <p className="m-0 text-sm text-cream-300">
          {t("buy.answered", { answer: t(buy.mine === "buy" ? "buy.buy" : "buy.pass") })}
        </p>
      ) : null}
      {deadline !== null && left !== null ? (
        <span aria-hidden className="block h-1 overflow-hidden rounded bg-cream-100/15">
          <span
            className="block h-full bg-brass-400 transition-[width] duration-200"
            style={{ width: `${Math.min(100, (left / 8) * 100)}%` }}
          />
        </span>
      ) : null}
    </section>
  );
}
