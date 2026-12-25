/**
 * Phase 13: round 6 is played with the whole hand — the contract must use
 * every card and the player goes out without a discard (R-HW-R6). The game is
 * opened at the moment before a round-6 go-out (see scenario.ts); the player
 * lays down through the UI, the game ends, and every tab shows it.
 */
import { expect, test } from "@playwright/test";
import { beforeRound6GoOut, openSavedGame } from "./scenario";

test("round 6: the whole hand goes down at once, the player goes out, the game ends", async ({
  context,
}) => {
  test.setTimeout(120_000);
  const played = beforeRound6GoOut();
  const pages = await openSavedGame(context, played);
  const index = Number(played.next.slice(1)) - 1;
  const melder = pages[index];
  if (!melder) throw new Error("no tab for the next player");
  for (const p of pages) await expect(p.getByTestId("contract")).toContainText("Omgång 6 av 6");

  // Laying down takes the whole hand: the builder suggests it, and there is no discard after.
  const handBefore = await melder.getByTestId("hand").getByRole("button").count();
  expect(handBefore).toBeGreaterThanOrEqual(10);
  await melder.getByRole("button", { name: "Lägg ut kontraktet" }).click();
  const builder = melder.getByTestId("meld-builder");
  await builder.getByRole("button", { name: "Föreslå" }).click();
  await builder.getByRole("button", { name: "Lägg ut", exact: true }).click();

  // The game is over on every tab; the last round's summary says who went out.
  const name = played.setup.players[index]?.name ?? "";
  for (const p of pages) {
    const end = p.getByTestId("end-screen");
    await expect(end).toBeVisible({ timeout: 20_000 });
    // On the player's own tab it says "du" (you).
    await expect(end).toContainText(p === melder ? "du gick ut!" : `${name} gick ut!`);
  }
});
