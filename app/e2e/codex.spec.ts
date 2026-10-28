import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import {
  codexIndex, entryJson, expectTidyLabels, hexRgb, labelGeometry, openView, pixel, screenshotPng, sourceFiles, storeState,
  waitForLabels,
} from "./helpers";

/** Interaction tests for the Codex page: everything that shows a part is linked to everything else. */

test.use({ viewport: { width: 1440, height: 900 } });

const BG = hexRgb(codexIndex().palette.background);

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
  const geometry = await labelGeometry(page);
  expect(geometry.items.length).toBeGreaterThanOrEqual(6);
  for (const l of geometry.items) {
    // The anchor really is on that part: picking there returns it.
    expect(await page.evaluate(([x, y]) => (window as any).__atlas.pick(x, y), [l.ax, l.ay])).toBe(l.part);
  }
  expectTidyLabels(geometry);
});

test("live words, labels, parts list and model are linked", async ({ page }) => {
  await openView(page, "entry=atp-synthase");
  await waitForLabels(page);
  const { items, canvas } = await labelGeometry(page);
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

test("a selected part can be let go, so the whole model is in full colour again", async ({ page }) => {
  await openView(page, "entry=atp-synthase");
  await waitForLabels(page);
  const { items, canvas } = await labelGeometry(page);
  const ring = items.find((l) => l.part === "c-ring")!;
  const row = page.locator(".part[data-part='c-ring']");
  const selected = () => storeState<string | null>(page, "s.selected");

  // Parts list: a second click lets go.
  await row.click();
  expect(await selected()).toBe("c-ring");
  await expect(row).toHaveAttribute("aria-pressed", "true");
  await row.click();
  expect(await selected()).toBe(null);
  await expect(row).toHaveAttribute("aria-pressed", "false");

  // Margin label: same.
  const label = page.locator("g.leader-label[data-part='c-ring'] text");
  await label.click();
  expect(await selected()).toBe("c-ring");
  await label.click();
  expect(await selected()).toBe(null);

  // Model: a second click on the part lets go; dragging across it (an orbit) does not.
  await page.mouse.click(canvas.x + ring.ax, canvas.y + ring.ay);
  await expect.poll(selected).toBe("c-ring");
  await page.mouse.move(canvas.x + ring.ax, canvas.y + ring.ay);
  await page.mouse.down();
  await page.mouse.move(canvas.x + ring.ax + 40, canvas.y + ring.ay, { steps: 4 });
  await page.mouse.up();
  expect(await selected()).toBe("c-ring");
  await waitForLabels(page);
  const { items: moved } = await labelGeometry(page);
  const ringNow = moved.find((l) => l.part === "c-ring")!;
  const other = moved.find((l) => l.part !== "c-ring")!;
  await page.mouse.click(canvas.x + ringNow.ax, canvas.y + ringNow.ay);
  await expect.poll(selected).toBe(null);

  // A click on the bare paper lets go, and every part is back to full colour.
  await row.click();
  expect(await selected()).toBe("c-ring");
  const paper = await page.evaluate(({ x0, y0, w, h }) => {
    for (let y = 40; y < h - 40; y += 20) {
      for (let x = w / 2 - 120; x < w / 2 + 120; x += 20) {
        const el = document.elementFromPoint(x0 + x, y0 + y);
        if (el?.tagName === "CANVAS" && (window as any).__atlas.pick(x, y) === null) return [x0 + x, y0 + y];
      }
    }
    return null;
  }, { x0: canvas.x, y0: canvas.y, w: canvas.w, h: canvas.h });
  expect(paper, "a spot of bare paper beside the model").not.toBeNull();
  await page.mouse.click(paper![0], paper![1]);
  await expect.poll(selected).toBe(null);
  await expect(page.locator("g.leader-label.dim")).toHaveCount(0);
  await expect(page.locator(".part.lit")).toHaveCount(0);
  await page.waitForTimeout(500);
  const ink = inkAround(await screenshotPng(page), canvas.x + other.ax, canvas.y + other.ay);
  await row.click();
  await page.mouse.move(0, 0);
  await page.waitForTimeout(500);
  const dimmed = inkAround(await screenshotPng(page), canvas.x + other.ax, canvas.y + other.ay);
  expect(dimmed, "selecting dims the other parts").toBeLessThan(ink * 0.75);

  // Escape lets go too, wherever focus is.
  await page.keyboard.press("Escape");
  expect(await selected()).toBe(null);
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

test("Contents lists every entry by name and opens the ready ones", async ({ page }) => {
  await openView(page, "entry=atp-synthase");
  const index = codexIndex();
  const entries: { id: string; title: string; status: string; counts?: { parts: number } }[] = index.entries;
  await expect(page.locator(".related .locked").first()).not.toContainText("?"); // named, not a riddle
  // Found: a part without a label (an ion, say) doesn't count; a labelled one does.
  const unlabelled = entryJson("atp-synthase").parts.find((p: { label: boolean }) => !p.label).id;
  await page.locator(`.part[data-part='${unlabelled}']`).click();
  await page.locator(".part[data-part='c-ring']").click();

  const open = page.getByRole("button", { name: "Contents" });
  const dialog = page.getByRole("dialog", { name: "Contents" });
  await open.click();
  await expect(dialog).toBeVisible();
  for (const e of entries) {
    // Ready entries are cards that open; the others are named quietly and can't be opened.
    const item = dialog.locator(`[data-entry='${e.id}']`).first();
    await expect(item).toContainText(e.title);
    expect(await item.evaluate((el) => el.tagName), `${e.id} opens only when ready`).toBe(e.status === "available" ? "A" : "LI");
    await expect(item).toHaveClass(e.status === "available" ? /entry-card/ : /entry-locked/);
  }
  await expect(dialog.locator(".entry-card[aria-current='page']")).toHaveAttribute("data-entry", "atp-synthase");
  // Every card's ink study really loads (a missing file comes back as the app's HTML, status 200).
  const thumbs = dialog.locator(".entry-card img");
  await expect(thumbs).toHaveCount(entries.filter((e) => e.status === "available").length);
  for (const img of await thumbs.all()) {
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth), {
      message: (await img.getAttribute("src")) ?? "",
    }).toBeGreaterThan(0);
  }
  // Where am I: the entry's chapter is marked, and it counts the labelled part just found out
  // of all the labelled parts there (the index's counts).
  const chapter = index.chapters.find((c: { entries: string[] }) => c.entries.includes("atp-synthase"));
  const labelled = (id: string): number => entries.find((e) => e.id === id)?.counts?.parts ?? 0;
  const inChapter = chapter.entries.reduce((n: number, id: string) => n + labelled(id), 0);
  expect(labelled("atp-synthase")).toBe(entryJson("atp-synthase").parts.filter((p: { label: boolean }) => p.label).length);
  await expect(dialog.locator(".contents-group.here")).toHaveAttribute("data-group", chapter.id);
  await expect(dialog.locator(".contents-group.here .group-found")).toHaveText(`1 of ${inChapter} parts found`);
  await expect(dialog.locator(".entry-card[aria-current='page'] .found")).toHaveText(`1 of ${labelled("atp-synthase")} parts found`);
  await expect(dialog.locator(".entry-card:not([aria-current]) .found")).toHaveCount(0);

  // Search by name or number.
  const search = dialog.getByRole("searchbox", { name: "Find an entry" });
  await search.fill("ribo");
  await expect(dialog.locator("[data-entry]")).toHaveCount(1);
  await search.fill("012");
  await expect(dialog.locator("[data-entry]")).toHaveText(/Mitochondrion/);
  await search.fill("zzz");
  await expect(dialog.locator(".empty")).toBeVisible();
  await search.fill("");

  // Escape closes the contents and leaves the selected part alone.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  expect(await storeState(page, "s.selected")).toBe("c-ring");

  // A ready entry opens, keeping the session's flags.
  await open.click();
  await dialog.locator(".entry-card[data-entry='ribosome']").click();
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  await expect(page.locator("h1")).toHaveText("Ribosome");
  expect(new URL(page.url()).searchParams.get("persist")).toBe("0");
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
