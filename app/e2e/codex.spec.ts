import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { codexIndex, hexRgb, openView, pixel, screenshotPng, sourceFiles, storeState, waitForLabels } from "./helpers";

/** Interaction tests for the Codex page: everything that shows a part is linked to everything else. */

test.use({ viewport: { width: 1440, height: 900 } });

const BG = hexRgb(codexIndex().palette.background);

interface PlacedLabel {
  part: string;
  ax: number;
  ay: number;
  x1: number;
  y1: number;
  box: { x: number; y: number; w: number; h: number };
}

async function labels(page: Page): Promise<{ items: PlacedLabel[]; canvas: { x: number; y: number; w: number; h: number } }> {
  return page.evaluate(() => {
    const svg = document.querySelector("svg.leaders") as SVGSVGElement;
    const r = svg.getBoundingClientRect();
    const items = [...svg.querySelectorAll("g.leader-label")].map((g) => {
      const line = g.querySelector("line")!;
      const circle = g.querySelector("circle")!;
      const b = (g.querySelector("text") as SVGTextElement).getBBox();
      return {
        part: g.getAttribute("data-part")!,
        ax: Number(circle.getAttribute("cx")),
        ay: Number(circle.getAttribute("cy")),
        x1: Number(line.getAttribute("x1")),
        y1: Number(line.getAttribute("y1")),
        box: { x: b.x, y: b.y, w: b.width, h: b.height },
      };
    });
    return { items, canvas: { x: r.x, y: r.y, w: r.width, h: r.height } };
  });
}

function cross(a: PlacedLabel, b: PlacedLabel): boolean {
  const o = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) =>
    Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
  return (
    o(a.x1, a.y1, a.ax, a.ay, b.x1, b.y1) * o(a.x1, a.y1, a.ax, a.ay, b.ax, b.ay) < 0 &&
    o(b.x1, b.y1, b.ax, b.ay, a.x1, a.y1) * o(b.x1, b.y1, b.ax, b.ay, a.ax, a.ay) < 0
  );
}

/** Mean distance from the paper colour in a ring around a point (skips the anchor dot itself). */
function inkAround(png: ReturnType<typeof Object>, x: number, y: number): number {
  let sum = 0, n = 0;
  for (let dy = -7; dy <= 7; dy++) {
    for (let dx = -7; dx <= 7; dx++) {
      if (Math.abs(dx) < 4 && Math.abs(dy) < 4) continue;
      const p = pixel(png as never, x + dx, y + dy);
      sum += Math.abs(p[0] - BG[0]) + Math.abs(p[1] - BG[1]) + Math.abs(p[2] - BG[2]);
      n++;
    }
  }
  return sum / n;
}

test("the app holds no molecule-specific code (new entries are data only)", () => {
  const offenders = sourceFiles()
    .map((f) => [f, readFileSync(f, "utf8")] as const)
    .filter(([, src]) => /c[-_]ring|f1[-_ ]|\batp\b|synthase|ribosom|bovine|6zqm|7k00/i.test(src))
    .map(([f]) => f);
  expect(offenders).toEqual([]);
});

test("labels name visible parts, don't overlap or cross, and stay on screen", async ({ page }) => {
  await openView(page, "entry=atp-synthase");
  await waitForLabels(page);
  await expect(page.locator(".key")).toHaveCount(0); // no colour key needed by default
  const { items, canvas } = await labels(page);
  expect(items.length).toBeGreaterThanOrEqual(6);
  for (const l of items) {
    // The anchor really is on that part: picking there returns it.
    expect(await page.evaluate(([x, y]) => (window as any).__atlas.pick(x, y), [l.ax, l.ay])).toBe(l.part);
    expect(l.box.x).toBeGreaterThanOrEqual(0);
    expect(l.box.y).toBeGreaterThanOrEqual(0);
    expect(l.box.x + l.box.w).toBeLessThanOrEqual(canvas.w + 1);
    expect(l.box.y + l.box.h).toBeLessThanOrEqual(canvas.h + 1);
  }
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i].box, b = items[j].box;
      const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      expect(overlap, `${items[i].part} / ${items[j].part} overlap`).toBe(false);
      expect(cross(items[i], items[j]), `${items[i].part} / ${items[j].part} leaders cross`).toBe(false);
    }
  }
});

test("live words, labels, parts list and model are linked", async ({ page }) => {
  await openView(page, "entry=atp-synthase");
  await waitForLabels(page);
  const { items, canvas } = await labels(page);
  const other = items.find((l) => l.part !== "c-ring")!;
  const before = inkAround(await screenshotPng(page), canvas.x + other.ax, canvas.y + other.ay);

  // Text -> model: hovering a live word lights its label and list row and dims the rest.
  await page.locator(".live-word[data-part='c-ring']").hover();
  expect(await storeState(page, "s.hovered")).toBe("c-ring");
  await expect(page.locator("g.leader-label[data-part='c-ring']")).toHaveClass(/lit/);
  await expect(page.locator(".part[data-part='c-ring']")).toHaveClass(/lit/);
  await expect(page.locator(`g.leader-label[data-part='${other.part}']`)).toHaveClass(/dim/);
  await page.waitForTimeout(500);
  const after = inkAround(await screenshotPng(page), canvas.x + other.ax, canvas.y + other.ay);
  expect(after, "other parts fade towards the paper").toBeLessThan(before * 0.75);

  // Model -> text: hovering the part on the model lights the live word.
  await page.mouse.move(0, 0);
  const ring = items.find((l) => l.part === "c-ring")!;
  await page.mouse.move(canvas.x + ring.ax, canvas.y + ring.ay);
  await expect.poll(() => storeState(page, "s.hovered")).toBe("c-ring");
  await expect(page.locator(".live-word[data-part='c-ring']")).toHaveClass(/lit/);
});

test("studies, Reset and the shareable hash", async ({ page }) => {
  await openView(page, "entry=atp-synthase");
  await expect(page.locator(".reset")).toHaveCount(0);
  await page.locator(".study[data-view='orbit-3']").click();
  await expect.poll(() => storeState(page, "s.view")).toBe("orbit-3");
  const dir = (await page.evaluate(() => (window as any).__atlas.view.direction)) as number[];
  expect((Math.atan2(dir[0], dir[2]) * 180) / Math.PI).toBeCloseTo(135, 0);
  await expect.poll(() => page.evaluate(() => location.hash)).toContain("view=orbit-3");
  await expect(page.locator(".reset")).toBeVisible();
  await page.locator(".reset").click();
  await expect.poll(() => page.evaluate(() => location.hash)).toContain("view=side");
  await expect(page.locator(".reset")).toHaveCount(0);

  // A shared link restores organism, view, detail level and camera.
  await page.goto("/?persist=0#e=atp-synthase&v=ecoli&view=membrane-slice&lod=1&stop=0&cam=30,10,600,0,50,0");
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  expect(await storeState(page, "[s.variant, s.view, s.lod]")).toEqual(["ecoli", "membrane-slice", 1]);
  const cam = (await page.evaluate(() => (window as any).__atlas.camera())) as { az: number; el: number; dist: number };
  expect(cam.az).toBeCloseTo(30, 0);
  expect(cam.el).toBeCloseTo(10, 0);
  expect(cam.dist).toBeCloseTo(600, -1);
  await expect(page.locator(".seg [aria-checked='true']", { hasText: "E. coli" })).toBeVisible();
});

test("keyboard: parts are reachable, Enter discovers (kept on this device), arrows turn the model", async ({ page }) => {
  await openView(page, "entry=atp-synthase", [], true);
  const first = page.locator(".part").first();
  await first.focus();
  const part = await first.getAttribute("data-part");
  expect(await storeState(page, "s.hovered")).toBe(part);
  await page.keyboard.press("Enter");
  expect(await storeState(page, "s.selected")).toBe(part);
  await expect(page.locator(".parts h3 .found")).toContainText("1 of");
  await page.keyboard.press("Tab");
  expect(await storeState(page, "s.hovered")).not.toBe(part);

  await page.reload();
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  await expect(page.locator(".parts h3 .found")).toContainText("1 of");

  const az0 = ((await page.evaluate(() => (window as any).__atlas.camera())) as { az: number }).az;
  await page.locator(".page-right").focus();
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(async () => ((await page.evaluate(() => (window as any).__atlas.camera())) as { az: number }).az)
    .toBeCloseTo(az0 + 15, 0);

  // "Reset progress" asks first, then forgets the discoveries on this device too.
  await page.getByRole("button", { name: "Reset progress" }).click();
  await page.getByRole("button", { name: "Keep" }).click();
  await expect(page.locator(".parts h3 .found")).toContainText("1 of");
  await page.getByRole("button", { name: "Reset progress" }).click();
  await page.getByRole("button", { name: "Forget" }).click();
  await expect(page.locator(".parts h3 .found")).toContainText("0 of");
  await expect(page.getByRole("button", { name: "Reset progress" })).toHaveCount(0);
  await page.reload();
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  await expect(page.locator(".parts h3 .found")).toContainText("0 of");
});

test("reduced motion: views change without camera flights", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openView(page, "entry=atp-synthase");
  await page.locator(".study[data-view='orbit-2']").click();
  await page.waitForTimeout(50);
  const cam = (await page.evaluate(() => (window as any).__atlas.camera())) as { az: number };
  expect(cam.az).toBeCloseTo(90, 0);
});

test("a second entry renders through the same components", async ({ page }) => {
  const errors: string[] = [];
  await openView(page, "entry=ribosome", errors);
  await waitForLabels(page);
  await expect(page.locator("h1")).toHaveText("Ribosome");
  await expect(page.locator(".entry-number")).toHaveText("№ 060");
  expect(await page.locator("svg.leaders g").count()).toBeGreaterThanOrEqual(3);
  expect(await page.locator(".part").count()).toBe(9);
  expect(errors).toEqual([]);
});
