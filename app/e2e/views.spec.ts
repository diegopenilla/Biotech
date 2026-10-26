import { expect, test } from "@playwright/test";
import { resolve } from "node:path";
import { openView, REPO, screenshotPng } from "./helpers";

/**
 * Canonical views. Screenshots are written to docs/m0/ for human review — the
 * visual go/no-go for the fidelity spike — and checked for obvious failures here.
 */
const SHOTS = [
  { name: "side", query: "stop=0" },
  { name: "f1-slice", query: "stop=1" },
  { name: "membrane-slice", query: "stop=2" },
  { name: "ecoli-membrane-slice", query: "stop=2&entity=atp_synthase_ecoli" },
  { name: "chloroplast-membrane-slice", query: "stop=2&entity=atp_synthase_chloroplast" },
  { name: "residues-side", query: "stop=0&lod=1" },
];

test.use({ viewport: { width: 1440, height: 900 } });

for (const shot of SHOTS) {
  test(`view: ${shot.name}`, async ({ page }) => {
    const errors: string[] = [];
    await openView(page, shot.query, errors);
    const png = await screenshotPng(page, resolve(REPO, "docs/m0", `${shot.name}.png`));
    // Right of the panel, the molecule must cover a real share of the canvas.
    let drawn = 0;
    for (let y = 0; y < png.height; y += 4) {
      for (let x = 400; x < png.width; x += 4) {
        const i = (y * png.width + x) * 4;
        if (Math.abs(png.data[i] - 0xf3) + Math.abs(png.data[i + 1] - 0xee) + Math.abs(png.data[i + 2] - 0xe4) > 24) drawn++;
      }
    }
    expect(drawn).toBeGreaterThan(4000);
    expect(errors).toEqual([]);
  });
}

test("Enter VR starts an emulated XR session and keeps rendering", async ({ page }) => {
  const errors: string[] = [];
  await openView(page, "stop=0&xremu=1", errors);
  await page.getByRole("button", { name: "Enter VR" }).click();
  await expect(page.locator('body[data-xr="1"]')).toBeAttached({ timeout: 60_000 });
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  await screenshotPng(page, resolve(REPO, "docs/m0", "xr-emulated.png"));
  expect(errors).toEqual([]);
});
