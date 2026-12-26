/**
 * Shared steps for the browser tests (ported from brew): make a room, join
 * it, get ready. All tabs live in one browser context: the test transport is
 * BroadcastChannel (`net=tabs`), which only reaches tabs of the same browser
 * profile, so each "device" is its own tab with its own player token.
 */
import { type BrowserContext, expect, type Locator, type Page } from "@playwright/test";

export const NAMES = ["Ada", "Bo", "Cyrillia", "Di", "Eva", "Fred"] as const;

/** The host picks a game and creates a room in a new tab; returns the tab and the join link. */
export async function createRoom(
  context: BrowserContext,
  name = "Ada",
  game = "Hollywood",
): Promise<{ host: Page; link: string }> {
  const host = await context.newPage();
  await host.goto("./#/?net=tabs");
  await host.getByRole("button", { name: "Skapa spel" }).click();
  await host.getByRole("radio", { name: new RegExp(game) }).click();
  await host.getByLabel("Ditt namn").fill(name);
  await host.getByRole("button", { name: "Skapa spel" }).click();
  const link = await host.getByRole("button", { name: "Kopiera länk" }).getAttribute("data-link");
  return { host, link: link as string };
}

/** A player joins through the link in a new tab (and gets ready). */
export async function join(
  context: BrowserContext,
  link: string,
  name: string,
  ready = true,
): Promise<Page> {
  const page = await context.newPage();
  await page.goto(link);
  await page.getByLabel("Ditt namn").fill(name);
  await page.getByRole("button", { name: "Gå med" }).click();
  if (ready) await page.getByRole("button", { name: "Jag är redo" }).click();
  return page;
}

/** A room with `players` tabs (the host first), everyone ready; Hollywood unless `game` says. */
export async function fullRoom(
  context: BrowserContext,
  players = 4,
  game:
    | "Hollywood"
    | "Skitgubbe"
    | "Vändåtta"
    | "Hjärter"
    | "31"
    | "Plump"
    | "Byggkasino" = "Hollywood",
): Promise<Page[]> {
  // "31" also appears in other games' descriptions: match the name at the start.
  const { host, link } = await createRoom(context, NAMES[0], game === "31" ? "^31" : game);
  const pages = [host];
  for (let i = 1; i < players; i++) pages.push(await join(context, link, NAMES[i] as string));
  const max = {
    Hollywood: 6,
    Skitgubbe: 4,
    Vändåtta: 8,
    Hjärter: 5,
    "31": 8,
    Plump: 8,
    Byggkasino: 4,
  }[game];
  await expect(host.getByRole("heading", { name: `Spelare (${players} av ${max})` })).toBeVisible();
  return pages;
}

/**
 * A point (page coordinates) where a tap really lands on this element: in a
 * fanned hand the cards are tilted and overlap, so most of a card's bounding
 * box is its neighbours or empty felt.
 */
export async function visiblePoint(el: Locator): Promise<{ x: number; y: number }> {
  const point = await el.evaluate((target) => {
    const box = target.getBoundingClientRect();
    for (let fy = 0.5; fy < 1; fy += 0.1)
      for (let fx = 0.05; fx < 1; fx += 0.05) {
        const x = box.left + box.width * fx;
        const y = box.top + box.height * fy;
        const hit = target.ownerDocument.elementFromPoint(x, y);
        if (hit && target.contains(hit)) return { x, y };
      }
    return null;
  });
  if (!point) throw new Error("no visible point on the element");
  return point;
}
