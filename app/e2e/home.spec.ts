import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { APP, codexIndex, entryJson, entryOf } from "./helpers";

/**
 * The home page at the bare address: what the atlas is, a way in, the review cards due, and
 * the cabinet of every specimen ready to open, drawn to one scale. Its specimens open their
 * pages in place (on a touch screen, the first tap names one), the wordmark and the
 * browser's back turn home again, and the specimens already opened carry a mark.
 */

interface IndexEntry {
  id: string;
  number: number;
  title: string;
  status: string;
  hook?: string;
}

const en: Record<string, string> = JSON.parse(readFileSync(resolve(APP, "src/i18n/catalogs/en.json"), "utf8"));

/** Ready entries in reading order (units in course order, their chapters in zoom order). */
function readingOrder(lang = "en"): IndexEntry[] {
  const index = codexIndex(lang);
  const byId = new Map<string, IndexEntry>(index.entries.map((e: IndexEntry) => [e.id, e]));
  const chapters = new Map<string, string[]>(index.chapters.map((c: { id: string; entries: string[] }) => [c.id, c.entries]));
  const ids: string[] = index.units.flatMap((u: { chapters: string[] }) => u.chapters.flatMap((id) => chapters.get(id)!));
  return [...new Set(ids)].map((id) => byId.get(id)!).filter((e) => e.status === "available");
}

async function openHome(page: Page, query = "persist=0") {
  await page.goto(`/?${query}`);
  await expect(page.locator(".home")).toBeVisible();
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
}

const markSameDocument = (page: Page) => page.evaluate(() => ((window as unknown as { __same: boolean }).__same = true));
const sameDocument = (page: Page) => page.evaluate(() => (window as unknown as { __same?: boolean }).__same === true);

test("the bare address is the home page: every ready specimen, each a link to its page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openHome(page);
  await expect(page).toHaveTitle(en["home.title"]);
  await expect(page.locator("h1")).toHaveText(en["home.headline"]);
  await expect(page.locator(".home .wordmark-name")).toHaveText(en["app.name"]);
  await expect(page.locator("canvas")).toHaveCount(0); // no specimen to draw until one is opened

  const ready = readingOrder();
  const specs = page.locator(".cab-spec");
  await expect(specs).toHaveCount(ready.length);
  // In reading order, so the keyboard goes through them as the contents do.
  expect(await specs.evaluateAll((els) => els.map((el) => el.getAttribute("data-entry")))).toEqual(ready.map((e) => e.id));
  for (const e of ready.slice(0, 3)) {
    await expect(page.locator(`.cab-spec[data-entry='${e.id}']`)).toHaveAttribute("href", `/${e.id}?persist=0`);
  }
  // The way in starts at the first page with a lesson's opening question when nothing has been read yet.
  const first = ready.find((e) => e.hook) ?? ready[0];
  await expect(page.locator(".home-start")).toHaveAttribute("data-entry", first.id);
  await expect(page.locator(".home-start")).toContainText(first.title);
  await expect(page.locator(".home-review")).toHaveCount(0); // nothing to review yet
  // Never opened, so no specimen carries a mark.
  await expect(page.locator(".cab-mark")).toHaveCount(0);

  // Every specimen stands inside the cabinet, and a bigger drawing is drawn bigger (one scale).
  const field = (await page.locator(".cab").boundingBox())!;
  const boxes = await specs.evaluateAll((els) => els.map((el) => ({ w: el.clientWidth, h: el.clientHeight, x: el.offsetLeft, y: el.offsetTop })));
  for (const b of boxes) {
    expect(b.x).toBeGreaterThanOrEqual(-1);
    expect(b.y).toBeGreaterThanOrEqual(-1);
    expect(b.x + b.w).toBeLessThanOrEqual(field.width + 1);
    expect(b.y + b.h).toBeLessThanOrEqual(field.height + 1);
  }
  expect(errors).toEqual([]);
});

test("pointing at a specimen names it; Shelves puts the same specimens on one shelf per unit", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openHome(page);
  const [first] = readingOrder();
  const spec = page.locator(`.cab-spec[data-entry='${first.id}']`);
  // The cloud packs drawings close, so a neighbour can lie over this one's middle: point at a
  // place where this specimen is the one on top (as a reader would), and again if the cloud
  // was still settling.
  await spec.scrollIntoViewIfNeeded();
  await expect(async () => {
    const at = await spec.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const points: [number, number][] = [];
      for (let i = 1; i < 10; i++) for (let j = 1; j < 10; j++) points.push([r.left + (r.width * i) / 10, r.top + (r.height * j) / 10]);
      points.sort((a, b) => Math.hypot(a[0] - r.left - r.width / 2, a[1] - r.top - r.height / 2) - Math.hypot(b[0] - r.left - r.width / 2, b[1] - r.top - r.height / 2));
      return points.find(([x, y]) => el.contains(document.elementFromPoint(x, y))) ?? null;
    });
    expect(at, "some part of the specimen is on top").not.toBeNull();
    await page.mouse.move(2, 2);
    await page.mouse.move(at![0], at![1], { steps: 4 });
    await expect(spec.locator(".cab-tag b")).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15000 });
  await expect(spec.locator(".cab-tag b")).toHaveText(first.title);

  await page.mouse.move(2, 2);
  await page.locator(".home-arrange button[data-arrange='shelves']").click();
  await expect(page.locator(".home-arrange button[data-arrange='shelves']")).toHaveAttribute("aria-checked", "true");
  const units = codexIndex().units as { title: string }[];
  const shown = await page.locator(".cab-unit").allTextContents();
  expect(shown.length).toBeGreaterThan(1);
  for (const name of shown) expect(units.map((u) => u.title)).toContain(name);
  await expect(page.locator(".cab-spec")).toHaveCount(readingOrder().length);
  // Each unit's name is the title of the row it heads: above its shelf's specimens, below the shelf before.
  await page.waitForTimeout(1200); // the specimens move to their shelves
  const rows = await page.locator(".cab-shelf").evaluateAll((shelves) =>
    shelves.map((s) => ({ line: s.getBoundingClientRect().top, name: s.querySelector(".cab-unit")?.getBoundingClientRect() })),
  );
  rows.forEach((row, i) => {
    if (!row.name) return;
    expect(row.name.bottom).toBeLessThan(row.line);
    if (i > 0) expect(row.name.top).toBeGreaterThan(rows[i - 1].line);
  });
});

test("on a touch screen the first tap names a specimen and the second opens it", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const page = await context.newPage();
  await openHome(page);
  const [a, b] = readingOrder();
  const spec = (e: IndexEntry) => page.locator(`.cab-spec[data-entry='${e.id}']`);
  await spec(a).scrollIntoViewIfNeeded();
  await spec(a).tap();
  await expect(spec(a)).toHaveClass(/named/);
  await expect(spec(a).locator(".cab-tag")).toHaveCSS("opacity", "1");
  expect(entryOf(page.url())).toBeNull();
  // Another specimen takes the name over.
  await spec(b).tap();
  await expect(spec(b)).toHaveClass(/named/);
  await expect(spec(a)).not.toHaveClass(/named/);
  expect(entryOf(page.url())).toBeNull();
  await spec(b).tap();
  await page.waitForURL((url) => entryOf(url) === b.id);
  await context.close();
});

test("cards due for review are on the home page, a link to the review", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // Two labelled parts of one page due today, one of another page due tomorrow.
  const [a, b] = readingOrder().filter((e) => entryJson(e.id).parts.filter((p: { label?: string }) => p.label).length >= 2);
  const parts = entryJson(a.id).parts.filter((p: { label?: string }) => p.label).map((p: { id: string }) => p.id);
  const day = Math.floor(Date.now() / 86_400_000);
  const cards = {
    [`part:${a.id}:${parts[0]}`]: { box: 0, due: day - 1 },
    [`part:${a.id}:${parts[1]}`]: { box: 1, due: day },
    [`part:${b.id}:x`]: { box: 2, due: day + 1 },
  };
  await page.addInitScript((data) => {
    if (!localStorage.getItem("codex:v2")) localStorage.setItem("codex:v2", data);
  }, JSON.stringify({ v: 2, cards }));
  await openHome(page, "");
  const review = page.locator(".home-review");
  await expect(review).toHaveText("2 cards to review");
  await expect(review).toHaveAttribute("href", `/${a.id}?review=1`);
  await review.click();
  await page.waitForURL((url) => url.searchParams.get("review") === "1");
  await expect(page.locator(".review")).toBeVisible();
});

test("the cabinet remembers what was opened: a mark once opened, the recap's seal once the lesson is done", async ({ page }) => {
  test.slow(); // two page turns
  await page.setViewportSize({ width: 1440, height: 900 });
  const [done, seen, opened] = readingOrder();
  await page.addInitScript(
    ({ done, seen }) => {
      if (!localStorage.getItem("codex:v2")) {
        localStorage.setItem("codex:v2", JSON.stringify({ v: 2, visited: { [done]: ["0"], [seen]: ["0"] }, done: { [done]: 20000 } }));
      }
    },
    { done: done.id, seen: seen.id },
  );
  await openHome(page, "");
  const spec = (e: IndexEntry) => page.locator(`.cab-spec[data-entry='${e.id}']`);
  await expect(page.locator(".cab-mark")).toHaveCount(2);
  await expect(spec(done)).toHaveAttribute("data-mark", "done");
  await expect(spec(done).locator(".cab-mark.done")).toHaveCount(1);
  await expect(spec(seen)).toHaveAttribute("data-mark", "seen");
  await expect(spec(seen)).toHaveAttribute("aria-label", new RegExp(`${seen.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}, opened before$`));
  await expect(spec(opened)).not.toHaveAttribute("data-mark");

  // Opening a page marks its specimen; nothing but the one progress record is stored.
  await spec(opened).click();
  await page.waitForURL((url) => entryOf(url) === opened.id);
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  await page.locator(".topbar .wordmark").click();
  await expect(page.locator(".home")).toBeVisible();
  await expect(spec(opened)).toHaveAttribute("data-mark", "seen");
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(["codex:v2"]);
});

test("a specimen opens its page in place; the wordmark and back turn home, forward turns again", async ({ page }) => {
  test.slow(); // three page turns
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message)); // a turn that runs long is cut short, never an error
  await openHome(page);
  await markSameDocument(page);
  const target = readingOrder()[1];

  await page.locator(`.cab-spec[data-entry='${target.id}']`).click();
  await page.waitForURL((url) => entryOf(url) === target.id);
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  await expect(page.locator(".ledger h1, .page-left h1").first()).toHaveText(target.title);
  expect(await sameDocument(page)).toBe(true);
  await expect(page).toHaveTitle(`${target.title} · ${en["app.name"]}`);
  // Focus starts on the new page's title, which was not scrolled to (the page opens at its top).
  await expect(page.locator(".page-left h1")).toBeFocused();
  expect(await page.locator(".page-left").evaluate((el) => el.scrollTop)).toBe(0);

  await page.locator(".topbar .wordmark").click();
  await expect(page.locator(".home")).toBeVisible();
  expect(entryOf(page.url())).toBeNull();
  await expect(page).toHaveTitle(en["home.title"]);
  expect(await sameDocument(page)).toBe(true);
  await expect(page.locator(".home h1")).toBeFocused();

  await page.goBack();
  await expect(page.locator(".page-left h1").first()).toHaveText(target.title);
  await page.goBack(); // back to the first home
  await expect(page.locator(".home")).toBeVisible();
  await page.goForward();
  await expect(page.locator(".page-left h1").first()).toHaveText(target.title);
  expect(await sameDocument(page)).toBe(true);
  await expect(page.locator("html")).not.toHaveAttribute("data-turn");
  expect(errors).toEqual([]);
});

/**
 * The view transition's animations for one turn of the page, as the browser runs them: which
 * pseudo-element, its keyframes' opacity at either end, and when it starts and ends (ms).
 */
async function turnAnimations(page: Page, turn: () => Promise<unknown>) {
  await page.evaluate(() => {
    const w = window as unknown as { __turn?: Promise<unknown> };
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (update) => {
      const vt = start(update);
      w.__turn = vt.ready.then(() =>
        document
          .getAnimations()
          .map((a) => a.effect as KeyframeEffect)
          .filter((e) => e.pseudoElement?.startsWith("::view-transition"))
          .map((e) => {
            const { delay = 0, duration } = e.getTiming();
            const frames = e.getKeyframes();
            return {
              on: e.pseudoElement!,
              from: Number(frames[0]?.opacity ?? 1),
              to: Number(frames[frames.length - 1]?.opacity ?? 1),
              start: delay,
              end: delay + Number(duration),
            };
          }),
      );
      return vt;
    };
  });
  await turn();
  await page.waitForFunction(() => (window as unknown as { __turn?: Promise<unknown> }).__turn);
  return page.evaluate(() => (window as unknown as { __turn: Promise<{ on: string; from: number; to: number; start: number; end: number }[]> }).__turn);
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`a turn shows one page at a time (${viewport.width}px)`, async ({ page }) => {
    test.slow(); // two page turns
    await page.setViewportSize(viewport);
    await openHome(page);
    const phone = viewport.width < 900;
    // While a turn runs, home's pieces each carry the paper (it lies on .home), so no leaf is see-through.
    const pieces = await page.evaluate(() => {
      document.documentElement.dataset.turn = "next";
      const out = [".home-top", ".home-copy", ".home-field"].map((s) => {
        const style = getComputedStyle(document.querySelector(s)!);
        return { s, background: style.backgroundColor, name: style.viewTransitionName };
      });
      delete document.documentElement.dataset.turn;
      return out;
    });
    for (const p of pieces) {
      expect(p.background, p.s).not.toBe("rgba(0, 0, 0, 0)");
      // A phone turns the whole screen as one sheet: home's pieces and an entry's don't line up.
      if (phone) expect(p.name, p.s).toBe("none");
    }
    const target = readingOrder()[1];
    const spec = page.locator(`.cab-spec[data-entry='${target.id}']`);
    await spec.hover(); // resting on it fetches its page, so the turn starts at once
    await page.waitForTimeout(600);
    const forward = await turnAnimations(page, () => spec.click());
    if (phone) expect(forward.map((a) => a.on).filter((on) => !on.endsWith("(root)"))).toEqual([]);
    await expect(page.locator(".page-left h1")).toHaveText(target.title);
    await expect(page.locator("html")).not.toHaveAttribute("data-turn");

    // Reduced motion: nothing turns; the old page has faded out before the new one fades in.
    await page.emulateMedia({ reducedMotion: "reduce" });
    const back = await turnAnimations(page, () => page.locator(".topbar .wordmark").click());
    const out = back.filter((a) => a.on.includes("-old(") && a.to === 0);
    const inn = back.filter((a) => a.on.includes("-new(") && a.from === 0);
    expect(out.length).toBeGreaterThan(0);
    expect(inn.map((a) => a.on).sort()).toEqual(out.map((a) => a.on.replace("-old(", "-new(")).sort());
    expect(Math.max(...out.map((a) => a.end))).toBeLessThanOrEqual(Math.min(...inn.map((a) => a.start)));
    expect(back.filter((a) => a.on.includes("-group(") && a.end > 0)).toEqual([]);
    await expect(page.locator(".home")).toBeVisible();
  });
}

test("the way in carries on where the learner left off", async ({ page }) => {
  const ready = readingOrder();
  const last = ready[3];
  await page.addInitScript((entry) => {
    if (!localStorage.getItem("codex:v2")) {
      localStorage.setItem("codex:v2", JSON.stringify({ v: 2, last: { entry, stop: "0", day: 20000 } }));
    }
  }, last.id);
  await openHome(page, "");
  await expect(page.locator(".home-start")).toHaveAttribute("data-entry", last.id);
  await expect(page.locator(".home-start")).toContainText(last.title);
});

test("on a phone the home page scrolls and nothing is wider than the phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page);
  // The cabinet starts in the first screen; the steps follow it.
  expect((await page.locator(".cab").boundingBox())!.y).toBeLessThan(844 - 300);
  await expect(page.locator(".home-field .home-steps")).toBeVisible();
  for (const arrange of ["cloud", "shelves"]) {
    await page.locator(`.home-arrange button[data-arrange='${arrange}']`).click();
    await page.waitForTimeout(1200); // the specimens move to their new places, and their names follow
    const overflow = await page.evaluate(() => {
      const home = document.querySelector(".home")!;
      const wide = [...home.querySelectorAll<HTMLElement>(".home-copy *, .cab-spec, .home-arrange")].filter(
        (el) => el.getBoundingClientRect().right > window.innerWidth + 1,
      );
      return { scroll: home.scrollWidth, wide: wide.map((el) => el.className) };
    });
    expect(overflow.scroll, arrange).toBeLessThanOrEqual(390);
    expect(overflow.wide, arrange).toEqual([]);
  }
  // The longest name, shown, stays on the phone's screen.
  const longest = readingOrder().reduce((a, b) => (b.title.length > a.title.length ? b : a));
  const spec = page.locator(`.cab-spec[data-entry='${longest.id}']`);
  await spec.scrollIntoViewIfNeeded();
  await spec.hover();
  await page.waitForTimeout(400);
  const tag = (await spec.locator(".cab-tag").boundingBox())!;
  expect(tag.x).toBeGreaterThanOrEqual(0);
  expect(tag.x + tag.width).toBeLessThanOrEqual(390);
  await page.locator(".cab-spec").last().scrollIntoViewIfNeeded();
  await expect(page.locator(".cab-spec").last()).toBeInViewport();
});
