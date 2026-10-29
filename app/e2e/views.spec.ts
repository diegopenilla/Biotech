import { expect, test } from "@playwright/test";
import {
  availableEntries, codexIndex, cutHash, entryJson, hexRgb, openView, readMeta, screenshotPng, shotPath, waitForLabels,
} from "./helpers";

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
  // The opening view again, drawn in the Illustration style.
  SHOTS.push({ name: `${id}-${entry.tour[0].view}-illustration`, query: `entry=${id}&stop=0#look=illustration` });
}

/** The opening view cut halfway in, facing the camera, as the Cut tool makes it. */
function cutShot(id: string) {
  const entry = entryJson(id);
  const pack = entry.variants[0].pack.replace(/^packs\//, "").replace(/\/$/, "");
  const view = readMeta(pack).views.find((v: { id: string }) => v.id === entry.tour[0].view);
  return { name: `${id}-${view.id}-cut`, query: `entry=${id}&stop=0#${cutHash(pack, view.direction, 0.5).hash}` };
}

SHOTS.push(
  { name: "atp-synthase-ecoli-membrane-slice", query: "entry=atp-synthase&stop=2&variant=ecoli" },
  { name: "atp-synthase-chloroplast-membrane-slice", query: "entry=atp-synthase&stop=2&variant=chloroplast" },
  { name: "atp-synthase-residues", query: "entry=atp-synthase&lod=1" },
  cutShot("rna-polymerase-ii"),
  cutShot("nucleosome"),
  cutShot("hemoglobin"),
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

for (const query of ["entry=dna&stop=0", "entry=trna&stop=0", "entry=atp-synthase&stop=0"]) {
  test(`framing keeps the model clear of the dock and the scale ruler (${query})`, async ({ page }) => {
    await openView(page, query);
    await waitForLabels(page);
    const box = async (sel: string) => (await page.locator(sel).boundingBox())!;
    const [canvas, dock, ruler] = [await box(".specimen-canvas"), await box(".dock"), await box(".scale")];
    // The drawing alone: hide what is laid over it, then find its extent on the paper.
    await page.addStyleTag({ content: ".dock, .scale, .leaders { visibility: hidden !important; }" });
    const png = await screenshotPng(page);
    let top = Infinity, bottom = -Infinity;
    for (let y = Math.ceil(canvas.y); y < canvas.y + canvas.height; y++) {
      for (let x = Math.ceil(canvas.x); x < canvas.x + canvas.width; x += 2) {
        const i = (y * png.width + x) * 4;
        if (Math.abs(png.data[i] - BG[0]) + Math.abs(png.data[i + 1] - BG[1]) + Math.abs(png.data[i + 2] - BG[2]) > 24) {
          top = Math.min(top, y);
          bottom = Math.max(bottom, y);
        }
      }
    }
    expect(top, "model below the dock").toBeGreaterThanOrEqual(dock.y + dock.height);
    expect(bottom, "model above the scale ruler").toBeLessThanOrEqual(ruler.y);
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
  // The cut slider fits at the foot of the specimen, above the studies strip.
  await page.locator(".dock [data-action='cut']").click();
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  await waitForLabels(page);
  await screenshotPng(page, shotPath("phone-cut"));
  const cut = (await page.locator(".cut-bar").boundingBox())!;
  const strip = (await page.locator(".orbit-strip").boundingBox())!;
  expect(cut.x).toBeGreaterThanOrEqual(0);
  expect(cut.x + cut.width).toBeLessThanOrEqual(390);
  expect(cut.y + cut.height).toBeLessThanOrEqual(strip.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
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
