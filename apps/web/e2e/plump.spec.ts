/**
 * Plump over the network (PLAN.md Phase 14d): three tabs bid (the last
 * bidder sees the forbidden number) and play tricks using only what is on
 * screen; a TV follows; and (`@long`) a whole game with the forehead deals.
 */
import { expect, type Page, test } from "@playwright/test";
import { scan } from "./axe";
import { createRoom, join, NAMES } from "./helpers";
import { type Move, playUntil, plMove, start } from "./pl";

test("Plump: three tabs bid and play; the dealer can't make the bids add up", async ({
  context,
}) => {
  test.setTimeout(180_000);
  const pages = await start(context);
  for (const p of pages) {
    await expect(p.getByTestId("opponents").locator("section")).toHaveCount(2);
    await expect(p.getByTestId("hand").getByRole("button")).toHaveCount(10);
    await expect(p.getByTestId("deal")).toContainText("Giv 1 av 22 · 10 kort");
  }
  const turns = await Promise.all(pages.map((p) => p.getByTestId("bids").isVisible()));
  expect(turns.filter(Boolean)).toHaveLength(1);
  await scan(pages[turns.indexOf(true)] as Page, "Plump bids");

  // Two bids, then the dealer sees which number is not allowed.
  await playUntil(pages, async (m) => (m.get("bid") ?? 0) >= 2, 20);
  let dealer = pages[0] as Page;
  for (const p of pages) if (await p.getByTestId("bids").isVisible()) dealer = p;
  await expect(dealer.getByTestId("forbidden")).toHaveText(/^Inte \d+ – då går det jämnt ut$/);
  const n = Number((await dealer.getByTestId("forbidden").textContent())?.match(/\d+/)?.[0]);
  await expect(
    dealer.getByTestId("bids").getByRole("button", { name: String(n), exact: true }),
  ).toBeDisabled();

  const made = await playUntil(pages, async (m) => (m.get("play") ?? 0) >= 6, 60);
  expect(made.get("play") ?? 0).toBeGreaterThanOrEqual(6);
  for (const p of pages) await expect(p.getByTestId("feed")).toContainText(/lade|tog sticket/);
  for (const p of pages) await scan(p, "Plump table");
});

test("Plump on a TV: every seat with bids, the trick, no hand", async ({ context }) => {
  test.setTimeout(120_000);
  const { host, link } = await createRoom(context, NAMES[0], "Plump");
  await host.getByRole("button", { name: "Visa spelet på en TV" }).click();
  const tvLink = await host
    .getByRole("button", { name: "Kopiera TV-länk" })
    .getAttribute("data-link");
  const tv = await context.newPage();
  const errors: string[] = [];
  tv.on("pageerror", (e) => errors.push(String(e)));
  await tv.goto(tvLink as string);
  const pages: Page[] = [host];
  for (const name of NAMES.slice(1, 3)) pages.push(await join(context, link, name));
  await host.getByRole("button", { name: "Starta spelet" }).click();

  await expect(tv.getByTestId("tv-table")).toBeVisible();
  await expect(tv.getByTestId("tv-seats").locator("section")).toHaveCount(3);
  await expect(tv.getByTestId("tv-seats").getByText("inget bud än")).toHaveCount(3);
  await expect(tv.getByTestId("trick")).toBeVisible();
  await expect(tv.getByTestId("hand")).toHaveCount(0);
  await expect
    .poll(
      async () => {
        for (const p of pages) await plMove(p);
        return tv.getByText(/lade/).count();
      },
      { timeout: 60_000 },
    )
    .toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test("@long Plump: a whole game over the network, forehead deals and the end", async ({
  context,
}) => {
  test.setTimeout(2_400_000);
  const pages = await start(context);
  let forehead = false;
  const over = async () => {
    if (!forehead && (await pages[0]?.getByTestId("forehead-card").count()) === 2) forehead = true;
    for (const p of pages) if (!(await p.getByTestId("end-screen").isVisible())) return false;
    return true;
  };
  const made: ReadonlyMap<Move, number> = await playUntil(pages, over);
  expect(await over()).toBe(true);
  expect(forehead).toBe(true);
  expect(made.get("summary") ?? 0).toBeGreaterThan(0);
  for (const p of pages) {
    const end = p.getByTestId("end-screen");
    await expect(end.getByRole("listitem")).toHaveCount(3);
    await expect(end.getByRole("listitem").first()).toContainText("1:a");
    await expect(end).toContainText("Flest poäng vinner");
  }
});
