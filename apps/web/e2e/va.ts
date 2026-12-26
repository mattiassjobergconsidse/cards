/**
 * The Vändåtta UI bot for the browser tests (PLAN.md Phase 14b): it plays a
 * tab using only what is on screen, like `sg.ts` and `play.ts`.
 */
import { expect, type Page } from "@playwright/test";
import { fullRoom } from "./helpers";

const QUICK = { timeout: 3000 };

export async function start(context: Parameters<typeof fullRoom>[0], players = 3): Promise<Page[]> {
  const pages = await fullRoom(context, players, "Vändåtta");
  await pages[0]?.getByRole("button", { name: "Starta spelet" }).click();
  for (const p of pages) await expect(p.getByTestId("game-table")).toBeVisible();
  return pages;
}

export type Move = "play" | "draw" | "pass" | "summary" | null;

/** One move by a tab, from the buttons on its screen only. */
export async function vaMove(p: Page): Promise<Move> {
  try {
    const next = p.getByRole("button", { name: "Till nästa giv" });
    if (await next.isVisible()) {
      await next.click(QUICK);
      return "summary";
    }
    const actions = p.getByTestId("actions");
    if (!(await actions.isVisible())) return null;
    const play = actions.getByRole("button", { name: "Lägg", exact: true });
    const suits = actions.getByRole("group", { name: "Vilken färg?" });
    if ((await play.count()) > 0 || (await suits.count()) > 0) {
      const free = 'button[aria-pressed="false"]:not([aria-disabled="true"])';
      const cards = p.getByTestId("hand").locator(free);
      const n = await cards.count();
      if (n > 0) {
        // Two cards in hand: say lappen first (a person who remembers).
        if ((await p.getByTestId("hand").getByRole("button").count()) === 2) {
          const lappen = actions.getByRole("button", { name: "Lappen!" });
          if ((await lappen.getAttribute("aria-pressed")) === "false") await lappen.click(QUICK);
        }
        // A random card, like a person who doesn't always lead the same one.
        const from = Math.floor(Math.random() * n);
        for (let k = 0; k < n; k++) {
          const card = cards.nth((from + k) % n);
          await card.press("Enter", QUICK);
          if (await tryPlay(p)) return "play";
          // An ace needs a follow-up: try one more card with it.
          const others = p.getByTestId("hand").locator(free);
          const m = await others.count();
          for (let j = 0; j < m; j++) {
            const second = others.nth(j);
            await second.press("Enter", QUICK);
            if (await tryPlay(p)) return "play";
            await second.press("Enter", QUICK);
          }
          await p
            .getByTestId("hand")
            .locator('button[aria-pressed="true"]')
            .first()
            .press("Enter", QUICK);
        }
      }
    }
    const draw = actions.getByRole("button", { name: /^Dra / });
    if (await draw.isVisible()) {
      await draw.click(QUICK);
      return "draw";
    }
    const pass = actions.getByRole("button", { name: "Passa", exact: true });
    if (await pass.isVisible()) {
      await pass.click(QUICK);
      return "pass";
    }
  } catch {
    // The table changed under the click; try again next time.
  }
  return null;
}

/** Play what is chosen if the screen allows it (an 8: the first suit offered). */
async function tryPlay(p: Page): Promise<boolean> {
  const actions = p.getByTestId("actions");
  const suits = actions.getByRole("group", { name: "Vilken färg?" });
  if ((await suits.count()) > 0) {
    const suit = suits.getByRole("button").and(p.locator(":not([disabled])")).first();
    await suit.click(QUICK);
    return true;
  }
  const play = actions.getByRole("button", { name: "Lägg", exact: true });
  if ((await play.count()) > 0 && (await play.isEnabled(QUICK))) {
    await play.click(QUICK);
    return true;
  }
  return false;
}

export async function playUntil(
  pages: readonly Page[],
  done: (made: ReadonlyMap<Move, number>) => Promise<boolean>,
  max = 4000,
) {
  const made = new Map<Move, number>();
  for (let i = 0; i < max && !(await done(made)); i++)
    for (const p of pages) {
      const m = await vaMove(p);
      if (m) made.set(m, (made.get(m) ?? 0) + 1);
    }
  return made;
}
