/**
 * Phase 13: computer players in a real game. One person hosts with three
 * computer players; they take their turns and answer buy questions on the
 * host's phone, and the game moves round the table.
 */
import { expect, type Page, test } from "@playwright/test";
import { createRoom } from "./helpers";
import { playUntil } from "./play";

async function discardCount(p: Page): Promise<number> {
  const text = (await p.getByTestId("pile-discard").textContent()) ?? "";
  return Number(text.match(/(\d+)\s*$/)?.[1] ?? Number.NaN);
}

test("three computer players fill the table and play their turns", async ({ context }) => {
  test.setTimeout(120_000);
  const { host } = await createRoom(context, "Ada");
  for (let i = 0; i < 3; i++)
    await host.getByRole("button", { name: "Lägg till datorspelare" }).click();
  await expect(host.getByRole("heading", { name: "Spelare (4 av 6)" })).toBeVisible();
  await host.getByRole("button", { name: "Starta spelet" }).click();
  await expect(host.getByTestId("game-table")).toBeVisible();

  // Ada plays from her screen; the computers play on the host meanwhile. Two full
  // turns round the table means every computer has drawn and discarded twice.
  const start = await discardCount(host);
  await playUntil([host], async () => (await discardCount(host)) >= start + 8, 600);
  expect(await discardCount(host)).toBeGreaterThanOrEqual(start + 8);
  const seats = host.getByRole("region", { name: /: \d+ kort/ });
  await expect(seats).toHaveCount(3);
});
