/**
 * Vändåtta over the network (PLAN.md Phase 14b): three tabs pick the game and
 * play, using only what is on screen; a TV follows; and a whole game.
 */
import { expect, type Page, test } from "@playwright/test";
import { scan } from "./axe";
import { createRoom, join, NAMES } from "./helpers";
import { type Move, playUntil, start, vaMove } from "./va";

test("Vändåtta: three tabs play from the hand, with the suit to follow on screen", async ({
  context,
}) => {
  const pages = await start(context);
  for (const p of pages) {
    await expect(p.getByTestId("opponents").locator("section")).toHaveCount(2);
    // 7 cards, or 8 when the first card turned up is an ace (everyone draws, R-VA-FIRST).
    await expect(p.getByTestId("opponents").getByText(/^[78] kort · 0 p$/)).toHaveCount(2);
    await expect(p.getByTestId("suit")).toBeVisible();
    expect([7, 8]).toContain(await p.getByTestId("hand").getByRole("button").count());
  }
  // The player left of the dealer starts; only that tab has buttons.
  const turns = await Promise.all(pages.map((p) => p.getByTestId("actions").isVisible()));
  expect(turns.filter(Boolean)).toHaveLength(1);
  await scan(pages[turns.indexOf(true)] as Page, "Vändåtta table");

  const real = (made: ReadonlyMap<Move, number>) =>
    (made.get("play") ?? 0) + (made.get("draw") ?? 0);
  const made = await playUntil(pages, async (m) => (m.get("play") ?? 0) >= 2 && real(m) >= 3, 60);
  expect(made.get("play") ?? 0).toBeGreaterThanOrEqual(2);
  for (const p of pages) await expect(p.getByTestId("feed")).toContainText(/lade|drog/);
  for (const p of pages) await scan(p, "Vändåtta table");
});

test("Vändåtta on a TV: every seat, the discard pile and the suit, no hand", async ({
  context,
}) => {
  test.setTimeout(120_000);
  const { host, link } = await createRoom(context, NAMES[0], "Vändåtta");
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
  await expect(tv.getByTestId("tv-seats").getByText(/^[78] kort · 0 p$/)).toHaveCount(3);
  await expect(tv.getByTestId("suit")).toBeVisible();
  await expect(tv.getByTestId("tv-status")).toHaveText(/ spelar$/);
  await expect(tv.getByTestId("hand")).toHaveCount(0);
  await expect(tv.getByRole("button", { name: "Lägg" })).toHaveCount(0);
  await expect
    .poll(
      async () => {
        for (const p of pages) await vaMove(p);
        return tv.getByText(/lade|drog/).count();
      },
      { timeout: 60_000 },
    )
    .toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test("@long Vändåtta: a whole game over the network, deal summaries and the end", async ({
  context,
}) => {
  test.setTimeout(1_500_000);
  const pages = await start(context);
  const over = async () => {
    for (const p of pages) if (!(await p.getByTestId("end-screen").isVisible())) return false;
    return true;
  };
  const made = await playUntil(pages, over);
  expect(await over()).toBe(true);
  expect(made.get("summary") ?? 0).toBeGreaterThan(0);
  for (const p of pages) {
    const end = p.getByTestId("end-screen");
    await expect(end.getByRole("listitem")).toHaveCount(3);
    await expect(end.getByRole("listitem").first()).toContainText("1:a");
    await expect(end).toContainText("under 100 poäng vinner");
  }
});
