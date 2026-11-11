import { expect, test, type Page } from "@playwright/test";
import { codexIndex, entryJson, openView, storeState } from "./helpers";

/**
 * Finding your way: the top bar says where you are (chapter › entry) and turns to the entry
 * before or after; the contents show every entry without overlap in any language; nothing
 * on a phone is wider than the phone.
 */

interface IndexEntry {
  id: string;
  number: number;
  title: string;
  status: string;
}

/** The codex in reading order (units in course order, their chapters in zoom order), ready entries only. */
function readingOrder(lang = "en"): string[] {
  const index = codexIndex(lang);
  const entries: IndexEntry[] = index.entries;
  const chapters = new Map<string, string[]>(index.chapters.map((c: { id: string; entries: string[] }) => [c.id, c.entries]));
  const order = index.units.flatMap((u: { chapters: string[] }) => u.chapters.flatMap((id) => chapters.get(id)!));
  const ready = new Set(entries.filter((e) => e.status === "available").map((e) => e.id));
  return order.filter((id: string) => ready.has(id));
}

async function turnTo(page: Page, dir: "prev" | "next") {
  const link = page.locator(`.pager-link[data-action='${dir}']`);
  const target = await link.getAttribute("data-entry");
  await link.click();
  await page.waitForURL((url) => url.searchParams.get("entry") === target);
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
}

test("previous and next turn through the codex in reading order, skipping entries not drawn yet", async ({ page }) => {
  test.setTimeout(25 * 60_000); // every entry, each with its page-turn animation: about 10 s a turn on CI's software WebGL
  await page.setViewportSize({ width: 1440, height: 900 });
  const order = readingOrder("de");
  expect(order.length).toBeGreaterThanOrEqual(2);
  await openView(page, `entry=${order[0]}&lang=de`);
  const prev = page.locator(".pager-link[data-action='prev']");
  const next = page.locator(".pager-link[data-action='next']");
  await expect(prev).toHaveAttribute("aria-disabled", "true"); // the first entry
  await expect(prev).not.toHaveAttribute("href");

  const seen = [await storeState<string>(page, "s.entry.id")];
  while ((await next.getAttribute("aria-disabled")) !== "true") {
    const title = (await next.getAttribute("data-entry"))!;
    expect(await next.getAttribute("aria-label")).toContain(codexIndex("de").entries.find((e: IndexEntry) => e.id === title).title);
    await turnTo(page, "next");
    seen.push(await storeState<string>(page, "s.entry.id"));
    // The session's flags come along: the language, and not saving progress.
    expect(new URL(page.url()).searchParams.get("lang")).toBe("de");
    expect(new URL(page.url()).searchParams.get("persist")).toBe("0");
    expect(seen.length, "no loop").toBeLessThanOrEqual(order.length);
  }
  expect(seen).toEqual(order);
  await expect(next).not.toHaveAttribute("href"); // the last entry

  await turnTo(page, "prev");
  expect(await storeState(page, "s.entry.id")).toBe(order[order.length - 2]);
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
});

test("pages turn in place: no reload, the style carries on, back and forward return to each page as it was", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const order = readingOrder();
  await openView(page, `entry=${order[0]}`);
  await page.evaluate(() => ((window as unknown as { __sameDocument: boolean }).__sameDocument = true));
  await page.locator("button[data-look='illustration']").click();
  await page.waitForFunction(() => location.hash.includes("look=illustration"));
  const first = await page.evaluate(() => location.hash);

  await turnTo(page, "next");
  expect(await storeState(page, "s.entry.id")).toBe(order[1]);
  expect(await page.evaluate(() => (window as unknown as { __sameDocument?: boolean }).__sameDocument)).toBe(true);
  expect(await storeState(page, "s.look")).toBe("illustration");
  await expect(page.locator("html")).not.toHaveAttribute("data-turn");
  await expect(page.locator(".pager-link[data-action='next']")).toBeFocused(); // still paging from the keyboard's spot

  await page.goBack();
  await expect(page.locator("h1")).toHaveText(codexIndex().entries.find((e: IndexEntry) => e.id === order[0]).title);
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  expect(await page.evaluate(() => location.hash)).toBe(first);
  await page.goForward();
  await expect.poll(() => storeState(page, "s.entry.id")).toBe(order[1]);
  expect(await page.evaluate(() => (window as unknown as { __sameDocument?: boolean }).__sameDocument)).toBe(true);
});

test("skip links take the keyboard to the lesson, or past the ledger straight to the specimen's controls", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openView(page, `entry=${readingOrder()[0]}`);
  const [lesson, specimen] = [page.locator(".skip-link[href='#lesson']"), page.locator(".skip-link[href='#specimen']")];
  await expect(specimen).not.toBeInViewport(); // seen only while focused

  await page.keyboard.press("Tab");
  await expect(lesson).toBeFocused();
  await expect(lesson).toBeInViewport();
  await page.keyboard.press("Tab");
  await expect(specimen).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator(".page-right")).toBeFocused();
  // The next key reaches the specimen's first control, not the ledger's notes and sources.
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => !!document.activeElement?.closest(".dock"))).toBe(true);
  expect(new URL(page.url()).hash).not.toContain("specimen"); // the address keeps its view

  await lesson.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("section.lesson")).toBeFocused();
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => !!document.activeElement?.closest(".lesson"))).toBe(true);
});

test("the breadcrumb names the chapter and the entry, and opens the contents at that chapter", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const index = codexIndex();
  const chapter: { id: string; title: string; entries: string[] } = index.chapters.find((c: { entries: string[] }) =>
    c.entries.some((id) => index.entries.find((e: IndexEntry) => e.id === id)?.status === "available"),
  );
  const id = chapter.entries.find((e) => index.entries.find((x: IndexEntry) => x.id === e)?.status === "available")!;
  const entry: IndexEntry = index.entries.find((e: IndexEntry) => e.id === id);
  await openView(page, `entry=${id}`);

  const crumbs = page.getByRole("navigation", { name: "You are here" });
  await expect(crumbs.locator("li")).toHaveCount(2);
  await expect(crumbs.locator(".crumb-chapter")).toHaveText(chapter.title);
  const here = crumbs.locator("[aria-current='page']");
  await expect(here).toContainText(entry.title);
  await expect(here).toContainText(`№ ${String(entry.number).padStart(3, "0")}`);
  // The entry number is never broken over two lines, in the bar or on the page.
  for (const n of [here.locator(".crumb-number"), page.locator(".entry-number")]) {
    const box = (await n.boundingBox())!;
    const line = await n.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.6);
    expect(box.height).toBeLessThanOrEqual(line + 1);
  }

  // Browsing by course first: the chapter crumb goes back to chapters, at this one.
  await page.locator(".contents-open").click();
  await page.locator(".contents-browse [role='radio']").nth(1).click();
  await page.keyboard.press("Escape");
  await crumbs.locator(".crumb-chapter button").click();
  const dialog = page.getByRole("dialog", { name: "Contents" });
  await expect(dialog).toBeVisible();
  await expect(page.locator(".contents-browse [data-by='chapters']")).toHaveAttribute("aria-checked", "true");
  const group = dialog.locator(`.contents-group[data-group='${chapter.id}']`);
  await expect(group).toHaveClass(/here/);
  await expect(group).toBeInViewport();
  // …inside its unit, which is marked too, in the list and in the rail.
  const unit = index.units.find((u: { chapters: string[] }) => u.chapters.includes(chapter.id));
  await expect(dialog.locator(".contents-unit.here")).toHaveAttribute("data-unit", unit.id);
  await expect(dialog.locator(".unit-rail [aria-current='location']")).toHaveAttribute("data-unit", unit.id);
});

test("the unit rail jumps to each unit of the contents", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const units: { id: string; title: string }[] = codexIndex().units;
  await openView(page, `entry=${readingOrder()[0]}`);
  await page.locator(".contents-open").click();
  const dialog = page.getByRole("dialog", { name: "Contents" });
  const rail = dialog.getByRole("navigation", { name: "Units" });
  await expect(rail.locator("button")).toHaveCount(units.length);
  for (const u of [units[units.length - 1], units[0]]) {
    await rail.locator(`button[data-unit='${u.id}']`).click();
    const section = dialog.locator(`.contents-unit[data-unit='${u.id}']`);
    await expect(section.locator(".unit-head h3")).toContainText(u.title);
    await expect(section.locator(".unit-head")).toBeInViewport();
  }
  // Searching hides the rail, and units with no match.
  await dialog.getByRole("searchbox").fill("zzz");
  await expect(rail).toHaveCount(0);
});

test("pointing at a contents card turns its specimen round, as on the home page; it rests again after", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const [here, other] = readingOrder();
  await openView(page, `entry=${here}`);
  await page.locator(".contents-open").click();
  const card = page.locator(`dialog.contents .entry-card[data-entry='${other}']`);
  await card.scrollIntoViewIfNeeded();
  const rest = await card.locator(".thumb img").getAttribute("src");
  await card.hover();
  // The pack's orbit drawings, shown in turn.
  await expect(card.locator(".thumb img")).toHaveAttribute("src", /^blob:/);
  await page.mouse.move(2, 2);
  await expect(card.locator(".thumb img")).toHaveAttribute("src", rest!);
});

/** No two contents items overlap, and every title stays inside its own item. */
async function contentsGeometry(page: Page) {
  return page.locator("dialog.contents").evaluate((d) => {
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    };
    return {
      dialog: { scrollWidth: d.scrollWidth, clientWidth: d.clientWidth },
      items: [...d.querySelectorAll("[data-entry]")].map((el) => {
        const title = el.querySelector(".title")!;
        return {
          id: el.getAttribute("data-entry")!,
          box: box(el),
          title: box(title),
          titleOverflows: title.scrollWidth > title.clientWidth + 1,
        };
      }),
    };
  });
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  for (const lang of ["de", "xx"]) {
    test(`contents: long titles wrap and nothing overlaps (${lang}, ${viewport.width}px)`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await openView(page, `entry=${readingOrder(lang)[0]}&lang=${lang}`);
      await page.locator(".contents-open").click();
      await expect(page.locator("dialog.contents")).toBeVisible();
      const { dialog, items } = await contentsGeometry(page);
      expect(items.length).toBeGreaterThanOrEqual(codexIndex(lang).entries.length);
      expect(dialog.scrollWidth, "no sideways scrolling").toBeLessThanOrEqual(dialog.clientWidth);
      for (const it of items) {
        expect(it.titleOverflows, `${it.id}: title fits its box`).toBe(false);
        expect(it.title.x, `${it.id}: title inside its card`).toBeGreaterThanOrEqual(it.box.x - 0.5);
        expect(it.title.x + it.title.w).toBeLessThanOrEqual(it.box.x + it.box.w + 0.5);
        expect(it.box.x + it.box.w, `${it.id}: inside the window`).toBeLessThanOrEqual(viewport.width);
      }
      for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
          const a = items[i].box, b = items[j].box;
          const overlap = a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
          expect(overlap, `${items[i].id} / ${items[j].id} overlap`).toBe(false);
        }
      }
    });
  }
}

for (const lang of ["de", "xx"]) {
  test(`phone (${lang}): the top bar, its menus and the contents fit 390px`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const errors: string[] = [];
    // An entry with organisms or states to choose between: the most controls on the specimen.
    const entry = readingOrder(lang).find((id) => entryJson(id, lang).variants.length > 1)!;
    await openView(page, `entry=${entry}&lang=${lang}`, errors);
    const inside = () =>
      page.evaluate(() => {
        const out: string[] = [];
        for (const el of document.querySelectorAll(".topbar *, .dock *, .lang-panel *")) {
          const r = el.getBoundingClientRect();
          if (!r.width || el.closest("[hidden]")) continue;
          // Scrolled rows clip what they hold; only their own box must fit.
          if (el.closest(".dock-view") && !el.matches(".dock-view")) continue;
          if (r.left < -0.5 || r.right > innerWidth + 0.5) out.push(`${el.className || el.tagName}: ${r.left}–${r.right}`);
          // Text spilling out of its box (an unbreakable word), unless the box cuts it off on purpose.
          const spills = el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === "visible";
          if (spills) out.push(`${el.className || el.tagName}: text ${el.scrollWidth} > ${el.clientWidth}`);
        }
        return { out, scroll: document.documentElement.scrollWidth, bar: document.querySelector(".topbar")!.scrollWidth };
      });
    let fit = await inside();
    expect(fit.out).toEqual([]);
    expect(fit.scroll).toBeLessThanOrEqual(390);
    expect(fit.bar).toBeLessThanOrEqual(390);
    // The bar is one tidy row: every control at the same height, none wrapped below.
    const tops = await page.locator(".topbar > *, .topbar-tools > *").evaluateAll((els) =>
      els.map((e) => e.getBoundingClientRect()).map((r) => r.top + r.height / 2),
    );
    expect(Math.max(...tops) - Math.min(...tops), "controls centred on one row").toBeLessThanOrEqual(2);

    await page.locator(".lang-button").click();
    await expect(page.locator(".lang-panel")).toBeVisible();
    await page.locator(".lang-chips input").nth(1).check(); // bilingual: the button grows
    fit = await inside();
    expect(fit.out).toEqual([]);
    expect(fit.scroll).toBeLessThanOrEqual(390);
    await page.keyboard.press("Escape");

    await page.locator(".dock [data-action='key']").click();
    const key = (await page.locator(".dock .key").boundingBox())!;
    expect(key.x).toBeGreaterThanOrEqual(0);
    expect(key.x + key.width).toBeLessThanOrEqual(390);

    await page.locator(".contents-open").click();
    const dialog = page.locator("dialog.contents");
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
}
