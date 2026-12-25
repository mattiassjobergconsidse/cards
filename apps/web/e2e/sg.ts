/**
 * The Skitgubbe UI bot for the browser tests (PLAN.md Phase 14): it plays a
 * tab using only what is on screen, like Hollywood's `play.ts`.
 */
import { expect, type Page } from "@playwright/test";
import { fullRoom } from "./helpers";

const QUICK = { timeout: 3000 };

export async function start(context: Parameters<typeof fullRoom>[0]): Promise<Page[]> {
  const pages = await fullRoom(context, 3, "Skitgubbe");
  await pages[0]?.getByRole("button", { name: "Starta spelet" }).click();
  for (const p of pages) await expect(p.getByTestId("game-table")).toBeVisible();
  return pages;
}

export type Move = "ready" | "play" | "blind" | "chance" | "pickUp" | null;

/** One move by a tab, from the buttons on its screen only. */
export async function sgMove(p: Page): Promise<Move> {
  try {
    // Hidden cards first: taking the pile instead would keep the player in the game for ever.
    const blind = p.getByTestId("my-table").getByRole("button", { name: /^Vänd dolt kort/ });
    if ((await blind.count()) > 0) {
      await blind.first().click(QUICK);
      return "blind";
    }
    const actions = p.getByTestId("actions");
    if (!(await actions.isVisible())) return null;
    const ready = actions.getByRole("button", { name: "Klar", exact: true });
    if (await ready.isVisible()) {
      await ready.click(QUICK);
      return "ready";
    }
    const play = actions.getByRole("button", { name: "Lägg", exact: true });
    if (await play.isVisible()) {
      // Any card that isn't greyed out can be played alone: in the hand, else face up.
      // A random one, like a person who doesn't always lead the same card (a fixed
      // choice can pass the same cards round for ever).
      const free = 'button[aria-pressed="false"]:not([aria-disabled="true"])';
      for (const where of ["hand", "my-table"]) {
        const cards = p.getByTestId(where).locator(free);
        const n = await cards.count();
        if (n === 0) continue;
        await cards.nth(Math.floor(Math.random() * n)).press("Enter", QUICK);
        if (await play.isEnabled(QUICK)) {
          await play.click(QUICK);
          return "play";
        }
      }
    }
    const chance = actions.getByRole("button", { name: "Chansa", exact: true });
    if (await chance.isVisible()) {
      await chance.click(QUICK);
      return "chance";
    }
    const pickUp = actions.getByRole("button", { name: "Ta upp högen", exact: true });
    if (await pickUp.isVisible()) {
      await pickUp.click(QUICK);
      return "pickUp";
    }
  } catch {
    // The table changed under the click; try again next time.
  }
  return null;
}

export async function playUntil(
  pages: readonly Page[],
  done: (made: ReadonlyMap<Move, number>) => Promise<boolean>,
  max = 3000,
) {
  const made = new Map<Move, number>();
  for (let i = 0; i < max && !(await done(made)); i++)
    for (const p of pages) {
      const m = await sgMove(p);
      if (m) made.set(m, (made.get(m) ?? 0) + 1);
    }
  return made;
}
