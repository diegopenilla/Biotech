import { expect, test, type Browser, type CDPSession, type Page } from "@playwright/test";
import { entryJson, storeState } from "./helpers";

/**
 * Phones, held either way: nothing wider than the screen in the longest languages, what is shown
 * named in full behind one pill and chosen in a sheet, the notes sheet dragged by its handle, and
 * gestures the browser interrupts (a cancelled touch, a finger lifted elsewhere, the window losing
 * focus) never leave the page stuck: the next drag works. Touch is synthesized through CDP on
 * Chromium, with a phone's viewport and touch emulated.
 */

async function phone(browser: Browser, width = 390, height = 844, extra: Parameters<Browser["newContext"]>[0] = {}) {
  const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, ...extra });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return { context, page, errors };
}

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
}

type Point = [x: number, y: number, id?: number];
const touch = (cdp: CDPSession, type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel", points: Point[]) =>
  cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y, id = 0]) => ({ x, y, id })) });

/** A finger put down at (x, y) and moved by (dx, dy) in steps; lifted unless `end` is false. */
async function swipe(page: Page, cdp: CDPSession, x: number, y: number, dx: number, dy: number, end = true) {
  await touch(cdp, "touchStart", [[x, y]]);
  for (let i = 1; i <= 8; i++) {
    await touch(cdp, "touchMove", [[x + (dx * i) / 8, y + (dy * i) / 8]]);
    await page.waitForTimeout(20);
  }
  if (end) await touch(cdp, "touchEnd", []);
}

for (const [lang, width] of [["en", 360], ["fr", 360], ["de", 360], ["en", 390]] as const) {
  test(`an entry fits a ${width}px phone in ${lang}: no sideways scroll, the dock on one row, every name whole (${lang}, ${width}px)`, async ({ browser }) => {
    const { context, page, errors } = await phone(browser, width, 740);
    await open(page, `/${lang === "en" ? "" : `${lang}/`}atp-synthase?persist=0`); // three organisms, the longest names
    expect(await page.evaluate(() => document.scrollingElement!.scrollWidth)).toBeLessThanOrEqual(width);
    // The dock doesn't scroll: nothing hides behind its fading edge.
    await expect(page.locator(".dock-view")).not.toHaveAttribute("data-more");
    const dock = (await page.locator(".dock").boundingBox())!;
    expect(dock.x + dock.width).toBeLessThanOrEqual(width);
    // The organism is named in full (on two lines at most), not cut short.
    const name = page.locator(".dock .view-name");
    await expect(name).toHaveText(entryJson("atp-synthase", lang).variants[0].label);
    expect(await name.evaluate((el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    // The running head keeps the entry's name whole.
    expect(await page.locator(".crumb-entry > span").evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    expect(errors).toEqual([]);
    await context.close();
  });
}

test("on a phone, what is shown is chosen in a sheet: every choice at full length, a thumb's height, the model in view", async ({ browser }) => {
  const { context, page } = await phone(browser);
  await open(page, "/atp-synthase?persist=0");
  const entry = entryJson("atp-synthase");
  const pill = page.locator(".dock [data-action='view']");
  await pill.tap();
  const sheet = page.locator("dialog.view-sheet[open]");
  await expect(sheet).toBeVisible();
  await expect(pill).toHaveAttribute("aria-expanded", "true");
  const rows = sheet.locator("[role='radio']");
  await expect(sheet.locator("[data-variant]")).toHaveCount(entry.variants.length);
  for (const r of await rows.all()) expect((await r.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  // The sheet comes up from the bottom and leaves the top of the model in view.
  const box = (await sheet.boundingBox())!;
  expect(box.y + box.height).toBeGreaterThanOrEqual(843);
  expect(box.y).toBeGreaterThan(200);
  await sheet.locator(`[data-variant='${entry.variants[1].id}']`).tap();
  await expect.poll(() => storeState(page, "s.variant")).toBe(entry.variants[1].id);
  await sheet.locator("[data-look='illustration']").tap();
  await expect.poll(() => storeState(page, "s.look")).toBe("illustration");
  await sheet.locator("[data-lod='1']").tap();
  await expect.poll(() => storeState(page, "s.lod")).toBe(1);
  await expect(sheet.locator("[data-variant][aria-checked='true']")).toHaveAttribute("data-variant", entry.variants[1].id);
  // Escape puts it away and gives the pill its focus back; the pill names the new choice.
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog.view-sheet[open]")).toHaveCount(0);
  await expect(pill).toBeFocused();
  await expect(pill).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator(".dock .view-name")).toHaveText(entry.variants[1].label);
  // A tap above the sheet puts it away too.
  await pill.tap();
  await expect(sheet).toBeVisible();
  await page.touchscreen.tap(200, 120);
  await expect(page.locator("dialog.view-sheet[open]")).toHaveCount(0);
  await context.close();
});

test("the notes sheet follows a finger on its handle, and an interrupted drag leaves it where it was", async ({ browser }) => {
  const { context, page, errors } = await phone(browser);
  await open(page, "/hemoglobin?persist=0");
  const cdp = await context.newCDPSession(page);
  const sheet = page.locator(".page-left");
  const handle = page.locator(".sheet-handle");
  const height = async () => (await sheet.boundingBox())!.height;
  /** The height once the sheet's transition has finished: two reads apart that agree. */
  const settled = async () => {
    let last = -1;
    for (;;) {
      const h = await height();
      if (Math.abs(h - last) < 0.5) return h;
      last = h;
      await page.waitForTimeout(150);
    }
  };
  // Where the handle rests (once the sheet has stopped moving), so a finger lands on it.
  const at = async () => {
    await settled();
    const b = (await handle.boundingBox())!;
    return [b.x + b.width / 2, b.y + b.height / 2] as const;
  };
  expect((await handle.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const closed = await height();

  // Up: it follows the finger, then settles open.
  let [x, y] = await at();
  await swipe(page, cdp, x, y, 0, -300, false);
  await expect(sheet).toHaveAttribute("data-dragging");
  expect(await height()).toBeGreaterThan(closed + 200);
  await touch(cdp, "touchEnd", []);
  await expect(sheet).toHaveClass(/\bopen\b/);
  await expect(sheet).not.toHaveAttribute("data-dragging");
  const opened = await settled();
  expect(opened).toBeGreaterThan(closed + 300);

  // A drag the browser takes back (touchcancel) puts it back open, height and all.
  [x, y] = await at();
  await swipe(page, cdp, x, y, 0, 250, false);
  await touch(cdp, "touchCancel", []);
  await expect(sheet).not.toHaveAttribute("data-dragging");
  await expect(sheet).toHaveClass(/\bopen\b/);
  expect(await settled()).toBeCloseTo(opened, 0);

  // The window losing focus mid-drag lets go too.
  [x, y] = await at();
  await swipe(page, cdp, x, y, 0, 200, false);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await expect(sheet).not.toHaveAttribute("data-dragging");
  await touch(cdp, "touchEnd", []);
  await expect(sheet).toHaveClass(/\bopen\b/);

  // The next drag works: down closes it. A second finger landing on the page doesn't take the drag over.
  [x, y] = await at();
  await touch(cdp, "touchStart", [[x, y]]);
  for (let i = 1; i <= 4; i++) await touch(cdp, "touchMove", [[x, y + 60 * i]]);
  await touch(cdp, "touchStart", [[x, y + 240, 0], [200, 150, 1]]);
  await touch(cdp, "touchMove", [[x, y + 320, 0], [200, 100, 1]]);
  await touch(cdp, "touchEnd", [[x, y + 320, 0]]);
  await touch(cdp, "touchEnd", []);
  await expect(sheet).not.toHaveClass(/\bopen\b/);
  expect(await settled()).toBeCloseTo(closed, 0);

  // A tap still toggles, and a drag is never read as a tap as well.
  await handle.tap();
  await expect(sheet).toHaveClass(/\bopen\b/);
  await handle.tap();
  await expect(sheet).not.toHaveClass(/\bopen\b/);
  expect(errors).toEqual([]);
  await context.close();
});

test("a turn of the model the browser cancels, or a finger lifted off the canvas, never stops the next turn", async ({ browser }) => {
  const { context, page, errors } = await phone(browser);
  await open(page, "/hemoglobin?persist=0");
  const cdp = await context.newCDPSession(page);
  const c = (await page.locator("#specimen canvas").boundingBox())!;
  const cx = c.x + c.width / 2;
  const cy = c.y + c.height / 2;
  const cam = () => storeState<unknown>(page, "JSON.stringify(s.cam)");

  await swipe(page, cdp, cx - 50, cy, 80, 0, false);
  await touch(cdp, "touchCancel", []);
  await expect.poll(() => storeState(page, "s.orbiting")).toBe(false);
  let before = await cam();
  await swipe(page, cdp, cx - 50, cy, 120, 0);
  await expect.poll(cam).not.toBe(before);

  // Dragged down off the canvas and lifted over the notes.
  await swipe(page, cdp, cx, cy, 0, 500);
  await expect.poll(() => storeState(page, "s.orbiting")).toBe(false);
  before = await cam();
  await swipe(page, cdp, cx + 50, cy, -120, 0);
  await expect.poll(cam).not.toBe(before);
  expect(errors).toEqual([]);
  await context.close();
});

test("a phone on its side shows the spread: the notes beside the model, both the full height", async ({ browser }) => {
  const { context, page, errors } = await phone(browser, 844, 390);
  await open(page, "/atp-synthase?persist=0");
  await expect(page.locator(".sheet-handle")).toBeHidden();
  const left = (await page.locator(".page-left").boundingBox())!;
  const right = (await page.locator(".page-right").boundingBox())!;
  expect(left.x + left.width).toBeLessThanOrEqual(right.x + 1);
  const canvas = (await page.locator("#specimen canvas").boundingBox())!;
  expect(canvas.height).toBeGreaterThan(180);
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth)).toBeLessThanOrEqual(844);
  await expect(page.locator(".ledger [data-action='begin']")).toBeVisible();
  expect(errors).toEqual([]);
  await context.close();
});

test("on a phone the first-visit hint for Cut stays beside it, clear of the model's labels", async ({ browser }) => {
  for (const lang of ["en", "de"]) {
    const { context, page } = await phone(browser, 360, 740);
    await open(page, `/${lang === "en" ? "" : `${lang}/`}hemoglobin`);
    const c = (await page.locator("#specimen canvas").boundingBox())!;
    await page.touchscreen.tap(c.x + 30, c.y + c.height - 40);
    const coach = page.locator(".dock [data-action='cut'] .coach");
    await expect(coach).toBeVisible();
    await expect(coach).toHaveCSS("opacity", "1");
    const b = (await coach.boundingBox())!;
    const dock = (await page.locator(".dock").boundingBox())!;
    const cut = (await page.locator(".dock [data-action='cut']").boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width, lang).toBeLessThanOrEqual(cut.x);
    expect(b.y + b.height, `${lang}: by the dock's row`).toBeLessThanOrEqual(dock.y + dock.height + 8);
    const labels = await page.locator("g.leader-label text").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
    for (const l of labels) expect(l.y >= b.y + b.height || l.y + l.height <= b.y || l.x >= b.x + b.width || l.x + l.width <= b.x, `${lang}: a label under the hint`).toBe(true);
    await context.close();
  }
});

test("an entry's study drawings that don't arrive leave their places blank, never a broken image", async ({ browser }) => {
  const { context, page } = await phone(browser);
  await page.route(/\/ink\/.*orbit/, (route) => route.abort());
  await open(page, "/hemoglobin?persist=0");
  const studies = page.locator(".orbit-strip .study img");
  await expect.poll(() => studies.evaluateAll((imgs) => imgs.filter((i) => i.hasAttribute("data-missing")).length)).toBeGreaterThan(0);
  const shown = await studies.evaluateAll((imgs) =>
    (imgs as HTMLImageElement[]).filter((i) => i.complete && i.naturalWidth === 0 && getComputedStyle(i).visibility !== "hidden").length,
  );
  expect(shown).toBe(0);
  await expect(page.locator(".orbit-strip .study span").first()).toBeVisible();
  await context.close();
});
