import { expect, test, type Page } from "@playwright/test";
import { entryJson, expectTidyLabels, labelGeometry, openView, storeState, waitForLabels } from "./helpers";

/** The specimen's chrome: the dock on one row, tips, the colour key, the first-visit hint, "Found" and the studies. */

const box = async (page: Page, sel: string) => (await page.locator(sel).first().boundingBox())!;

/** The dock's groups and tools lie on one row (their vertical middles within a few px). */
async function oneRow(page: Page) {
  const middles = await page.locator(".dock-view > *, .dock-tools > .tool").evaluateAll((els) =>
    els.map((e) => e.getBoundingClientRect()).filter((r) => r.width).map((r) => r.top + r.height / 2),
  );
  expect(Math.max(...middles) - Math.min(...middles), "dock on one row").toBeLessThanOrEqual(3);
}

for (const lang of ["en", "de"]) {
  for (const width of [1440, 1024, 390]) {
    test(`the dock keeps one row, and Reset doesn't move it (${lang}, ${width}px)`, async ({ page }) => {
      await page.setViewportSize({ width, height: width > 600 ? 900 : 844 });
      await openView(page, `entry=atp-synthase&lang=${lang}`); // three organisms: the longest dock
      await oneRow(page);
      const cut = await box(page, ".dock [data-action='cut']");
      await page.locator(".study[data-view='orbit-2']").click();
      await expect(page.locator(".dock .reset")).toBeVisible();
      await oneRow(page);
      // Reset comes in first, in a place kept for it: the tools stay where they were.
      const after = await box(page, ".dock [data-action='cut']");
      expect(Math.abs(after.x - cut.x)).toBeLessThanOrEqual(1);
      const tools = await page.locator(".dock-tools > .tool").evaluateAll((els) => els.map((e) => e.getAttribute("data-action")));
      expect(tools[0]).toBe("reset");
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
  }
}

test("short of room, the organisms fold into one menu that still chooses", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openView(page, "entry=atp-synthase");
  const entry = entryJson("atp-synthase");
  const menu = page.locator(".dock .variant-button");
  await expect(menu).toBeVisible();
  await expect(menu).toContainText(entry.variants[0].label);
  await menu.click();
  const choices = page.locator(".dock-menu [role='radio']");
  await expect(choices).toHaveCount(entry.variants.length);
  await choices.nth(1).click();
  await expect.poll(() => storeState(page, "s.variant")).toBe(entry.variants[1].id);
  await expect(page.locator(".dock-menu")).toBeHidden();
  await expect(menu).toContainText(entry.variants[1].label);
  await expect(menu).toBeFocused();
});

test("wide screens name the tools beside their icons", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1000 });
  await openView(page, "entry=hemoglobin");
  await expect(page.locator(".dock [data-action='cut'] .tool-word")).toBeVisible();
  await oneRow(page);
});

test("icon-only controls have the atlas's own tips, not the browser's", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openView(page, "entry=hemoglobin");
  await page.mouse.click(5, 895); // lets go of the first-visit hint
  expect(await page.locator(".dock .tool[title], .dock .seg-icons [title], .pager-link[title]").count()).toBe(0);
  // Hover: after a moment.
  await page.locator(".dock [data-action='cut']").hover();
  await expect(page.locator(".tip")).toHaveText(await page.locator(".dock [data-action='cut']").getAttribute("data-tip") ?? "");
  const tip = await box(page, ".tip");
  const cut = await box(page, ".dock [data-action='cut']");
  expect(tip.y).toBeGreaterThan(cut.y + cut.height);
  await page.mouse.move(5, 895);
  await expect(page.locator(".tip")).toHaveCount(0);
  // The pager's arrows too, and the tips keep inside the window.
  await page.locator(".pager-link[data-action='next']").hover();
  await expect(page.locator(".tip")).toBeVisible();
  const p = await box(page, ".tip");
  expect(p.x + p.width).toBeLessThanOrEqual(1440);
  // Keyboard focus: at once.
  await page.mouse.move(5, 895);
  await page.locator(".dock [data-action='key']").focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(page.locator(".tip")).toBeVisible({ timeout: 200 });
  await expect(page.locator(".dock [data-action='key']")).toHaveAttribute("aria-label", /\S/);
});

test("the colour key lights a part as its label does, and labels under it step aside", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openView(page, "entry=hemoglobin");
  await waitForLabels(page);
  await page.locator(".dock [data-action='key']").click();
  const key = page.locator(".dock .key");
  await expect(key.locator(".key-heading")).toBeVisible();
  const row = key.locator("button.key-row[data-part]").first();
  const part = (await row.getAttribute("data-part"))!;
  await row.hover();
  expect(await storeState(page, "s.hovered")).toBe(part);
  await expect(page.locator(`g.leader-label[data-part='${part}']`)).toHaveClass(/lit/);
  // Rows are 24px tall at least.
  await expect.poll(async () => (await row.boundingBox())!.height).toBeGreaterThanOrEqual(24); // once the key has opened fully
  // No label shows through the key.
  const k = await key.boundingBox();
  const shown = await page.locator("g.leader-label:not(.covered) text").evaluateAll((els) =>
    els.map((e) => e.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height })),
  );
  for (const r of shown) expect(r.x < k!.x + k!.width && k!.x < r.x + r.w && r.y < k!.y + k!.height && k!.y < r.y + r.h).toBe(false);
  // Closing it lets go of the part it lit.
  await page.locator(".dock [data-action='key']").click();
  await expect.poll(() => storeState(page, "s.hovered")).toBe(null);
  await expect(page.locator("g.leader-label.covered")).toHaveCount(0);
});

test("a first visit points out Cut once (on a phone once the model is touched); it is remembered in codex:v2", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openView(page, "entry=hemoglobin", [], true);
  const coach = page.locator(".dock [data-action='cut'] .coach");
  // Not over the specimen while the page is first read: on a phone it waits for a touch on the model.
  await page.waitForTimeout(1500);
  await expect(coach).toHaveCount(0);
  await page.mouse.click(200, 300);
  await expect(coach).toBeVisible();
  const b = (await coach.boundingBox())!;
  const cut = (await page.locator(".dock [data-action='cut']").boundingBox())!;
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(cut.x); // beside Cut, over the dock's own row
  await page.mouse.click(200, 300);
  await expect(coach).toHaveCount(0);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("codex:v2") ?? "{}"));
  expect(stored.settings.coach & 1).toBe(1);
  await page.reload();
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  await page.waitForTimeout(1500);
  await expect(coach).toHaveCount(0);
});

test("finding a part says so by the specimen, with the parts list's count", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openView(page, "entry=hemoglobin");
  const entry = entryJson("hemoglobin");
  const labelled = entry.parts.filter((p: { label: boolean }) => p.label);
  const note = page.locator(".specimen .found-note[role='status']");
  await expect(note).toBeAttached();
  await expect(note).toHaveText("");
  await page.locator(`.part[data-part='${labelled[0].id}']`).click();
  await expect(note).toHaveText(`Found: ${labelled[0].name} · 1 of ${labelled.length}`);
  await expect(page.locator(".parts h3 .found")).toHaveText(`1 of ${labelled.length} found`);
  // Picking it again is not a new find.
  await page.locator(`.part[data-part='${labelled[0].id}']`).click();
  await page.locator(`.part[data-part='${labelled[0].id}']`).click();
  await expect(note).toHaveText("", { timeout: 6000 });
});

test("studies come every quarter turn, and the strip fades out where it goes on", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openView(page, "entry=atp-synthase");
  const angles = await page.locator(".study[data-view^='orbit-']").evaluateAll((els) => els.map((e) => e.getAttribute("data-view")));
  expect(angles).toEqual(["orbit-2", "orbit-4", "orbit-6"]);
  const studies = page.locator(".orbit-strip .studies");
  await expect(studies).toHaveAttribute("data-more-end", "");
  // Software WebGL can hold back the browser's own scroll event for a long time: send one.
  await studies.evaluate((el) => {
    el.scrollLeft = el.scrollWidth;
    el.dispatchEvent(new Event("scroll"));
  });
  await expect(studies).not.toHaveAttribute("data-more-end", "");
  await expect(studies).toHaveAttribute("data-more-start", "");
});

for (const lang of ["en", "xx"]) {
  test(`phones keep one label column when the labels fit there, and give the model the room (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openView(page, `entry=hemoglobin&lang=${lang}`);
    await waitForLabels(page);
    const geometry = await labelGeometry(page);
    expect(geometry.items.length).toBeGreaterThanOrEqual(3);
    expectTidyLabels(geometry);
    const sides = await page.locator("g.leader-label").evaluateAll((els) => els.map((e) => e.getAttribute("data-side")));
    expect(new Set(sides)).toEqual(new Set(["left"]));
    // Every label's text sits in the left margin; the anchors are on the model, right of it.
    for (const l of geometry.items) expect(l.box.x + l.box.w).toBeLessThanOrEqual(112 + 1);
  });
}

test("the scale ruler: readable ticks, landmark names apart, the bar's length on its line", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openView(page, "entry=hemoglobin");
  const ticks = page.locator(".ruler-tick");
  expect(await ticks.first().evaluate((e) => getComputedStyle(e).fontSize)).toBe("11px");
  const names = (await page.locator(".ruler-mark b").evaluateAll((els) =>
    els.map((e) => ({ r: e.getBoundingClientRect(), high: e.parentElement!.classList.contains("high") })),
  )).sort((a, b) => a.r.left - b.r.left);
  for (const row of [false, true]) {
    const mine = names.filter((n) => n.high === row);
    for (let i = 1; i < mine.length; i++) expect(mine[i].r.left - mine[i - 1].r.right).toBeGreaterThanOrEqual(6);
  }
  const bar = await box(page, ".scale-bar-line");
  const len = await box(page, ".scale-bar span");
  expect(len.x).toBeGreaterThan(bar.x + bar.width);
  expect(Math.abs(len.y + len.height - (bar.y + bar.height))).toBeLessThanOrEqual(3);
});
