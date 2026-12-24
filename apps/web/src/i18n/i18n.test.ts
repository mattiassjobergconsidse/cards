import { describe, expect, it } from "vitest";
import { GAMES, houseRulesOf, playerRange } from "../games";
import { en } from "./en";
import { format, getLanguage, hasKey, setLanguage, translate } from "./index";
import { sv } from "./sv";

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("dictionaries", () => {
  it("English has exactly the Swedish keys, and no empty strings", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(sv).sort());
    for (const [key, value] of [...Object.entries(sv), ...Object.entries(en)])
      expect(value.trim(), key).not.toBe("");
  });

  it("both languages use the same placeholders in each string", () => {
    for (const key of Object.keys(sv) as (keyof typeof sv)[])
      expect(placeholders(en[key]), key).toEqual(placeholders(sv[key]));
  });

  it("every game has a name and a description, and a player range", () => {
    expect(GAMES.length).toBeGreaterThan(0);
    for (const g of GAMES) {
      expect(hasKey(`game.${g}.name`), g).toBe(true);
      expect(hasKey(`game.${g}.blurb`), g).toBe(true);
      expect(playerRange(g).min, g).toBeGreaterThan(0);
    }
  });

  it("every house rule has a title, a help line and a label for each non-boolean value", () => {
    for (const g of GAMES)
      for (const rule of houseRulesOf(g)) {
        for (const part of ["title", "help"])
          expect(hasKey(`hr.${g}.${rule.key}.${part}`), `${g}.${rule.key}.${part}`).toBe(true);
        for (const v of rule.values)
          if (typeof v !== "boolean")
            expect(hasKey(`hr.${g}.${rule.key}.${String(v)}`), `${g}.${rule.key}=${v}`).toBe(true);
      }
  });

  it("has no rule texts for rules a game doesn't have", () => {
    const known = new Set(GAMES.flatMap((g) => houseRulesOf(g).map((r) => `hr.${g}.${r.key}.`)));
    for (const key of Object.keys(sv).filter((k) => k.startsWith("hr.")))
      expect(
        [...known].some((prefix) => key.startsWith(prefix)),
        key,
      ).toBe(true);
  });
});

describe("translate and format", () => {
  it("fills placeholders and leaves unknown ones", () => {
    expect(format("{a} och {b}", { a: 1 })).toBe("1 och {b}");
    expect(translate("en", "lobby.players", { count: 2, max: 6 })).toBe("Players (2 of 6)");
    expect(translate("sv", "lobby.players", { count: 2, max: 6 })).toBe("Spelare (2 av 6)");
  });

  it("defaults to Swedish and switches language", () => {
    expect(getLanguage()).toBe("sv");
    setLanguage("en");
    expect(getLanguage()).toBe("en");
    setLanguage("sv");
    expect(hasKey("app.name")).toBe(true);
    expect(hasKey("nope")).toBe(false);
  });
});
