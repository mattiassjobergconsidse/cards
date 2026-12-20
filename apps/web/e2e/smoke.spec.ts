import { expect, test } from "@playwright/test";

test("home page renders the start screen", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("./");
  await expect(page).toHaveTitle("Kort");
  await expect(page.getByRole("heading", { level: 1, name: "Kort" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Skapa spel" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Gå med i spel" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("hash routes switch pages", async ({ page }) => {
  await page.goto("./#/gallery");
  await expect(page.getByRole("heading", { name: "Stilgalleri" })).toBeVisible();
  await page.goto("./#/join?r=ABCDEFGH01&k=ABCDEFGH01MNPQRS");
  await expect(page.getByRole("heading", { name: "Gå med i spel" })).toBeVisible();
  await page.goto("./#/nope");
  await expect(page.getByRole("heading", { name: "404" })).toBeVisible();
});
