/**
 * The Hjärter UI bot for the browser tests (PLAN.md Phase 14c): it plays a
 * tab using only what is on screen, like `va.ts` and `sg.ts`.
 */
import { expect, type Page } from "@playwright/test";
import { fullRoom } from "./helpers";

const QUICK = { timeout: 3000 };

export async function start(context: Parameters<typeof fullRoom>[0], players = 4): Promise<Page[]> {
  const pages = await fullRoom(context, players, "Hjärter");
  await pages[0]?.getByRole("button", { name: "Starta spelet" }).click();
  for (const p of pages) await expect(p.getByTestId("game-table")).toBeVisible();
  return pages;
}

export type Move = "pass" | "play" | "summary" | null;

const FREE = 'button[aria-pressed="false"]:not([aria-disabled="true"])';

/** One move by a tab, from the buttons on its screen only. */
export async function hjMove(p: Page): Promise<Move> {
  try {
    const next = p.getByRole("button", { name: "Till nästa giv" });
    if (await next.isVisible()) {
      await next.click(QUICK);
      return "summary";
    }
    const actions = p.getByTestId("actions");
    if (!(await actions.isVisible())) return null;
    const pass = actions.getByRole("button", { name: /^Ge bort/ });
    if (await pass.isVisible()) {
      // Three random cards, then pass.
      for (let k = 0; k < 3; k++) {
        const cards = p.getByTestId("hand").locator(FREE);
        await cards.nth(Math.floor(Math.random() * (await cards.count()))).press("Enter", QUICK);
      }
      if (await pass.isEnabled(QUICK)) {
        await pass.click(QUICK);
        return "pass";
      }
      return null;
    }
    const play = actions.getByRole("button", { name: "Lägg", exact: true });
    if (!(await play.isVisible())) return null;
    const cards = p.getByTestId("hand").locator(FREE);
    const n = await cards.count();
    const from = Math.floor(Math.random() * Math.max(n, 1));
    for (let k = 0; k < n; k++) {
      const card = cards.nth((from + k) % n);
      await card.press("Enter", QUICK);
      if (await play.isEnabled(QUICK)) {
        await play.click(QUICK);
        return "play";
      }
      // Two cards in the first trick: try a second one with it.
      const others = p.getByTestId("hand").locator(FREE);
      const m = await others.count();
      for (let j = 0; j < m; j++) {
        await others.nth(j).press("Enter", QUICK);
        if (await play.isEnabled(QUICK)) {
          await play.click(QUICK);
          return "play";
        }
        await p
          .getByTestId("hand")
          .locator('button[aria-pressed="true"]')
          .last()
          .press("Enter", QUICK);
      }
      await p
        .getByTestId("hand")
        .locator('button[aria-pressed="true"]')
        .first()
        .press("Enter", QUICK);
    }
  } catch {
    // The table changed under the click; try again next time.
  }
  return null;
}

export async function playUntil(
  pages: readonly Page[],
  done: (made: ReadonlyMap<Move, number>) => Promise<boolean>,
  max = 4000,
) {
  const made = new Map<Move, number>();
  // Checked after every move, so a test can stop at an exact point (one trick).
  for (let i = 0; i < max; i++)
    for (const p of pages) {
      if (await done(made)) return made;
      const m = await hjMove(p);
      if (m) made.set(m, (made.get(m) ?? 0) + 1);
    }
  return made;
}
