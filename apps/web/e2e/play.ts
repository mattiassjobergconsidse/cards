/**
 * The UI bot for the browser tests (Phase 9–10): it plays a tab using only
 * what is on screen — the buttons a player would press — never the engine.
 */
import { expect, type Page } from "@playwright/test";
import { fullRoom } from "./helpers";

export async function start(
  context: Parameters<typeof fullRoom>[0],
  setUp?: (host: Page) => Promise<void>,
): Promise<Page[]> {
  const pages = await fullRoom(context, 4);
  if (setUp && pages[0]) await setUp(pages[0]);
  await pages[0]?.getByRole("button", { name: "Starta spelet" }).click();
  for (const p of pages) await expect(p.getByTestId("game-table")).toBeVisible();
  return pages;
}

export const visible = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true }).isVisible();

/**
 * One move by a tab, if it has one, chosen only from the buttons on its
 * screen. The table changes under the test (a buy question can close by
 * itself), so a click that can't happen soon is given up, as a person would.
 * Every wait has a short limit: `isEnabled`/`isDisabled` without one wait
 * forever for an element that has just gone (it froze a whole test once).
 */
export async function uiMove(p: Page): Promise<Move> {
  try {
    return await tryMove(p);
  } catch {
    return null;
  }
}

export type Move =
  "buy" | "pass" | "draw" | "take" | "meld" | "layOff" | "discard" | "endTurn" | null;

const QUICK = { timeout: 3000 };

/** Buy questions this test process has answered: every fourth one is a buy. */
let questions = 0;

async function tryMove(p: Page): Promise<Move> {
  const buy = p.getByTestId("buy-bar");
  if (await buy.getByRole("button", { name: "Passa" }).isVisible()) {
    questions++;
    const yes = buy.getByRole("button", { name: "Köp" });
    if (questions % 4 === 0 && (await yes.isVisible()) && (await yes.isEnabled(QUICK))) {
      await yes.click(QUICK);
      return "buy";
    }
    await buy.getByRole("button", { name: "Passa" }).click(QUICK);
    return "pass";
  }
  const actions = p.getByTestId("actions");
  if (!(await actions.isVisible())) return null;
  if (await visible(p, "Dra från högen")) {
    await actions.getByRole("button", { name: "Dra från högen" }).click(QUICK);
    return "draw";
  }
  if (await visible(p, "Ta slänghögens kort")) {
    await actions.getByRole("button", { name: "Ta slänghögens kort" }).click(QUICK);
    return "take";
  }
  if (await visible(p, "Lägg ut kontraktet")) {
    await actions.getByRole("button", { name: "Lägg ut kontraktet" }).click(QUICK);
    const builder = p.getByTestId("meld-builder");
    await builder.getByRole("button", { name: "Föreslå" }).click(QUICK);
    await builder.getByRole("button", { name: "Lägg ut", exact: true }).click(QUICK);
    await expect(builder).toBeHidden();
    return "meld";
  }
  // Lay off: select a card; if a meld lights up as a target, tap it.
  const cards = p.getByTestId("hand").getByRole("button");
  const targets = p.getByTestId("table-melds").getByRole("button", { name: /^Lägg till på/ });
  // Only a player who has laid down may lay off.
  if (await p.getByTestId("table-melds").getByText("Dina kombinationer").isVisible()) {
    const n = await cards.count();
    for (let i = 0; i < n; i++) {
      const card = cards.nth(i);
      if (await card.isDisabled(QUICK)) continue;
      await card.press("Enter", QUICK);
      if ((await targets.count()) > 0) {
        await targets.first().click(QUICK);
        const end = p.getByRole("button", { name: "I höga änden" });
        if (await end.isVisible()) await end.click(QUICK);
        return "layOff";
      }
      await card.press("Enter", QUICK);
    }
  }
  if (await visible(p, "Kasta")) {
    const discard = actions.getByRole("button", { name: "Kasta" });
    const n = await cards.count();
    for (let i = n - 1; i >= 0; i--) {
      const card = cards.nth(i);
      if (await card.isDisabled(QUICK)) continue;
      // Keyboard selection: a tilted card's corner can lie over its neighbour.
      await card.press("Enter", QUICK);
      if (await discard.isEnabled(QUICK)) {
        await discard.click(QUICK);
        return "discard";
      }
      await card.press("Enter", QUICK);
    }
  }
  if (await visible(p, "Avsluta turen")) {
    await actions.getByRole("button", { name: "Avsluta turen" }).click(QUICK);
    return "endTurn";
  }
  return null;
}

/** The house rule that ends a round when the stock first runs out, set in the lobby. */
export async function endRoundOnEmptyStock(host: Page): Promise<void> {
  await host.getByText("Husregler").click();
  await host
    .getByRole("combobox", { name: "När draghögen tar slut" })
    .selectOption({ label: "Omgången tar slut" });
}

/** Let the four tabs play until `done` says stop; returns the moves made, by kind. */
export async function playUntil(
  pages: readonly Page[],
  done: () => Promise<boolean>,
  maxLoops = 4000,
): Promise<Map<Move, number>> {
  const made = new Map<Move, number>();
  const first = pages[0] as Page;
  for (let i = 0; i < maxLoops; i++) {
    if (await done()) break;
    let moved = false;
    for (const p of pages) {
      const m = await uiMove(p);
      if (m) {
        moved = true;
        made.set(m, (made.get(m) ?? 0) + 1);
      }
    }
    if (!moved) await first.waitForTimeout(150);
  }
  return made;
}
