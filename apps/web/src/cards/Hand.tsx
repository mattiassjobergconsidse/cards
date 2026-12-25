/**
 * The player's hand (PLAN.md Phase 8): an overlapping fan that fits the
 * width it gets. Tap a card to select it; drag a card sideways to move it
 * (the order is the player's own, sent as `arrange` by the game screen).
 * Each card is a toggle button, so the hand works with a keyboard and a
 * screen reader too; arrow keys with Alt move the focused card.
 */
import type { StandardFace } from "@cards/cardlib";
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { useT } from "../i18n";
import { moved } from "../lobby/reorder";
import { Card, cardHeight } from "./Card";
import { cardName } from "./names";

export interface HandCard {
  readonly id: string;
  readonly face: StandardFace;
}

/** How far apart the cards sit: as wide as fits, never less than a quarter card. */
export function handSpacing(count: number, cardWidth: number, available: number): number {
  if (count <= 1) return cardWidth;
  const fit = (available - cardWidth) / (count - 1);
  return Math.max(cardWidth * 0.25, Math.min(cardWidth * 0.62, fit));
}

/** Degrees between neighbouring cards in a fan. */
export function fanStep(count: number): number {
  return Math.min(3, 30 / Math.max(1, count));
}

/**
 * How far the outermost card of a fan reaches past its upright position: it
 * turns by (count − 1) / 2 steps about a point a fifth of its height below it.
 */
export function fanOverhang(count: number, cardWidth: number, step = fanStep(count)): number {
  const angle = (((count - 1) / 2) * step * Math.PI) / 180;
  if (angle <= 0) return 0;
  const h = cardHeight(cardWidth);
  // The top corner, from the pivot at (w/2, 1.2 h): its x moves out by this much.
  const x = -cardWidth / 2;
  const y = -1.2 * h;
  const moved = x * Math.cos(angle) - y * Math.sin(angle) * -1;
  return Math.ceil(Math.max(0, -moved - cardWidth / 2) + 2);
}

/** Which slot an x position falls in, given the cards' left edges and spacing. */
export function slotAtX(x: number, count: number, spacing: number): number {
  return Math.max(0, Math.min(count - 1, Math.round(x / spacing)));
}

export function Hand({
  cards,
  selected = new Set<string>(),
  dimmed = new Set<string>(),
  cardWidth = 64,
  fan = true,
  onToggle,
  onReorder,
  label,
  fresh,
}: {
  cards: readonly HandCard[];
  selected?: ReadonlySet<string>;
  dimmed?: ReadonlySet<string>;
  cardWidth?: number;
  /** Tilt the cards like a held fan (off for a flat row). */
  fan?: boolean;
  onToggle?: (id: string) => void;
  onReorder?: (ids: string[]) => void;
  label?: string;
  /** Cards that just arrived (drawn, bought): they slide in. */
  fresh?: ReadonlySet<string>;
}): ReactNode {
  const { t } = useT();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(360);
  const [drag, setDrag] = useState<{ id: string; startX: number; dx: number } | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => entry && setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const ids = cards.map((c) => c.id);
  // A tilted fan reaches further out at its ends (each card turns about a point
  // below it): keep that much room on both sides, so no card is cut off.
  const step = fan ? fanStep(cards.length) : 0;
  const overhang = fanOverhang(cards.length, cardWidth, step);
  const spacing = handSpacing(cards.length, cardWidth, width - 2 * overhang);
  const total = cardWidth + spacing * Math.max(0, cards.length - 1);
  const from = drag ? ids.indexOf(drag.id) : -1;
  const to = drag ? slotAtX(from * spacing + drag.dx, cards.length, spacing) : -1;
  const shown = drag && from !== to ? moved(cards, from, to) : cards;
  const lift = Math.round(cardWidth * 0.22);

  const down = (id: string) => (e: PointerEvent) => {
    if (!onReorder) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDrag({ id, startX: e.clientX, dx: 0 });
  };
  const move = (e: PointerEvent) => {
    if (drag) setDrag({ ...drag, dx: e.clientX - drag.startX });
  };
  const up = (id: string) => () => {
    if (drag && Math.abs(drag.dx) > 6) {
      if (from !== to) onReorder?.(moved(ids, from, to));
    } else onToggle?.(id);
    setDrag(null);
  };
  const key = (id: string) => (e: KeyboardEvent) => {
    if (!e.altKey || !onReorder) return;
    const i = ids.indexOf(id);
    const j = e.key === "ArrowLeft" ? i - 1 : e.key === "ArrowRight" ? i + 1 : i;
    if (j !== i && j >= 0 && j < ids.length) {
      e.preventDefault();
      onReorder(moved(ids, i, j));
    }
  };

  return (
    <div ref={box} className="w-full overflow-x-clip py-1" data-testid="hand">
      <ul
        aria-label={label ?? t("hand.label", { count: cards.length })}
        className="relative m-0 mx-auto list-none p-0"
        style={{ width: total, height: cardHeight(cardWidth) + lift + (fan ? 8 : 0) }}
      >
        {cards.map((c) => {
          // The list keeps its order while dragging (moving a DOM node would drop the
          // pointer capture); only the positions follow the new order.
          const i = shown.indexOf(c);
          const mid = (cards.length - 1) / 2;
          const tilt = (i - mid) * step;
          const sag = fan ? Math.abs(i - mid) ** 1.6 * 0.9 : 0;
          const isSel = selected.has(c.id);
          const dragging = drag?.id === c.id;
          return (
            <li
              key={c.id}
              className={`absolute top-0 transition-transform duration-150 ${fresh?.has(c.id) ? "card-arrive" : ""}`}
              style={{
                left: dragging ? from * spacing + (drag?.dx ?? 0) : i * spacing,
                transform: `translateY(${lift + sag - (isSel ? lift : 0)}px) rotate(${tilt}deg)`,
                transformOrigin: "50% 120%",
                zIndex: dragging ? 100 : i,
                transition: dragging ? "none" : undefined,
              }}
            >
              <button
                type="button"
                aria-pressed={isSel}
                aria-label={cardName(t, c.face)}
                disabled={dimmed.has(c.id)}
                onPointerDown={down(c.id)}
                onPointerMove={move}
                onPointerUp={up(c.id)}
                onPointerCancel={() => setDrag(null)}
                onClick={(e) => {
                  // Pointer users are handled on pointer-up; this is for keyboards.
                  if (e.detail === 0) onToggle?.(c.id);
                }}
                onKeyDown={key(c.id)}
                className="block cursor-pointer touch-none rounded-[10%] border-0 bg-transparent p-0 disabled:cursor-default"
              >
                <Card face={c.face} size={cardWidth} selected={isSel} dimmed={dimmed.has(c.id)} />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
