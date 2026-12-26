/**
 * 31 over the network (PLAN.md Phase 14e): three tabs pick the game, draw,
 * discard and knock using only what is on screen; the deal's end shows every
 * hand; a TV follows; and a whole game.
 */
import { expect, type Page, test } from "@playwright/test";
import { scan } from "./axe";
import { createRoom, join, NAMES } from "./helpers";
import { type Move, playUntil, start, ttMove } from "./tt";

test("31: three tabs draw, discard and knock; the deal's end shows every hand", async ({
  context,
}) => {
  test.setTimeout(180_000);
  const pages = await start(context);
  for (const p of pages) {
    await expect(p.getByTestId("opponents").locator("section")).toHaveCount(2);
    await expect(p.getByTestId("opponents").getByText("3 kort · 3 p")).toHaveCount(2);
    await expect(p.getByTestId("hand").getByRole("button")).toHaveCount(3);
    await expect(p.getByTestId("hand-value")).toHaveText(/^Din hand: \d+$/);
  }
  const turns = await Promise.all(pages.map((p) => p.getByTestId("actions").isVisible()));
  expect(turns.filter(Boolean)).toHaveLength(1);
  const first = pages[turns.indexOf(true)] as Page;
  await expect(first.getByRole("button", { name: "Knacka" })).toBeVisible();
  await scan(first, "31 table");

  // A few turns, then a knock, then the last turns and the deal's end.
  const summary = async () => {
    for (const p of pages) if (await p.getByTestId("round-end").isVisible()) return true;
    return false;
  };
  const made = await playUntil(pages, summary, 200, 4);
  expect(made.get("discard") ?? 0).toBeGreaterThanOrEqual(4);
  for (const p of pages)
    await expect(p.getByTestId("feed")).toContainText(/drog|tog|kastade|knackar|31/);
  let end = pages[0] as Page;
  for (const p of pages) if (await p.getByTestId("round-end").isVisible()) end = p;
  await expect(end.getByTestId("round-end").getByTestId("deal-row")).toHaveCount(3);
  await expect(end.getByTestId("deal-reason")).toHaveText(/knackade|31|Talongen/);
  await scan(end, "31 deal end");
});

test("31 on a TV: every seat, the stock and the pile, no hand", async ({ context }) => {
  test.setTimeout(120_000);
  const { host, link } = await createRoom(context, NAMES[0], "^31");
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
  await expect(tv.getByTestId("tv-seats").getByText("3 kort · 3 p")).toHaveCount(3);
  await expect(tv.getByTestId("middle")).toBeVisible();
  await expect(tv.getByTestId("tv-status")).toHaveText(/ spelar$/);
  await expect(tv.getByTestId("hand")).toHaveCount(0);
  await expect(tv.getByRole("button", { name: "Knacka" })).toHaveCount(0);
  await expect
    .poll(
      async () => {
        for (const p of pages) await ttMove(p);
        return tv.getByText(/kastade/).count();
      },
      { timeout: 60_000 },
    )
    .toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test("@long 31: a whole game over the network, deal summaries and the end", async ({ context }) => {
  test.setTimeout(1_500_000);
  const pages = await start(context);
  const over = async () => {
    for (const p of pages) if (!(await p.getByTestId("end-screen").isVisible())) return false;
    return true;
  };
  const made: ReadonlyMap<Move, number> = await playUntil(pages, over, 4000, 0);
  expect(await over()).toBe(true);
  expect(made.get("summary") ?? 0).toBeGreaterThan(0);
  for (const p of pages) {
    const end = p.getByTestId("end-screen");
    await expect(end.getByRole("listitem")).toHaveCount(3);
    await expect(end.getByRole("listitem").first()).toContainText("1:a");
    await expect(end).toContainText("vinner potten");
  }
});
