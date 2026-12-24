/**
 * The game settings: which game, the first dealer, the time to answer a buy
 * and the game's featured house rules (Hollywood: jokers). Editable by the
 * host, read-only for the others. Ported from brew's settings panel.
 */
import type { HouseRuleMeta, Json } from "@cards/engine";
import type { LobbyPlayer, LobbySettings } from "@cards/protocol";
import { type ReactNode, useId } from "react";
import { labelClass, noteClass, Panel, selectClass } from "../components/ui";
import { featuredRules, GAMES } from "../games";
import { type StringKey, useT } from "../i18n";
import {
  CLAIM_CHOICES,
  claimLabel,
  decodeChoice,
  encodeChoice,
  isStandard,
  ruleHelp,
  ruleTitle,
  ruleValue,
  valueLabel,
  withRule,
} from "./model";

export function SettingsPanel({
  settings,
  players,
  editable,
  onChange,
}: {
  settings: LobbySettings;
  players: readonly LobbyPlayer[];
  editable: boolean;
  onChange?: (patch: Partial<LobbySettings>) => void;
}): ReactNode {
  const { t } = useT();
  const ids = { game: useId(), dealer: useId(), claim: useId() };
  const game = settings.game;
  const dealerName =
    settings.dealer === "random"
      ? t("lobby.dealerRandom")
      : (players.find((p) => p.id === settings.dealer)?.name ?? t("lobby.dealerRandom"));

  const row = (id: string, label: string, control: ReactNode, value: string, help?: string) => (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className={labelClass}>
          {label}
        </label>
        {editable ? control : <span className="font-ui text-base text-cream-100">{value}</span>}
      </div>
      {help ? <p className={noteClass}>{help}</p> : null}
    </div>
  );

  return (
    <Panel title={t("lobby.settings")}>
      <div className="flex flex-col gap-4">
        {row(
          ids.game,
          t("lobby.game"),
          <select
            id={ids.game}
            className={selectClass}
            value={game}
            onChange={(e) => onChange?.({ game: e.target.value })}
          >
            {GAMES.map((g) => (
              <option key={g} value={g}>
                {t(`game.${g}.name` as StringKey)}
              </option>
            ))}
          </select>,
          t(`game.${game}.name` as StringKey),
        )}
        {row(
          ids.dealer,
          t("lobby.dealer"),
          <select
            id={ids.dealer}
            className={selectClass}
            value={settings.dealer}
            onChange={(e) => onChange?.({ dealer: e.target.value })}
          >
            <option value="random">{t("lobby.dealerRandom")}</option>
            {players.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>,
          dealerName,
        )}
        {row(
          ids.claim,
          t("lobby.claim"),
          <select
            id={ids.claim}
            className={selectClass}
            value={encodeChoice(settings.claimSeconds)}
            onChange={(e) =>
              onChange?.({ claimSeconds: decodeChoice(e.target.value) as number | null })
            }
          >
            {/* A value from elsewhere (an older device) still shows. */}
            {(CLAIM_CHOICES.includes(settings.claimSeconds)
              ? CLAIM_CHOICES
              : [...CLAIM_CHOICES, settings.claimSeconds]
            ).map((s) => (
              <option key={encodeChoice(s)} value={encodeChoice(s)}>
                {claimLabel(t, s)}
              </option>
            ))}
          </select>,
          claimLabel(t, settings.claimSeconds),
          t("lobby.claimHelp"),
        )}
        {featuredRules(game).map((meta) => (
          <FeaturedRule
            key={meta.key}
            game={game}
            meta={meta}
            rules={settings.houseRules}
            editable={editable}
            onChange={(houseRules) => onChange?.({ houseRules })}
          />
        ))}
      </div>
    </Panel>
  );
}

function FeaturedRule({
  game,
  meta,
  rules,
  editable,
  onChange,
}: {
  game: string;
  meta: HouseRuleMeta;
  rules: Readonly<Record<string, Json>>;
  editable: boolean;
  onChange: (rules: Readonly<Record<string, Json>>) => void;
}): ReactNode {
  const { t } = useT();
  const id = useId();
  const value = ruleValue(rules, meta);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className={labelClass}>
          {ruleTitle(t, game, meta)}
        </label>
        {editable ? (
          <select
            id={id}
            className={selectClass}
            value={encodeChoice(value)}
            onChange={(e) => onChange(withRule(rules, meta, decodeChoice(e.target.value)))}
          >
            {meta.values.map((v) => (
              <option key={encodeChoice(v)} value={encodeChoice(v)}>
                {valueLabel(t, game, meta, v)}
                {isStandard(meta, v) ? ` (${t("rules.standard")})` : ""}
              </option>
            ))}
          </select>
        ) : (
          <span className="font-ui text-base text-cream-100">
            {valueLabel(t, game, meta, value)}
          </span>
        )}
      </div>
      <p className={noteClass}>{ruleHelp(t, game, meta)}</p>
    </div>
  );
}
