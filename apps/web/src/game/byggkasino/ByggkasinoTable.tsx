/**
 * The Byggkasino table (PLAN.md Phase 14f; layout per STYLE_GUIDE §6, like
 * the other games): the others on top with how many cards they have taken and
 * their sweeps, the table in the middle — loose cards and builds with their
 * value and owners, each a button — and the hand at the bottom. Choose a hand
 * card, then table cards; *Ta*, *Bygg n* and *Lägg ut* offer exactly the
 * listed moves that match (`model.ts`). A pack's end shows what everyone took.
 */
import type { CardId, Json, PlayerId } from "@cards/engine";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Card } from "../../cards/Card";
import { Hand } from "../../cards/Hand";
import { cardName } from "../../cards/names";
import { OpponentSeat } from "../../cards/OpponentSeat";
import { Button, Notice } from "../../components/ui";
import { HelpSheet } from "../../help/Help";
import { useT } from "../../i18n";
import { vibrate } from "../../settings/settings";
import { playSound } from "../../sound/sounds";
import { HintLine } from "../hints";
import type { Announcement } from "../hollywood/events";
import { type Move, StandIns, type TableProps } from "../shared";
import { EndScreen } from "./EndScreen";
import { announce } from "./events";
import {
  buildsFor,
  handZone,
  mayLay,
  playable,
  type Seat,
  sortedOrder,
  type Table,
  tableOf,
  takeFor,
  usable,
} from "./model";
import { PackEnd } from "./PackEnd";

export function ByggkasinoTable({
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
  const [card, setCard] = useState<CardId | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [feed, setFeed] = useState<Announcement[]>([]);
  const [help, setHelp] = useState(false);
  const [localOrder, setLocalOrder] = useState<CardId[] | null>(null);
  const name = (p: PlayerId) => (p === me ? t("lobby.you") : (view.players[p]?.name ?? p));

  const [seenPack, setSeenPack] = useState(table.lastPack?.round ?? 0);
  const summary = table.lastPack && table.lastPack.round > seenPack ? table.lastPack : null;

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

  // A new turn (or a changed table) starts the choice afresh.
  const myTurn = table.myTurn;
  const tableKey = [...table.loose.map((c) => c.id), ...table.builds.map((b) => b.id)].join();
  const resetKey = `${myTurn}:${tableKey}`;
  const lastReset = useRef(resetKey);
  useEffect(() => {
    if (lastReset.current === resetKey) return;
    lastReset.current = resetKey;
    setCard(null);
    setChosen([]);
  }, [resetKey]);

  const send = async (action: Move) => {
    setError(null);
    const failed = await act({ ...action, player: me ?? "" } as Parameters<typeof act>[0]);
    if (failed) setError(failed);
    return failed === null;
  };
  const step = (name: string, payload: Json) => send({ type: "step", name, payload });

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

  const live = playable(table);
  const dimmedHand = new Set(myTurn ? viewOrder.filter((id) => !live.has(id)) : []);
  const pickCard = (id: CardId) => {
    if (!myTurn || !live.has(id)) return;
    setCard((c) => (c === id ? null : id));
    setChosen([]);
  };
  const open = usable(table, card);
  const toggleItem = (id: string) => {
    if (!card || !open.has(id)) return;
    setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  };
  const takeMove = takeFor(table, card, chosen);
  const buildMoves = buildsFor(table, card, chosen);
  const canLay = mayLay(table, card, chosen);

  let status: string;
  if (table.finished) status = t("game.status.over");
  else if (myTurn && table.can.lay.length === 0) status = t("bk.status.own");
  else if (myTurn && card === null) status = t("bk.status.choose");
  else if (myTurn) status = t("bk.status.pick");
  else status = t("game.status.theirTurn", { name: table.turn ? name(table.turn) : "" });

  const opponents = table.seats.filter((s) => s.id !== me);
  const badges = (s: Seat) => [
    t("bk.seat.taken", { count: s.taken }),
    ...(s.sweeps > 0 ? [t("bk.seat.sweeps", { count: s.sweeps })] : []),
  ];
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
            badges={badges(s)}
          />
        ))}
      </div>

      {onStandIn ? <StandIns snap={snap} onStandIn={onStandIn} /> : null}

      <div className="flex items-center justify-between gap-2">
        <h1 className="m-0 font-display text-2xl font-normal text-cream-100">
          {t("game.byggkasino.name")}
          <span className="ml-2 font-ui text-sm text-cream-300" data-testid="deal">
            {t("bk.pack", { round: table.round })}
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
        <PackEnd
          summary={summary}
          table={table}
          results={view.results}
          names={name}
          onClose={() => setSeenPack(summary.round)}
        />
      ) : null}

      <TableView
        table={table}
        names={name}
        chosen={card ? chosen : null}
        open={open}
        onToggle={toggleItem}
      />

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
            <Button
              disabled={!takeMove}
              onClick={() => takeMove && void step("take", takeMove as unknown as Json)}
            >
              {t("bk.take")}
            </Button>
            {buildMoves.length > 0 ? (
              buildMoves.map((m) => (
                <Button
                  key={m.value}
                  variant="secondary"
                  onClick={() => void step("build", m as unknown as Json)}
                >
                  {t("bk.build", { value: m.value })}
                </Button>
              ))
            ) : (
              <Button variant="secondary" disabled>
                {t("bk.build", { value: "…" })}
              </Button>
            )}
            <Button
              variant="secondary"
              disabled={!canLay}
              onClick={() => card && void step("lay", card)}
            >
              {t("bk.lay")}
            </Button>
          </div>
        ) : null}

        {me && handCards.length > 0 ? (
          <>
            <Hand
              cards={handCards}
              selected={new Set(card ? [card] : [])}
              dimmed={dimmedHand}
              onToggle={pickCard}
              cardWidth={64}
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

/** The table: loose cards and builds; buttons while a hand card is chosen. */
export function TableView({
  table,
  names,
  chosen = null,
  open = new Set(),
  onToggle,
  size = 54,
}: {
  table: Table;
  names: (p: PlayerId) => string;
  /** The chosen table items, or null when nothing can be chosen. */
  chosen?: readonly string[] | null;
  open?: ReadonlySet<string>;
  onToggle?: (id: string) => void;
  size?: number;
}): ReactNode {
  const { t } = useT();
  const item = (id: string, label: string, body: ReactNode) => {
    const on = chosen?.includes(id) ?? false;
    if (chosen === null || !onToggle)
      return (
        <div key={id} role="img" aria-label={label}>
          {body}
        </div>
      );
    return (
      <button
        key={id}
        type="button"
        data-card-control
        aria-pressed={on}
        aria-label={label}
        aria-disabled={!open.has(id) || undefined}
        onClick={() => onToggle(id)}
        className={`rounded-[8%] p-0 ${on ? "ring-2 ring-brass-400" : ""} ${open.has(id) ? "" : "opacity-50"}`}
      >
        {body}
      </button>
    );
  };
  return (
    <section
      aria-label={t("bk.table")}
      className="flex flex-col items-center gap-2 py-1"
      data-testid="table"
    >
      <div className="flex min-h-[100px] flex-wrap items-end justify-center gap-2">
        {table.loose.length === 0 && table.builds.length === 0 ? (
          <span className="pile-empty flex h-[80px] w-24 items-center justify-center rounded-[8%] px-1 text-center font-ui text-xs text-cream-300">
            {t("bk.tableEmpty")}
          </span>
        ) : null}
        {table.loose.map((c) =>
          item(c.id, cardName(t, c.face), <Card face={c.face} size={size} decorative />),
        )}
        {table.builds.map((b) => {
          const owners = b.owners.map(names).join(", ");
          const label = `${t("bk.buildLabel", { value: b.value })}: ${b.cards.map((f) => cardName(t, f)).join(", ")} (${t("bk.buildOwners", { names: owners })})`;
          return item(
            b.id,
            label,
            <span className="flex flex-col items-center gap-0.5" data-testid="build">
              <span className="flex">
                {b.cards.map((f, i) => (
                  <span key={cardName(t, f)} style={{ marginLeft: i ? -size * 0.6 : 0 }}>
                    <Card face={f} size={size} decorative />
                  </span>
                ))}
              </span>
              <span className="rounded-full bg-brass-400 px-2 font-ui text-xs font-bold text-felt-950">
                {b.value} · {owners}
              </span>
            </span>,
          );
        })}
      </div>
      <span className="font-ui text-xs text-cream-300">
        {t("bk.stock", { count: table.stock })}
      </span>
    </section>
  );
}
