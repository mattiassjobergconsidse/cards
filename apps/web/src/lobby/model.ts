/**
 * Pure helpers behind the lobby UI (ported from brew, made game-generic):
 * house-rule values and labels from the game's metadata, answer-time choices,
 * the start check and the invite links. Kept apart from the components so
 * they can be unit-tested.
 */
import type { HouseRuleMeta, Json } from "@cards/engine";
import { joinUrl, type LobbyView, type RoomRef } from "@cards/protocol";
import { houseRulesOf } from "../games";
import { hasKey, type Translate } from "../i18n";
import type { NetMode } from "../session/config";

export type HouseRules = Readonly<Record<string, Json>>;

/** The value in effect: the host's choice or the game's standard one. */
export function ruleValue(rules: HouseRules, meta: HouseRuleMeta): Json {
  return Object.hasOwn(rules, meta.key) ? (rules[meta.key] as Json) : meta.default;
}

export function isStandard(meta: HouseRuleMeta, value: Json): boolean {
  return value === meta.default;
}

/** The rules of `game` that differ from standard (among `among`, default all). */
export function changedRules(
  game: string,
  rules: HouseRules,
  among: readonly HouseRuleMeta[] = houseRulesOf(game),
): string[] {
  return among.filter((m) => !isStandard(m, ruleValue(rules, m))).map((m) => m.key);
}

/** Set one rule; a rule set back to standard is dropped, so "all standard" is `{}`. */
export function withRule(rules: HouseRules, meta: HouseRuleMeta, value: Json): HouseRules {
  const next: Record<string, Json> = { ...rules };
  if (isStandard(meta, value)) delete next[meta.key];
  else next[meta.key] = value;
  return next;
}

/** Reset `among` to standard and keep the others (the featured ones live elsewhere). */
export function withoutRules(rules: HouseRules, among: readonly HouseRuleMeta[]): HouseRules {
  const drop = new Set(among.map((m) => m.key));
  return Object.fromEntries(Object.entries(rules).filter(([k]) => !drop.has(k)));
}

/** Dictionary key of a rule's text: `hr.<game>.<rule>.<part>`. */
export function ruleKey(game: string, rule: string, part: string): string {
  return `hr.${game}.${rule}.${part}`;
}

export function ruleTitle(t: Translate, game: string, meta: HouseRuleMeta): string {
  const key = ruleKey(game, meta.key, "title");
  return hasKey(key) ? t(key) : meta.key;
}

export function ruleHelp(t: Translate, game: string, meta: HouseRuleMeta): string {
  const key = ruleKey(game, meta.key, "help");
  return hasKey(key) ? t(key) : "";
}

/** A readable label for a rule's value: On/Off, or the game's own label for it. */
export function valueLabel(t: Translate, game: string, meta: HouseRuleMeta, value: Json): string {
  if (typeof value === "boolean") return t(value ? "rules.on" : "rules.off");
  const key = ruleKey(game, meta.key, String(value));
  return hasKey(key) ? t(key) : String(value);
}

/** Choices travel through <select> as JSON, so booleans and numbers survive. */
export const encodeChoice = (v: Json): string => JSON.stringify(v);
export const decodeChoice = (s: string): Json => JSON.parse(s) as Json;

/** Seconds to answer a buy question (and other reactions); null waits for everyone. */
export const CLAIM_CHOICES: readonly (number | null)[] = [5, 8, 12, 20, 30, null];

export function claimLabel(t: Translate, seconds: number | null): string {
  return seconds === null ? t("lobby.claimWait") : t("lobby.claimSeconds", { count: seconds });
}

/** Can the host start? As many players as the game takes, all ready. */
export function canStart(lobby: LobbyView): boolean {
  const n = lobby.players.length;
  return n >= lobby.minPlayers && n <= lobby.maxPlayers && lobby.players.every((p) => p.ready);
}

/** The join link for the QR code; `net=tabs` rooms pass the mode on to joiners. */
export function inviteLink(room: RoomRef, net: NetMode, pageUrl: string): string {
  const link = joinUrl(pageUrl, room);
  return net === "tabs" ? `${link}&net=tabs` : link;
}

/** The TV / table screen's link: the same room, opened at `#/table`. */
export function tvLink(room: RoomRef, net: NetMode, pageUrl: string): string {
  return inviteLink(room, net, pageUrl).replace("#/join?", "#/table?");
}
