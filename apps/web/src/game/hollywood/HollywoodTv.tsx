/**
 * Hollywood on the TV (PLAN.md Phase 10b): the spectator view in landscape,
 * built from the same table model as the phones but with nothing to press —
 * every player's seat, the contract, the piles, the buy question as it runs,
 * all melds large, the score sheet, the round summary (hands turned face up
 * one by one) and the end screen. The TV never receives a hand (the host
 * sends it the spectator view only).
 */
import type { ClientSnapshot } from "@cards/net";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { ContractBadge } from "../../cards/ContractBadge";
import { Meld } from "../../cards/Meld";
import { OpponentSeat } from "../../cards/OpponentSeat";
import { Pile } from "../../cards/Pile";
import { ScoreSheet } from "../../cards/ScoreSheet";
import { useT } from "../../i18n";
import { playSound } from "../../sound/sounds";
import { BuyBar } from "./BuyBar";
import { EndScreen } from "./EndScreen";
import { type Announcement, announce } from "./events";
import { lastRoundOf, tableOf } from "./model";
import { RoundEnd } from "./RoundEnd";

export function HollywoodTv({ snap }: { snap: ClientSnapshot }): ReactNode {
  const { t } = useT();
  // biome-ignore lint/style/noNonNullAssertion: shown only with a view
  const view = snap.view!;
  const table = useMemo(() => tableOf(view, null, []), [view]);
  const name = (p: string) => view.players[p]?.name ?? p;
  const last = lastRoundOf(view);
  const [seenRound, setSeenRound] = useState(() => last?.round ?? 0);
  const [feed, setFeed] = useState<Announcement[]>([]);
  const lastVersion = useRef(snap.version);
  useEffect(() => {
    if (snap.version === lastVersion.current) return;
    lastVersion.current = snap.version;
    const news = announce(t, snap.events, view, null);
    if (news.length === 0) return;
    setFeed((f) => [...f, ...news].slice(-4));
    const sound = news.findLast((n) => n.sound)?.sound;
    if (sound) playSound(sound);
  }, [snap.version, snap.events, view, t]);

  if (table.finished)
    return (
      <div className="mx-auto w-full max-w-3xl overflow-y-auto p-2">
        <EndScreen view={view} me={null} names={name} isHost={false} onPlayAgain={() => {}} />
      </div>
    );

  const deadline =
    snap.deadline && table.buy && snap.deadline.reaction === table.buy.reaction
      ? snap.deadline.at
      : null;
  const owners = [...new Set(table.melds.map((m) => m.owner))];
  const status = table.buy
    ? t("tv.buy", { name: name(table.buy.from) })
    : table.turn
      ? t("tv.turn", { name: name(table.turn) })
      : "";

  return (
    <div
      className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[1fr_24rem]"
      data-testid="tv-table"
    >
      <main className="flex min-h-0 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ContractBadge round={table.round} rounds={table.rounds} contract={table.contract} />
          <p
            className="m-0 font-ui text-2xl font-bold text-brass-400"
            role="status"
            data-testid="tv-status"
          >
            {status}
          </p>
        </div>

        {last && last.round > seenRound ? (
          <RoundEnd
            summary={last}
            names={name}
            me={null}
            next={
              view.round > last.round
                ? { round: view.round, rounds: table.rounds, contract: table.contract }
                : null
            }
            onClose={() => setSeenRound(last.round)}
            reveal
            cardSize={48}
          />
        ) : null}

        <div className="flex flex-wrap items-start gap-6">
          <div className="flex items-end gap-6">
            <Pile kind="stock" count={table.stock} size={96} />
            <div
              key={`${table.discard.count}:${JSON.stringify(table.discard.top)}`}
              className="card-drop"
            >
              <Pile kind="discard" count={table.discard.count} top={table.discard.top} size={96} />
            </div>
          </div>
          {table.buy ? (
            <div className="min-w-72 flex-1">
              <BuyBar buy={table.buy} names={name} deadline={deadline} onAnswer={() => {}} />
            </div>
          ) : null}
        </div>

        <section
          aria-label={t("tv.melds")}
          className="flex min-h-0 flex-wrap content-start gap-x-8 gap-y-4 overflow-y-auto"
          data-testid="tv-melds"
        >
          {owners.length === 0 ? (
            <p className="m-0 font-ui text-xl text-cream-300">{t("game.noMelds")}</p>
          ) : null}
          {owners.map((owner) => (
            <div key={owner ?? "none"}>
              <h3 className="m-0 mb-1 font-ui text-lg font-bold text-cream-300">
                {t("game.theirMelds", { name: owner ? name(owner) : "" })}
              </h3>
              <div className="flex flex-wrap gap-3">
                {table.melds
                  .filter((m) => m.owner === owner)
                  .map((m) => (
                    <div key={m.zone} className="card-arrive" data-zone={m.zone}>
                      <Meld kind={m.kind} cards={m.cards} size={72} />
                    </div>
                  ))}
              </div>
            </div>
          ))}
        </section>

        <div aria-live="polite" className="font-ui text-xl text-cream-300" data-testid="tv-feed">
          {feed.map((f, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a short rolling log
            <span key={`${i}-${f.text}`} className="feed-line mr-4 inline-block">
              {f.text}
            </span>
          ))}
        </div>
      </main>

      <aside
        className="flex min-h-0 flex-col gap-3 overflow-y-auto [&>*]:shrink-0"
        aria-label={t("tv.players")}
      >
        <div className="grid grid-cols-2 gap-2" data-testid="tv-players">
          {table.seats.map((s) => (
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
        <section className="rail-panel p-3">
          <ScoreSheet
            players={view.seatOrder.map((id) => ({ id, name: name(id) }))}
            rounds={table.rounds}
            points={view.results.map((r) => r.points)}
          />
        </section>
      </aside>
    </div>
  );
}
