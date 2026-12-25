/**
 * Phase 9: Hollywood is playable through the UI. Four tabs (BroadcastChannel,
 * `net=tabs`) play a whole round using only what is on screen: draw, answer
 * buy questions, lay down the contract with the meld builder's suggestion,
 * discard. Layout checks on a small phone and a tablet.
 */
import { expect, type Page, test } from "@playwright/test";
import { scan } from "./axe";
import { endRoundOnEmptyStock, playUntil, start, visible } from "./play";

test("@long four players play a whole Hollywood round through the UI", async ({ context }) => {
  test.setTimeout(480_000);
  // The round ends when the stock first runs out, so it doesn't depend on someone going out.
  const pages = await start(context, endRoundOnEmptyStock);
  const errors: string[] = [];
  for (const p of pages) p.on("pageerror", (e) => errors.push(String(e)));
  const [first, second] = pages as [Page, Page];
  const made = await playUntil(pages, () =>
    first.getByTestId("contract").getByText("Omgång 2 av 6").isVisible(),
  );
  await expect(first.getByTestId("contract")).toContainText("Omgång 2 av 6");
  // The round's summary: every hand counted, then the next contract.
  const summary = second.getByTestId("round-end");
  await expect(summary).toContainText("Omgång 1 är slut");
  await expect(summary).toContainText("Nästa: Omgång 2 av 6 · en triss och en stege om fyra");
  await scan(second, "round summary");
  await summary.getByRole("button", { name: "Till nästa omgång" }).click();
  await expect(summary).toBeHidden();
  await second.getByRole("button", { name: "Poäng" }).click();
  await expect(second.getByTestId("score-sheet")).toBeVisible();
  for (const m of ["draw", "pass", "discard"] as const)
    expect(made.get(m) ?? 0, m).toBeGreaterThan(0);
  expect(errors).toEqual([]);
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
  // Wait for the question on every other tab before looking who may buy (isVisible doesn't
  // wait: a tab a moment late was left out, never answered, and the test hung on the timer).
  const invited: Page[] = [];
  for (const p of pages) {
    if (p === drawer) continue;
    await expect(p.getByTestId("buy-bar")).toBeVisible();
    if (await p.getByTestId("buy-bar").getByRole("button", { name: "Köp" }).isVisible())
      invited.push(p);
  }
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
