/**
 * The Skitgubbe table (PLAN.md Phase 14; layout per STYLE_GUIDE §6, like
 * Hollywood's): the others on top with their face-up and hidden table cards,
 * the stock, the pile and the burned heap in the middle, and the player's own
 * table cards and hand at the bottom. Every button comes from the player's
 * legal actions (`model.ts`).
 */
import type { Card as CardData } from "@cards/cardlib";
import type { CardId, Json, PlayerId } from "@cards/engine";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Card } from "../../cards/Card";
import { Hand } from "../../cards/Hand";
import { cardName, rankName } from "../../cards/names";
import { Pile } from "../../cards/Pile";
import { Button, Notice, StatusDot } from "../../components/ui";
import { HelpSheet } from "../../help/Help";
import { type StringKey, useT } from "../../i18n";
import { vibrate } from "../../settings/settings";
import { playSound } from "../../sound/sounds";
import { HintLine } from "../hints";
import type { Announcement } from "../hollywood/events";
import { type Move, StandIns, type TableProps } from "../shared";
import { EndScreen } from "./EndScreen";
import { announce } from "./events";
import {
  handZone,
  playable,
  playFor,
  rankOfValue,
  type Seat,
  sortedOrder,
  swapFor,
  type Table,
  tableOf,
  toggleCard,
} from "./model";

/** At most this many pile cards are drawn (the rest show as a count). */
const PILE_SHOWN = 5;
/** Keys for hidden table cards (never more than three; they have no identity to show). */
const DOWN_KEYS = ["d1", "d2", "d3", "d4", "d5", "d6"];

export function SkitgubbeTable({
  snap,
  act,
  isHost,
  onPlayAgain,
  menuExtra,
  onStandIn,
}: TableProps): ReactNode {
  const { t } = useT();
  // biome-ignore lint/style/noNonNullAssertion: the screen is shown only with a view
  const view = snap.view!;
  const me = snap.seat;
  const table = useMemo(() => tableOf(view, me, snap.actions), [view, me, snap.actions]);
  const [selected, setSelected] = useState<ReadonlySet<CardId>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [feed, setFeed] = useState<Announcement[]>([]);
  const [help, setHelp] = useState(false);
  const [localOrder, setLocalOrder] = useState<CardId[] | null>(null);
  const name = (p: PlayerId) => (p === me ? t("lobby.you") : (view.players[p]?.name ?? p));
  const mine = table.seats.find((s) => s.id === me);

  const finished = table.finished;
  useEffect(() => {
    if (finished) vibrate([60, 80, 60]);
  }, [finished]);

  // Cards that just arrived in the hand slide in.
  const handIds = table.hand.map((c) => c.id);
  const previous = useRef<ReadonlySet<CardId>>(new Set(handIds));
  const fresh = useMemo(
    () => new Set(handIds.filter((id) => !previous.current.has(id))),
    [handIds],
  );
  useEffect(() => {
    previous.current = new Set(handIds);
  });

  // Announcements and sounds for each state change.
  const lastVersion = useRef(snap.version);
  useEffect(() => {
    if (snap.version === lastVersion.current) return;
    lastVersion.current = snap.version;
    const news = announce(t, snap.events, view, me);
    if (news.length === 0) return;
    setFeed((f) => {
      const next = [...f];
      for (const n of news) if (next.at(-1)?.text !== n.text) next.push(n);
      return next.slice(-3);
    });
    const sound = news.findLast((n) => n.sound)?.sound;
    if (sound) playSound(sound);
    if (news.some((n) => n.text === t("event.yourTurn"))) vibrate(30);
  }, [snap.version, snap.events, view, me, t]);

  // A new phase (the swap is over) starts with nothing chosen.
  const phase = table.phase;
  useEffect(() => {
    if (phase) setSelected(new Set());
  }, [phase]);

  // Drop selections of cards that are no longer mine to choose.
  const choosable = [...handIds, ...(mine?.up.map((c) => c.id) ?? [])].join(",");
  useEffect(() => {
    const ok = new Set(choosable.split(","));
    setSelected((s) => new Set([...s].filter((id) => ok.has(id))));
  }, [choosable]);

  const send = async (action: Move) => {
    setError(null);
    const failed = await act({ ...action, player: me ?? "" } as Parameters<typeof act>[0]);
    if (failed) setError(failed);
    return failed === null;
  };
  const step = (name: string, payload: Json = null) => send({ type: "step", name, payload });

  // The hand: the player's own order (dragging) until the host has it too.
  const viewOrder = table.hand.map((c) => c.id);
  const order =
    localOrder &&
    localOrder.length === viewOrder.length &&
    localOrder.every((id) => viewOrder.includes(id))
      ? localOrder
      : viewOrder;
  const viewKey = viewOrder.join(",");
  useEffect(() => {
    if (localOrder && localOrder.join(",") === viewKey) setLocalOrder(null);
  }, [localOrder, viewKey]);
  const arrange = (ids: CardId[]) => {
    if (!me || !table.can.arrange) return;
    setLocalOrder(ids);
    void send({ type: "arrange", zone: handZone(me), order: ids });
  };
  const handCards = order.flatMap((id) => table.hand.find((c) => c.id === id) ?? []);

  const swapping = table.phase === "swap";
  const canSwap = swapping && table.can.ready;
  const toggle = (id: CardId) => {
    if (canSwap) {
      // One hand card and one face-up card: tapping another of the same kind replaces it.
      const inHand = handIds.includes(id);
      setSelected((s) => {
        if (s.has(id)) return new Set([...s].filter((x) => x !== id));
        return new Set([...[...s].filter((x) => handIds.includes(x) !== inHand), id]);
      });
      return;
    }
    setSelected((s) => toggleCard(table, s, id));
  };

  const play = playFor(table, selected);
  const swap = swapFor(table, selected);
  const live = playable(table);
  const dimmed = new Set(
    table.myTurn && table.can.plays.length > 0 ? handIds.filter((id) => !live.has(id)) : [],
  );
  const doPlay = async () => {
    if (play && (await step("play", [...play]))) setSelected(new Set());
  };
  const doSwap = async () => {
    if (swap && (await step("swap", [...swap]))) setSelected(new Set());
  };

  let status: string;
  if (table.finished) status = t("game.status.over");
  else if (swapping) status = t(table.can.ready ? "sg.status.swap" : "sg.status.swapWait");
  else if (mine?.place) status = t("sg.status.out", { place: placeLabel(t, mine.place) });
  else if (table.myTurn && table.can.blind.length > 0) status = t("sg.status.blind");
  else if (table.myTurn && table.can.plays.length === 0)
    status = t(table.can.chance ? "sg.status.stuck" : "sg.status.pickUp");
  else if (table.myTurn && table.again) status = t("sg.status.again");
  else if (table.myTurn && table.mustBeat)
    status = t("sg.status.play", { rank: rankName(t, rankOfValue(table.mustBeat)) });
  else if (table.myTurn) status = t("sg.status.playAny");
  else status = t("game.status.theirTurn", { name: table.turn ? name(table.turn) : "" });

  const opponents = table.seats.filter((s) => s.id !== me);
  const upChoosable = !!mine && (canSwap || (table.myTurn && mine.source === "up"));

  return (
    <div
      className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-2 overflow-x-clip px-2 pt-2 pb-3"
      data-testid="game-table"
    >
      <div className="flex gap-1.5 overflow-x-auto pb-1" data-testid="opponents">
        {opponents.map((s) => (
          <SgSeat
            key={s.id}
            seat={s}
            connected={snap.lobby?.players.find((p) => p.id === s.id)?.connected ?? true}
            standIn={snap.lobby?.players.find((p) => p.id === s.id)?.standIn === true}
            skitgubbe={table.skitgubbe === s.id}
          />
        ))}
      </div>

      {onStandIn ? <StandIns snap={snap} onStandIn={onStandIn} /> : null}

      <div className="flex items-center justify-between gap-2">
        <h1 className="m-0 font-display text-2xl font-normal text-cream-100">
          {t("game.skitgubbe.name")}
        </h1>
        <Button
          variant="quiet"
          className="min-h-10 px-2 text-base"
          onClick={() => setHelp(true)}
          aria-haspopup="dialog"
        >
          {t("help.open")}
        </Button>
      </div>

      {help ? (
        <HelpSheet
          game={view.game}
          rules={snap.lobby?.settings.houseRules ?? {}}
          round={view.round}
          onClose={() => setHelp(false)}
        >
          {menuExtra}
        </HelpSheet>
      ) : null}

      {table.finished ? (
        <EndScreen table={table} me={me} names={name} isHost={isHost} onPlayAgain={onPlayAgain} />
      ) : null}

      <div className="flex items-end justify-center gap-5 py-1">
        <Pile
          kind="stock"
          count={table.stock}
          size={48}
          caption={t("sg.stock", { count: table.stock })}
        />
        <PileView table={table} />
        <span className="self-center font-ui text-xs text-cream-300" data-testid="burned">
          {t("sg.burned", { count: table.burned })}
        </span>
      </div>

      <div className="mt-auto flex flex-col gap-2">
        <div
          aria-live="polite"
          className="min-h-5 text-center font-ui text-sm text-cream-300"
          data-testid="feed"
        >
          {feed.map((f, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a short rolling log
            <span key={`${i}-${f.text}`} className="feed-line block">
              {f.text}
            </span>
          ))}
        </div>
        <p
          className="m-0 text-center font-ui text-base font-bold text-brass-400"
          data-testid="status"
          role="status"
        >
          {status}
        </p>
        {error ? <Notice tone="error">{t("game.failed", { message: error })}</Notice> : null}
        <HintLine snap={snap} />

        {canSwap ? (
          <div className="game-actions flex flex-wrap justify-center gap-2" data-testid="actions">
            <Button
              variant="secondary"
              disabled={!swap}
              title={t("sg.swapHint")}
              onClick={() => void doSwap()}
            >
              {t("sg.swap")}
            </Button>
            <Button onClick={() => void step("ready")}>{t("sg.ready")}</Button>
          </div>
        ) : null}

        {table.myTurn && !swapping ? (
          <div className="game-actions flex flex-wrap justify-center gap-2" data-testid="actions">
            {table.can.plays.length > 0 ? (
              <Button disabled={!play} title={t("sg.playHint")} onClick={() => void doPlay()}>
                {t("sg.play")}
              </Button>
            ) : null}
            {table.can.chance ? (
              <Button onClick={() => void step("chance")}>{t("sg.chance")}</Button>
            ) : null}
            {table.can.pickUp ? (
              <Button variant="secondary" onClick={() => void step("pickUp")}>
                {t("sg.pickUp")}
              </Button>
            ) : null}
          </div>
        ) : null}

        {mine ? (
          <TableCards
            seat={mine}
            blind={table.myTurn ? table.can.blind : []}
            selected={selected}
            choosable={upChoosable}
            dimmed={table.myTurn && !canSwap ? live : null}
            onToggle={toggle}
            onBlind={(id) => void step("playBlind", id)}
          />
        ) : null}

        {me && handCards.length > 0 ? (
          <>
            <Hand
              cards={handCards}
              selected={selected}
              dimmed={dimmed}
              onToggle={toggle}
              fresh={fresh}
              cardWidth={60}
              {...(table.can.arrange ? { onReorder: arrange } : {})}
            />
            {table.can.arrange && handCards.length > 1 ? (
              <div className="flex justify-center">
                <Button
                  variant="quiet"
                  className="min-h-10 px-2 text-base"
                  onClick={() => arrange(sortedOrder(table.hand))}
                >
                  {t("sg.sort")}
                </Button>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}

export const placeLabel = (t: ReturnType<typeof useT>["t"], place: number): string =>
  t(`end.place.${Math.min(place, 6)}` as StringKey);

/** The pile: its top few cards slightly fanned, and how many there are. */
export function PileView({ table, size = 64 }: { table: Table; size?: number }): ReactNode {
  const { t } = useT();
  const shown = table.pile.slice(-PILE_SHOWN);
  const top = table.pile.at(-1) ?? null;
  const label =
    table.pile.length === 0
      ? t("sg.pileEmpty")
      : `${t("sg.pile", { count: table.pile.length })}${top ? `. ${t("sg.pileTop", { card: cardName(t, top) })}` : ""}`;
  return (
    <div className="flex flex-col items-center gap-1" data-testid="pile">
      <div
        role="img"
        aria-label={label}
        className="card-drop relative flex items-end"
        style={{ minHeight: Math.round(size * 1.45) }}
        key={`${table.pile.length}:${JSON.stringify(top)}`}
      >
        {shown.length === 0 ? (
          <span className="pile-empty flex h-[90px] w-16 items-center justify-center rounded-[8%] font-ui text-xs text-cream-300">
            {t("sg.pileEmpty")}
          </span>
        ) : (
          shown.map((face, i) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: positions in a fixed fan
              key={i}
              style={{ marginLeft: i ? -Math.round(size * 0.62) : 0 }}
            >
              <Card face={face} faceDown={face === null} size={size} decorative />
            </span>
          ))
        )}
      </div>
      <span className="font-ui text-xs text-cream-300" aria-hidden>
        {table.pile.length > 0 ? t("sg.pile", { count: table.pile.length }) : " "}
      </span>
    </div>
  );
}

/** The player's own table cards: face-up ones to choose, hidden ones to turn. */
function TableCards({
  seat,
  blind,
  selected,
  choosable,
  dimmed,
  onToggle,
  onBlind,
}: {
  seat: Seat;
  blind: readonly CardId[];
  selected: ReadonlySet<CardId>;
  choosable: boolean;
  /** When set, face-up cards outside it are greyed out. */
  dimmed: ReadonlySet<CardId> | null;
  onToggle: (id: CardId) => void;
  onBlind: (id: CardId) => void;
}): ReactNode {
  const { t } = useT();
  if (seat.up.length === 0 && seat.down === 0) return null;
  return (
    <section
      aria-label={t("sg.yourTable")}
      className="flex items-end justify-center gap-3"
      data-testid="my-table"
    >
      <div className="flex gap-1.5">
        {seat.up.map((c: CardData) =>
          choosable ? (
            <button
              key={c.id}
              type="button"
              data-card-control
              aria-pressed={selected.has(c.id)}
              aria-label={cardName(t, c.face)}
              aria-disabled={(dimmed !== null && !dimmed.has(c.id)) || undefined}
              onClick={() => {
                if (dimmed === null || dimmed.has(c.id)) onToggle(c.id);
              }}
              className="rounded-[8%] p-0"
            >
              <Card
                face={c.face}
                size={52}
                selected={selected.has(c.id)}
                dimmed={dimmed !== null && !dimmed.has(c.id)}
                decorative
              />
            </button>
          ) : (
            <Card key={c.id} face={c.face} size={52} />
          ),
        )}
      </div>
      {seat.down > 0 ? (
        <div className="flex gap-1">
          {DOWN_KEYS.slice(0, seat.down).map((key, i) => {
            const id = blind[i];
            return id ? (
              <button
                key={key}
                type="button"
                data-card-control
                aria-label={t("sg.blindPlay", { n: i + 1 })}
                onClick={() => onBlind(id)}
                className="seat-turn rounded-[8%] p-0"
              >
                <Card face={null} faceDown size={44} decorative />
              </button>
            ) : (
              <Card
                key={key}
                face={null}
                faceDown
                size={44}
                label={t("sg.blindCard", { n: i + 1 })}
              />
            );
          })}
        </div>
      ) : null}
    </section>
  );
}

/** Another player: name, hand size, face-up cards, hidden cards, place once out. */
export function SgSeat({
  seat,
  connected,
  standIn,
  skitgubbe,
  size = 26,
}: {
  seat: Seat;
  connected: boolean;
  standIn: boolean;
  skitgubbe: boolean;
  /** Width of the table cards shown (the TV draws them larger). */
  size?: number;
}): ReactNode {
  const { t } = useT();
  return (
    <section
      aria-label={t("sg.seat.label", {
        name: seat.name,
        hand: seat.hand,
        up: seat.up.map((c) => cardName(t, c.face)).join(", ") || "0",
        down: seat.down,
      })}
      data-turn={seat.turn || undefined}
      className={`seat flex min-w-28 flex-col items-center gap-1 rounded-xl px-2 py-2 text-center ${seat.turn ? "seat-turn" : ""}`}
    >
      <span className="flex items-center gap-1 font-ui text-sm font-bold text-cream-100">
        <StatusDot online={connected} label={t(connected ? "lobby.online" : "lobby.offline")} />
        <span className="max-w-24 truncate">{seat.name}</span>
        {seat.dealer ? (
          <span
            className="rounded-full bg-cream-100/20 px-1.5 text-[10px]"
            title={t("seat.dealer")}
          >
            {t("seat.dealerShort")}
          </span>
        ) : null}
      </span>
      <span
        aria-hidden
        className="flex items-end gap-0.5"
        style={{ minHeight: Math.round(size * 1.45) }}
      >
        {seat.up.map((c) => (
          <Card key={c.id} face={c.face} size={size} decorative />
        ))}
        {DOWN_KEYS.slice(0, Math.max(0, seat.down - seat.up.length)).map((key) => (
          <Card key={key} face={null} faceDown size={size} decorative />
        ))}
      </span>
      <span className="font-ui text-xs text-cream-300" aria-hidden>
        {t("sg.seat.hand", { count: seat.hand })} · {t("sg.seat.down", { count: seat.down })}
      </span>
      {seat.place && !skitgubbe ? (
        <span className="melded-badge rounded-full px-2 font-ui text-[11px] font-bold">
          {t("sg.seat.out", { place: placeLabel(t, seat.place) })}
        </span>
      ) : null}
      {skitgubbe ? (
        <span className="rounded-full bg-brass-400 px-2 font-ui text-[11px] font-bold text-felt-950">
          {t("sg.end.skitgubbe")}
        </span>
      ) : null}
      {standIn ? (
        <span className="rounded-full bg-cream-100/85 px-2 font-ui text-[11px] font-bold text-felt-950">
          {t("seat.standIn")}
        </span>
      ) : null}
    </section>
  );
}
