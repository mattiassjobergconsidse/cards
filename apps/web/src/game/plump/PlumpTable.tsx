/**
 * The Plump table (PLAN.md Phase 14d; layout per STYLE_GUIDE §6, like the
 * other games): the others on top with their bids and tricks (and, in the
 * forehead deal, their cards face up), the trick in the middle, and at the
 * bottom the bid panel (the number that would make the bids add up is
 * shown, but can't be chosen) or the hand with *Lägg*. A deal's end shows
 * bids, tricks, plumps and the score sheet. Every button comes from the
 * player's legal actions (`model.ts`).
 */
import type { CardId, Json, PlayerId } from "@cards/engine";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Card } from "../../cards/Card";
import { Hand } from "../../cards/Hand";
import { cardName, suitName } from "../../cards/names";
import { OpponentSeat } from "../../cards/OpponentSeat";
import { Button, Notice } from "../../components/ui";
import { HelpSheet } from "../../help/Help";
import { useT } from "../../i18n";
import { vibrate } from "../../settings/settings";
import { playSound } from "../../sound/sounds";
import { HintLine } from "../hints";
import type { Announcement } from "../hollywood/events";
import { type Move, StandIns, type TableProps } from "../shared";
import { DealEnd } from "./DealEnd";
import { EndScreen } from "./EndScreen";
import { announce } from "./events";
import { handZone, ledSuit, type Seat, sortedOrder, type Table, tableOf } from "./model";

export function PlumpTable({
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
  const [chosen, setChosen] = useState<CardId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feed, setFeed] = useState<Announcement[]>([]);
  const [help, setHelp] = useState(false);
  const [localOrder, setLocalOrder] = useState<CardId[] | null>(null);
  const name = (p: PlayerId) => (p === me ? t("lobby.you") : (view.players[p]?.name ?? p));

  const [seenDeal, setSeenDeal] = useState(table.lastDeal?.round ?? 0);
  const summary = table.lastDeal && table.lastDeal.round > seenDeal ? table.lastDeal : null;

  const finished = table.finished;
  useEffect(() => {
    if (finished) vibrate([60, 80, 60]);
  }, [finished]);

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

  const playKey = table.can.plays.join(",");
  useEffect(() => {
    setChosen((c) => (c && playKey.split(",").includes(c) ? c : null));
  }, [playKey]);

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
  const playing = table.can.plays.length > 0;
  const toggle = (id: CardId) => {
    if (!playing || !table.can.plays.includes(id)) return;
    setChosen((c) => (c === id ? null : id));
  };
  const dimmed = new Set(playing ? viewOrder.filter((id) => !table.can.plays.includes(id)) : []);

  const bidding = table.can.bids.length > 0 || table.can.commit.length > 0;
  const led = ledSuit(table);
  const myTurn = table.myTurn;
  let status: string;
  if (table.finished) status = t("game.status.over");
  else if (table.can.commit.length > 0) status = t("pl.status.bidAll");
  else if (table.phase === "bidAll") status = t("pl.status.bidWait");
  else if (myTurn && table.phase === "adjust") status = t("pl.status.adjust");
  else if (myTurn && table.can.bids.length > 0) status = t("pl.status.bid");
  else if (myTurn && table.hidden.length > 0) status = t("pl.status.playHidden");
  else if (myTurn && playing)
    status = led ? t("pl.status.follow", { suit: suitName(t, led) }) : t("pl.status.lead");
  else status = t("game.status.theirTurn", { name: table.turn ? name(table.turn) : "" });

  const opponents = table.seats.filter((s) => s.id !== me);
  const mine = table.seats.find((s) => s.id === me);
  const badges = (s: Seat) => [
    s.bid === null ? t("pl.seat.noBid") : t("pl.seat.bid", { bid: s.bid, tricks: s.tricks }),
  ];
  const bidOptions = table.can.commit.length > 0 ? table.can.commit : table.can.bids;
  const allBids = Array.from({ length: table.cards + 1 }, (_, i) => i);
  const doBid = (b: number) =>
    table.can.commit.length > 0 ? void send({ type: "commit", payload: b }) : void step("bid", b);

  return (
    <div
      className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-2 overflow-x-clip px-2 pt-2 pb-3"
      data-testid="game-table"
    >
      <div className="flex gap-1.5 overflow-x-auto pb-1 [&>*]:shrink-0" data-testid="opponents">
        {opponents.map((s) => (
          <div key={s.id} className="flex flex-col items-center gap-1">
            <OpponentSeat
              name={s.name}
              cards={s.count}
              score={s.score}
              turn={s.turn}
              dealer={s.dealer}
              connected={snap.lobby?.players.find((p) => p.id === s.id)?.connected ?? true}
              standIn={snap.lobby?.players.find((p) => p.id === s.id)?.standIn === true}
              badges={badges(s)}
            />
            {s.shown.length > 0 && table.cards === 1 ? (
              <span data-testid="forehead-card">
                <Card
                  face={s.shown[0] ?? null}
                  size={44}
                  label={`${t("pl.seat.card", { name: s.name })}: ${s.shown[0] ? cardName(t, s.shown[0]) : ""}`}
                />
              </span>
            ) : null}
          </div>
        ))}
      </div>

      {onStandIn ? <StandIns snap={snap} onStandIn={onStandIn} /> : null}

      <div className="flex items-center justify-between gap-2">
        <h1 className="m-0 font-display text-2xl font-normal text-cream-100">
          {t("game.plump.name")}
          <span className="ml-2 font-ui text-sm text-cream-300" data-testid="deal">
            {t("pl.deal", { round: table.round, deals: table.deals, cards: table.cards })}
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
          results={view.results}
          ranking={view.ranking ?? []}
          me={me}
          names={name}
          isHost={isHost}
          onPlayAgain={onPlayAgain}
        />
      ) : null}

      {summary && !table.finished ? (
        <DealEnd
          summary={summary}
          table={table}
          results={view.results}
          names={name}
          onClose={() => setSeenDeal(summary.round)}
        />
      ) : null}

      <TrickView table={table} names={name} />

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

        {bidding ? (
          <fieldset
            className="m-0 flex flex-col items-center gap-1 border-0 p-0"
            data-testid="bids"
          >
            <legend className="sr-only">{t("pl.bidLabel")}</legend>
            <div className="flex flex-wrap justify-center gap-1.5">
              {allBids.map((b) => (
                <Button
                  key={b}
                  className="min-w-11 px-2"
                  disabled={!bidOptions.includes(b)}
                  onClick={() => doBid(b)}
                >
                  {b}
                </Button>
              ))}
            </div>
            {table.forbidden !== null && myTurn ? (
              <span className="font-ui text-sm text-cream-300" data-testid="forbidden">
                {t("pl.forbidden", { count: table.forbidden })}
              </span>
            ) : null}
          </fieldset>
        ) : null}

        {myTurn && playing ? (
          <div className="game-actions flex flex-wrap justify-center gap-2" data-testid="actions">
            {table.hidden.length > 0 ? (
              <Button onClick={() => void step("play", table.hidden[0] as string)}>
                {t("pl.playHidden")}
              </Button>
            ) : (
              <Button
                disabled={chosen === null}
                onClick={() =>
                  chosen && void step("play", chosen).then((ok) => ok && setChosen(null))
                }
              >
                {t("pl.play")}
              </Button>
            )}
          </div>
        ) : null}

        {table.cards === 1 && table.oneCard !== "owner" && table.phase !== null ? (
          <p className="m-0 text-center font-ui text-xs text-cream-300">
            {table.oneCard === "others" ? t("pl.forehead") : t("pl.blind")}
          </p>
        ) : null}

        {mine && mine.bid !== null && !table.finished ? (
          <p className="m-0 text-center font-ui text-sm text-cream-100" data-testid="my-bid">
            {t("pl.myBid", { bid: mine.bid, tricks: mine.tricks })}
          </p>
        ) : null}

        {me && handCards.length > 0 ? (
          <>
            <Hand
              cards={handCards}
              selected={new Set(chosen ? [chosen] : [])}
              dimmed={dimmed}
              onToggle={toggle}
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
        ) : me && (mine?.count ?? 0) > 0 ? (
          <div className="flex justify-center" data-testid="hidden-card">
            <Card face={null} size={72} label={t("pl.yourCard")} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** The trick in play, or (faded) the last one taken, each card under its player's name. */
export function TrickView({
  table,
  names,
  size = 60,
}: {
  table: Table;
  names: (p: PlayerId) => string;
  size?: number;
}): ReactNode {
  const { t } = useT();
  const cards = table.trick.length > 0 ? table.trick : (table.lastTrick?.plays ?? []);
  return (
    <section
      aria-label={t("pl.trick")}
      className="flex flex-col items-center gap-2 py-1"
      data-testid="trick"
    >
      {table.trick.length === 0 && table.lastTrick ? (
        <span className="font-ui text-xs text-cream-300">{t("pl.lastTrickTitle")}</span>
      ) : null}
      <div
        className={`flex min-h-[110px] flex-wrap items-end justify-center gap-3 ${table.trick.length === 0 ? "opacity-60" : ""}`}
      >
        {cards.length === 0 ? (
          <span className="pile-empty flex h-[90px] w-24 items-center justify-center rounded-[8%] px-1 text-center font-ui text-xs text-cream-300">
            {t("pl.trickEmpty")}
          </span>
        ) : (
          cards.map((p) => (
            <div key={p.player} className="flex flex-col items-center gap-1">
              <Card face={p.face} size={size} />
              <span className="max-w-20 truncate font-ui text-xs text-cream-100">
                {names(p.player)}
              </span>
            </div>
          ))
        )}
      </div>
      {table.lastTrick ? (
        <p className="m-0 font-ui text-xs text-cream-300">
          {t("pl.lastTrick", { name: names(table.lastTrick.winner) })}
        </p>
      ) : null}
    </section>
  );
}
