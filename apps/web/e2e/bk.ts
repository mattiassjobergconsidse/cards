/**
 * The Byggkasino UI bot for the browser tests (PLAN.md Phase 14f): it plays a
 * tab using only what is on screen: a hand card, then table cards, then
 * *Ta*, *Bygg n* or *Lägg ut*.
 */
import { expect, type Page } from "@playwright/test";
import { fullRoom } from "./helpers";

const QUICK = { timeout: 3000 };

export async function start(context: Parameters<typeof fullRoom>[0], players = 2): Promise<Page[]> {
  const pages = await fullRoom(context, players, "Byggkasino");
  await pages[0]?.getByRole("button", { name: "Starta spelet" }).click();
  for (const p of pages) await expect(p.getByTestId("game-table")).toBeVisible();
  return pages;
}

export type Move = "take" | "build" | "lay" | "summary" | null;

/** One move by a tab, from the buttons on its screen only. */
export async function bkMove(p: Page): Promise<Move> {
  try {
    const next = p.getByRole("button", { name: "Till nästa giv" });
    if (await next.isVisible()) {
      await next.click(QUICK);
      return "summary";
    }
    const actions = p.getByTestId("actions");
    if (!(await actions.isVisible())) return null;
    const free = 'button[aria-pressed="false"]:not([aria-disabled="true"])';
    const cards = p.getByTestId("hand").locator(free);
    const n = await cards.count();
    if (n === 0) return null;
    await cards.nth(Math.floor(Math.random() * n)).press("Enter", QUICK);
    const take = actions.getByRole("button", { name: "Ta", exact: true });
    const lay = actions.getByRole("button", { name: "Lägg ut" });
    const build = actions.getByRole("button", { name: /^Bygg \d+$/ });
    if (Math.random() < 0.15 && (await lay.isEnabled())) {
      await lay.click(QUICK);
      return "lay";
    }
    const items = p.getByTestId("table").locator('button:not([aria-disabled="true"])');
    const m = await items.count();
    const tryNow = async (): Promise<Move> => {
      if (await take.isEnabled()) {
        await take.click(QUICK);
        return "take";
      }
      if ((await build.count()) > 0) {
        await build.first().click(QUICK);
        return "build";
      }
      return null;
    };
    // Each usable table item alone, then every pair, then all of them together.
    for (let i = 0; i < m; i++) {
      await items.nth(i).click(QUICK);
      const done = await tryNow();
      if (done) return done;
      await items.nth(i).click(QUICK);
    }
    for (let i = 0; i < m; i++)
      for (let j = i + 1; j < m; j++) {
        await items.nth(i).click(QUICK);
        await items.nth(j).click(QUICK);
        const done = await tryNow();
        if (done) return done;
        await items.nth(i).click(QUICK);
        await items.nth(j).click(QUICK);
      }
    for (let i = 0; i < m; i++) {
      await items.nth(i).click(QUICK);
      const done = await tryNow();
      if (done) return done;
    }
    // Nothing matched: clear the table choice and lay out if allowed.
    for (const b of await p.getByTestId("table").locator('button[aria-pressed="true"]').all())
      await b.click(QUICK);
    if (await lay.isEnabled()) {
      await lay.click(QUICK);
      return "lay";
    }
    // Try another hand card next time.
    await p
      .getByTestId("hand")
      .locator('button[aria-pressed="true"]')
      .first()
      .press("Enter", QUICK);
  } catch {
    // The table changed under the click; try again next time.
  }
  return null;
}

/** Every tab moves in turn until `done`; checked after each move. */
export async function playUntil(
  pages: readonly Page[],
  done: (made: ReadonlyMap<Move, number>) => Promise<boolean>,
  max = 3000,
) {
  const made = new Map<Move, number>();
  for (let i = 0; i < max; i++)
    for (const p of pages) {
      if (await done(made)) return made;
      const m = await bkMove(p);
      if (m) made.set(m, (made.get(m) ?? 0) + 1);
    }
  return made;
}
