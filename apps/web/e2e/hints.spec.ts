/**
 * Hints for beginners (PLAN.md Phase 15): with the setting on, the tab whose
 * turn it is shows what the computer would do; the menu turns it off.
 */
import { expect, type Page, test } from "@playwright/test";
import { scan } from "./axe";
import { start } from "./tt";

test("hints: shown on your turn, turned off in the menu", async ({ context }) => {
  test.setTimeout(120_000);
  await context.addInitScript(() => localStorage.setItem("cards.hints", "1"));
  const pages = await start(context);
  const turns = await Promise.all(pages.map((p) => p.getByTestId("actions").isVisible()));
  const mine = pages[turns.indexOf(true)] as Page;
  await expect(mine.getByTestId("hint")).toHaveText(/^Tips(Dra|Ta|Knacka)/);
  for (const p of pages) if (p !== mine) await expect(p.getByTestId("hint")).toHaveCount(0);
  await scan(mine, "hint");
  await mine.getByRole("button", { name: "Meny" }).click();
  const toggle = mine.getByRole("switch", { name: /Tips för nybörjare/ });
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await toggle.click();
  await mine.keyboard.press("Escape");
  await expect(mine.getByTestId("hint")).toHaveCount(0);
});
