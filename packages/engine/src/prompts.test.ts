import { describe, expect, it } from "vitest";
import { validateAnswer } from "./prompts";
import type { Prompt, PromptSpec } from "./types";

const prompt = (spec: PromptSpec): Prompt =>
  ({ ...spec, id: "q1", step: "s", topic: "t", data: null }) as Prompt;

const ok = (p: Prompt, a: unknown) => expect(() => validateAnswer(p, a as never)).not.toThrow();
const bad = (p: Prompt, a: unknown) => expect(() => validateAnswer(p, a as never)).toThrow(/./);

describe("validateAnswer", () => {
  it("chooseOne takes an option index", () => {
    const p = prompt({ kind: "chooseOne", options: ["a", "b"] });
    ok(p, 0);
    ok(p, 1);
    for (const a of [2, -1, 0.5, "a", null]) bad(p, a);
  });

  it("chooseNumber takes an integer in range", () => {
    const p = prompt({ kind: "chooseNumber", min: 1, max: 3 });
    ok(p, 1);
    ok(p, 3);
    for (const a of [0, 4, 1.5, "2"]) bad(p, a);
  });

  it("confirm takes a boolean", () => {
    const p = prompt({ kind: "confirm" });
    ok(p, true);
    ok(p, false);
    bad(p, 1);
  });

  it("chooseZone takes an offered zone", () => {
    const p = prompt({ kind: "chooseZone", zones: ["a", "b"] });
    ok(p, "b");
    bad(p, "c");
    bad(p, 0);
  });

  it("chooseCards takes distinct offered cards within the bounds", () => {
    const p = prompt({ kind: "chooseCards", cards: ["c1", "c2", "c3"], min: 1, max: 2 });
    ok(p, ["c1"]);
    ok(p, ["c3", "c1"]);
    for (const a of [[], ["c1", "c2", "c3"], ["c1", "c1"], ["c9"], "c1", [1]]) bad(p, a);
  });
});
