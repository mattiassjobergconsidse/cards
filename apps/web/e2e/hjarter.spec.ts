/**
 * Hjärter over the network (PLAN.md Phase 14c): four tabs pass cards and play
 * tricks, using only what is on screen; three players with the extra card; a
 * TV follows; and a whole game.
 */
import { expect, type Page, test } from "@playwright/test";
import { scan } from "./axe";
import { createRoom, join, NAMES } from "./helpers";
import { hjMove, playUntil, start } from "./hj";

test("Hjärter: four tabs pass three cards each, then play the first tricks", async ({
  context,
}) => {
  const pages = await start(context);
  for (const p of pages) {
    await expect(p.getByTestId("status")).toHaveText(/Välj 3 kort att ge åt höger till /);
    await expect(p.getByTestId("hand").getByRole("button")).toHaveCount(13);
    await expect(p.getByTestId("opponents").locator("section")).toHaveCount(3);
  }
  await scan(pages[0] as Page, "Hjärter passing");
  const made = await playUntil(pages, async (m) => (m.get("play") ?? 0) >= 6, 80);
  expect(made.get("pass")).toBe(4);
  for (const p of pages) {
    await expect(p.getByTestId("feed")).toContainText(/lade|tog sticket/);
    await expect(p.getByTestId("hand").getByRole("button")).not.toHaveCount(13);
  }
  for (const p of pages) await scan(p, "Hjärter table");
});

test("Hjärter with 3 players: the one with 18 cards plays two in the first trick", async ({
  context,
}) => {
  const pages = await start(context, 3);
  const counts = await Promise.all(
    pages.map((p) => p.getByTestId("hand").getByRole("button").count()),
  );
  expect(counts.sort()).toEqual([17, 17, 18]);
  // One play each finishes the first trick; then everyone holds 16 (the extra player put down two).
  await playUntil(pages, async (m) => (m.get("play") ?? 0) >= 3, 60);
  for (const p of pages) await expect(p.getByTestId("hand").getByRole("button")).toHaveCount(16);
  await expect((pages[0] as Page).getByText(/Förra sticket: /)).toBeVisible();
});

test("Hjärter on a TV: every seat and the trick, no hand, nothing to press", async ({
  context,
}) => {
  test.setTimeout(120_000);
  const { host, link } = await createRoom(context, NAMES[0], "Hjärter");
  await host.getByRole("button", { name: "Visa spelet på en TV" }).click();
  const tvLink = await host
    .getByRole("button", { name: "Kopiera TV-länk" })
    .getAttribute("data-link");
  const tv = await context.newPage();
  const errors: string[] = [];
  tv.on("pageerror", (e) => errors.push(String(e)));
  await tv.goto(tvLink as string);
  const pages: Page[] = [host];
  for (const name of NAMES.slice(1, 4)) pages.push(await join(context, link, name));
  await host.getByRole("button", { name: "Starta spelet" }).click();
  await expect(tv.getByTestId("tv-table")).toBeVisible();
  await expect(tv.getByTestId("tv-seats").locator("section")).toHaveCount(4);
  await expect(tv.getByTestId("tv-status")).toHaveText(
    "Väntar på att de andra ska välja sina kort …",
  );
  await expect(tv.getByTestId("hand")).toHaveCount(0);
  await expect(tv.getByRole("button", { name: /Ge bort|Lägg/ })).toHaveCount(0);
  await expect
    .poll(
      async () => {
        for (const p of pages) await hjMove(p);
        return tv.getByText(/lade /).count();
      },
      { timeout: 60_000 },
    )
    .toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test("@long Hjärter: a whole game over the network, deal summaries and the end", async ({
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
    await expect(end.getByRole("listitem")).toHaveCount(4);
    await expect(end.getByTestId("score-sheet")).toBeVisible();
    await expect(end).toContainText("Lägst vinner");
  }
});
