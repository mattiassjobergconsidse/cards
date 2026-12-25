/**
 * Phase 11: the hand fan stays smooth with 18 cards on a slow phone. The CPU
 * is slowed 4× (roughly a mid-range Android) and a card is dragged across the
 * gallery's 18-card hand; the frames the browser paints meanwhile are timed.
 * The gallery's other panels are removed first, keeping the hand and the
 * table panel (seats, piles, melds), so the page holds about what a game
 * table does (PLAN.md Phase 11b: the fan and a full table stay smooth). This container draws
 * without a GPU, which a phone has, so the numbers are on the safe side.
 */
import { expect, test } from "@playwright/test";
import { visiblePoint } from "./helpers";

test("an 18-card hand drags smoothly on a 4× slower CPU", async ({ page }, info) => {
  test.skip(info.project.name !== "phone", "one phone profile is enough");
  await page.goto("./#/gallery");
  const hand = page.getByTestId("hand").first();
  await expect(hand.getByRole("button")).toHaveCount(18);
  await page.evaluate(`(() => {
    const hand = document.querySelector('[data-testid="hand"]');
    const table = document.querySelector('[data-testid="pile-stock"]');
    let panel = hand;
    while (panel.parentElement && panel.parentElement.children.length < 3) panel = panel.parentElement;
    for (const el of [...panel.parentElement.children])
      if (!el.contains(hand) && !el.contains(table)) el.remove();
  })()`);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });

  const card = hand.getByRole("button").first();
  await card.scrollIntoViewIfNeeded();
  const at = await visiblePoint(card);
  // Time every painted frame while the drag runs.
  await page.evaluate(`(() => {
    window.__frames = [];
    let last = performance.now();
    const tick = (now) => { window.__frames.push(now - last); last = now; if (!window.__stop) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  })()`);
  // Raw input events (not page.mouse): Playwright's own work per action would be
  // slowed 4× too and swamp what is being measured.
  const mouse = (
    type: "mousePressed" | "mouseMoved" | "mouseReleased",
    x: number,
    buttons: number,
  ) =>
    cdp.send("Input.dispatchMouseEvent", {
      type,
      x,
      y: at.y,
      button: "left",
      buttons,
      clickCount: type === "mouseMoved" ? 0 : 1,
    });
  await mouse("mousePressed", at.x, 1);
  for (let i = 1; i <= 40; i++) await mouse("mouseMoved", at.x + i * 6, 1);
  await mouse("mouseReleased", at.x + 240, 0);
  // The drag moved the first card to another place in the hand.
  await expect(hand.getByRole("button").first()).not.toHaveAccessibleName("hjärter tre");
  const frames = (await page.evaluate(
    `(() => { window.__stop = true; return window.__frames.slice(2); })()`,
  )) as number[];
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });

  const sorted = [...frames].sort((a, b) => a - b);
  const p90 = sorted[Math.floor(sorted.length * 0.9)] ?? 0;
  const mean = frames.reduce((a, b) => a + b, 0) / Math.max(1, frames.length);
  console.log(`frames ${frames.length}, mean ${mean.toFixed(1)} ms, p90 ${p90.toFixed(1)} ms`);
  expect(frames.length).toBeGreaterThan(20);
  // At least 30 frames a second on average, and no long stalls, on a slow phone.
  expect(mean).toBeLessThan(34);
  expect(p90).toBeLessThan(67);
});
