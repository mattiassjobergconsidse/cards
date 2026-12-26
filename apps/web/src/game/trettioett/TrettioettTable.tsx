/**
 * The 31 table (PLAN.md Phase 14e; layout per STYLE_GUIDE §6, like the
 * other games): the others on top with their points (and *knackade*, *på
 * gränsen*, *ute*), the stock and the pile in the middle, and the hand at the
 * bottom with its value, *Dra från talongen*, *Ta från högen*, *Knacka* and
 * *Kasta*. A deal's end shows every hand. Every button comes from the
 * player's legal actions (`model.ts`).
 */
import type { CardId, Json, PlayerId } from "@cards/engine";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Hand } from "../../cards/Hand";
import { OpponentSeat } from "../../cards/OpponentSeat";
import { Pile } from "../../cards/Pile";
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
import { handZone, type Seat, sortedOrder, type Table, tableOf, valueText } from "./model";

export function TrettioettTable({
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

  // A choice only while it can still be thrown.
  const canThrow = table.can.discard;
  const throwKey = canThrow.join(",");
  useEffect(() => {
    setChosen((c) => (c && throwKey.split(",").includes(c) ? c : null));
  }, [throwKey]);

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
  const throwing = canThrow.length > 0;
  const toggle = (id: CardId) => {
    if (!throwing || !canThrow.includes(id)) return;
    setChosen((c) => (c === id ? null : id));
  };
  const dimmed = new Set(throwing ? handIds.filter((id) => !canThrow.includes(id)) : []);
  const doThrow = async () => {
    if (chosen && (await step("discard", chosen))) setChosen(null);
  };

  const myTurn = table.myTurn;
  let status: string;
  if (table.finished) status = t("game.status.over");
  else if (mine?.out) status = t("tt.status.out");
  else if (myTurn && throwing) status = t("tt.status.discard");
  else if (myTurn) status = table.can.knock ? t("tt.status.draw") : t("tt.status.drawOnly");
  else if (table.knocker) status = t("tt.status.knocked", { name: name(table.knocker) });
  else if (table.final) status = t("tt.status.stockOut");
  else status = t("game.status.theirTurn", { name: table.turn ? name(table.turn) : "" });

  const opponents = table.seats.filter((s) => s.id !== me);
  const badges = (s: Seat) =>
    [
      s.out ? t("tt.seat.out") : null,
      s.knocked ? t("tt.seat.knocked") : null,
      s.brink ? t("tt.seat.brink") : null,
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
          {t("game.trettioett.name")}
          <span className="ml-2 font-ui text-sm text-cream-300" data-testid="deal">
            {t("tt.deal", { round: table.round })}
            {mine ? ` · ${t("seat.points", { score: mine.score })}` : ""}
            {mine?.brink ? ` · ${t("tt.seat.brink")}` : ""}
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
        <DealEnd
          summary={summary}
          names={name}
          me={me}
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
            {throwing ? (
              <Button
                disabled={chosen === null}
                title={t("tt.discardHint")}
                onClick={() => void doThrow()}
              >
                {t("tt.discard")}
              </Button>
            ) : null}
            {table.can.drawStock ? (
              <Button onClick={() => void step("draw", "stock")}>{t("tt.drawStock")}</Button>
            ) : null}
            {table.can.drawDiscard ? (
              <Button variant="secondary" onClick={() => void step("draw", "discard")}>
                {t("tt.drawDiscard")}
              </Button>
            ) : null}
            {table.can.knock ? (
              <Button
                variant="secondary"
                title={t("tt.knockHint")}
                onClick={() => void step("knock")}
              >
                {t("tt.knock")}
              </Button>
            ) : null}
          </div>
        ) : null}

        {me && handCards.length > 0 ? (
          <>
            {table.value !== null ? (
              <p
                className="m-0 text-center font-ui text-sm text-cream-100"
                data-testid="hand-value"
              >
                {t("tt.value", { value: valueText(table.value) })}
              </p>
            ) : null}
            <Hand
              cards={handCards}
              selected={new Set(chosen ? [chosen] : [])}
              dimmed={dimmed}
              onToggle={toggle}
              fresh={fresh}
              cardWidth={72}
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

/** The stock and the pile, and how many last turns are left. */
export function Middle({ table, size = 60 }: { table: Table; size?: number }): ReactNode {
  const { t } = useT();
  return (
    <div className="flex flex-col items-center gap-1 py-1" data-testid="middle">
      <div className="flex items-center justify-center gap-5">
        <Pile
          kind="stock"
          count={table.stock}
          size={size}
          caption={t("tt.stock", { count: table.stock })}
        />
        <Pile
          kind="discard"
          count={table.discard}
          top={table.top}
          size={Math.round(size * 1.15)}
          caption={t("tt.pile")}
        />
      </div>
      {table.final ? (
        <span className="font-ui text-sm font-bold text-brass-400" data-testid="last-turns">
          {t("tt.lastTurns", { count: table.final.length })}
        </span>
      ) : null}
    </div>
  );
}
