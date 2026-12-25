/**
 * The stock or the discard pile (PLAN.md Phase 8): a little stack whose
 * height shows roughly how many cards are left, the top card (face down for
 * the stock) and the count. Tappable when the player may take from it.
 */
import type { StandardFace } from "@cards/cardlib";
import type { ReactNode } from "react";
import { useT } from "../i18n";
import { Card, cardHeight } from "./Card";

export function Pile({
  kind,
  count,
  top = null,
  size = 64,
  onTake,
  highlight = false,
  caption,
}: {
  kind: "stock" | "discard";
  count: number;
  /** The discard pile's top card (ignored for the stock). */
  top?: StandardFace | null;
  size?: number;
  onTake?: () => void;
  /** The player may take from here now. */
  highlight?: boolean;
  /** Replaces the short caption under the pile (a game whose words differ). */
  caption?: string;
}): ReactNode {
  const { t } = useT();
  const layers = Math.min(4, Math.ceil(count / 12));
  const name = t(kind === "stock" ? "pile.stock" : "pile.discard", { count });
  const body = (
    <span
      className="relative block"
      style={{ width: size + layers * 2, height: cardHeight(size) + layers * 2 }}
    >
      {Array.from({ length: layers }, (_, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed decorative layers
          key={i}
          aria-hidden
          className="pile-layer absolute rounded-[8%]"
          style={{
            left: (layers - i) * 2,
            top: (layers - i) * 2,
            width: size,
            height: cardHeight(size),
          }}
        />
      ))}
      {count > 0 ? (
        <span className="absolute top-0 left-0">
          <Card
            face={kind === "stock" ? null : top}
            faceDown={kind === "stock"}
            size={size}
            label={name}
          />
        </span>
      ) : (
        <span
          className="absolute top-0 left-0 block rounded-[8%] border-2 border-dashed border-cream-300/40"
          style={{ width: size, height: cardHeight(size) }}
        />
      )}
    </span>
  );
  return (
    <div className="flex flex-col items-center gap-1" data-testid={`pile-${kind}`}>
      {onTake ? (
        <button
          data-card-control
          type="button"
          onClick={onTake}
          aria-label={t("pile.take", { pile: name })}
          className={`rounded-[10%] border-0 bg-transparent p-0 ${highlight ? "pile-ready" : ""}`}
        >
          {body}
        </button>
      ) : (
        <div role="img" aria-label={name}>
          {body}
        </div>
      )}
      <span className="font-ui text-xs font-bold text-cream-300" aria-hidden>
        {caption ??
          (kind === "stock" ? t("pile.stockShort", { count }) : t("pile.discardShort", { count }))}
      </span>
    </div>
  );
}
