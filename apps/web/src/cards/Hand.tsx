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

/** Where an arrow, Home or End key moves the focus in a hand of `count` cards, or null. */
export function keyTarget(key: string, index: number, count: number): number | null {
  if (count === 0) return null;
  switch (key) {
    case "ArrowLeft":
    case "ArrowUp":
      return Math.max(0, index - 1);
    case "ArrowRight":
    case "ArrowDown":
      return Math.min(count - 1, index + 1);
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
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
  // Keyboard: the hand is one tab stop; arrows move between its cards (roving tabindex).
  const [focusId, setFocusId] = useState<string | null>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const items = useRef(new Map<string, HTMLLIElement>());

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
  const mid = (cards.length - 1) / 2;
  const slotOf = (id: string) => shown.findIndex((c) => c.id === id);
  const tiltOf = (id: string) => (slotOf(id) - mid) * step;
  const liftOf = (id: string) => {
    const i = slotOf(id);
    const sag = fan ? Math.abs(i - mid) ** 1.6 * 0.9 : 0;
    return lift + sag - (selected.has(id) ? lift : 0);
  };
  const placed = (x: number, y: number, tilt: number) =>
    `translate(${x}px, ${y}px) rotate(${tilt}deg)`;

  const down = (id: string) => (e: PointerEvent) => {
    if (!onReorder) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDrag({ id, startX: e.clientX, dx: 0 });
  };
  // While dragging, the card follows the pointer without a React render: its transform
  // is set directly, and the hand re-renders only when the card enters another slot.
  const move = (e: PointerEvent) => {
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const li = items.current.get(drag.id);
    if (li) li.style.transform = placed(from * spacing + dx, liftOf(drag.id), tiltOf(drag.id));
    if (
      slotAtX(from * spacing + dx, cards.length, spacing) !== to ||
      Math.abs(dx) > 6 !== Math.abs(drag.dx) > 6
    )
      setDrag({ ...drag, dx });
    else drag.dx = dx;
  };
  const choose = (id: string) => {
    if (!dimmed.has(id)) onToggle?.(id);
  };
  const up = (id: string) => () => {
    if (drag && Math.abs(drag.dx) > 6) {
      if (from !== to) onReorder?.(moved(ids, from, to));
    } else choose(id);
    setDrag(null);
  };
  const tabStop = focusId && ids.includes(focusId) ? focusId : ids[0];
  const key = (id: string) => (e: KeyboardEvent) => {
    const i = ids.indexOf(id);
    if (e.altKey) {
      if (!onReorder) return;
      const j = e.key === "ArrowLeft" ? i - 1 : e.key === "ArrowRight" ? i + 1 : i;
      if (j !== i && j >= 0 && j < ids.length) {
        e.preventDefault();
        onReorder(moved(ids, i, j));
      }
      return;
    }
    const j = keyTarget(e.key, i, ids.length);
    if (j === null) return;
    e.preventDefault();
    const next = ids[j] as string;
    setFocusId(next);
    buttons.current.get(next)?.focus();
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
          const isSel = selected.has(c.id);
          const dragging = drag?.id === c.id;
          return (
            <li
              key={c.id}
              ref={(el) => {
                if (el) items.current.set(c.id, el);
                else items.current.delete(c.id);
              }}
              className={`absolute top-0 left-0 transition-transform duration-150 ${fresh?.has(c.id) ? "card-arrive" : ""}`}
              style={{
                // Only transforms move the cards: each card is its own compositor layer, so a
                // drag repaints nothing (the shadows are filters; PLAN.md Phase 11, 18-card fan).
                transform: placed(
                  dragging ? from * spacing + (drag?.dx ?? 0) : i * spacing,
                  liftOf(c.id),
                  tiltOf(c.id),
                ),
                willChange: "transform",
                transformOrigin: "50% 120%",
                zIndex: dragging ? 100 : i,
                transition: dragging ? "none" : undefined,
                // A new deal (many cards at once) comes one card after another.
                animationDelay:
                  fresh?.has(c.id) && (fresh?.size ?? 0) >= 5 ? `${i * 45}ms` : undefined,
              }}
            >
              <button
                data-card-control
                type="button"
                ref={(el) => {
                  if (el) buttons.current.set(c.id, el);
                  else buttons.current.delete(c.id);
                }}
                tabIndex={c.id === tabStop ? 0 : -1}
                onFocus={() => setFocusId(c.id)}
                aria-pressed={isSel}
                aria-label={cardName(t, c.face)}
                // Dimmed cards stay focusable (arrows reach every card) but can't be chosen.
                aria-disabled={dimmed.has(c.id) || undefined}
                onPointerDown={down(c.id)}
                onPointerMove={move}
                onPointerUp={up(c.id)}
                onPointerCancel={() => setDrag(null)}
                onClick={(e) => {
                  // Pointer users are handled on pointer-up; this is for keyboards.
                  if (e.detail === 0) choose(c.id);
                }}
                onKeyDown={key(c.id)}
                className="block cursor-pointer touch-none rounded-[10%] border-0 bg-transparent p-0 aria-disabled:cursor-default"
              >
                <Card
                  face={c.face}
                  size={cardWidth}
                  selected={isSel}
                  dimmed={dimmed.has(c.id)}
                  decorative
                />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
