import { describe, expect, it } from "vitest";
import { miniCards } from "./__tests__/miniCards";
import { act, newGame, registryWith, setup } from "./__tests__/play";
import { createGame } from "./engine";
import {
  buildRegistry,
  type GameModule,
  gameOf,
  resolveHouseRules,
  type StepDef,
} from "./registry";

const with_ = (patch: Partial<GameModule>): GameModule => ({ ...miniCards, ...patch });

describe("buildRegistry", () => {
  it("sorts the pipeline by order", () => {
    const r = buildRegistry([with_({ steps: [...miniCards.steps].reverse() })]);
    expect(gameOf(r, "mini").pipeline.map((s) => s.id)).toEqual([
      "deal",
      "bid",
      "announce",
      "ready",
      "swap",
      "play",
      "score",
    ]);
  });

  it("rejects invalid modules", () => {
    const step = miniCards.steps[0] as StepDef;
    expect(() => buildRegistry([miniCards, miniCards])).toThrow(/duplicate game/);
    expect(() => buildRegistry([with_({ players: { min: 3, max: 2 } })])).toThrow(/player range/);
    expect(() => buildRegistry([with_({ rounds: 0 })])).toThrow(/rounds/);
    expect(() => buildRegistry([with_({ steps: [] })])).toThrow(/no steps/);
    expect(() => buildRegistry([with_({ steps: [step, step] })])).toThrow(/duplicate step/);
    expect(() => buildRegistry([with_({ steps: [step, { ...step, id: "x" }] })])).toThrow(
      /share order/,
    );
    const rule = { key: "k", values: [1, 2], default: 1 };
    expect(() => buildRegistry([with_({ houseRules: [rule, rule] })])).toThrow(/duplicate house/);
    expect(() => buildRegistry([with_({ houseRules: [{ ...rule, default: 3 }] })])).toThrow(
      /default/,
    );
    expect(() => buildRegistry([with_({ houseRules: [{ ...rule, values: [] }] })])).toThrow(
      /no values/,
    );
    expect(() => gameOf(buildRegistry([miniCards]), "nope")).toThrow(/unknown game/);
  });

  it("extensions insert, replace and wrap steps", () => {
    const seen: string[] = [];
    const reg = registryWith({
      id: "variant",
      game: "mini",
      insert: [{ id: "bonusRound", order: 45, kind: "auto", enter: () => void seen.push("bonus") }],
      replace: [{ id: "bid", order: 20, kind: "auto" }],
      wrap: [
        {
          step: "deal",
          wrap: (inner) => ({
            ...inner,
            enter(ctx) {
              seen.push("before");
              inner.enter?.(ctx);
            },
          }),
        },
      ],
    });
    const game = gameOf(reg, "mini");
    expect(game.extensions).toEqual(["variant"]);
    expect(game.pipeline.map((s) => s.id)).toContain("bonusRound");
    const s = createGame(setup(2), reg, "ext");
    expect(seen).toEqual(["before"]);
    // The replaced bid step is automatic, so the game starts at "announce".
    expect(s.step?.id).toBe("announce");
  });

  it("rejects bad extensions", () => {
    expect(() => registryWith({ id: "x", game: "nope" })).toThrow(/unknown game/);
    expect(() =>
      registryWith({ id: "x", game: "mini", replace: [{ id: "zz", order: 1, kind: "auto" }] }),
    ).toThrow(/replace unknown/);
    expect(() =>
      registryWith({ id: "x", game: "mini", wrap: [{ step: "zz", wrap: (i) => i }] }),
    ).toThrow(/wrap unknown/);
    expect(() =>
      registryWith({
        id: "x",
        game: "mini",
        wrap: [{ step: "deal", wrap: (i) => ({ ...i, order: 99 }) }],
      }),
    ).toThrow(/keep its id and order/);
  });
});

describe("resolveHouseRules", () => {
  const game = gameOf(buildRegistry([miniCards]), "mini");
  it("fills defaults and accepts allowed values only", () => {
    expect(resolveHouseRules(game)).toEqual({ claimPenalty: true, handSize: 3 });
    expect(resolveHouseRules(game, { handSize: 2 })).toEqual({ claimPenalty: true, handSize: 2 });
    expect(() => resolveHouseRules(game, { handSize: 4 })).toThrow(RangeError);
    expect(() => resolveHouseRules(game, { constructor: 1 })).toThrow(/unknown house rule/);
  });

  it("is what steps read", () => {
    const s = act(newGame(2, "h", { claimPenalty: false }), {
      type: "commit",
      player: "p1",
      payload: 0,
    }).state;
    expect(s.options.houseRules["claimPenalty"]).toBe(false);
  });
});
