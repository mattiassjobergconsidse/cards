/** The style gallery (PLAN.md Phase 8): every card renders, looks and four colours switch. */
import { expect, test } from "@playwright/test";
import { visiblePoint } from "./helpers";

test("the gallery draws the whole deck and switches look and four colours", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("./#/gallery");
  const gallery = page.getByTestId("gallery");
  await expect(gallery.getByRole("img", { name: "hjärter sju" }).first()).toBeVisible();
  await expect(gallery.getByRole("img", { name: "klöver knekt" }).first()).toBeVisible();
  await expect(gallery.getByRole("img", { name: "joker" }).first()).toBeVisible();
  // 52 faces + 2 jokers + a back in the deck panel alone.
  expect(await gallery.locator("svg.card").count()).toBeGreaterThan(55);

  // The illustrated look is the default (owner 2026-12-26); choosing another is remembered.
  await expect(page.locator("html")).toHaveAttribute("data-look", "illustrated");
  await expect(page.getByRole("radio", { name: "Svensk klassisk, illustrerad" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(page.getByRole("radio")).toHaveCount(5);
  await page.getByRole("radio", { name: "Svensk klassisk", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-look", "classic");
  await page.getByRole("radio", { name: /Midnattsblå/ }).click();
  await expect(page.locator("html")).toHaveAttribute("data-look", "midnight");
  await page.reload();
  await expect(page.getByRole("radio", { name: /Midnattsblå/ })).toHaveAttribute(
    "aria-checked",
    "true",
  );

  // Four-colour suits: diamonds turn blue.
  const diamond = gallery.getByRole("img", { name: "ruter fem" }).first();
  const before = await diamond.innerHTML();
  await page.getByRole("switch", { name: /Fyrfärgade kort/ }).click();
  await expect.poll(() => diamond.innerHTML()).not.toBe(before);

  // English names and letters.
  await page.getByRole("button", { name: "English" }).click();
  await expect(gallery.getByRole("img", { name: "seven of hearts" }).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("the hand: tap selects, drag reorders", async ({ page }) => {
  await page.goto("./#/gallery");
  const hand = page.getByTestId("hand").first();
  const three = hand.getByRole("button", { name: "hjärter tre" });
  await expect(three).toHaveAttribute("aria-pressed", "false");
  // Tap the visible edge of the card, as a player would (the next card covers the rest).
  await three.scrollIntoViewIfNeeded();
  const at = await visiblePoint(three);
  await page.mouse.click(at.x, at.y);
  await expect(three).toHaveAttribute("aria-pressed", "true");
  // A chosen card is lifted: find it again before dragging it.
  await page.waitForTimeout(200);
  const from = await visiblePoint(three);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 120, from.y, { steps: 8 });
  await page.mouse.up();
  const names = await hand
    .getByRole("button")
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  expect(names.indexOf("hjärter tre")).toBeGreaterThan(1);
});
