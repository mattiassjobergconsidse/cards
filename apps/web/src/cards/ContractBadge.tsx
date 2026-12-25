/**
 * The round's contract, always visible (PLAN.md §7): "Omgång 3 av 6 · två
 * stegar om fyra (olika färger)". Built from the contract data, so it fits
 * any contract game.
 */
import type { Contract } from "@cards/cardlib";
import type { ReactNode } from "react";
import { type StringKey, type Translate, useT } from "../i18n";

const num = (t: Translate, n: number): string =>
  n >= 1 && n <= 6 ? t(`num.${n}` as StringKey) : String(n);

/** The contract in words: "två trissar och en stege om fyra". */
export function contractText(t: Translate, contract: Contract): string {
  const groups: { kind: "set" | "run"; min: number; count: number }[] = [];
  for (const p of contract.parts) {
    const last = groups[groups.length - 1];
    if (last && last.kind === p.kind && last.min === p.min) last.count += 1;
    else groups.push({ kind: p.kind, min: p.min, count: 1 });
  }
  const words = groups.map((g) =>
    t(`contract.${g.kind}.${g.count === 1 ? "one" : "many"}` as StringKey, {
      count: num(t, g.count),
      len: num(t, g.min),
    }),
  );
  const joined =
    words.length > 1
      ? `${words.slice(0, -1).join(", ")} ${t("contract.and")} ${words.at(-1)}`
      : (words[0] ?? "");
  const notes = [
    ...(contract.runsDistinctSuits ? [t("contract.distinct")] : []),
    ...(contract.useAllCards ? [t("contract.allCards")] : []),
  ];
  return notes.length > 0 ? `${joined} (${notes.join(", ")})` : joined;
}

export function ContractBadge({
  round,
  rounds,
  contract,
  onOpen,
}: {
  round: number;
  rounds: number;
  contract: Contract;
  /** Makes the badge a button (in a game: open the contract table and the rules). */
  onOpen?: () => void;
}): ReactNode {
  const { t } = useT();
  if (onOpen)
    return (
      <button
        type="button"
        onClick={onOpen}
        className="contract-badge m-0 inline-flex min-h-10 cursor-pointer flex-wrap items-baseline gap-x-2 rounded-full border-0 px-4 py-1 text-left font-ui text-sm"
        data-testid="contract"
      >
        <span className="font-bold">{t("contract.round", { round, rounds })}</span>
        <span>{contractText(t, contract)}</span>
        <span aria-hidden className="font-bold">
          ⓘ
        </span>
        <span className="sr-only">{t("help.contractMore")}</span>
      </button>
    );
  return (
    <p
      className="contract-badge m-0 inline-flex flex-wrap items-baseline gap-x-2 rounded-full px-4 py-1 font-ui text-sm"
      data-testid="contract"
    >
      <span className="font-bold">{t("contract.round", { round, rounds })}</span>
      <span>{contractText(t, contract)}</span>
    </p>
  );
}
