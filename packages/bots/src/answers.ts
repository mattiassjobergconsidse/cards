/**
 * Building actions from descriptors. Every bot builds what it sends here, so
 * bots only send actions of the shapes the engine expects.
 */
import type {
  Action,
  ActionDescriptor,
  CardId,
  Json,
  PlayerId,
  PlayerView,
  Prompt,
  Rng,
} from "@cards/engine";
import { pick } from "./types";

export type StepDescriptor = ActionDescriptor & { type: "step" };

/** The step descriptor with this name, if listed. */
export function findStep(
  actions: readonly ActionDescriptor[],
  name: string,
): StepDescriptor | undefined {
  return actions.find((d): d is StepDescriptor => d.type === "step" && d.name === name);
}

export function stepAction(player: PlayerId, name: string, payload?: Json): Action {
  return payload === undefined
    ? { type: "step", player, name }
    : { type: "step", player, name, payload };
}

/**
 * Can a bot act on this descriptor without inventing a payload? Listed
 * payloads, or a free-form action with a hint (the hint is a valid payload).
 * `arrange` and host actions don't count as moves.
 */
export function isMove(d: ActionDescriptor): boolean {
  if (d.type === "step" || d.type === "commit")
    return d.payloads ? d.payloads.length > 0 : d.hint !== undefined;
  return d.type === "answerPrompt" || d.type === "react";
}

/** A valid random answer to a prompt. */
export function randomAnswer(rng: Rng, prompt: Prompt): Json {
  switch (prompt.kind) {
    case "chooseOne":
      return rng.int(prompt.options.length);
    case "chooseNumber":
      return prompt.min + rng.int(prompt.max - prompt.min + 1);
    case "confirm":
      return rng.int(2) === 1;
    case "chooseCards": {
      const n = prompt.min + rng.int(prompt.max - prompt.min + 1);
      return rng.shuffle([...prompt.cards]).slice(0, n);
    }
    case "chooseZone":
      return pick(rng, prompt.zones) ?? null;
  }
}

/** A random action for a descriptor (a listed payload, the hint, a random answer). */
export function randomAction(
  rng: Rng,
  player: PlayerId,
  d: ActionDescriptor,
  view: PlayerView,
): Action | null {
  switch (d.type) {
    case "step":
      return stepAction(
        player,
        d.name,
        d.payloads ? (pick(rng, d.payloads) ?? null) : (d.hint ?? null),
      );
    case "commit":
      return {
        type: "commit",
        player,
        payload: d.payloads ? (pick(rng, d.payloads) ?? null) : (d.hint ?? null),
      };
    case "answerPrompt":
      return {
        type: "answerPrompt",
        player,
        prompt: d.prompt.id,
        answer: randomAnswer(rng, d.prompt),
      };
    case "react":
      return { type: "react", player, reaction: d.reaction, answer: pick(rng, d.options) ?? null };
    case "arrange": {
      const zone = pick(rng, d.zones);
      if (zone === undefined) return null;
      const ids = (view.zones[zone]?.cards ?? []).flatMap((c) => (c ? [c.id] : [])) as CardId[];
      return { type: "arrange", player, zone, order: rng.shuffle(ids) };
    }
    case "closeReaction":
      return null;
  }
}
