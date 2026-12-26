/**
 * The Hjärter table (PLAN.md Phase 14c; layout per STYLE_GUIDE §6, like the
 * other games): the others on top with card counts, totals and the points
 * they have taken this deal, the trick in the middle with each card under
 * its player's name, and the hand at the bottom. Before the tricks, the
 * passing panel: choose three cards and *Ge bort*. Each deal ends with a
 * summary and the score sheet.
 */
import type { CardId, Json, PlayerId } from "@cards/engine";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Card } from "../../cards/Card";
import { Hand } from "../../cards/Hand";
import { cardName, suitName } from "../../cards/names";
import { OpponentSeat } from "../../cards/OpponentSeat";
import { Button, Notice } from "../../components/ui";
import { HelpSheet } from "../../help/Help";
import { type StringKey, useT } from "../../i18n";
import { vibrate } from "../../settings/settings";
import { playSound } from "../../sound/sounds";
import { HintLine } from "../hints";
import type { Announcement } from "../hollywood/events";
import { type Move, StandIns, type TableProps } from "../shared";
import { DealEnd } from "./DealEnd";
import { EndScreen } from "./EndScreen";
import { announce } from "./events";
import {
  cardsToPlay,
  handZone,
  ledSuit,
  playable,
  playFor,
  sortedOrder,
  type Table,
  tableOf,
} from "./model";

export function HjarterTable({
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
  const [chosen, setChosen] = useState<ReadonlySet<CardId>>(new Set());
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

  // Keep only chosen cards still in hand; a new phase starts with nothing chosen.
  const handKey = handIds.join(",");
  useEffect(() => {
    const ids = new Set(handKey.split(","));
    setChosen((c) => new Set([...c].filter((id) => ids.has(id))));
  }, [handKey]);
  const stage = `${table.phase}:${table.round}`;
  useEffect(() => {
    void stage;
    setChosen(new Set());
  }, [stage]);

  const send = async (action: Move) => {
    setError(null);
    const failed = await act({ ...action, player: me ?? "" } as Parameters<typeof act>[0]);
    if (failed) setError(failed);
    return failed === null;
  };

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

  const passing = table.can.pass;
  const need = passing ? 3 : cardsToPlay(table);
  const toggle = (id: CardId) =>
    setChosen((c) => {
      if (c.has(id)) return new Set([...c].filter((x) => x !== id));
      // A single card replaces the choice; for two or three, the oldest makes room.
      const next = [...c, id];
      return new Set(next.slice(Math.max(0, next.length - need)));
    });
  const play = table.myTurn ? playFor(table, chosen) : null;
  const live = playable(table);
  const dimmed = new Set(
    table.myTurn && live.size > 0 ? handIds.filter((id) => !live.has(id)) : [],
  );
  const doPlay = async () => {
    if (play && (await send({ type: "step", name: "play", payload: [...play] as unknown as Json })))
      setChosen(new Set());
  };
  const doPass = async () => {
    if (
      chosen.size === 3 &&
      (await send({ type: "commit", payload: [...chosen] as unknown as Json }))
    )
      setChosen(new Set());
  };

  const led = ledSuit(table);
  let status: string;
  if (table.finished) status = t("game.status.over");
  else if (passing && table.passTo)
    status = t("hj.status.pass", {
      dir: t(`hj.dir.${table.pass}` as StringKey),
      name: name(table.passTo),
    });
  else if (table.phase === "pass") status = t("hj.status.passWait");
  else if (table.myTurn && need === 2) status = t("hj.status.two");
  else if (table.myTurn && table.trickNo === 1 && table.trick.length === 0) {
    const opener = table.can.plays[0]?.[0];
    const face = table.hand.find((c) => c.id === opener)?.face;
    status = face ? t("hj.status.leadFirst", { card: cardName(t, face) }) : t("hj.status.lead");
  } else if (table.myTurn && led) status = t("hj.status.follow", { suit: suitName(t, led) });
  else if (table.myTurn) status = t("hj.status.lead");
  else status = t("game.status.theirTurn", { name: table.turn ? name(table.turn) : "" });

  const opponents = table.seats.filter((s) => s.id !== me);
  const mine = table.seats.find((s) => s.id === me);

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
            badges={s.taken > 0 ? [t("hj.taken", { points: s.taken })] : []}
          />
        ))}
      </div>

      {onStandIn ? <StandIns snap={snap} onStandIn={onStandIn} /> : null}

      <div className="flex items-center justify-between gap-2">
        <h1 className="m-0 font-display text-2xl font-normal text-cream-100">
          {t("game.hjarter.name")}
          <span className="ml-2 font-ui text-sm text-cream-300" data-testid="deal">
            {t("hj.deal", { round: table.round })}
            {mine ? ` · ${t("seat.points", { score: mine.score })}` : ""}
            {mine && mine.taken > 0 ? ` · ${t("hj.taken", { points: mine.taken })}` : ""}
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

        {passing ? (
          <div className="game-actions flex flex-wrap justify-center gap-2" data-testid="actions">
            <Button
              disabled={chosen.size !== 3}
              title={t("hj.passHint")}
              onClick={() => void doPass()}
            >
              {t("hj.pass")} ({chosen.size}/3)
            </Button>
          </div>
        ) : table.myTurn ? (
          <div className="game-actions flex flex-wrap justify-center gap-2" data-testid="actions">
            <Button disabled={!play} onClick={() => void doPlay()}>
              {t("hj.play")}
            </Button>
          </div>
        ) : null}

        {me && handCards.length > 0 ? (
          <>
            <Hand
              cards={handCards}
              selected={chosen}
              dimmed={passing ? new Set() : dimmed}
              onToggle={toggle}
              fresh={fresh}
              cardWidth={56}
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

/** The trick in progress, each card under its player's name; hearts broken; the last trick. */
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
  return (
    <section
      aria-label={t("hj.trick")}
      className="flex flex-col items-center gap-2 py-1"
      data-testid="trick"
    >
      {table.trick.length === 0 && table.lastTrick ? (
        <span className="font-ui text-xs text-cream-300">{t("hj.lastTrickTitle")}</span>
      ) : null}
      <div
        className={`flex min-h-[110px] flex-wrap items-end justify-center gap-3 ${table.trick.length === 0 ? "opacity-60" : ""}`}
      >
        {table.trick.length === 0 && !table.lastTrick ? (
          <span className="pile-empty flex h-[90px] w-24 items-center justify-center rounded-[8%] px-1 text-center font-ui text-xs text-cream-300">
            {t("hj.trickEmpty")}
          </span>
        ) : (
          // The trick in play, or (faded) the one just taken, so its last card is seen.
          (table.trick.length > 0 ? table.trick : (table.lastTrick?.plays ?? [])).map((p) => (
            <div key={p.player} className="flex flex-col items-center gap-1">
              <span className="flex">
                {p.cards.map((f, i) => (
                  <span key={`${f.suit}${f.rank}`} style={{ marginLeft: i ? -size * 0.55 : 0 }}>
                    <Card face={f} size={size} />
                  </span>
                ))}
              </span>
              <span className="max-w-20 truncate font-ui text-xs text-cream-100">
                {names(p.player)}
              </span>
            </div>
          ))
        )}
      </div>
      <p className="m-0 font-ui text-xs text-cream-300">
        {table.broken ? `♥ ${t("hj.broken")}` : t("hj.notBroken")}
        {table.lastTrick
          ? ` · ${t("hj.lastTrick", { name: names(table.lastTrick.winner), points: table.lastTrick.points })}`
          : ""}
      </p>
    </section>
  );
}
