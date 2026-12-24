/**
 * Phase 9: Hollywood is playable through the UI. Four tabs (BroadcastChannel,
 * `net=tabs`) play a whole round using only what is on screen: draw, answer
 * buy questions, lay down the contract with the meld builder's suggestion,
 * discard. Layout checks on a small phone and a tablet.
 */
import { expect, type Page, test } from "@playwright/test";
import { fullRoom } from "./helpers";

async function start(
  context: Parameters<typeof fullRoom>[0],
  setUp?: (host: Page) => Promise<void>,
): Promise<Page[]> {
  const pages = await fullRoom(context, 4);
  if (setUp && pages[0]) await setUp(pages[0]);
  await pages[0]?.getByRole("button", { name: "Starta spelet" }).click();
  for (const p of pages) await expect(p.getByTestId("game-table")).toBeVisible();
  return pages;
}

const visible = (p: Page, name: string) => p.getByRole("button", { name, exact: true }).isVisible();

/**
 * One move by a tab, if it has one, chosen only from the buttons on its
 * screen. The table changes under the test (a buy question can close by
 * itself), so a click that can't happen soon is given up, as a person would.
 */
async function uiMove(p: Page): Promise<Move> {
  try {
    return await tryMove(p);
  } catch {
    return null;
  }
}

type Move = "pass" | "draw" | "take" | "meld" | "layOff" | "discard" | "endTurn" | null;

const QUICK = { timeout: 3000 };

async function tryMove(p: Page): Promise<Move> {
  const buy = p.getByTestId("buy-bar");
  if (await buy.getByRole("button", { name: "Passa" }).isVisible()) {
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
      if (await card.isDisabled()) continue;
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
      if (await card.isDisabled()) continue;
      // Keyboard selection: a tilted card's corner can lie over its neighbour.
      await card.press("Enter", QUICK);
      if (await discard.isEnabled()) {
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

test("@long four players play a whole Hollywood round through the UI", async ({ context }) => {
  test.setTimeout(480_000);
  // The round ends when the stock first runs out (a house rule, set in the lobby),
  // so it doesn't depend on someone going out.
  const pages = await start(context, async (host) => {
    await host.getByText("Husregler").click();
    await host
      .getByRole("combobox", { name: "När draghögen tar slut" })
      .selectOption({ label: "Omgången tar slut" });
  });
  const errors: string[] = [];
  for (const p of pages) p.on("pageerror", (e) => errors.push(String(e)));
  const made = new Map<Move, number>();
  const [first, second] = pages as [Page, Page];
  for (let i = 0; i < 2000; i++) {
    if (await first.getByTestId("contract").getByText("Omgång 2 av 6").isVisible()) break;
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
  await expect(first.getByTestId("contract")).toContainText("Omgång 2 av 6");
  // Round 1 was scored: the score sheet has a row of points.
  await second.getByRole("button", { name: "Poäng" }).click();
  await expect(second.getByTestId("score-sheet")).toBeVisible();
  // The round used the main moves.
  for (const m of ["draw", "pass", "discard"] as const)
    expect(made.get(m) ?? 0, m).toBeGreaterThan(0);
  expect(errors).toEqual([]);
  console.log("moves", Object.fromEntries(made));
});

for (const size of [
  { name: "small phone", width: 360, height: 640 },
  { name: "tablet", width: 820, height: 1180 },
])
  test(`the table fits a ${size.name}`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: size.width, height: size.height },
    });
    const pages = await start(context);
    for (const p of pages) {
      await expect(p.getByTestId("status")).toBeVisible();
      await expect(p.getByTestId("hand")).toBeVisible();
      await expect(p.getByTestId("pile-stock")).toBeVisible();
      const overflow = (await p.evaluate("document.scrollingElement.scrollWidth")) as number;
      expect(overflow).toBeLessThanOrEqual(size.width);
    }
    // The player in turn sees the draw buttons; a draw opens the buy bar for the others.
    let drawer: Page | undefined;
    for (const p of pages) if (await visible(p, "Dra från högen")) drawer = p;
    if (!drawer) throw new Error("nobody may draw");
    await drawer.getByRole("button", { name: "Dra från högen" }).click();
    const others = pages.filter((p) => p !== drawer);
    let asked = 0;
    for (const p of others)
      if (await p.getByTestId("buy-bar").getByRole("button", { name: "Köp" }).isVisible()) asked++;
    expect(asked).toBeGreaterThan(0);
    await expect(drawer.getByTestId("status")).toHaveText("Väntar på köpfrågan …");
    await context.close();
  });

test("hand sorting and the score sheet", async ({ context }) => {
  const [host] = await start(context);
  if (!host) throw new Error("no host");
  const names = () =>
    host
      .getByTestId("hand")
      .getByRole("button")
      .evaluateAll((els) =>
        els
          .map((e) => [e.getAttribute("aria-label") ?? "", e.getBoundingClientRect().left] as const)
          .sort((a, b) => a[1] - b[1])
          .map((x) => x[0]),
      );
  await host.getByRole("button", { name: "Valör" }).click();
  await expect.poll(async () => (await names()).length).toBe(10);
  const byRank = await names();
  await host.getByRole("button", { name: "Färg" }).click();
  await expect.poll(names).not.toEqual(byRank);
  await host.getByRole("button", { name: "Poäng" }).click();
  await expect(host.getByTestId("score-sheet")).toBeVisible();
});

test("a buy through the UI: the buyer gets the discard and a penalty card", async ({ context }) => {
  const pages = await start(context);
  let drawer: Page | undefined;
  for (const p of pages) if (await visible(p, "Dra från högen")) drawer = p;
  if (!drawer) throw new Error("nobody may draw");
  await drawer.getByRole("button", { name: "Dra från högen" }).click();
  const invited: Page[] = [];
  for (const p of pages)
    if (
      p !== drawer &&
      (await p.getByTestId("buy-bar").getByRole("button", { name: "Köp" }).isVisible())
    )
      invited.push(p);
  const [buyer, ...rest] = invited;
  if (!buyer) throw new Error("nobody was asked");
  await buyer.getByTestId("buy-bar").getByRole("button", { name: "Köp" }).click();
  await expect(buyer.getByTestId("buy-bar")).toContainText("Du har svarat: Köp");
  for (const p of rest)
    await p.getByTestId("buy-bar").getByRole("button", { name: "Passa" }).click();
  await expect(buyer.getByTestId("feed")).toContainText("Du köpte");
  await expect(buyer.getByTestId("hand").getByRole("button")).toHaveCount(12);
  await expect(drawer.getByTestId("feed")).toContainText("köpte");
  await expect(drawer.getByTestId("status")).toHaveText("Lägg ut, lägg till eller kasta ett kort");
});
