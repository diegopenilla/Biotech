import { expect, test } from "@playwright/test";
import { availableEntries, codexIndex, entryJson, hexRgb, openView, screenshotPng, shotPath, waitForLabels } from "./helpers";

/**
 * Page screenshots for human review, with basic sanity checks. They land in
 * test-results/shots/; UPDATE_DOCS=1 npm run test:e2e refreshes docs/codex/ on purpose.
 * Every available entry gets its tour stops; reduced motion makes them deterministic.
 */
const BG = hexRgb(codexIndex().palette.background);
const SHOTS: { name: string; query: string }[] = [];
for (const id of availableEntries()) {
  const entry = entryJson(id);
  const views = new Set<string>();
  entry.tour.forEach((stop: { id: string; view: string }, i: number) => {
    // Named by view; a second stop on the same view is named by its stop id.
    SHOTS.push({ name: `${id}-${views.has(stop.view) ? stop.id : stop.view}`, query: `entry=${id}&stop=${i}` });
    views.add(stop.view);
  });
}
SHOTS.push(
  { name: "atp-synthase-ecoli-membrane-slice", query: "entry=atp-synthase&stop=2&variant=ecoli" },
  { name: "atp-synthase-chloroplast-membrane-slice", query: "entry=atp-synthase&stop=2&variant=chloroplast" },
  { name: "atp-synthase-residues", query: "entry=atp-synthase&lod=1" },
);

test.use({ viewport: { width: 1440, height: 900 } });
test.beforeEach(async ({ page }) => page.emulateMedia({ reducedMotion: "reduce" }));

for (const shot of SHOTS) {
  test(`page: ${shot.name}`, async ({ page }) => {
    const errors: string[] = [];
    await openView(page, shot.query, errors);
    await waitForLabels(page);
    const png = await screenshotPng(page, shotPath(shot.name));
    // Right of the ledger, the specimen must cover a real share of the page.
    let drawn = 0;
    for (let y = 0; y < png.height; y += 4) {
      for (let x = 600; x < png.width; x += 4) {
        const i = (y * png.width + x) * 4;
        if (Math.abs(png.data[i] - BG[0]) + Math.abs(png.data[i + 1] - BG[1]) + Math.abs(png.data[i + 2] - BG[2]) > 24) drawn++;
      }
    }
    expect(drawn).toBeGreaterThan(4000);
    expect(await page.locator("svg.leaders g").count()).toBeGreaterThanOrEqual(3);
    expect(errors).toEqual([]);
  });
}

test("phone layout: specimen on top, notes as a bottom sheet", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors: string[] = [];
  await openView(page, "entry=atp-synthase", errors);
  await waitForLabels(page);
  await screenshotPng(page, shotPath("phone"));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  // The top bar sits above the specimen, not over it.
  const bar = (await page.locator(".topbar").boundingBox())!;
  const specimen = (await page.locator(".page-right").boundingBox())!;
  expect(bar.y).toBe(0);
  expect(specimen.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1);
  const sheet = page.locator(".page-left");
  const closed = (await sheet.boundingBox())!.height;
  await page.locator(".sheet-handle").click();
  await expect.poll(async () => (await sheet.boundingBox())!.height).toBeGreaterThan(closed * 1.8);
  expect(errors).toEqual([]);
});

test("Enter VR starts an emulated XR session and keeps rendering", async ({ page }) => {
  const errors: string[] = [];
  await openView(page, "entry=atp-synthase&xremu=1", errors);
  await page.getByRole("button", { name: "Enter VR" }).click();
  await expect(page.locator('body[data-xr="1"]')).toBeAttached({ timeout: 60_000 });
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  await screenshotPng(page, shotPath("xr-emulated"));
  expect(errors).toEqual([]);
});
