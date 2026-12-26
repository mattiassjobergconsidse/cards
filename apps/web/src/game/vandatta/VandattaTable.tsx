/**
 * The Vändåtta table (PLAN.md Phase 14b; layout per STYLE_GUIDE §6, like the
 * other games): the others on top with their card counts and totals, the
 * stock, the discard pile and the suit to follow in the middle, and the hand
 * at the bottom with *Lappen!*, *Lägg*, *Dra* and *Passa*. An 8 asks which
 * suit; a deal's end shows every hand with its points. Every button comes
 * from the player's legal actions (`model.ts`).
 */
import type { Suit } from "@cards/cardlib";
import type { CardId, Json, PlayerId } from "@cards/engine";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Hand } from "../../cards/Hand";
import { suitName } from "../../cards/names";
import { OpponentSeat } from "../../cards/OpponentSeat";
import { Pile } from "../../cards/Pile";
import { Button, Notice } from "../../components/ui";
import { HelpSheet } from "../../help/Help";
import { useT } from "../../i18n";
import { vibrate } from "../../settings/settings";
import { playSound } from "../../sound/sounds";
import { HintLine } from "../hints";
import type { Announcement } from "../hollywood/events";
import { RoundEnd } from "../hollywood/RoundEnd";
import { type Move, StandIns, type TableProps } from "../shared";
import { EndScreen } from "./EndScreen";
import { announce } from "./events";
import {
  callDue,
  handZone,
  type Play,
  playable,
  playsFor,
  type Seat,
  SUITS,
  sortedOrder,
  type Table,
  tableOf,
} from "./model";

export const SUIT_SYMBOL: Readonly<Record<Suit, string>> = { S: "♠", H: "♥", D: "♦", C: "♣" };

export function VandattaTable({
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
  /** Chosen cards, in the order they were tapped (the first must fit, the last sets the suit). */
  const [chosen, setChosen] = useState<CardId[]>([]);
  const [call, setCall] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feed, setFeed] = useState<Announcement[]>([]);
  const [help, setHelp] = useState(false);
  const [localOrder, setLocalOrder] = useState<CardId[] | null>(null);
  const name = (p: PlayerId) => (p === me ? t("lobby.you") : (view.players[p]?.name ?? p));
  const mine = table.seats.find((s) => s.id === me);

  // The deal summary: shown when a deal has just been scored (not an old one after a reload).
  const [seenDeal, setSeenDeal] = useState(table.lastDeal?.round ?? 0);
  const summary = table.lastDeal && table.lastDeal.round > seenDeal ? table.lastDeal : null;

  const finished = table.finished;
  useEffect(() => {
    if (finished) vibrate([60, 80, 60]);
  }, [finished]);

  const handIds = table.hand.map((c) => c.id);
  const previous = useRef<ReadonlySet<CardId>>(new Set(handIds));
  const fresh = useMemo(
    () => new Set(handIds.filter((id) => !previous.current.has(id))),
    [handIds],
  );
  useEffect(() => {
    previous.current = new Set(handIds);
  });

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

  // Keep only chosen cards that are still in the hand; a new turn starts fresh.
  const handKey = handIds.join(",");
  useEffect(() => {
    const ids = new Set(handKey.split(","));
    setChosen((c) => c.filter((id) => ids.has(id)));
  }, [handKey]);
  const myTurn = table.myTurn;
  useEffect(() => {
    if (!myTurn) {
      setChosen([]);
      setCall(false);
    }
  }, [myTurn]);

  const send = async (action: Move) => {
    setError(null);
    const failed = await act({ ...action, player: me ?? "" } as Parameters<typeof act>[0]);
    if (failed) setError(failed);
    return failed === null;
  };
  const step = (name: string, payload: Json = null) => send({ type: "step", name, payload });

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

  const toggle = (id: CardId) =>
    setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  const options = playsFor(table, chosen, call);
  const eight = options.length > 1 && options.every((o) => o.suit !== null);
  const live = playable(table);
  const dimmed = new Set(myTurn && live.size > 0 ? handIds.filter((id) => !live.has(id)) : []);
  const doPlay = async (play: Play) => {
    if (await step("play", play as unknown as Json)) {
      setChosen([]);
      setCall(false);
    }
  };
  const due = options[0] ? callDue(table, options[0]) : null;

  let status: string;
  if (table.finished) status = t("game.status.over");
  else if (mine?.out) status = t("va.status.over");
  else if (myTurn && mine?.noGoOut && table.can.plays.length === 0 && table.hand.length === 1)
    status = t("va.status.noGoOut");
  else if (myTurn && table.can.plays.length === 0)
    status = table.can.draw
      ? table.draws > 0
        ? t("va.status.drawn", { count: table.draws })
        : t("va.status.draw")
      : t("va.status.pass");
  else if (myTurn && table.suit) {
    const suit = `${SUIT_SYMBOL[table.suit]} ${suitName(t, table.suit)}`;
    status =
      table.topKind === "eight"
        ? t("va.status.eight", { suit })
        : table.topKind === "ordinary"
          ? t("va.status.play", { suit })
          : t("va.status.follow", { suit });
  } else status = t("game.status.theirTurn", { name: table.turn ? name(table.turn) : "" });

  const opponents = table.seats.filter((s) => s.id !== me);
  const badges = (s: Seat) =>
    [
      s.out ? t("va.seat.out") : null,
      s.called ? t("va.seat.lappen") : null,
      s.noGoOut ? t("va.seat.noGoOut") : null,
    ].filter((b): b is string => b !== null);

  return (
    <div
      className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-2 overflow-x-clip px-2 pt-2 pb-3"
      data-testid="game-table"
    >
      <div className="flex gap-1.5 overflow-x-auto pb-1 [&>*]:shrink-0" data-testid="opponents">
        {opponents.map((s) => (
          <OpponentSeat
            key={s.id}
            name={s.name}
            cards={s.count}
            score={s.score}
            turn={s.turn}
            dealer={s.dealer}
            connected={snap.lobby?.players.find((p) => p.id === s.id)?.connected ?? true}
            standIn={snap.lobby?.players.find((p) => p.id === s.id)?.standIn === true}
            badges={badges(s)}
          />
        ))}
      </div>

      {onStandIn ? <StandIns snap={snap} onStandIn={onStandIn} /> : null}

      <div className="flex items-center justify-between gap-2">
        <h1 className="m-0 font-display text-2xl font-normal text-cream-100">
          {t("game.vandatta.name")}
          <span className="ml-2 font-ui text-sm text-cream-300" data-testid="deal">
            {table.deals
              ? t("va.dealOf", { round: table.round, deals: table.deals })
              : t("va.deal", { round: table.round })}
            {mine ? ` · ${t("seat.points", { score: mine.score })}` : ""}
          </span>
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
        <EndScreen
          table={table}
          ranking={view.ranking ?? []}
          me={me}
          names={name}
          isHost={isHost}
          onPlayAgain={onPlayAgain}
        />
      ) : null}

      {summary && !table.finished ? (
        <RoundEnd
          summary={summary}
          names={name}
          me={me}
          next={null}
          title={t("va.dealOver", { round: summary.round })}
          continueLabel={t("va.nextDeal")}
          onClose={() => setSeenDeal(summary.round)}
        />
      ) : null}

      <Middle table={table} />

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

        {myTurn ? (
          <div className="game-actions flex flex-wrap justify-center gap-2" data-testid="actions">
            {table.can.plays.length > 0 ? (
              <Button
                variant="secondary"
                aria-pressed={call}
                title={t("va.callHint")}
                onClick={() => setCall((c) => !c)}
                className={call ? "ring-2 ring-brass-400" : ""}
              >
                {due === "varning" ? t("va.varning") : t("va.lappen")}
              </Button>
            ) : null}
            {eight ? (
              <fieldset className="m-0 flex items-center gap-1 border-0 p-0">
                <legend className="sr-only">{t("va.chooseSuit")}</legend>
                <span className="font-ui text-sm text-cream-100" aria-hidden>
                  {t("va.chooseSuit")}
                </span>
                {SUITS.map((s) => {
                  const o = options.find((x) => x.suit === s);
                  return (
                    <Button
                      key={s}
                      disabled={!o}
                      aria-label={suitName(t, s)}
                      className="min-w-11 px-2 text-xl"
                      onClick={() => o && void doPlay(o)}
                    >
                      {SUIT_SYMBOL[s]}
                    </Button>
                  );
                })}
              </fieldset>
            ) : table.can.plays.length > 0 ? (
              <Button
                disabled={options.length === 0}
                title={t("va.playHint")}
                onClick={() => options[0] && void doPlay(options[0])}
              >
                {t("va.play")}
              </Button>
            ) : null}
            {table.can.draw ? (
              <Button variant="secondary" onClick={() => void step("draw")}>
                {t("va.draw", { count: table.draws })}
              </Button>
            ) : null}
            {table.can.pass ? (
              <Button variant="secondary" onClick={() => void step("pass")}>
                {t("va.pass")}
              </Button>
            ) : null}
          </div>
        ) : null}

        {me && handCards.length > 0 ? (
          <>
            <Hand
              cards={handCards}
              selected={new Set(chosen)}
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

/** Stock, discard pile and the suit to follow (with the direction when it can change). */
export function Middle({ table, size = 56 }: { table: Table; size?: number }): ReactNode {
  const { t } = useT();
  return (
    <div className="flex items-center justify-center gap-5 py-1" data-testid="middle">
      <Pile
        kind="stock"
        count={table.stock}
        size={size}
        caption={t("va.stock", { count: table.stock })}
      />
      <Pile
        kind="discard"
        count={table.discard}
        top={table.top}
        size={Math.round(size * 1.15)}
        caption={t("va.discard", { count: table.discard })}
      />
      <div className="flex flex-col items-center gap-1 font-ui text-cream-100">
        {table.suit ? (
          <span
            className={`text-4xl leading-none ${table.suit === "H" || table.suit === "D" ? "text-red-400" : ""}`}
            data-testid="suit"
            role="img"
            aria-label={t("va.suit", { suit: suitName(t, table.suit) })}
          >
            {SUIT_SYMBOL[table.suit]}
          </span>
        ) : null}
        <span className="text-xs text-cream-300" aria-hidden>
          {table.suit ? suitName(t, table.suit) : ""}
        </span>
        <span className="text-xs text-cream-300">
          {table.direction === 1 ? `↻ ${t("va.direction.cw")}` : `↺ ${t("va.direction.ccw")}`}
        </span>
      </div>
    </div>
  );
}
