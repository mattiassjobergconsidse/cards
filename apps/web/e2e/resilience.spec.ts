/**
 * Phase 12 (ported from brew): when things go wrong in a Hollywood game — a
 * device on another version, a player's or the host's tab reloading during a
 * buy question or after a meld, the host's phone frozen in a pocket, and the
 * host's phone disappearing for good (host migration).
 */
import { expect, type Page, test } from "@playwright/test";
import { createRoom, join, NAMES } from "./helpers";
import { playUntil, start, uiMove, visible } from "./play";

/** How many cards the discard pile shows on this tab. */
async function discardCount(p: Page): Promise<number> {
  const text = (await p.getByTestId("pile-discard").textContent()) ?? "";
  return Number(text.match(/(\d+)\s*$/)?.[1] ?? Number.NaN);
}

/** Cards in this tab's own hand. */
const handCount = (p: Page) => p.getByTestId("hand").getByRole("button").count();

/** Move one tab at a time (in seat order) until `done`; unlike playUntil, stops between tabs. */
async function stepUntil(pages: readonly Page[], done: () => Promise<boolean>, max = 600) {
  for (let i = 0; i < max; i++)
    for (const p of pages) {
      if (await done()) return;
      if (!(await uiMove(p))) await p.waitForTimeout(50);
    }
  throw new Error("stepUntil: never done");
}

/** Play on until a discard has been made after `before` on every tab (the game really went on). */
async function playsOn(pages: readonly Page[], before: number) {
  await playUntil(pages, async () => (await discardCount(pages[0] as Page)) > before, 400);
  const after = await discardCount(pages[0] as Page);
  expect(after).toBeGreaterThan(before);
  for (const p of pages) await expect.poll(() => discardCount(p), { timeout: 20_000 }).toBe(after);
}

/** Play until a player other than the host is to draw, and return that tab. */
async function nonHostToDraw(pages: readonly Page[]): Promise<Page> {
  const others = pages.slice(1);
  let drawer: Page | undefined;
  await stepUntil(pages, async () => {
    for (const p of others) if (await visible(p, "Dra från högen")) drawer = p;
    return drawer !== undefined;
  });
  return drawer as Page;
}

test("a device on another version is turned away with a clear message", async ({ context }) => {
  const { host, link } = await createRoom(context);
  const old = await context.newPage();
  // Only the test transport lets a link pretend to be another build.
  await old.goto(`${link}&build=old-build`);
  await old.getByLabel("Ditt namn").fill("Bo");
  await old.getByRole("button", { name: "Gå med" }).click();
  await expect(
    old.getByText("Värden kör en annan version av spelet. Ladda om sidan."),
  ).toBeVisible();
  await expect(host.getByRole("heading", { name: "Spelare (1 av 6)" })).toBeVisible();
});

test("a player's tab reloads during a buy question and carries on in the same seat", async ({
  context,
}) => {
  test.setTimeout(120_000);
  const pages = await start(context);
  const drawer = await nonHostToDraw(pages);
  const other = pages.slice(1).find((p) => p !== drawer) as Page;
  const cards = await handCount(other);
  const before = await discardCount(pages[0] as Page);

  await drawer.getByRole("button", { name: "Dra från högen" }).click();
  await expect(other.getByTestId("buy-bar")).toBeVisible();
  await other.reload();
  // Back in the same seat with the same hand.
  await expect(other.getByTestId("game-table")).toBeVisible();
  await expect.poll(() => handCount(other)).toBe(cards);
  await playsOn(pages, before);
});

test("the host's tab reloads during a buy question: the game is restored and goes on", async ({
  context,
}) => {
  test.setTimeout(120_000);
  const pages = await start(context);
  const host = pages[0] as Page;
  const drawer = await nonHostToDraw(pages);
  const hostCards = await handCount(host);
  const before = await discardCount(host);

  await drawer.getByRole("button", { name: "Dra från högen" }).click();
  await expect(host.getByTestId("buy-bar")).toBeVisible();
  await host.reload();
  // Restored from the game saved on this device; the others reconnect by themselves.
  await expect(host.getByTestId("game-table")).toBeVisible();
  await expect.poll(() => handCount(host)).toBe(hostCards);
  await playsOn(pages, before);
});

test("the host's phone is put away during a buy question (page frozen) and comes back", async ({
  context,
}) => {
  test.setTimeout(120_000);
  const pages = await start(context);
  const host = pages[0] as Page;
  const drawer = await nonHostToDraw(pages);
  const others = pages.slice(1).filter((p) => p !== drawer);
  const before = await discardCount(host);

  await drawer.getByRole("button", { name: "Dra från högen" }).click();
  await expect(host.getByTestId("buy-bar")).toBeVisible();
  // What Android does to a hidden tab: it freezes it, so no code runs (pausing the
  // page's scripts in the debugger has the same effect here).
  const cdp = await context.newCDPSession(host);
  await cdp.send("Debugger.enable");
  await cdp.send("Debugger.pause");
  // The others answer meanwhile; nothing can be decided without the host.
  for (const p of others) await uiMove(p);
  await drawer.waitForTimeout(8000);
  await expect(drawer.getByTestId("buy-bar")).toBeVisible();

  await cdp.send("Debugger.resume");
  await host.bringToFront();
  // The buy question is settled once the host is back, and play goes on.
  await expect(drawer.getByTestId("buy-bar")).toBeHidden({ timeout: 30_000 });
  await playsOn(pages, before);
});

test("@long the host's tab reloads while a player is laying down: the meld lands and survives", async ({
  context,
}) => {
  test.setTimeout(600_000);
  const pages = await start(context);
  const host = pages[0] as Page;
  const melds = (p: Page) => p.getByTestId("table-melds").locator("[data-zone]");
  // Play until a player other than the host can lay down the contract. Only the
  // player in turn can, so each tab is checked just before it moves.
  let melder: Page | undefined;
  for (let i = 0; i < 5000 && !melder; i++)
    for (const p of pages) {
      if (p !== host && (await visible(p, "Lägg ut kontraktet"))) {
        melder = p;
        break;
      }
      if (!(await uiMove(p))) await p.waitForTimeout(30);
    }
  const m = melder as Page;
  await m.getByRole("button", { name: "Lägg ut kontraktet" }).click();
  const builder = m.getByTestId("meld-builder");
  await builder.getByRole("button", { name: "Föreslå" }).click();
  const before = await melds(host).count();

  // The host's tab reloads while the meld is half built.
  await host.reload();
  await expect(host.getByTestId("game-table")).toBeVisible();
  await builder.getByRole("button", { name: "Lägg ut", exact: true }).click();
  await expect(builder).toBeHidden({ timeout: 30_000 });
  await expect.poll(() => melds(host).count(), { timeout: 30_000 }).toBeGreaterThan(before);
  const laid = await melds(host).count();

  // And the melds are kept when the host's tab reloads again.
  await host.reload();
  await expect(host.getByTestId("game-table")).toBeVisible();
  await expect(melds(host)).toHaveCount(laid);
  await playsOn(pages, await discardCount(host));
});

test("@long the host's phone disappears: the next player's phone takes over and the game goes on", async ({
  context,
}) => {
  test.setTimeout(180_000);
  const pages = await start(context);
  const [host, bo, cyrillia, di] = pages as [Page, Page, Page, Page];
  // Close the host while Bo is about to play, so the game needs nothing from Ada's seat yet.
  await stepUntil(pages, async () => visible(bo, "Dra från högen"));
  // Give the host time to send Bo (the successor) its latest backup.
  await host.waitForTimeout(2500);
  const boCards = await handCount(bo);

  await host.close();
  // A closed tab says no goodbye: the players notice within the silence limit.
  for (const p of [bo, cyrillia, di])
    await expect(p.getByText("Tappade anslutningen – försöker igen …")).toBeVisible({
      timeout: 20_000,
    });
  // Bo's phone becomes the host, says so on the game screen, and keeps the game.
  await expect(bo.getByTestId("handover")).toContainText("Värden försvann", { timeout: 45_000 });
  expect(bo.url()).toContain("#/host?");
  await expect.poll(() => handCount(bo)).toBe(boCards);
  await bo.getByTestId("handover").getByRole("button", { name: "Okej" }).click();
  await expect(bo.getByTestId("handover")).toHaveCount(0);
  // The others reconnect to Bo by themselves, in their seats.
  for (const p of [cyrillia, di])
    await expect(p.getByText("Tappade anslutningen – försöker igen …")).toHaveCount(0, {
      timeout: 40_000,
    });
  // Bo plays his turn, and Cyrillia sees his discard.
  const before = await discardCount(cyrillia);
  await bo.getByRole("button", { name: "Dra från högen" }).click();
  await stepUntil([bo, cyrillia, di], async () => (await discardCount(bo)) > before);
  await expect.poll(() => discardCount(cyrillia), { timeout: 20_000 }).toBe(before + 1);
});

test("a player's phone is gone: the host lets the computer play the seat, and it is handed back", async ({
  context,
}) => {
  test.setTimeout(180_000);
  // Only the test transport lets the host page's link shorten the 2-minute limit (here 4 s).
  const host = await context.newPage();
  await host.goto("./#/host?net=tabs&standIn=4000");
  await host.getByRole("radio", { name: /Hollywood/ }).click();
  await host.getByLabel("Ditt namn").fill(NAMES[0]);
  await host.getByRole("button", { name: "Skapa spel" }).click();
  const link = (await host
    .getByRole("button", { name: "Kopiera länk" })
    .getAttribute("data-link")) as string;
  const [bo, cyrillia, di] = [
    await join(context, link, "Bo"),
    await join(context, link, "Cyrillia"),
    await join(context, link, "Di"),
  ];
  await host.getByRole("button", { name: "Starta spelet" }).click();
  for (const p of [host, bo, cyrillia, di]) await expect(p.getByTestId("game-table")).toBeVisible();

  // Cyrillia's phone is gone.
  await cyrillia.goto("about:blank");
  const offer = host.getByTestId("stand-ins");
  await expect(offer).toContainText("Cyrillia har varit borta", { timeout: 30_000 });
  // Only the host gets the choice.
  await expect(bo.getByTestId("stand-ins")).toHaveCount(0);
  await offer.getByRole("button", { name: "Låt datorn spela för Cyrillia" }).click();
  await expect(offer).toContainText("Datorn spelar för Cyrillia");
  const seat = (p: Page) => p.getByRole("region", { name: /^Cyrillia:/ });
  await expect(seat(bo)).toContainText("datorn spelar");

  // The game goes on through Cyrillia's turn without her (her seat's turn marker comes and goes).
  let seenHer = false;
  await playUntil([host, bo, di], async () => {
    const hers = (await seat(host).getAttribute("data-turn", { timeout: 3000 })) !== null;
    if (hers) seenHer = true;
    return seenHer && !hers;
  });
  expect(seenHer).toBe(true);

  // She is back: the computer stops and the seat is hers again.
  await cyrillia.goto(link);
  await expect(cyrillia.getByTestId("game-table")).toBeVisible({ timeout: 30_000 });
  await expect(seat(bo)).not.toContainText("datorn spelar", { timeout: 20_000 });
  await expect(host.getByTestId("stand-ins")).toHaveCount(0);
  await expect(cyrillia.getByTestId("hand").getByRole("button").first()).toBeVisible();
});
