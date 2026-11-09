import { expect, test, type Page } from "@playwright/test";
import {
  codexIndex, entryJson, expectTidyLabels, labelGeometry, openView, shotPath, storeState, waitForLabels,
} from "./helpers";

/**
 * Every entry is a lesson: Begin (the hook) → its stops → Recap. A prediction is locked in
 * with a confidence, answered with that option's own feedback, and shown on the model; an
 * explanation is written (never saved), compared with a model answer and self-graded; the
 * recap marks the entry done.
 */

const DAY = 86_400_000;
const MONDAY = new Date("2026-11-02T10:00:00Z");
const ENTRY = "hemoglobin";

async function progress(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem("codex:v2") ?? "null"));
}

/** Open the entry fresh, with progress kept (and cleared first) and the clock on a Monday. */
async function fresh(page: Page, query = `entry=${ENTRY}`) {
  await page.clock.setFixedTime(MONDAY);
  await page.goto(`/?entry=${ENTRY}`);
  await page.evaluate(() => localStorage.clear());
  await openView(page, query, [], true);
}

const nextEntry = (id: string) => {
  // The reading order of the contents: units, their chapters, their ready entries.
  const index = codexIndex();
  const chapters = new Map(index.chapters.map((c: { id: string }) => [c.id, c]));
  const order: string[] = index.units.flatMap((u: { chapters: string[] }) =>
    u.chapters.flatMap((c) => (chapters.get(c) as { entries: string[] }).entries));
  const ready = new Set(index.entries.filter((e: { status: string }) => e.status === "available").map((e: { id: string }) => e.id));
  const after = order.slice(order.indexOf(id) + 1).find((e) => ready.has(e));
  return index.entries.find((e: { id: string }) => e.id === after);
};

test.use({ viewport: { width: 1440, height: 900 } });

test("a lesson from its beginning to its recap", async ({ page }) => {
  const entry = entryJson(ENTRY);
  const predictStop = entry.tour.findIndex((s: { predict?: unknown }) => s.predict);
  const predict = entry.tour[predictStop].predict;
  const explainStop = entry.tour.findIndex((s: { explain?: unknown }) => s.explain);
  const explain = entry.tour[explainStop].explain;
  const steps = entry.tour.length + 2;
  await fresh(page);

  // Begin: the hook question, how long, how many steps and checks, one obvious action.
  const lesson = page.locator(".lesson");
  await expect(lesson).toHaveAttribute("data-phase", "begin");
  await expect(page.locator(".begin .hook")).toHaveText(entry.hook.question);
  await expect(page.locator(".lesson-meta")).toHaveText(`about ${entry.minutes} min · ${entry.tour.length} steps · 2 checks`);
  await expect(page.locator(".step-bar li")).toHaveCount(steps);
  await expect(page.locator(".step-bar button[data-step='0']")).toHaveAttribute("aria-current", "step");
  await expect(page.locator(".step-count")).toHaveText(`1 of ${steps}`);
  await expect(page.locator(".lesson .primary")).toHaveCount(1);
  await page.screenshot({ path: shotPath("lesson-hemoglobin-begin") });

  // Begin, then the n key: the steps walk forward, the heading takes focus.
  await page.locator("[data-action='begin']").click();
  await expect(lesson).toHaveAttribute("data-phase", "tour");
  await expect(page.locator(".narrative h2")).toHaveText(entry.tour[0].title);
  await expect(page.locator(".narrative h2")).toBeFocused();
  for (let i = 1; i <= predictStop; i++) await page.keyboard.press("n");
  await expect(page.locator(".narrative h2")).toHaveText(entry.tour[predictStop].title);
  expect(await storeState(page, "s.view")).toBe(entry.tour[predictStop].view);

  // Predict: a pick asks how sure; until then nothing is stored, and Next is not the primary action.
  const options = page.locator(".check.predict .options button");
  await expect(page.locator(".confidence")).toHaveCount(0);
  await expect(page.locator(".step-next")).not.toHaveClass(/primary/);
  const wrong = predict.answer === 0 ? 1 : 0;
  await options.nth(wrong).click();
  await expect(options.nth(wrong)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".confidence button")).toHaveText(["Guessing", "Fairly sure", "Certain"]);
  expect((await progress(page)).answers[ENTRY]).toBeUndefined();
  await page.locator(".confidence button[data-conf='2']").click();

  // Locked in: the verdict is an icon and words in a live region, never colour alone.
  const verdict = page.locator(".verdict-region[role='status'] .verdict");
  await expect(verdict).toHaveClass(/wrong/);
  await expect(verdict.locator("svg")).toHaveCount(1);
  await expect(verdict).toContainText(`Not quite: the answer is “${predict.options[predict.answer]}”.`);
  await expect(verdict).toContainText("You were sure");
  await expect(page.locator(".you-said")).toHaveText("How sure you were: Certain");
  await expect(page.locator(".check .feedback")).toHaveText(predict.feedback[wrong]);
  await expect(options.nth(predict.answer)).toHaveClass(/right/);
  await expect(options.nth(wrong)).toHaveClass(/wrong/);
  await expect(options.nth(wrong).locator(".sr")).toHaveText(" (your answer)");
  await options.nth(predict.answer).click({ force: true }); // locked (aria-disabled): changing one's mind changes nothing
  await expect(options.nth(wrong)).toHaveAttribute("aria-pressed", "true");
  const answer = (await progress(page)).answers[ENTRY][entry.tour[predictStop].id];
  expect(answer).toEqual({ key: predict.key, choice: wrong, correct: false, day: Math.floor(MONDAY.getTime() / DAY), tries: 1, conf: 2 });

  // The model flies to the view that shows the answer and lights its part; Reset comes back to it.
  const o = predict.observe;
  await expect.poll(() => storeState(page, "[s.variant, s.view, s.selected, s.observing]")).toEqual(
    [o.variant ?? entry.default_variant, o.view, o.part, true]);
  await expect(page.locator(".step-next")).toHaveClass(/primary/);
  await waitForLabels(page);
  await page.screenshot({ path: shotPath("lesson-hemoglobin-predict") });
  await page.locator(".dock-tools button", { hasText: "Reset view" }).click();
  expect(await storeState(page, "[s.variant, s.view, s.selected]")).toEqual([o.variant ?? entry.default_variant, o.view, null]);

  // p goes back a step; the answered question stays answered there.
  await page.keyboard.press("p");
  await expect(page.locator(".narrative h2")).toHaveText(entry.tour[predictStop - 1].title);
  for (let i = predictStop; i <= explainStop; i++) await page.keyboard.press("n");
  await expect(page.locator(".narrative h2")).toHaveText(entry.tour[explainStop].title);

  // Explain: typing never moves the lesson (n is a letter there) and is never stored or put in the URL.
  const draft = page.locator(".explain-draft textarea");
  await draft.fill("It changes shape when oxygen binds");
  await draft.press("n");
  await expect(page.locator(".narrative h2")).toHaveText(entry.tour[explainStop].title);
  await page.locator(".explain-show").click();
  await expect(page.locator(".explain-model ul li")).toHaveCount(explain.points.length);
  await page.locator(".grade button[data-grade='1']").click();
  await expect(page.locator(".grade button[data-grade='1']")).toHaveAttribute("aria-pressed", "true");
  const p = await progress(page);
  expect(p.explained[ENTRY][entry.tour[explainStop].id]).toMatchObject({ key: explain.key, grade: 1 });
  expect(JSON.stringify(p) + page.url()).not.toContain("oxygen binds");
  await page.screenshot({ path: shotPath("lesson-hemoglobin-explain") });

  // Finish: the recap, the confident mistake as "your surprise", the next entry's hook, a day to come back.
  await expect(page.locator(".step-next")).toHaveText("Finish");
  await page.locator(".step-next").click();
  await expect(lesson).toHaveAttribute("data-phase", "recap");
  await expect(page.locator(".recap-lines li")).toHaveCount(entry.recap.length);
  await expect(page.locator(".surprise .q")).toHaveText(predict.question);
  await expect(page.locator(".come-back")).toHaveText("Come back on Tuesday to keep it.");
  const next = nextEntry(ENTRY);
  await expect(page.locator(".recap-next")).toHaveAttribute("data-entry", next.id);
  if (next.hook) await expect(page.locator(".recap-next-hook")).toHaveText(next.hook);
  await expect(page.locator(".stamp")).toHaveAttribute("aria-label", /done/);
  const done = await progress(page);
  expect(done.done[ENTRY]).toBe(Math.floor(MONDAY.getTime() / DAY));
  expect(done.last).toMatchObject({ entry: ENTRY, stop: entry.tour[entry.tour.length - 1].id });
  await page.waitForTimeout(500); // the stamp settles
  await page.screenshot({ path: shotPath("lesson-hemoglobin-recap") });

  // The place is in the link: a reload opens the recap again.
  await expect.poll(() => page.evaluate(() => location.hash)).toContain("at=recap");
  await page.reload();
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  await expect(lesson).toHaveAttribute("data-phase", "recap");
});

test("coming back: Begin offers to continue where the learner was", async ({ page }) => {
  await fresh(page, `entry=${ENTRY}&stop=1`);
  await openView(page, `entry=${ENTRY}`, [], true);
  await expect(page.locator(".lesson")).toHaveAttribute("data-phase", "begin");
  await page.locator("[data-action='resume']").click();
  expect(await storeState(page, "[s.phase, s.stop]")).toEqual(["tour", 1]);
});

test("an entry without a hook starts at its first stop, and still ends on a recap", async ({ page }) => {
  const index = codexIndex();
  const plain = index.entries.find((e: { status: string; hook?: string }) => e.status === "available" && !e.hook);
  test.skip(!plain, "every entry has a lesson hook");
  const entry = entryJson(plain.id);
  await openView(page, `entry=${plain.id}`);
  await expect(page.locator(".lesson")).toHaveAttribute("data-phase", "tour");
  await expect(page.locator(".step-bar li")).toHaveCount(entry.tour.length + 1);
  await expect(page.locator(".step-bar li").last()).toHaveAttribute("data-phase", "recap");
  for (let i = 0; i < entry.tour.length; i++) await page.keyboard.press("n");
  await expect(page.locator(".lesson")).toHaveAttribute("data-phase", "recap");
  // "What you now know" only heads recap lines; a page without them just ends its lesson.
  await expect(page.locator(".recap h2")).toHaveText(entry.recap?.length ? "What you now know" : "End of the lesson");
  await expect(page.locator(".recap-lines")).toHaveCount(entry.recap?.length ? 1 : 0);
});

test("the lesson comes first: Begin above the fold on a desktop, first in the phone's sheet", async ({ page }) => {
  await openView(page, `entry=${ENTRY}`);
  // Under the title and the job line, before why it matters, the measurements and the sources.
  const order = await page.locator(".ledger > *").evaluateAll((els) => els.map((el) => el.className.split(" ")[0]));
  expect(order.indexOf("lesson")).toBeLessThan(order.indexOf("about"));
  expect(order.indexOf("entry-header")).toBeLessThan(order.indexOf("lesson"));
  const begin = await page.locator("[data-action='begin']").boundingBox();
  expect(begin!.y + begin!.height).toBeLessThanOrEqual(900);

  await page.setViewportSize({ width: 390, height: 844 });
  const sheet = await page.locator(".page-left").boundingBox();
  const lesson = await page.locator(".lesson").boundingBox();
  expect(lesson!.y - sheet!.y).toBeLessThan(60); // straight under the sheet's handle
  const hook = await page.locator(".begin .hook").boundingBox();
  expect(hook!.y + hook!.height).toBeLessThanOrEqual(sheet!.y + sheet!.height);
  await expect(page.locator(".entry-header h1")).toHaveText(entryJson(ENTRY).title); // named for screen readers
});

test("the dots and the source notes are finger-sized targets", async ({ page }) => {
  await openView(page, `entry=${ENTRY}`);
  // 22 px above and below its middle, a tap still lands on it (its own box is far smaller).
  const reach = (sel: string) => page.locator(sel).first().evaluate((el) => {
    el.scrollIntoView({ block: "center" });
    const r = el.getBoundingClientRect();
    const x = r.x + r.width / 2;
    const y = r.y + r.height / 2;
    return [y - 21, y + 21].every((at) => el.contains(document.elementFromPoint(x, at))) && r.height < 44;
  });
  expect(await reach(".step-bar button")).toBe(true);
  expect(await reach(".notes .note")).toBe(true);
});

test("with reduced motion, the stamp is simply there", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/?persist=0#e=${ENTRY}&stop=2&at=recap`);
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  const stamp = page.locator(".stamp");
  await expect(stamp).toBeVisible();
  expect(await stamp.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
  expect(await stamp.evaluate((el) => getComputedStyle(el).opacity)).toBe("0.85");
});

/** Text left after removing every bracketed (translated) run; numbers and punctuation don't count. */
function untranslated(text: string): string {
  let rest = text;
  for (let prev = ""; prev !== rest; ) {
    prev = rest;
    rest = rest.replace(/⟦[^⟦⟧⦃⦄]*⟧|⦃[^⟦⟧⦃⦄]*⦄/g, " ");
  }
  return rest.replace(/(?<!\p{L})(nm|µm|mm)(?!\p{L})|Å/gu, " ").replace(/[\s\d.,:;·%–—\-+/×()[\]№°'"’“”…✓?≈=<>~]+/gu, " ").trim();
}

test("pseudo-locale: every step of the lesson is translatable", async ({ page }) => {
  await page.clock.setFixedTime(MONDAY);
  await openView(page, `entry=${ENTRY}&lang=xx`);
  const lessonText = async () => untranslated(await page.locator(".lesson").evaluate((el) => {
    const clone = el.cloneNode(true) as HTMLElement;
    clone.querySelectorAll("[translate='no']").forEach((n) => n.remove());
    const attrs = [...el.querySelectorAll("[aria-label], [title]")].flatMap((n) =>
      ["aria-label", "title"].map((a) => n.getAttribute(a) ?? ""));
    return `${clone.textContent} ${attrs.join(" ")}`;
  }));
  expect(await lessonText(), "Begin").toBe("");
  await page.locator("[data-action='begin']").click();
  const entry = entryJson(ENTRY);
  const predictStop = entry.tour.findIndex((s: { predict?: unknown }) => s.predict);
  for (let i = 1; i <= predictStop; i++) await page.keyboard.press("n");
  await page.locator(".check.predict .options button").first().click();
  expect(await lessonText(), "confidence").toBe("");
  await page.locator(".confidence button[data-conf='1']").click();
  expect(await lessonText(), "feedback").toBe("");
  for (let i = predictStop; i < entry.tour.length - 1; i++) await page.keyboard.press("n");
  await page.locator(".explain-show").click();
  await page.locator(".grade button[data-grade='2']").click();
  expect(await lessonText(), "explain").toBe("");
  await page.keyboard.press("n");
  await expect(page.locator(".lesson")).toHaveAttribute("data-phase", "recap");
  expect(await lessonText(), "recap").toBe("");
});

// What the lesson looks like, and that the labels still fit beside it, at desktop and phone width.
for (const lang of ["en", "de"]) {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    test(`${lang} at ${viewport.width}px: the lesson's steps fit, labels stay tidy`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.clock.setFixedTime(MONDAY);
      const entry = entryJson(ENTRY, lang);
      const predictStop = entry.tour.findIndex((s: { predict?: unknown }) => s.predict);
      const name = `lesson-${ENTRY}-${lang}-${viewport.width}`;
      const phone = viewport.width < 600;
      await openView(page, `entry=${ENTRY}&lang=${lang}`);
      await waitForLabels(page);
      expectTidyLabels(await labelGeometry(page));
      if (phone) await page.locator(".sheet-handle").click(); // open the notes sheet
      await page.screenshot({ path: shotPath(`${name}-begin`) });
      await page.locator("[data-action='begin']").click();
      for (let i = 1; i <= predictStop; i++) await page.keyboard.press("n");
      await page.locator(".check.predict .options button").first().click();
      await page.locator(".confidence button[data-conf='0']").click();
      await expect.poll(() => storeState(page, "s.observing")).toBe(true);
      await expect(page.locator('body[data-ready="1"]')).toBeAttached();
      await waitForLabels(page);
      expectTidyLabels(await labelGeometry(page));
      await page.locator(".check.predict").scrollIntoViewIfNeeded();
      await page.screenshot({ path: shotPath(`${name}-predict`) });
      for (let i = predictStop; i < entry.tour.length; i++) await page.keyboard.press("n");
      await expect(page.locator(".lesson")).toHaveAttribute("data-phase", "recap");
      await page.screenshot({ path: shotPath(`${name}-recap`) });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
      // Nothing in the lesson runs wider than the page.
      const overflow = await page.locator(".ledger").evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(overflow).toBeLessThanOrEqual(1);
    });
  }
}
