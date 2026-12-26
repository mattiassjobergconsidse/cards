/**
 * Byggkasino over the network (PLAN.md Phase 14f): two tabs take, build and
 * lay out using only what is on screen; a TV follows; and (`@long`) a whole
 * game to 16, and four players in partnerships.
 */
import { expect, type Page, test } from "@playwright/test";
import { scan } from "./axe";
import { bkMove, type Move, playUntil, start } from "./bk";
import { createRoom, join, NAMES } from "./helpers";

test("Byggkasino: two tabs take, build and lay out from the table", async ({ context }) => {
  test.setTimeout(180_000);
  const pages = await start(context);
  for (const p of pages) {
    await expect(p.getByTestId("hand").getByRole("button")).toHaveCount(4);
    await expect(p.getByTestId("table").getByRole("img")).toHaveCount(4);
    await expect(p.getByTestId("opponents").getByText("0 tagna")).toHaveCount(1);
  }
  const turns = await Promise.all(pages.map((p) => p.getByTestId("actions").isVisible()));
  expect(turns.filter(Boolean)).toHaveLength(1);
  const first = pages[turns.indexOf(true)] as Page;
  await expect(first.getByTestId("status")).toHaveText("Din tur – välj ett kort ur handen");
  // Choosing a hand card turns the table cards into buttons.
  await first.getByTestId("hand").getByRole("button").first().press("Enter");
  await expect(first.getByTestId("table").getByRole("button")).toHaveCount(4);
  await scan(first, "Byggkasino table");
  await first.getByTestId("hand").getByRole("button").first().press("Enter");

  const made = await playUntil(
    pages,
    async (m) => (m.get("take") ?? 0) + (m.get("build") ?? 0) >= 3,
    80,
  );
  expect((made.get("take") ?? 0) + (made.get("build") ?? 0)).toBeGreaterThanOrEqual(3);
  for (const p of pages) await expect(p.getByTestId("feed")).toContainText(/tog|byggde|lade ut/);
  for (const p of pages) await scan(p, "Byggkasino table");
});

test("Byggkasino on a TV: every seat and the table, no hand", async ({ context }) => {
  test.setTimeout(120_000);
  const { host, link } = await createRoom(context, NAMES[0], "Byggkasino");
  await host.getByRole("button", { name: "Visa spelet på en TV" }).click();
  const tvLink = await host
    .getByRole("button", { name: "Kopiera TV-länk" })
    .getAttribute("data-link");
  const tv = await context.newPage();
  const errors: string[] = [];
  tv.on("pageerror", (e) => errors.push(String(e)));
  await tv.goto(tvLink as string);
  const pages: Page[] = [host, await join(context, link, NAMES[1] as string)];
  await host.getByRole("button", { name: "Starta spelet" }).click();

  await expect(tv.getByTestId("tv-table")).toBeVisible();
  await expect(tv.getByTestId("tv-seats").locator("section")).toHaveCount(2);
  await expect(tv.getByTestId("table").getByRole("img")).toHaveCount(4);
  await expect(tv.getByTestId("hand")).toHaveCount(0);
  await expect
    .poll(
      async () => {
        for (const p of pages) await bkMove(p);
        return tv.getByText(/tog|byggde|lade ut/).count();
      },
      { timeout: 60_000 },
    )
    .toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test("@long Byggkasino: a whole game to 16, pack summaries and the end", async ({ context }) => {
  test.setTimeout(2_400_000);
  const pages = await start(context);
  const over = async () => {
    for (const p of pages) if (!(await p.getByTestId("end-screen").isVisible())) return false;
    return true;
  };
  const made: ReadonlyMap<Move, number> = await playUntil(pages, over, 30_000);
  expect(await over()).toBe(true);
  expect(made.get("summary") ?? 0).toBeGreaterThan(0);
  for (const p of pages) {
    const end = p.getByTestId("end-screen");
    await expect(end.getByRole("listitem")).toHaveCount(2);
    await expect(end.getByRole("listitem").first()).toContainText("1:a");
    await expect(end).toContainText("Först till 16 poäng vinner");
  }
});

test("@long Byggkasino: four players in partnerships play a pack", async ({ context }) => {
  test.setTimeout(900_000);
  const pages = await start(context, 4);
  const shown = async () => {
    for (const p of pages) if (await p.getByTestId("round-end").isVisible()) return p;
    return null;
  };
  await playUntil(pages, async () => (await shown()) !== null);
  const p = (await shown()) as Page;
  // Two partnerships: a label column and one per pair.
  await expect(p.getByTestId("pack-table").getByRole("columnheader")).toHaveCount(3);
});
