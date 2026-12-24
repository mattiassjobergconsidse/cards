/** Installable app (ported from brew). Once loaded, Kort starts without a network. */
import { expect, test } from "@playwright/test";

test("installable: a manifest, and the app starts offline once loaded", async ({
  page,
  context,
}) => {
  await page.goto("./#/");
  const manifest = await page.locator('link[rel="manifest"]').getAttribute("href");
  const res = await page.request.get(new URL(manifest ?? "", page.url()).href);
  const json = (await res.json()) as {
    name: string;
    display: string;
    icons: { purpose: string }[];
  };
  expect(json.name).toBe("Kort");
  expect(json.display).toBe("standalone");
  expect(json.icons.some((i) => i.purpose === "maskable")).toBe(true);

  // The service worker has cached the app.
  await expect
    .poll(() => page.evaluate("navigator.serviceWorker.ready.then((r) => r.active?.state)"), {
      timeout: 15_000,
    })
    .toBe("activated");

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Välkommen till bordet" })).toBeVisible();
  // A page that loads its own code chunk works offline too.
  await page.goto("./#/host?net=tabs");
  await expect(page.getByRole("heading", { name: "Välj spel" })).toBeVisible();
  await context.setOffline(false);
});
