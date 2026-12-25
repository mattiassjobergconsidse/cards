/**
 * #/gallery (PLAN.md Phase 8, ported from brew): every card and table piece
 * in every state, in any look, for a check against the approved style board
 * and for accessibility checks (greyscale and simulated colour-blind views).
 */
import { type Contract, RANKS, type Rank, type StandardFace, SUITS } from "@cards/cardlib";
import { HOLLYWOOD_CONTRACTS } from "@cards/games";
import { type ReactNode, useState } from "react";
import { ArtProvider } from "../art/context";
import { ART_PACKS } from "../art/packs";
import { LOOKS } from "../art/types";
import { Card } from "../cards/Card";
import { ContractBadge } from "../cards/ContractBadge";
import { Hand, type HandCard } from "../cards/Hand";
import { Meld } from "../cards/Meld";
import { OpponentSeat } from "../cards/OpponentSeat";
import { Pile } from "../cards/Pile";
import { ScoreSheet } from "../cards/ScoreSheet";
import { LookChoice, SettingSwitch } from "../components/SettingsPanel";
import { Button, Panel } from "../components/ui";
import { type StringKey, useT } from "../i18n";
import { playSound, SOUND_NAMES } from "../sound/sounds";
import { type Deficiency, feColorMatrix } from "../theme/colorBlind";
import { Shell } from "./Shell";

const JOKER: StandardFace = { joker: 1, color: "red" };
const f = (suit: "S" | "H" | "D" | "C", rank: Rank): StandardFace => ({ suit, rank });

const START_HAND: HandCard[] = [
  f("H", 3),
  f("H", 4),
  f("H", 5),
  f("S", 7),
  f("D", 7),
  f("C", 9),
  f("C", 10),
  f("C", 11),
  f("D", 12),
  f("S", 13),
  JOKER,
  // A long hand (after buys): the fan must stay smooth with 18 cards (PLAN.md Phase 11).
  f("S", 2),
  f("H", 8),
  f("D", 1),
  f("C", 6),
  f("S", 11),
  f("H", 12),
  f("D", 9),
].map((face, i) => ({ id: `h${i}`, face }));

const VISIONS = ["none", "greyscale", "protanopia", "deuteranopia", "tritanopia"] as const;
type Vision = (typeof VISIONS)[number];

function visionFilter(v: Vision): string | undefined {
  if (v === "none") return undefined;
  if (v === "greyscale") return "grayscale(1)";
  return `url(#cvd-${v})`;
}

export function GalleryPage(): ReactNode {
  const { t } = useT();
  const [vision, setVision] = useState<Vision>("none");
  const [hand, setHand] = useState(START_HAND);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set(["h2"]));
  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <Shell>
      <svg width={0} height={0} aria-hidden className="absolute">
        {(["protanopia", "deuteranopia", "tritanopia"] as Deficiency[]).map((d) => (
          <filter key={d} id={`cvd-${d}`}>
            <feColorMatrix type="matrix" values={feColorMatrix(d)} />
          </filter>
        ))}
      </svg>
      <Panel title={t("gallery.title")}>
        <p className="m-0 mb-4 font-body text-base text-cream-300">{t("gallery.intro")}</p>
        <LookChoice />
        <ul className="m-0 mt-3 list-none p-0">
          <SettingSwitch setting="fourColor" label="settings.fourColor" />
        </ul>
        <fieldset className="m-0 mt-3 flex flex-wrap gap-2 border-0 p-0">
          <legend className="mb-1 font-ui text-base font-bold text-cream-100">
            {t("gallery.vision")}
          </legend>
          {VISIONS.map((v) => (
            <Button
              key={v}
              variant={vision === v ? "primary" : "secondary"}
              aria-pressed={vision === v}
              onClick={() => setVision(v)}
            >
              {t(`gallery.vision.${v}` as StringKey)}
            </Button>
          ))}
        </fieldset>
      </Panel>

      <div
        className="flex flex-col gap-5"
        style={{ filter: visionFilter(vision) }}
        data-testid="gallery"
      >
        <Panel title={t("gallery.deck")}>
          <div className="flex flex-col gap-2">
            {SUITS.map((s) => (
              <div key={s} className="flex flex-wrap gap-1.5">
                {RANKS.map((r) => (
                  <Card key={r} face={f(s, r)} size={52} />
                ))}
              </div>
            ))}
            <div className="flex flex-wrap gap-1.5">
              <Card face={JOKER} size={52} />
              <Card face={{ joker: 2, color: "black" }} size={52} />
              <Card face={null} size={52} />
            </div>
          </div>
        </Panel>

        <Panel title={t("gallery.sizes")}>
          {[44, 64, 96].map((w) => (
            <div key={w} className="mb-2 flex flex-wrap items-end gap-2">
              {[f("S", 1), f("H", 10), f("D", 12), f("C", 7), f("H", 13), JOKER].map((face, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: fixed sample row
                <Card key={i} face={face} size={w} />
              ))}
              <Card face={f("C", 11)} size={w} selected />
              <Card face={f("D", 5)} size={w} dimmed />
            </div>
          ))}
        </Panel>

        <Panel title={t("gallery.backs")}>
          <div className="flex flex-wrap gap-4">
            {LOOKS.map((look) => (
              <ArtProvider key={look} pack={ART_PACKS[look]}>
                <figure className="m-0 flex flex-col items-center gap-1">
                  <div className="flex gap-1">
                    <Card face={null} size={64} />
                    <Card face={JOKER} size={64} />
                    <Card face={f("H", 13)} size={64} />
                  </div>
                  <figcaption className="font-ui text-sm text-cream-300">
                    {t(`settings.look.${look}` as StringKey)}
                  </figcaption>
                </figure>
              </ArtProvider>
            ))}
          </div>
        </Panel>

        <Panel title={t("gallery.hand")}>
          <Hand
            cards={hand}
            selected={selected}
            dimmed={new Set(["h4"])}
            onToggle={toggle}
            onReorder={(ids) => setHand(ids.map((id) => hand.find((c) => c.id === id) as HandCard))}
          />
          <div className="mt-4">
            <Hand cards={hand.slice(0, 6)} cardWidth={52} fan={false} />
          </div>
        </Panel>

        <Panel title={t("gallery.table")}>
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap justify-between gap-2">
              <OpponentSeat name="Bo" cards={9} score={35} turn dealer />
              <OpponentSeat name="Cyrillia" cards={6} score={20} melded />
              <OpponentSeat name="Di" cards={11} score={55} connected={false} />
            </div>
            <div className="flex justify-center">
              <ContractBadge round={3} rounds={6} contract={HOLLYWOOD_CONTRACTS[2] as Contract} />
            </div>
            <div className="flex justify-center gap-6">
              <Pile kind="stock" count={41} onTake={() => playSound("draw")} highlight />
              <Pile kind="discard" count={7} top={f("S", 8)} onTake={() => playSound("draw")} />
              <Pile kind="discard" count={0} />
            </div>
            <div className="flex flex-wrap gap-3">
              <Meld
                kind="run"
                cards={[
                  { id: "m1", face: f("D", 5) },
                  { id: "m2", face: f("D", 6) },
                  { id: "m3", face: JOKER, standsFor: { rank: 7, suit: "D" } },
                  { id: "m4", face: f("D", 8) },
                ]}
              />
              <Meld
                kind="set"
                cards={[
                  { id: "s1", face: f("S", 9) },
                  { id: "s2", face: f("H", 9) },
                  {
                    id: "s3",
                    face: { joker: 2, color: "black" },
                    standsFor: { rank: 9, suit: null },
                  },
                ]}
                onDrop={() => playSound("snap")}
                highlight
              />
              <Meld
                kind="run"
                cards={[f("C", 1), f("C", 2), f("C", 3)].map((face, i) => ({ id: `c${i}`, face }))}
                dimmed
              />
            </div>
          </div>
        </Panel>

        <Panel title={t("gallery.contracts")}>
          <div className="flex flex-col items-start gap-2">
            {HOLLYWOOD_CONTRACTS.map((c, i) => (
              <ContractBadge
                key={JSON.stringify(c)}
                round={i + 1}
                rounds={HOLLYWOOD_CONTRACTS.length}
                contract={c}
              />
            ))}
          </div>
        </Panel>

        <Panel title={t("gallery.score")}>
          <ScoreSheet
            players={[
              { id: "a", name: "Ada" },
              { id: "b", name: "Bo" },
              { id: "c", name: "Cyrillia" },
              { id: "d", name: "Di" },
            ]}
            rounds={6}
            points={[
              { a: 0, b: 35, c: 20, d: 55 },
              { a: 42, b: 0, c: 15, d: 30 },
              { a: 10, b: 25, c: 0, d: 60 },
            ]}
          />
        </Panel>

        <Panel title={t("gallery.sounds")}>
          <div className="flex flex-wrap gap-2">
            {SOUND_NAMES.map((s) => (
              <Button key={s} variant="secondary" onClick={() => playSound(s)}>
                {t(`sound.${s}` as StringKey)}
              </Button>
            ))}
          </div>
        </Panel>
      </div>
    </Shell>
  );
}
