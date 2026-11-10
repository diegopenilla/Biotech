import { expect, test, type Page } from "@playwright/test";
import { openView } from "./helpers";

/**
 * When the network is slow or something fails, the page never goes blank: the ledger stays, the
 * specimen's place shows its ink drawing (pulsing while it loads, still where the browser can't
 * draw in 3D), the atoms follow the residue beads, and a fetch that fails says so calmly with
 * Try again, never a raw error.
 */

test.use({ viewport: { width: 1440, height: 900 } });

const ENTRY = "/?persist=0&entry=hemoglobin";

/** A browser with no WebGL at all (blocked by policy, or no usable graphics driver). */
const withoutWebGL = (page: Page) =>
  page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return /webgl/.test(type) ? null : (get as (...a: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof get;
  });

/** Hold every request matching `re` until the returned function is called. */
async function hold(page: Page, re: RegExp): Promise<() => Promise<void>> {
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route(re, async (route) => {
    await held;
    await route.continue().catch(() => undefined);
  });
  return async () => {
    release();
    await page.unroute(re);
  };
}

test("while the pack loads, the entry's ink drawing pulses where the model will be, and nothing moves when it arrives", async ({ page }) => {
  const release = await hold(page, /\.spk/);
  await page.goto(ENTRY);
  const plate = page.locator(".waiting .ink-plate.pulse");
  await expect(plate.locator("img")).toBeVisible();
  await expect(plate.locator(".ink-plate-caption")).toBeVisible();
  await expect(page.locator(".ledger h1")).toBeVisible();
  // The dock and the turnaround strip are already in place (the dock can't be used yet).
  const dock = await page.locator(".waiting .dock").boundingBox();
  const strip = await page.locator(".waiting .orbit-strip").boundingBox();
  expect(await page.locator(".waiting [inert] .dock").count()).toBe(1);
  await release();
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  await expect(page.locator(".specimen[data-drawn] .specimen-canvas")).toHaveCSS("opacity", "1");
  const after = { dock: await page.locator(".dock").boundingBox(), strip: await page.locator(".orbit-strip").boundingBox() };
  expect(Math.abs(after.dock!.y - dock!.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(after.dock!.height - dock!.height)).toBeLessThanOrEqual(1);
  expect(Math.abs(after.strip!.y - strip!.y)).toBeLessThanOrEqual(2);
  // The plate is gone once the canvas has dissolved in over it.
  await expect(page.locator(".ink-plate")).toHaveCount(0);
});

test("on a slow connection the residue beads are drawn first, then the atoms, with how far they have come", async ({ page }) => {
  const release = await hold(page, /l0\.spk/);
  await page.goto(ENTRY);
  // The beads are drawn while the atoms are held back; the page isn't "ready" until the atoms are.
  await expect(page.locator(".specimen[data-drawn] .specimen-canvas")).toBeVisible();
  await expect(page.locator(".inking")).toBeVisible();
  await expect(page.locator(".dock [role='radio'][aria-checked='true']").filter({ hasText: "Atoms" })).toHaveCount(1);
  expect(await page.locator("body").getAttribute("data-ready")).not.toBe("1");
  // Slow the line to a trickle, so the percentage can be read as the atoms arrive.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: 24_000, uploadThroughput: 24_000 });
  await release();
  await expect(page.locator(".inking .pct")).toHaveText(/^\d+\s?%$/);
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  await expect(page.locator(".inking")).toHaveCount(0);
});

test("a specimen that doesn't arrive says so calmly, and Try again fetches it", async ({ page }) => {
  await page.route(/\.spk/, (route) => route.abort());
  await page.goto(ENTRY);
  const plate = page.locator(".waiting .ink-plate");
  await expect(plate.locator(".retry")).toBeVisible();
  await expect(plate).not.toContainText(/Error|Failed|HTTP/);
  await expect(page.locator(".ledger h1")).toBeVisible();
  await page.unroute(/\.spk/);
  await plate.locator(".retry").click();
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  await expect(page.locator(".specimen[data-drawn] .specimen-canvas")).toBeVisible();
  await expect(page.locator(".retry")).toHaveCount(0);
});

test("if the codex can't be read, the opening says so and Try again opens it", async ({ page }) => {
  await page.route(/codex\/en\/index\.json/, (route) => route.abort());
  await page.goto("/?persist=0");
  await expect(page.locator(".boot .retry")).toBeVisible();
  await expect(page.locator(".boot")).not.toContainText(/Error|Failed/);
  await page.unroute(/codex\/en\/index\.json/);
  await page.locator(".boot .retry").click();
  await expect(page.locator(".home")).toBeVisible();
});

test("without WebGL the page shows the ink drawings, with the ledger, the lesson, the turnaround and page turns intact", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const packs: string[] = [];
  page.on("request", (r) => /\.spk/.test(r.url()) && packs.push(r.url()));
  await withoutWebGL(page);
  await page.goto(ENTRY);
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  const plate = page.locator(".ink-only .ink-plate");
  await expect(plate.locator("img")).toBeVisible();
  await expect(plate.locator(".ink-plate-caption")).toContainText("WebGL");
  expect(await plate.locator("img").evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator("canvas")).toHaveCount(0);
  await expect(page.locator(".ledger h1")).toBeVisible();
  await expect(page.locator(".stats")).toBeVisible(); // measured from meta.json, which still loads
  expect(packs, "no atoms are fetched for a model that can't be drawn").toEqual([]);

  // The turnaround turns the drawing.
  const study = page.locator(".study").nth(2);
  await study.click();
  await expect(page.locator(".ink-only")).toHaveAttribute("data-view", (await study.getAttribute("data-view"))!);
  // The lesson goes on.
  await page.locator("[data-action='begin']").click();
  await expect(page.locator(".narrative")).toBeVisible();
  // So do page turns.
  const next = page.locator(".pager-link[data-action='next'][href]");
  const id = await next.getAttribute("data-entry");
  await next.click();
  await page.waitForURL((url) => url.searchParams.get("entry") === id);
  await expect(page.locator(".ink-only .ink-plate img")).toBeVisible();
  expect(errors).toEqual([]);
});

test("a graphics context that is lost and doesn't come back gives way to the ink drawing", async ({ page }) => {
  await openView(page, "entry=hemoglobin");
  await page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>(".specimen-canvas canvas")!;
    canvas.getContext("webgl2")!.getExtension("WEBGL_lose_context")!.loseContext();
  });
  await expect(page.locator(".ink-only .ink-plate img")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(".ledger h1")).toBeVisible();
  await expect(page.locator(".orbit-strip .study").first()).toBeVisible();
});
