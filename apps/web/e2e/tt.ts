/**
 * The 31 UI bot for the browser tests (PLAN.md Phase 14e): it plays a tab
 * using only what is on screen, like `va.ts` and `hj.ts`.
 */
import { expect, type Page } from "@playwright/test";
import { fullRoom } from "./helpers";

const QUICK = { timeout: 3000 };

export async function start(context: Parameters<typeof fullRoom>[0], players = 3): Promise<Page[]> {
  const pages = await fullRoom(context, players, "31");
  await pages[0]?.getByRole("button", { name: "Starta spelet" }).click();
  for (const p of pages) await expect(p.getByTestId("game-table")).toBeVisible();
  return pages;
}

export type Move = "draw" | "discard" | "knock" | "summary" | null;

/** One move by a tab, from the buttons on its screen only. `knock`: knock when offered. */
export async function ttMove(p: Page, knock = false): Promise<Move> {
  try {
    const next = p.getByRole("button", { name: "Till nästa giv" });
    if (await next.isVisible()) {
      await next.click(QUICK);
      return "summary";
    }
    const actions = p.getByTestId("actions");
    if (!(await actions.isVisible())) return null;
    const knockButton = actions.getByRole("button", { name: "Knacka", exact: true });
    if (knock && (await knockButton.isVisible())) {
      await knockButton.click(QUICK);
      return "knock";
    }
    const discard = actions.getByRole("button", { name: "Kasta", exact: true });
    if (await discard.isVisible()) {
      const free = 'button[aria-pressed="false"]:not([aria-disabled="true"])';
      const cards = p.getByTestId("hand").locator(free);
      const n = await cards.count();
      if (n === 0) return null;
      await cards.nth(Math.floor(Math.random() * n)).press("Enter", QUICK);
      await discard.click(QUICK);
      return "discard";
    }
    const from = Math.random() < 0.5 ? "Dra från talongen" : "Ta från högen";
    const draw = actions.getByRole("button", { name: from });
    const other = actions.getByRole("button", { name: /^(Dra från talongen|Ta från högen)$/ });
    await ((await draw.isVisible()) ? draw : other.first()).click(QUICK);
    return "draw";
  } catch {
    // The table changed under the click; try again next time.
  }
  return null;
}

/** Every tab moves in turn until `done`; checked after each move. */
export async function playUntil(
  pages: readonly Page[],
  done: (made: ReadonlyMap<Move, number>) => Promise<boolean>,
  max = 4000,
  knockAfter = 12,
) {
  const made = new Map<Move, number>();
  for (let i = 0; i < max; i++)
    for (const p of pages) {
      if (await done(made)) return made;
      const m = await ttMove(p, (made.get("discard") ?? 0) >= knockAfter);
      if (m) made.set(m, (made.get(m) ?? 0) + 1);
    }
  return made;
}
