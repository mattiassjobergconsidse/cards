/**
 * The meld builder (PLAN.md Phase 9): the player makes melds from chosen
 * hand cards (or takes the engine's suggestion), sees which contract parts
 * are covered, picks what an ambiguous joker means, and lays them down.
 * The host checks the melds again; this only helps the player get there.
 */
import type { Card, Contract, Meld as MeldLayout, MeldRules } from "@cards/cardlib";
import type { ReactNode } from "react";
import { indexOf } from "../../art/standard";
import type { Letters } from "../../art/types";
import { contractText } from "../../cards/ContractBadge";
import { Meld } from "../../cards/Meld";
import { Button } from "../../components/ui";
import { type StringKey, useT } from "../../i18n";
import { checklist, chosenLayout, type Draft, layoutsOf } from "./model";

const SYMBOL = { S: "♠", H: "♥", D: "♦", C: "♣" } as const;

/** A layout's joker meanings in short form: "6♦", or "7" in a set. */
function jokerMeanings(m: MeldLayout, letters: Letters): string {
  return m.cards
    .filter((c) => c.joker)
    .map((c) => `${indexOf(c.rank, letters)}${c.suit ? SYMBOL[c.suit] : ""}`)
    .join(", ");
}

export function MeldBuilder({
  mode,
  hand,
  rules,
  contract,
  drafts,
  selected,
  longer,
  extra,
  hint,
  onDrafts,
  onConfirm,
  onCancel,
}: {
  /** The contract (first meld) or one new meld after it. */
  mode: "contract" | "new";
  hand: readonly Card[];
  rules: MeldRules;
  contract: Contract;
  drafts: readonly Draft[];
  selected: ReadonlySet<string>;
  /** Contract melds may be longer than the minimum. */
  longer: boolean;
  /** Extra melds are allowed with the contract. */
  extra: boolean;
  hint: readonly Draft[] | null;
  onDrafts: (drafts: Draft[]) => void;
  onConfirm: (melds: MeldLayout[]) => void;
  onCancel: () => void;
}): ReactNode {
  const { t, lang } = useT();
  const layouts = drafts.map((d) => chosenLayout(d, hand, rules));
  const valid = layouts.filter((m): m is MeldLayout => m !== null);
  const check = checklist(contract, valid, { longer, extra });
  const allValid = valid.length === drafts.length && drafts.length > 0;
  const ready = mode === "new" ? allValid && drafts.length === 1 : allValid && check.complete;
  const faceOf = (id: string) => hand.find((c) => c.id === id)?.face;

  return (
    <section
      aria-label={t(mode === "new" ? "builder.titleNew" : "builder.title")}
      data-testid="meld-builder"
      className="flex flex-col gap-3 rounded-2xl border-2 border-brass-400 bg-felt-950/95 p-3 font-ui text-cream-100"
    >
      <h2 className="m-0 font-display text-xl font-normal">
        {t(mode === "new" ? "builder.titleNew" : "builder.title")}
      </h2>
      <p className="m-0 text-sm text-cream-300">{t("builder.intro")}</p>
      {mode === "contract" ? (
        <div className="text-sm">
          <span className="font-bold">{t("builder.needed")}: </span>
          {contractText(t, contract)}
          <ul
            className="m-0 mt-1 flex list-none flex-wrap gap-2 p-0"
            aria-label={t("builder.needed")}
          >
            {contract.parts.map((p, i) => (
              <li
                // biome-ignore lint/suspicious/noArrayIndexKey: contract parts are positions
                key={i}
                className={`rounded-full px-2 py-0.5 text-xs font-bold ${check.parts[i] ? "bg-brass-400 text-felt-950" : "bg-cream-100/15"}`}
              >
                {t(`contract.${p.kind}.one` as StringKey, { len: t(`num.${p.min}` as StringKey) })}{" "}
                · {t(check.parts[i] ? "builder.done" : "builder.missing")}
              </li>
            ))}
          </ul>
          {contract.useAllCards ? (
            <p className="m-0 mt-1 text-xs text-cream-300">{t("builder.wholeHand")}</p>
          ) : null}
        </div>
      ) : null}

      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {drafts.map((d, i) => {
          const options = layoutsOf(d, hand, rules);
          const layout = layouts[i];
          const cards = layout
            ? layout.cards.map((c) => ({
                id: c.id,
                face: faceOf(c.id) ?? { joker: 1, color: "red" as const },
                ...(c.joker ? { standsFor: { rank: c.rank, suit: c.suit } } : {}),
              }))
            : d.cards.flatMap((id) => {
                const face = faceOf(id);
                return face ? [{ id, face }] : [];
              });
          return (
            <li
              key={d.cards.join(",")}
              className="flex flex-wrap items-center gap-2 rounded-xl bg-cream-100/5 p-1"
            >
              <Meld kind={layout?.kind ?? "set"} cards={cards} size={40} dimmed={!layout} />
              {!layout ? (
                <span className="text-xs font-bold text-brass-300">{t("builder.invalid")}</span>
              ) : null}
              {options.length > 1 ? (
                <label className="flex items-center gap-1 text-xs">
                  {t("builder.jokerAs")}
                  <select
                    className="min-h-9 rounded-lg border-2 border-rail-700 bg-card-face px-2 text-sm text-card-ink"
                    value={Math.min(d.choice, options.length - 1)}
                    onChange={(e) =>
                      onDrafts(
                        drafts.map((x, j) =>
                          j === i ? { ...x, choice: Number(e.target.value) } : x,
                        ),
                      )
                    }
                  >
                    {options.map((o, k) => (
                      <option key={JSON.stringify(o)} value={k}>
                        {jokerMeanings(o, lang as Letters)}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <button
                type="button"
                className="ml-auto h-9 w-9 rounded-lg bg-cream-100/10 text-cream-100"
                aria-label={t("builder.remove", { meld: String(i + 1) })}
                onClick={() => onDrafts(drafts.filter((_, j) => j !== i))}
              >
                ✕
              </button>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          disabled={selected.size === 0}
          onClick={() => onDrafts([...drafts, { cards: [...selected], choice: 0 }])}
        >
          {t("builder.make")}
        </Button>
        {hint ? (
          <Button variant="secondary" onClick={() => onDrafts(hint.map((d) => ({ ...d })))}>
            {t("builder.suggest")}
          </Button>
        ) : null}
      </div>
      <div className="flex gap-2">
        <Button className="flex-1" disabled={!ready} onClick={() => onConfirm(valid)}>
          {t("builder.confirm")}
        </Button>
        <Button variant="quiet" onClick={onCancel}>
          {t("builder.cancel")}
        </Button>
      </div>
    </section>
  );
}
