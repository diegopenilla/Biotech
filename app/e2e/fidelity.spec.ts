import { expect, test } from "@playwright/test";
import { parse } from "yaml";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { hexRgb, near, openView, pixel, readMeta, readPack, REPO, screenshotPng } from "./helpers";

const PACK = "atp_synthase_6zqm";
const palette = parse(readFileSync(resolve(REPO, "content/palette.yaml"), "utf8")) as {
  background: string;
  outline: string;
  keys: { id: string; color: string }[];
};
const BG = hexRgb(palette.background);

test.use({ viewport: { width: 900, height: 900 } });

/**
 * Silhouette test: the GPU impostor render (orthographic, flat, no outlines) must
 * match an independent CPU rasterisation of the atom spheres from the same pack.
 * This checks the impostor ray-cast, transforms, radii and buried-atom culling.
 */
test("impostor silhouette matches CPU rasterisation of the atoms", async ({ page }) => {
  await openView(page, "view=side&ortho=1&flat=1&ui=0");
  const view = (await page.evaluate(() => (window as any).__atlas.view)) as {
    target: number[];
    halfHeightA: number;
    viewport: [number, number];
  };
  const png = await screenshotPng(page);
  const [W, H] = view.viewport;
  expect([png.width, png.height]).toEqual([W, H]);

  const pxPerA = H / 2 / view.halfHeightA;
  const [tx, ty] = view.target;
  const ref = new Uint8Array(W * H);
  const pack = readPack(PACK); // all atoms, including the buried ones the renderer culls
  for (let i = 0; i < pack.count; i++) {
    const cx = W / 2 + (pack.xyzr[i * 4] - tx) * pxPerA;
    const cy = H / 2 - (pack.xyzr[i * 4 + 1] - ty) * pxPerA;
    const r = pack.xyzr[i * 4 + 3] * pxPerA;
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(H - 1, Math.ceil(cy + r)); y++) {
      for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(W - 1, Math.ceil(cx + r)); x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
        if (dx * dx + dy * dy <= r * r) ref[y * W + x] = 1;
      }
    }
  }

  let inter = 0, union = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = pixel(png, x, y);
      const drawn = Math.abs(p[0] - BG[0]) + Math.abs(p[1] - BG[1]) + Math.abs(p[2] - BG[2]) > 24 ? 1 : 0;
      const want = ref[y * W + x];
      inter += drawn & want;
      union += drawn | want;
    }
  }
  const iou = inter / union;
  console.log(`silhouette IoU = ${iou.toFixed(4)} over ${union} px`);
  expect(union).toBeGreaterThan(50_000);
  expect(iou).toBeGreaterThanOrEqual(0.98);
});

test("flat render shows every major subunit role in its palette colour", async ({ page }) => {
  await openView(page, "view=side&ortho=1&flat=1&ui=0");
  const png = await screenshotPng(page);
  const roles = ["f1_alpha", "f1_beta", "rotor_stalk", "rotor_c_ring", "stator_peripheral", "proton_channel"];
  const meta = readMeta(PACK);
  const present = new Set(meta.chains.map((c: { role: string }) => c.role));
  for (const id of roles) {
    expect(present.has(id), `${id} in model`).toBe(true);
    const rgb = hexRgb(palette.keys.find((k) => k.id === id)!.color);
    let n = 0;
    for (let y = 0; y < png.height; y += 2) for (let x = 0; x < png.width; x += 2) if (near(pixel(png, x, y), rgb, 3)) n++;
    expect(n, `pixels of ${id}`).toBeGreaterThan(200);
  }
});

test("house style draws outlines", async ({ page }) => {
  await openView(page, "view=side&ui=0");
  const png = await screenshotPng(page);
  const ink = hexRgb(palette.outline);
  let molecule = 0, outline = 0;
  for (let y = 0; y < png.height; y++) {
    for (let x = 0; x < png.width; x++) {
      const p = pixel(png, x, y);
      if (near(p, BG, 6)) continue;
      molecule++;
      if (near(p, ink, 40)) outline++;
    }
  }
  console.log(`outline pixels ${outline} / ${molecule}`);
  expect(molecule).toBeGreaterThan(50_000);
  expect(outline / molecule).toBeGreaterThan(0.01);
});
