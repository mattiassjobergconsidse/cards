/**
 * The Phase 7 lobby in one browser: tabs talk over BroadcastChannel
 * (`net=tabs`), so no WebRTC or relays are needed. The real four-phone check
 * on the deployed site is manual (PLAN.md Phase 7 acceptance).
 */
import { expect, type Page, test } from "@playwright/test";
import { createRoom, fullRoom, join } from "./helpers";

test("four tabs make a Hollywood room, the host sets it up and starts", async ({ context }) => {
  const [a, b, c, d] = (await fullRoom(context, 4)) as [Page, Page, Page, Page];
  const start = a.getByRole("button", { name: "Starta spelet" });

  // The invite: QR code, the typed code and the link.
  await expect(a.getByRole("img", { name: "Skanna för att gå med" })).toBeVisible();
  await expect(a.getByTestId("join-code")).toHaveText(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){3}$/);

  // Settings: the dealer, the answer time and the jokers; players see them read-only.
  await a.getByLabel("Första giv").selectOption({ label: "Cyrillia" });
  await a.getByLabel("Tid att svara på köp").selectOption({ label: "Vänta på alla" });
  await a.getByLabel("Jokrar i leken").selectOption({ label: "6" });
  await expect(b.getByText("Cyrillia", { exact: true }).last()).toBeVisible();
  await expect(b.getByText("Vänta på alla")).toBeVisible();
  await expect(b.getByLabel("Första giv")).toHaveCount(0);

  // House rules, generated from the game: change one, see it everywhere, reset.
  await a.getByText("Husregler").click();
  await a.getByRole("combobox", { name: "Stege runt hörnet" }).selectOption({ label: "På" });
  await expect(c.getByText("1 ändrade")).toBeVisible();
  await a.getByRole("button", { name: "Återställ till standard" }).click();
  await expect(c.getByText("Allt standard")).toBeVisible();
  // The featured jokers rule is kept by the reset.
  await expect(a.getByLabel("Jokrar i leken")).toHaveValue("6");

  // Someone not ready blocks the start.
  await d.getByRole("button", { name: "Vänta, inte redo" }).click();
  await expect(start).toBeDisabled();
  await d.getByRole("button", { name: "Jag är redo" }).click();
  await expect(start).toBeEnabled();
  await start.click();

  // Every tab moves to the game table; Cyrillia dealt, so Di (on her left) plays first.
  for (const p of [a, b, c]) {
    await expect(p.getByTestId("contract")).toContainText("Omgång 1 av 6");
    await expect(p.getByTestId("status")).toHaveText("Di spelar");
  }
  await expect(d.getByTestId("status")).toContainText("Du är på tur");
});

test("a computer player fills a seat; seats can be reordered", async ({ context }) => {
  const { host, link } = await createRoom(context, "Ada");
  const bo = await join(context, link, "Bo", false);
  await expect(bo.getByRole("heading", { name: "Spelare (2 av 6)" })).toBeVisible();
  await host.getByLabel("Nivå").selectOption({ label: "Lätt" });
  await host.getByRole("button", { name: "Lägg till datorspelare" }).click();
  await expect(bo.getByText("Dator 1")).toBeVisible();
  await expect(bo.getByText("Dator · Lätt")).toBeVisible();
  await host.getByRole("button", { name: "Flytta upp Bo" }).click();
  await expect(bo.locator("ol li").first()).toContainText("Bo");
  await host.getByRole("button", { name: "Ta bort Dator 1" }).click();
  await expect(bo.getByText("Dator 1")).toHaveCount(0);
});

test("the join form refuses a taken name", async ({ context }) => {
  const { link } = await createRoom(context, "Ada");
  const b = await context.newPage();
  await b.goto(link);
  await b.getByLabel("Ditt namn").fill("ada");
  await expect(b.getByText("Det namnet finns redan i det här spelet.")).toBeVisible();
  await expect(b.getByRole("button", { name: "Gå med" })).toBeDisabled();
});

test("start screen: language switch, invalid code, bad join link", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("button", { name: "Create game" })).toBeVisible();
  await page.getByLabel("Game code").fill("NOPE");
  await page.getByRole("button", { name: "Join", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("16 characters");
  await page.getByRole("button", { name: "Create game" }).click();
  await expect(page.getByRole("radio", { name: /Hollywood/ })).toContainText("4–6 players");
  await page.getByRole("button", { name: "Svenska" }).click();
  await page.goto("./#/join?r=BAD&k=x");
  await expect(page.getByText("Länken fungerar inte")).toBeVisible();
});

test("a reloaded host tab resumes its room", async ({ context }) => {
  const { host, link } = await createRoom(context, "Ada");
  await join(context, link, "Bo");
  await host.reload();
  await expect(host.getByRole("heading", { name: "Spelare (2 av 6)" })).toBeVisible();
  await expect(host.getByRole("list").getByText("Bo", { exact: true })).toBeVisible();
});
