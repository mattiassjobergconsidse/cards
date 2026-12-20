/**
 * Prompt answer validation (PLAN.md §5.1.7), ported from brew with card
 * prompt kinds. The engine checks every answer before routing it to the step
 * that raised the prompt, so handlers can trust it.
 */
import { type Prompt, type PromptAnswer, RuleViolation } from "./types";

function invalid(message: string): never {
  throw new RuleViolation("INVALID_ANSWER", message);
}

const isIndex = (answer: PromptAnswer, length: number) =>
  Number.isInteger(answer) && (answer as number) >= 0 && (answer as number) < length;

/** Throws a RuleViolation unless `answer` is valid for `prompt`. */
export function validateAnswer(prompt: Prompt, answer: PromptAnswer): void {
  switch (prompt.kind) {
    case "chooseOne":
      if (!isIndex(answer, prompt.options.length))
        invalid(`expected an option index 0–${prompt.options.length - 1}`);
      return;
    case "chooseNumber":
      if (
        !Number.isInteger(answer) ||
        (answer as number) < prompt.min ||
        (answer as number) > prompt.max
      )
        invalid(`expected an integer ${prompt.min}–${prompt.max}`);
      return;
    case "confirm":
      if (typeof answer !== "boolean") invalid("expected true or false");
      return;
    case "chooseZone":
      if (typeof answer !== "string" || !prompt.zones.includes(answer))
        invalid("expected one of the offered zones");
      return;
    case "chooseCards": {
      if (!Array.isArray(answer) || !answer.every((c) => typeof c === "string"))
        invalid("expected a list of card IDs");
      const picked = answer as readonly string[];
      if (new Set(picked).size !== picked.length) invalid("a card was picked twice");
      if (picked.length < prompt.min || picked.length > prompt.max)
        invalid(`pick ${prompt.min}–${prompt.max} cards`);
      if (!picked.every((c) => prompt.cards.includes(c))) invalid("pick only offered cards");
      return;
    }
  }
}
