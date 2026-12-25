/**
 * Phase 13: a buy question contested by two tabs. Bo draws from the stock;
 * Cyrillia and Di both want the discard. It goes to the one sitting nearest
 * after Bo (Cyrillia), who also takes a penalty card; Di gets nothing.
 */
import { expect, type Page, test } from "@playwright/test";
import { gameStart, openSavedGame } from "./scenario";

const handCount = (p: Page) => p.getByTestId("hand").getByRole("button").count();

test("two players want the same discard: the nearest after the drawer gets it, with a penalty card", async ({
  context,
}) => {
  const played = gameStart();
  expect(played.next).toBe("p2");
  const [ada, bo, cyrillia, di] = (await openSavedGame(context, played)) as [
    Page,
    Page,
    Page,
    Page,
  ];
  expect(await handCount(cyrillia)).toBe(10);
  expect(await handCount(di)).toBe(10);

  await bo.getByRole("button", { name: "Dra från högen" }).click();
  // Di answers first, Cyrillia second: the seat order decides, not the speed.
  await di.getByTestId("buy-bar").getByRole("button", { name: "Köp" }).click();
  await cyrillia.getByTestId("buy-bar").getByRole("button", { name: "Köp" }).click();
  await ada.getByTestId("buy-bar").getByRole("button", { name: "Passa" }).click();

  await expect.poll(() => handCount(cyrillia)).toBe(12);
  await expect.poll(() => handCount(di)).toBe(10);
  for (const p of [ada, bo, di])
    await expect(p.getByRole("region", { name: /^Cyrillia:/ })).toContainText("12 kort");
  await expect(bo.getByTestId("buy-bar")).toBeHidden();
});
