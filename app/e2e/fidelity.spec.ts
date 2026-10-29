import { expect, test, type Page } from "@playwright/test";
import { specimenColor255 } from "../src/content/style";
import {
  codexIndex, cutHash, hexRgb, near, openView, pixel, readMeta, readPack, screenshotPng, storeState,
} from "./helpers";

const PACK = "atp-synthase/bovine";
const palette = codexIndex().palette as { background: string; outline: string; colors: Record<string, string> };
const BG = hexRgb(palette.background);

test.use({ viewport: { width: 900, height: 900 } });

/**
 * Silhouette test: the GPU impostor render (orthographic, flat, no outlines) must
 * match an independent CPU rasterisation of the atom spheres from the same pack.
 * This checks the impostor ray-cast, transforms, radii and buried-atom culling.
 * `keep` filters the atoms the CPU draws (a cut plane); it returns the IoU and both areas.
 */
async function silhouette(page: Page, keep: (x: number, y: number, z: number) => boolean = () => true) {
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
    if (!keep(pack.xyzr[i * 4], pack.xyzr[i * 4 + 1], pack.xyzr[i * 4 + 2])) continue;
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

  let inter = 0, union = 0, area = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = pixel(png, x, y);
      const drawn = Math.abs(p[0] - BG[0]) + Math.abs(p[1] - BG[1]) + Math.abs(p[2] - BG[2]) > 24 ? 1 : 0;
      const want = ref[y * W + x];
      inter += drawn & want;
      union += drawn | want;
      area += want;
    }
  }
  return { iou: inter / union, union, area };
}

test("impostor silhouette matches CPU rasterisation of the atoms", async ({ page }) => {
  await openView(page, "entry=atp-synthase&view=side&ortho=1&flat=1&ui=0");
  const { iou, union } = await silhouette(page);
  console.log(`silhouette IoU = ${iou.toFixed(4)} over ${union} px`);
  expect(union).toBeGreaterThan(50_000);
  expect(iou).toBeGreaterThanOrEqual(0.98);
});

test("a cut plane removes exactly the atoms beyond it (GPU vs CPU silhouette)", async ({ page }) => {
  // An arbitrary plane, tilted across the view so that the cut changes the outline itself.
  const { hash, cut } = cutHash(PACK, [0.62, 0.55, 0.56], 0.4);
  // No ?view= (it would drop a cut made for another camera): the opening view is the side view.
  await openView(page, `entry=atp-synthase&ortho=1&flat=1&ui=0#${hash}`);
  const restored = await storeState<number[]>(page, "s.cut"); // as given, not re-aimed at the camera
  cut.forEach((v, i) => expect(restored[i]).toBeCloseTo(v, 6));
  const whole = (await silhouette(page, () => false)).union; // what the GPU drew at all
  const kept = (x: number, y: number, z: number) => x * cut[0] + y * cut[1] + z * cut[2] <= cut[3];
  const { iou, union, area } = await silhouette(page, kept);
  console.log(`cut silhouette IoU = ${iou.toFixed(4)} over ${union} px`);
  expect(iou).toBeGreaterThanOrEqual(0.98);
  expect(whole).toBeGreaterThan(30_000);

  // The same view uncut draws a clearly larger outline, so the plane really took something away.
  await openView(page, "entry=atp-synthase&view=side&ortho=1&flat=1&ui=0");
  const full = await silhouette(page);
  expect(full.iou).toBeGreaterThanOrEqual(0.98);
  expect(area).toBeLessThan(full.area * 0.85);
});

test("flat render shows every major role in its (desaturated) palette colour", async ({ page }) => {
  await openView(page, "entry=atp-synthase&view=side&ortho=1&flat=1&ui=0");
  const png = await screenshotPng(page);
  const roles: string[] = readMeta(PACK).roles;
  const major = ["f1_alpha", "f1_beta", "rotor_stalk", "rotor_c_ring", "stator_peripheral", "proton_channel"];
  for (const id of major) {
    expect(roles, `${id} in model`).toContain(id);
    const rgb = specimenColor255(palette.colors[id]);
    let n = 0;
    for (let y = 0; y < png.height; y += 2) for (let x = 0; x < png.width; x += 2) if (near(pixel(png, x, y), rgb, 3)) n++;
    expect(n, `pixels of ${id}`).toBeGreaterThan(200);
  }
});

test("house style draws outlines", async ({ page }) => {
  await openView(page, "entry=atp-synthase&view=side&ui=0");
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
