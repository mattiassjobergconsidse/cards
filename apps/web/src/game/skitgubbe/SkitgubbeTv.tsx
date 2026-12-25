/**
 * Skitgubbe on the TV (PLAN.md Phase 14, like Hollywood's Phase 10b view):
 * the spectator view in landscape with nothing to press — every player's
 * seat with their face-up and hidden table cards and hand size, the stock,
 * the pile large, the burned heap, what just happened, and the end screen.
 * The TV never receives a hand (the host sends it the spectator view only).
 */
import type { ClientSnapshot } from "@cards/net";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Pile } from "../../cards/Pile";
import { useT } from "../../i18n";
import { playSound } from "../../sound/sounds";
import type { Announcement } from "../hollywood/events";
import { EndScreen } from "./EndScreen";
import { announce } from "./events";
import { tableOf } from "./model";
import { PileView, SgSeat } from "./SkitgubbeTable";

export function SkitgubbeTv({ snap }: { snap: ClientSnapshot }): ReactNode {
  const { t } = useT();
  // biome-ignore lint/style/noNonNullAssertion: shown only with a view
  const view = snap.view!;
  const table = useMemo(() => tableOf(view, null, []), [view]);
  const name = (p: string) => view.players[p]?.name ?? p;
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
        <EndScreen table={table} me={null} names={name} isHost={false} onPlayAgain={() => {}} />
      </div>
    );

  const status =
    table.phase === "swap"
      ? t("sg.status.swapWait")
      : table.turn
        ? t("tv.turn", { name: name(table.turn) })
        : "";

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4" data-testid="tv-table">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="m-0 font-display text-3xl font-normal text-cream-100">
          {t("game.skitgubbe.name")}
        </h2>
        <p
          className="m-0 font-ui text-2xl font-bold text-brass-400"
          role="status"
          data-testid="tv-status"
        >
          {status}
        </p>
      </div>

      <div className="flex flex-wrap justify-center gap-3" data-testid="tv-seats">
        {table.seats.map((s) => (
          <SgSeat
            key={s.id}
            seat={s}
            size={44}
            connected={snap.lobby?.players.find((p) => p.id === s.id)?.connected ?? true}
            standIn={snap.lobby?.players.find((p) => p.id === s.id)?.standIn === true}
            skitgubbe={table.skitgubbe === s.id}
          />
        ))}
      </div>

      <div className="flex flex-1 items-center justify-center gap-10">
        <Pile
          kind="stock"
          count={table.stock}
          size={80}
          caption={t("sg.stock", { count: table.stock })}
        />
        <PileView table={table} size={120} />
        <span className="font-ui text-xl text-cream-300">
          {t("sg.burned", { count: table.burned })}
        </span>
      </div>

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
