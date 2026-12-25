/**
 * Phase 10 acceptance: a complete six-round Hollywood game over the network
 * (four tabs, BroadcastChannel), played only through the UI; then the end
 * screen, *Spela igen* back to the lobby, and the game in the history.
 */
import { expect, type Page, test } from "@playwright/test";
import { scan } from "./axe";
import { endRoundOnEmptyStock, playUntil, start } from "./play";

test("@long a whole six-round game, the end screen, play again and the history", async ({
  context,
}) => {
  test.setTimeout(1_200_000);
  const pages = await start(context, endRoundOnEmptyStock);
  const errors: string[] = [];
  for (const p of pages) p.on("pageerror", (e) => errors.push(String(e)));
  const [host, player] = pages as [Page, Page];
  const made = await playUntil(pages, () => host.getByTestId("end-screen").isVisible(), 20000);
  for (const p of pages) {
    const end = p.getByTestId("end-screen");
    await expect(end).toBeVisible();
    await expect(end).toContainText("Spelet är slut");
    await expect(end).toContainText("1:a");
    await expect(end.getByTestId("score-sheet")).toBeVisible();
  }
  await expect(player.getByTestId("end-screen")).toContainText("Värden kan starta ett nytt spel");
  await scan(player, "end screen");
  expect(made.get("meld") ?? 0).toBeGreaterThan(0);
  expect(made.get("buy") ?? 0).toBeGreaterThan(0);

  // Play again: everyone is back in the lobby with the same players.
  await host.getByRole("button", { name: "Spela igen" }).click();
  for (const p of pages)
    await expect(p.getByRole("heading", { name: "Spelare (4 av 6)" })).toBeVisible();

  // The finished game is in this device's history.
  await host.goto("./#/history");
  await expect(host.getByTestId("history-games").getByRole("listitem").first()).toContainText(
    "Hollywood",
  );
  await expect(host.getByText("Din statistik")).toBeVisible();
  expect(errors).toEqual([]);
});
