/**
 * Skitgubbe over the network (PLAN.md Phase 14): three tabs pick the game,
 * swap before the start, and play, using only what is on screen.
 */
import { expect, type Page, test } from "@playwright/test";
import { scan } from "./axe";
import { createRoom, join, NAMES } from "./helpers";
import { type Move, playUntil, sgMove, start } from "./sg";

test("Skitgubbe: three tabs swap before the start, then play from the hand", async ({
  context,
}) => {
  const pages = await start(context);
  const host = pages[0] as Page;
  for (const p of pages) {
    await expect(p.getByTestId("status")).toHaveText(/Byt kort mellan handen/);
    // Everyone sees the others' three face-up and three hidden cards.
    await expect(p.getByTestId("opponents").locator("section")).toHaveCount(2);
    await expect(p.getByTestId("opponents").getByText("3 på handen · 3 dolda")).toHaveCount(2);
  }

  // The host swaps the first hand card with the first face-up card.
  const handCard = host.getByTestId("hand").getByRole("button").first();
  const upCard = host.getByTestId("my-table").getByRole("button").first();
  const handName = (await handCard.getAttribute("aria-label")) as string;
  const upName = (await upCard.getAttribute("aria-label")) as string;
  await handCard.press("Enter");
  await upCard.click();
  await host.getByRole("button", { name: "Byt", exact: true }).click();
  await expect(host.getByTestId("hand").getByRole("button", { name: upName })).toHaveCount(1);
  await expect(host.getByTestId("my-table").getByRole("button", { name: handName })).toHaveCount(1);
  await scan(host, "Skitgubbe swap");

  for (const p of pages) await p.getByRole("button", { name: "Klar", exact: true }).click();
  // The swap is over for everyone; somebody is on turn.
  for (const p of pages) await expect(p.getByTestId("status")).not.toHaveText(/Byt kort|Väntar på/);
  const turns = await Promise.all(pages.map((p) => p.getByTestId("actions").isVisible()));
  expect(turns.filter(Boolean)).toHaveLength(1);
  // A few turns: somebody plays (or takes a chance, or takes the pile), and the others see it.
  const real = (made: ReadonlyMap<Move, number>) =>
    (made.get("play") ?? 0) + (made.get("chance") ?? 0) + (made.get("pickUp") ?? 0);
  const made = await playUntil(pages, async (m) => real(m) >= 3, 60);
  for (const p of pages) await expect(p.getByTestId("feed")).toContainText(/lade|chansade|tog upp/);
  expect(real(made)).toBeGreaterThanOrEqual(3);
  for (const p of pages) await scan(p, "Skitgubbe table");
  await expect(host.getByTestId("burned")).toBeVisible();
});

test("@long Skitgubbe: a whole game over the network ends with a skitgubbe", async ({
  context,
}) => {
  test.setTimeout(900_000);
  const pages = await start(context);
  const over = async () => {
    for (const p of pages) if (!(await p.getByTestId("end-screen").isVisible())) return false;
    return true;
  };
  const made = await playUntil(pages, over);
  expect(await over()).toBe(true);
  expect(made.get("play") ?? 0).toBeGreaterThan(10);
  for (const p of pages) {
    const end = p.getByTestId("end-screen");
    await expect(end.getByRole("listitem")).toHaveCount(3);
    await expect(end.getByText("Skitgubbe", { exact: true })).toHaveCount(1);
    await expect(end.getByRole("listitem").first()).toContainText("1:a");
  }
});

test("Skitgubbe on a TV: every seat's table cards, no hand, nothing to press", async ({
  context,
}) => {
  test.setTimeout(120_000);
  const { host, link } = await createRoom(context, NAMES[0], "Skitgubbe");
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
  await expect(tv.getByTestId("tv-status")).toHaveText("Väntar på att de andra ska bli klara …");
  const seats = tv.getByTestId("tv-seats").locator("section");
  await expect(seats).toHaveCount(3);
  for (const name of NAMES.slice(0, 3))
    await expect(tv.getByTestId("tv-seats")).toContainText(name);
  await expect(tv.getByTestId("tv-seats").getByText("3 på handen · 3 dolda")).toHaveCount(3);
  await expect(tv.getByTestId("hand")).toHaveCount(0);
  await expect(tv.getByRole("button", { name: "Klar" })).toHaveCount(0);

  for (const p of pages) await p.getByRole("button", { name: "Klar", exact: true }).click();
  await expect(tv.getByTestId("tv-status")).toHaveText(/ spelar$/);
  // The players play on; the TV tells what happened.
  await expect
    .poll(
      async () => {
        for (const p of pages) await sgMove(p);
        return tv.getByText(/lade|chansade|tog upp/).count();
      },
      { timeout: 60_000 },
    )
    .toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
