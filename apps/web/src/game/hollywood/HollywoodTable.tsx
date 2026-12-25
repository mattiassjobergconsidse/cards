/**
 * The Hollywood table (PLAN.md Phase 9; layout per STYLE_GUIDE §6): opponents
 * on top, the contract, the piles and the buy question in the middle with
 * the melds on the table, and the player's own hand at the bottom. Every
 * button comes from the player's legal actions (`model.ts`).
 */
import type { Meld as MeldLayout } from "@cards/cardlib";
import type { Action, CardId, Json, PlayerId } from "@cards/engine";
import type { ClientSnapshot } from "@cards/net";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { ContractBadge } from "../../cards/ContractBadge";
import { Hand } from "../../cards/Hand";
import { Meld } from "../../cards/Meld";
import { OpponentSeat } from "../../cards/OpponentSeat";
import { Pile } from "../../cards/Pile";
import { ScoreSheet } from "../../cards/ScoreSheet";
import { Button, Notice } from "../../components/ui";
import { HelpSheet } from "../../help/Help";
import { useT } from "../../i18n";
import { vibrate } from "../../settings/settings";
import { playSound } from "../../sound/sounds";
import { BuyBar } from "./BuyBar";
import { EndScreen } from "./EndScreen";
import { type Announcement, announce } from "./events";
import { MeldBuilder } from "./MeldBuilder";
import {
  type Draft,
  draftsFromHint,
  handZone,
  lastRoundOf,
  movesOnto,
  sortedOrder,
  tableOf,
} from "./model";
import { RoundEnd } from "./RoundEnd";

/** An action without its player (the session fills in this seat). */
type Move = Action extends infer A ? (A extends Action ? Omit<A, "player"> : never) : never;

export interface TableProps {
  readonly snap: ClientSnapshot;
  readonly act: (action: Action) => Promise<string | null>;
  /** This device hosts the game (it may start a new one at the end). */
  readonly isHost: boolean;
  readonly onPlayAgain: () => void;
  /** Shown at the end of the in-game menu (the connection diagnostics). */
  readonly menuExtra?: ReactNode;
  /** The host only: let a computer play for a person who is away, or stop (Phase 12). */
  readonly onStandIn?: (player: string, on: boolean) => void;
}

export function HollywoodTable({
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
  const [builder, setBuilder] = useState<"contract" | "new" | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [feed, setFeed] = useState<Announcement[]>([]);
  const [scores, setScores] = useState(false);
  const [choice, setChoice] = useState<{ card: CardId; zone: string } | null>(null);
  const [localOrder, setLocalOrder] = useState<CardId[] | null>(null);
  const name = (p: PlayerId) => (p === me ? t("lobby.you") : (view.players[p]?.name ?? p));
  // The last round's summary shows once when it ends (not again after a reload).
  const last = lastRoundOf(view);
  const [seenRound, setSeenRound] = useState(() => last?.round ?? 0);
  const [help, setHelp] = useState(false);

  // Vibration (with the *Vibration* setting): a buy question for me, a round's end, the game's end.
  const askedMe = table.buy?.canAnswer === true;
  useEffect(() => {
    if (askedMe) vibrate([20, 40, 20]);
  }, [askedMe]);
  const lastScored = last?.round ?? 0;
  const firstScored = useRef(lastScored);
  useEffect(() => {
    if (lastScored > firstScored.current) vibrate(60);
  }, [lastScored]);
  const finished = table.finished;
  useEffect(() => {
    if (finished) vibrate([60, 80, 60]);
  }, [finished]);

  // Cards that just arrived in the hand slide in; the rest stay put.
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

  // Drop selections of cards that left the hand; reset the builder when the turn ends.
  const handKey = handIds.join(",");
  useEffect(() => {
    const inHand = new Set(handKey.split(","));
    setSelected((s) => new Set([...s].filter((id) => inHand.has(id))));
  }, [handKey]);
  useEffect(() => {
    if (!table.myTurn) setBuilder(null);
  }, [table.myTurn]);

  const send = async (action: Move) => {
    setError(null);
    const failed = await act({ ...action, player: me ?? "" } as Action);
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
  const inDrafts = new Set(builder ? drafts.flatMap((d) => d.cards) : []);
  const handCards = order
    .filter((id) => !inDrafts.has(id))
    .flatMap((id) => table.hand.find((c) => c.id === id) ?? []);

  const toggle = (id: CardId) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const single = selected.size === 1 ? ([...selected][0] as CardId) : null;
  const ontoMeld = (zone: string) => (single ? movesOnto(table, single, zone) : null);
  const playOnto = async (zone: string) => {
    const moves = ontoMeld(zone);
    if (!moves || !single) return;
    if (moves.layOff.length + (moves.swap ? 1 : 0) > 1) {
      setChoice({ card: single, zone });
      return;
    }
    const move = moves.layOff[0];
    if (move) await step("layOff", { ...move });
    else if (moves.swap) await step("swapJoker", { ...moves.swap });
    setSelected(new Set());
  };

  const hintDrafts = table.can.meld
    ? draftsFromHint(table.can.meld, table.hand, table.rules)
    : null;
  const round6 = table.round === table.rounds;
  const hr = view.houseRules;
  const confirmMelds = async (melds: MeldLayout[]) => {
    const ok =
      builder === "new"
        ? await step("newMeld", melds[0] as unknown as Json)
        : await step("meld", { melds: melds as unknown as Json });
    if (ok) {
      setBuilder(null);
      setDrafts([]);
      setSelected(new Set());
    }
  };

  let status: string;
  if (table.finished) status = t("game.status.over");
  else if (table.buy && !table.buy.canAnswer && table.turn === me)
    status = t("game.status.buyWait");
  else if (table.myTurn && table.phase === "draw") status = t("game.status.yourDraw");
  else if (table.myTurn)
    status = t(table.can.endTurn ? "game.status.yourPlayEnd" : "game.status.yourPlay");
  else status = t("game.status.theirTurn", { name: table.turn ? name(table.turn) : "" });

  const opponents = table.seats.filter((s) => s.id !== me);
  const owners = [...new Set(table.melds.map((m) => m.owner))];
  const playPhase = table.myTurn && table.phase === "play" && !table.buy;
  const deadline =
    snap.deadline && table.buy && snap.deadline.reaction === table.buy.reaction
      ? snap.deadline.at
      : null;

  return (
    <div
      className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-2 overflow-x-clip px-2 pt-2 pb-3"
      data-testid="game-table"
    >
      <div className="flex gap-1.5 overflow-x-auto pb-1" data-testid="opponents">
        {opponents.map((s) => (
          <OpponentSeat
            key={s.id}
            name={s.name}
            cards={s.cards}
            score={s.score}
            melded={s.melded}
            turn={s.turn}
            dealer={s.dealer}
            connected={snap.lobby?.players.find((p) => p.id === s.id)?.connected ?? true}
            standIn={snap.lobby?.players.find((p) => p.id === s.id)?.standIn === true}
          />
        ))}
      </div>

      {onStandIn ? <StandIns snap={snap} onStandIn={onStandIn} /> : null}

      <div className="flex items-center justify-between gap-2">
        <ContractBadge
          round={table.round}
          rounds={table.rounds}
          contract={table.contract}
          onOpen={() => setHelp(true)}
        />
        <div className="flex shrink-0 gap-1">
          <Button
            variant="quiet"
            className="min-h-10 px-2 text-base"
            onClick={() => setHelp(true)}
            aria-haspopup="dialog"
          >
            {t("help.open")}
          </Button>
          <Button
            variant="quiet"
            className="min-h-10 px-2 text-base"
            onClick={() => setScores((x) => !x)}
            aria-expanded={scores}
          >
            {t("game.scores")}
          </Button>
        </div>
      </div>

      {help ? (
        <HelpSheet
          game={view.game}
          rules={snap.lobby?.settings.houseRules ?? {}}
          round={table.round}
          onClose={() => setHelp(false)}
        >
          {menuExtra}
        </HelpSheet>
      ) : null}

      {table.finished ? (
        <EndScreen view={view} me={me} names={name} isHost={isHost} onPlayAgain={onPlayAgain} />
      ) : null}

      {last && last.round > seenRound && !table.finished ? (
        <RoundEnd
          summary={last}
          names={name}
          me={me}
          next={
            view.round > last.round
              ? { round: view.round, rounds: table.rounds, contract: table.contract }
              : null
          }
          onClose={() => setSeenRound(last.round)}
        />
      ) : null}

      {scores && !table.finished ? (
        <section className="rail-panel p-3" aria-label={t("game.scores")}>
          <ScoreSheet
            players={view.seatOrder.map((id) => ({ id, name: view.players[id]?.name ?? id }))}
            rounds={table.rounds}
            points={view.results.map((r) => r.points)}
          />
        </section>
      ) : null}

      <div className="flex items-end justify-center gap-6 py-1">
        <Pile
          kind="stock"
          count={table.stock}
          size={56}
          highlight={table.can.drawStock}
          {...(table.can.drawStock ? { onTake: () => void step("drawStock") } : {})}
        />
        <div
          key={`${table.discard.count}:${JSON.stringify(table.discard.top)}`}
          className="card-drop"
        >
          <Pile
            kind="discard"
            count={table.discard.count}
            top={table.discard.top}
            size={56}
            highlight={table.can.takeDiscard}
            {...(table.can.takeDiscard ? { onTake: () => void step("takeDiscard") } : {})}
          />
        </div>
      </div>

      {table.buy ? (
        <BuyBar
          buy={table.buy}
          names={name}
          deadline={deadline}
          onAnswer={(answer) =>
            void send({ type: "react", reaction: table.buy?.reaction ?? "", answer })
          }
        />
      ) : null}

      <section
        aria-label={t("game.yourMelds")}
        className="flex flex-col gap-1"
        data-testid="table-melds"
      >
        {owners.length === 0 ? (
          <p className="m-0 text-center font-ui text-sm text-cream-300">{t("game.noMelds")}</p>
        ) : null}
        {owners.map((owner) => (
          <div key={owner ?? "none"}>
            <h3 className="m-0 font-ui text-xs font-bold text-cream-300">
              {owner === me
                ? t("game.yourMelds")
                : t("game.theirMelds", { name: owner ? name(owner) : "" })}
            </h3>
            <div className="flex flex-wrap gap-1">
              {table.melds
                .filter((m) => m.owner === owner)
                .map((m) => {
                  const moves = ontoMeld(m.zone);
                  const target = !!moves && (moves.layOff.length > 0 || moves.swap !== null);
                  return (
                    <div key={m.zone} className="card-arrive" data-zone={m.zone}>
                      <Meld
                        kind={m.kind}
                        cards={m.cards}
                        size={40}
                        highlight={target}
                        dimmed={
                          single !== null && playPhase && !target && table.can.layOff.length > 0
                        }
                        {...(target ? { onDrop: () => void playOnto(m.zone) } : {})}
                      />
                    </div>
                  );
                })}
            </div>
          </div>
        ))}
        {playPhase && single && table.can.layOff.some((m) => m.card === single) ? (
          <p className="m-0 font-ui text-xs text-brass-300">{t("game.layOffHint")}</p>
        ) : null}
      </section>

      {choice ? (
        <fieldset className="m-0 flex flex-wrap items-center gap-2 rounded-xl border-0 bg-felt-950/80 p-2 font-ui text-sm">
          <legend className="sr-only">{t("game.chooseEnd")}</legend>
          <span aria-hidden>{t("game.chooseEnd")}</span>
          {movesOnto(table, choice.card, choice.zone).layOff.map((m) => (
            <Button
              key={m.end}
              variant="secondary"
              onClick={() => {
                setChoice(null);
                setSelected(new Set());
                void step("layOff", { ...m });
              }}
            >
              {t(m.end === "low" ? "game.endLow" : "game.endHigh")}
            </Button>
          ))}
          {movesOnto(table, choice.card, choice.zone).swap ? (
            <Button
              variant="secondary"
              onClick={() => {
                const swap = movesOnto(table, choice.card, choice.zone).swap;
                setChoice(null);
                setSelected(new Set());
                if (swap) void step("swapJoker", { ...swap });
              }}
            >
              {t("game.swapJoker")}
            </Button>
          ) : null}
          <Button variant="quiet" onClick={() => setChoice(null)}>
            {t("builder.cancel")}
          </Button>
        </fieldset>
      ) : null}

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

        {builder ? (
          <MeldBuilder
            mode={builder}
            hand={table.hand}
            rules={table.rules}
            contract={table.contract}
            drafts={drafts}
            selected={selected}
            longer={hr["contractMeldsMayBeLonger"] === true || round6}
            extra={hr["extraMeldsAtFirstMeld"] === true && !round6}
            hint={builder === "contract" ? hintDrafts : null}
            onDrafts={(d) => {
              setDrafts(d);
              setSelected(new Set());
            }}
            onConfirm={(m) => void confirmMelds(m)}
            onCancel={() => {
              setBuilder(null);
              setDrafts([]);
            }}
          />
        ) : null}

        {table.myTurn && !table.buy && !builder ? (
          <div className="game-actions flex flex-wrap justify-center gap-2" data-testid="actions">
            {table.can.drawStock ? (
              <Button onClick={() => void step("drawStock")}>{t("game.drawStock")}</Button>
            ) : null}
            {table.can.takeDiscard ? (
              <Button variant="secondary" onClick={() => void step("takeDiscard")}>
                {t("game.takeDiscard")}
              </Button>
            ) : null}
            {table.can.meld ? (
              <Button
                onClick={() => {
                  setDrafts([]);
                  setBuilder("contract");
                }}
              >
                {t("game.meld")}
              </Button>
            ) : null}
            {table.can.newMeld ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setDrafts([]);
                  setBuilder("new");
                }}
              >
                {t("game.newMeld")}
              </Button>
            ) : null}
            {table.phase === "play" && table.can.discard.size > 0 ? (
              <Button
                variant="secondary"
                disabled={!single || !table.can.discard.has(single)}
                title={t("game.discardHint")}
                onClick={() => {
                  if (single) void step("discard", single).then(() => setSelected(new Set()));
                }}
              >
                {t("game.discard")}
              </Button>
            ) : null}
            {table.can.endTurn ? (
              <Button variant="secondary" onClick={() => void step("endTurn")}>
                {t("game.endTurn")}
              </Button>
            ) : null}
          </div>
        ) : null}

        {me ? (
          <>
            <Hand
              cards={handCards}
              selected={selected}
              onToggle={toggle}
              fresh={fresh}
              cardWidth={60}
              {...(table.can.arrange ? { onReorder: arrange } : {})}
            />
            {table.can.arrange ? (
              <div className="flex items-center justify-center gap-2 font-ui text-sm text-cream-300">
                <span>{t("game.sort")}:</span>
                <Button
                  variant="quiet"
                  className="min-h-10 px-2 text-base"
                  onClick={() => arrange(sortedOrder(table.hand, "suit"))}
                >
                  {t("game.sortSuit")}
                </Button>
                <Button
                  variant="quiet"
                  className="min-h-10 px-2 text-base"
                  onClick={() => arrange(sortedOrder(table.hand, "rank"))}
                >
                  {t("game.sortRank")}
                </Button>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The host's choices for people who are away (Phase 12): after 2 minutes, let
 * a computer play their seat; while it does, stop it. It stops by itself when
 * they're back, and their seat and hand stay theirs.
 */
function StandIns({
  snap,
  onStandIn,
}: {
  snap: ClientSnapshot;
  onStandIn: (player: string, on: boolean) => void;
}): ReactNode {
  const { t } = useT();
  const away = (snap.lobby?.players ?? []).filter(
    (p) => p.id !== snap.seat && (p.canStandIn || p.standIn),
  );
  if (away.length === 0) return null;
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-2" data-testid="stand-ins">
      {away.map((p) => (
        <Notice key={p.id} tone="warn">
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span>{t(p.standIn ? "standIn.playing" : "standIn.away", { name: p.name })}</span>
            <Button
              variant="secondary"
              className="min-h-10 px-3 text-base"
              onClick={() => onStandIn(p.id, !p.standIn)}
            >
              {t(p.standIn ? "standIn.stop" : "standIn.start", { name: p.name })}
            </Button>
          </span>
        </Notice>
      ))}
    </div>
  );
}
