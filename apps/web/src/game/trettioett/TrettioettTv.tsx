/**
 * 31 on the TV (PLAN.md Phase 14e): the spectator view with nothing to press
 * — every seat with its points and notes, the stock and the pile large, what
 * just happened, each deal's hands face up, and the end screen. The TV never
 * receives a hand before the showdown.
 */
import type { ClientSnapshot } from "@cards/net";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { OpponentSeat } from "../../cards/OpponentSeat";
import { useT } from "../../i18n";
import { playSound } from "../../sound/sounds";
import type { Announcement } from "../hollywood/events";
import { DealEnd } from "./DealEnd";
import { EndScreen } from "./EndScreen";
import { announce } from "./events";
import { tableOf } from "./model";
import { Middle } from "./TrettioettTable";

export function TrettioettTv({ snap }: { snap: ClientSnapshot }): ReactNode {
  const { t } = useT();
  // biome-ignore lint/style/noNonNullAssertion: shown only with a view
  const view = snap.view!;
  const table = useMemo(() => tableOf(view, null, []), [view]);
  const name = (p: string) => view.players[p]?.name ?? p;
  const [feed, setFeed] = useState<Announcement[]>([]);
  const [seenDeal, setSeenDeal] = useState(table.lastDeal?.round ?? 0);
  const summary = table.lastDeal && table.lastDeal.round > seenDeal ? table.lastDeal : null;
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
        <EndScreen
          table={table}
          ranking={view.ranking ?? []}
          me={null}
          names={name}
          isHost={false}
          onPlayAgain={() => {}}
        />
      </div>
    );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4" data-testid="tv-table">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="m-0 font-display text-3xl font-normal text-cream-100">
          {t("game.trettioett.name")}
          <span className="ml-3 font-ui text-xl text-cream-300">
            {t("tt.deal", { round: table.round })}
          </span>
        </h2>
        <p
          className="m-0 font-ui text-2xl font-bold text-brass-400"
          role="status"
          data-testid="tv-status"
        >
          {table.knocker
            ? t("tt.status.knocked", { name: name(table.knocker) })
            : table.turn
              ? t("tv.turn", { name: name(table.turn) })
              : ""}
        </p>
      </div>

      <div className="flex flex-wrap justify-center gap-3" data-testid="tv-seats">
        {table.seats.map((s) => (
          <OpponentSeat
            key={s.id}
            name={s.name}
            cards={s.count}
            score={s.score}
            turn={s.turn}
            dealer={s.dealer}
            connected={snap.lobby?.players.find((p) => p.id === s.id)?.connected ?? true}
            standIn={snap.lobby?.players.find((p) => p.id === s.id)?.standIn === true}
            badges={[
              ...(s.out ? [t("tt.seat.out")] : []),
              ...(s.knocked ? [t("tt.seat.knocked")] : []),
              ...(s.brink ? [t("tt.seat.brink")] : []),
            ]}
          />
        ))}
      </div>

      {summary ? (
        <DealEnd
          summary={summary}
          names={name}
          me={null}
          cardSize={48}
          onClose={() => setSeenDeal(summary.round)}
        />
      ) : (
        <div className="flex flex-1 items-center justify-center">
          <Middle table={table} size={96} />
        </div>
      )}

      <div aria-live="polite" className="min-h-8 text-center font-ui text-xl text-cream-300">
        {feed.map((f, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a short rolling log
          <span key={`${i}-${f.text}`} className="feed-line block">
            {f.text}
          </span>
        ))}
      </div>
    </div>
  );
}
