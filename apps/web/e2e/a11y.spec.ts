/**
 * Phase 11 (ported from brew): automated accessibility checks (axe-core,
 * WCAG 2 A/AA rules) on every screen — start, rules, gallery, history, host
 * form, lobby, join form, the game table, the rules sheet and the TV — and
 * keyboard play: the hand is one tab stop, arrows move, Space selects, and
 * the menu takes the focus and gives it back.
 */
import { expect, test } from "@playwright/test";
import { scan } from "./axe";
import { createRoom, join, NAMES } from "./helpers";

test("start, rules, gallery and history pages", async ({ page }) => {
  await page.goto("./#/");
  await scan(page, "home");
  await page.goto("./#/rules");
  await expect(page.getByTestId("contract-table")).toBeVisible();
  await scan(page, "rules");
  await page.goto("./#/gallery");
  await page.getByRole("heading", { level: 2 }).first().waitFor();
  await scan(page, "gallery");
  await page.goto("./#/history");
  await expect(page.getByText("Inga spel ännu")).toBeVisible();
  await scan(page, "history empty");
  // One saved game, written the way the app stores it.
  await page.evaluate(`new Promise((done) => {
    const r = indexedDB.open("cards-history", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("games", { keyPath: "id" });
    r.onsuccess = () => {
      const tx = r.result.transaction("games", "readwrite");
      tx.objectStore("games").put({
        id: "R:p1=40,p2=95",
        game: "hollywood",
        finishedAt: Date.now(),
        rounds: 6,
        lowWins: true,
        me: "p1",
        players: [
          { id: "p1", name: "Ada", score: 40, place: 1, bot: false },
          { id: "p2", name: "Dator 1", score: 95, place: 2, bot: true },
        ],
      });
      tx.objectStore("games").put({
        id: "S:p1=112,p2=60",
        game: "plump",
        finishedAt: Date.now() - 1000,
        rounds: 22,
        lowWins: false,
        me: "p1",
        players: [
          { id: "p1", name: "Ada", score: 112, place: 1, bot: false },
          { id: "p2", name: "Dator 1", score: 60, place: 2, bot: true },
        ],
      });
      tx.oncomplete = () => done();
    };
  })`);
  await page.reload();
  await expect(page.getByText("Ada (du)")).toHaveCount(2);
  await expect(page.getByRole("heading", { name: "Din statistik" })).toBeVisible();
  await scan(page, "history");
  // Stats per game (Phase 15).
  await page.getByTestId("history-filter").getByRole("button", { name: "Plump" }).click();
  await expect(page.getByRole("heading", { name: "Din statistik i Plump" })).toBeVisible();
  await expect(page.getByText("Ada (du)")).toHaveCount(1);
  await expect(page.getByText("Bästa resultat")).toBeVisible();
  await scan(page, "history per game");
});

test("host form, lobby, join form, game table, menu, keyboard play and TV", async ({ context }) => {
  test.setTimeout(120_000);
  const a = await context.newPage();
  await a.goto("./#/?net=tabs");
  await a.getByRole("button", { name: "Skapa spel" }).click();
  await scan(a, "host form");
  await a.close();

  const { host, link } = await createRoom(context, NAMES[0]);
  await host.getByRole("button", { name: "Visa spelet på en TV" }).click();
  await host.getByRole("button", { name: "Lägg till datorspelare" }).click();
  await scan(host, "lobby");
  const tvLink = await host
    .getByRole("button", { name: "Kopiera TV-länk" })
    .getAttribute("data-link");
  const b = await context.newPage();
  await b.goto(link);
  await expect(b.getByLabel("Ditt namn")).toBeVisible();
  await scan(b, "join form");
  await b.close();
  const pages = [host];
  for (const name of NAMES.slice(1, 3)) pages.push(await join(context, link, name));
  const tv = await context.newPage();
  await tv.goto(tvLink as string);
  await expect(tv.getByText("Väntar på att spelet startar")).toBeVisible();
  await scan(tv, "TV lobby");

  await host.bringToFront();
  await host.getByRole("button", { name: "Starta spelet" }).click();
  await expect(host.getByTestId("game-table")).toBeVisible();
  await scan(host, "game table");

  // The contract table is one tap away: the contract badge opens the menu, which
  // also holds this device's settings and the rules in brief.
  await host.getByTestId("contract").click();
  const help = host.getByRole("dialog", { name: "Meny" });
  await expect(help).toBeFocused();
  await expect(help.getByTestId("contract-table")).toBeVisible();
  await expect(help.getByRole("switch", { name: "Ljud" })).toBeVisible();
  await expect(help.getByTestId("quick-ref")).toBeVisible();
  await scan(host, "menu");
  await host.keyboard.press("Escape");
  await expect(help).toHaveCount(0);
  await expect(host.getByTestId("contract")).toBeFocused();
  await host.getByRole("button", { name: "Meny", exact: true }).click();
  await host.getByRole("button", { name: "Stäng" }).click();
  await expect(host.getByRole("button", { name: "Meny", exact: true })).toBeFocused();

  // Keyboard play: one tab stop in the hand; arrows move, Space selects.
  const cards = host.getByTestId("hand").getByRole("button");
  await expect(cards).toHaveCount(10);
  await cards.first().focus();
  await host.keyboard.press("ArrowRight");
  await expect(cards.nth(1)).toBeFocused();
  await host.keyboard.press("End");
  await expect(cards.nth(9)).toBeFocused();
  await host.keyboard.press("Space");
  await expect(cards.nth(9)).toHaveAttribute("aria-pressed", "true");
  await host.keyboard.press("Space");
  await expect(cards.nth(9)).toHaveAttribute("aria-pressed", "false");
  await host.keyboard.press("Tab");
  await expect(cards.nth(8)).not.toBeFocused();
  expect(await cards.evaluateAll((els) => els.filter((e) => e.tabIndex === 0).length)).toBe(1);

  await tv.bringToFront();
  await expect(tv.getByTestId("tv-table")).toBeVisible();
  await scan(tv, "TV game");
});
