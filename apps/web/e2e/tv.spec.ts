/**
 * Phase 10b (ported from brew): a TV joins with its own link, takes no seat,
 * follows a Hollywood game live and never gets a hand or a button to play.
 */
import { expect, type Page, test } from "@playwright/test";
import { createRoom, join, NAMES } from "./helpers";
import { uiMove, visible } from "./play";

test("a TV follows the game without a seat", async ({ context }) => {
  test.setTimeout(120_000);
  const { host, link } = await createRoom(context, NAMES[0]);
  await host.getByRole("button", { name: "Visa spelet på en TV" }).click();
  const tvLink = await host
    .getByRole("button", { name: "Kopiera TV-länk" })
    .getAttribute("data-link");
  expect(tvLink).toContain("#/table?");

  const tv = await context.newPage();
  const errors: string[] = [];
  tv.on("pageerror", (e) => errors.push(String(e)));
  await tv.goto(tvLink as string);
  await expect(tv.getByText("Väntar på att spelet startar")).toBeVisible();
  await expect(tv.getByText("Skanna för att gå med som spelare")).toBeVisible();
  // The host sees the TV, and it takes no seat.
  await expect(host.getByTestId("watchers")).toHaveText("En TV visar spelet");
  await expect(host.getByRole("heading", { name: "Spelare (1 av 6)" })).toBeVisible();

  const pages: Page[] = [host];
  for (const name of NAMES.slice(1, 4)) pages.push(await join(context, link, name));
  await expect(tv.getByTestId("tv-lobby")).toContainText("Di");
  await host.getByRole("button", { name: "Starta spelet" }).click();

  await expect(tv.getByTestId("tv-table")).toBeVisible();
  await expect(tv.getByTestId("contract")).toContainText("Omgång 1 av 6");
  for (const name of NAMES.slice(0, 4))
    await expect(tv.getByTestId("tv-players")).toContainText(name);
  await expect(tv.getByTestId("pile-stock")).toBeVisible();
  // Nothing to play with.
  await expect(tv.getByTestId("hand")).toHaveCount(0);
  await expect(tv.getByRole("button", { name: "Dra från högen" })).toHaveCount(0);

  // The player in turn draws from the stock: the TV shows the buy question, read only.
  let drawer: Page | undefined;
  for (const p of pages) if (await visible(p, "Dra från högen")) drawer = p;
  if (!drawer) throw new Error("nobody may draw");
  const before = (await tv.getByTestId("tv-status").textContent()) ?? "";
  await drawer.getByRole("button", { name: "Dra från högen" }).click();
  await expect(tv.getByTestId("tv-status")).toContainText("köpfrågan pågår");
  await expect(tv.getByTestId("buy-bar")).toBeVisible();
  await expect(tv.getByTestId("buy-bar").getByRole("button", { name: "Köp" })).toHaveCount(0);

  // The players play on; the TV follows to the next player's turn.
  await expect
    .poll(
      async () => {
        for (const p of pages) await uiMove(p);
        // Another player's turn with no buy question open (one can open again at once).
        const status = (await tv.getByTestId("tv-status").textContent()) ?? "";
        return status !== before && /spelar$/.test(status) ? "next turn" : status;
      },
      { timeout: 60_000 },
    )
    .toBe("next turn");
  expect(errors).toEqual([]);
});
