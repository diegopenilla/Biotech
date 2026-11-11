import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { exportProgress, importProgress, mergeProgress, parseProgress } from "../src/state/progress";
import { decodeSlip, encodeSlip } from "../src/state/slip";
import { entryJson, openView, storeState } from "./helpers";

/**
 * The learner's progress on this device: kept safely, reviewed on a schedule, carried to
 * another device by file, and summed up in a completion slip a teacher can read.
 */

test.use({ viewport: { width: 1440, height: 900 } });

const DAY = 86_400_000;
const MONDAY = new Date("2026-11-02T10:00:00Z");

async function progress(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem("codex:v2") ?? "null"));
}

test("slip codes round-trip, and a mistyped code is refused", () => {
  const slip = { entry: 47, stops: 3, visited: 3, questions: 1, right: 1, parts: 8, found: 5, day: 20_394 };
  const code = encodeSlip(slip);
  expect(code).toMatch(/^[0-9A-Z]{5}(-[0-9A-Z]{5}){3}$/);
  expect(decodeSlip(code)).toEqual(slip);
  expect(decodeSlip(code.toLowerCase().replaceAll("-", " "))).toEqual(slip); // forgiving about case and spacing
  const typo = code.slice(0, 3) + (code[3] === "A" ? "B" : "A") + code.slice(4);
  expect(decodeSlip(typo)).toBeNull();
});

test("version 1 discoveries carry over, and a damaged record is backed up, not lost", async ({ page }) => {
  await page.goto("/?entry=atp-synthase");
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("codex:v1", JSON.stringify({ discovered: { "atp-synthase": ["c-ring", "beta"] } }));
  });
  await openView(page, "entry=atp-synthase", [], true);
  await expect(page.locator(".parts h3 .found")).toContainText("2 of");
  await page.locator(".part[data-part='alpha']").click();
  expect((await progress(page)).discovered["atp-synthase"]).toEqual(["c-ring", "beta", "alpha"]);

  // One slice unreadable: the others survive, and the original is kept aside.
  await page.evaluate(() =>
    localStorage.setItem("codex:v2", JSON.stringify({ v: 2, discovered: { "atp-synthase": ["c-ring"] }, cards: "garbage" })),
  );
  await openView(page, "entry=atp-synthase", [], true);
  await expect(page.locator(".parts h3 .found")).toContainText("1 of");
  expect(await page.evaluate(() => localStorage.getItem("codex:v2:corrupt"))).toContain("garbage");
});

test("a tab running an older build keeps the data it doesn't know when it writes", async ({ page }) => {
  // Progress as a newer version might store it: a slice and fields this build has never seen.
  await page.clock.setFixedTime(MONDAY);
  const day = Math.floor(MONDAY.getTime() / DAY);
  const stored = {
    v: 2,
    discovered: { "atp-synthase": ["beta"] },
    answers: { "atp-synthase": { "count-the-ring": { key: "from-a-newer-build", choice: -1, correct: true, day, picks: [2, 0], tries: 2, hint: "used" } } },
    cards: { "part:atp-synthase:beta": { box: 2, due: day + 3, lapses: 1 } },
    settings: { level: "deep", coach: 3, theme: "night" },
    stamps: { "atp-synthase": ["opened", "explored"] },
  };
  await page.goto("/?entry=atp-synthase");
  await page.evaluate((s) => {
    localStorage.clear();
    localStorage.setItem("codex:v2", JSON.stringify(s));
  }, stored);
  await openView(page, "entry=atp-synthase", [], true);
  await page.locator(".part[data-part='c-ring']").click(); // a write: re-read, change, store

  const p = await progress(page);
  expect(p.discovered["atp-synthase"]).toEqual(["beta", "c-ring"]); // the new data
  expect(p.cards["part:atp-synthase:c-ring"]).toEqual({ box: 0, due: day + 1 });
  expect(p.last).toEqual({ entry: "atp-synthase", stop: expect.any(String), day });
  expect(p.stamps).toEqual(stored.stamps); // alongside the unknown slice
  expect(p.answers).toEqual(stored.answers); // and the unknown fields, untouched
  expect(p.cards["part:atp-synthase:beta"]).toEqual(stored.cards["part:atp-synthase:beta"]);
  expect(p.settings).toEqual(stored.settings);
  // Nothing in it was damaged, so nothing was set aside.
  expect(await page.evaluate(() => localStorage.getItem("codex:v2:corrupt"))).toBeNull();
});

test("where the learner was last: the stop a page opens on, then every stop gone to", async ({ page }) => {
  await page.clock.setFixedTime(MONDAY);
  const day = Math.floor(MONDAY.getTime() / DAY);
  await page.goto("/?entry=atp-synthase");
  await page.evaluate(() => localStorage.clear());
  await openView(page, "entry=atp-synthase", [], true);
  const tour = await storeState<string[]>(page, "s.entry.tour.map((t) => t.id)");
  expect((await progress(page)).last).toEqual({ entry: "atp-synthase", stop: tour[0], day });
  await page.locator(".step-bar button[data-step='3']").click(); // Begin, then stops 1 to 3
  await expect.poll(async () => (await progress(page)).last).toEqual({ entry: "atp-synthase", stop: tour[2], day });

  await openView(page, "entry=dna&stop=1", [], true);
  const dna = await storeState<string[]>(page, "s.entry.tour.map((t) => t.id)");
  expect((await progress(page)).last).toEqual({ entry: "dna", stop: dna[1], day });
  expect((await progress(page)).visited["atp-synthase"]).toEqual([tour[0], tour[2]]);
});

test("merging two devices' progress: the earliest day done, the latest place, nothing unknown lost", () => {
  const { progress: here } = parseProgress({
    v: 2,
    done: { a: 20_000, b: 20_010 },
    last: { entry: "a", stop: "s1", day: 20_010 },
    settings: { second: "es" },
    stamps: { a: 1 },
  });
  const { progress: there, damaged } = parseProgress({
    done: { b: 20_005, c: 20_020 },
    last: { entry: "c", stop: "s2", day: 20_020 },
    settings: { second: "fr", level: "plain" },
    stamps: { b: 2 },
    shelf: ["c"],
  });
  expect(damaged).toBe(false);
  const merged = mergeProgress(here, there);
  expect(merged.done).toEqual({ a: 20_000, b: 20_005, c: 20_020 });
  expect(merged.last).toEqual({ entry: "c", stop: "s2", day: 20_020 });
  expect(merged.settings).toEqual({ second: "es", level: "plain" });
  expect(merged.stamps).toEqual({ a: 1 }); // an unknown slice can't be merged: this device's wins
  expect(merged.shelf).toEqual(["c"]);
  expect(merged.v).toBeUndefined(); // the format version is written on save, not carried
  // The export keeps all of it.
  expect(importProgress(exportProgress(merged))).toEqual(merged);
  // A known slice that doesn't parse is still dropped (and the record reported damaged).
  expect(parseProgress({ done: { a: "yesterday" }, shelf: 1 })).toMatchObject({ damaged: true, progress: { done: {}, shelf: 1 } });
});

test("a discovered part comes back the next day as a review card", async ({ page }) => {
  await page.clock.setFixedTime(MONDAY);
  await page.goto("/?entry=atp-synthase");
  await page.evaluate(() => localStorage.clear());
  await openView(page, "entry=atp-synthase", [], true);
  await page.locator(".part[data-part='c-ring']").click();
  await expect(page.locator(".journal-status")).toContainText("Next review tomorrow");

  await page.clock.setFixedTime(new Date(MONDAY.getTime() + DAY));
  await openView(page, "entry=atp-synthase", [], true);
  await expect(page.locator(".journal-status")).toHaveText("1 card to review");
  await page.locator(".journal-review").click();

  // Names are hidden while reviewing; the part is lit on the model. The top bar stays, and names none.
  await expect(page.locator(".parts")).toHaveCount(0);
  await expect(page.locator("svg.leaders")).toHaveClass(/hidden/);
  await expect(page.locator(".topbar .crumbs")).toBeVisible();
  await expect(page.locator(".topbar")).not.toContainText("c-ring");
  expect(await storeState(page, "s.selected")).toBe("c-ring");
  await expect(page.locator(".review .q")).toHaveText("Which part is lit up?");
  await expect(page.locator(".review .options button")).toHaveCount(4);
  await page.locator(".review .options button", { hasText: /^c-ring$/ }).click();
  await expect(page.locator(".review-feedback")).toHaveText("Right.");
  const card = (await progress(page)).cards["part:atp-synthase:c-ring"];
  expect(card.box).toBe(1);
  await page.locator(".review-next").click();
  await expect(page.locator(".review")).toContainText("Nothing more to review today");
  await page.locator(".review-back").click();
  await expect(page.locator(".journal-status")).toHaveText("Next review tomorrow");
});

test("the review goes through every entry with cards due, then says when the next comes back", async ({ page }) => {
  await page.clock.setFixedTime(MONDAY);
  const day = Math.floor(MONDAY.getTime() / DAY);
  const due = { "atp-synthase": "c-ring", hemoglobin: "heme" } as Record<string, string>;
  const nameOf = (entry: string) => entryJson(entry).parts.find((p: { id: string }) => p.id === due[entry]).name;
  await page.goto("/?entry=dna");
  await page.evaluate((day) => {
    localStorage.clear();
    localStorage.setItem("codex:v2", JSON.stringify({
      v: 2,
      discovered: { "atp-synthase": ["c-ring"], hemoglobin: ["heme"] },
      cards: { "part:atp-synthase:c-ring": { box: 0, due: day }, "part:hemoglobin:heme": { box: 1, due: day - 2 }, "part:dna:strand-1": { box: 2, due: day + 3 } },
    }));
  }, day);

  // An entry with nothing of its own due shows no count: a page only offers the review it can give.
  await openView(page, "entry=dna", [], true);
  await expect(page.locator(".review-due")).toHaveCount(0);
  await openView(page, "entry=hemoglobin", [], true);
  await expect(page.locator(".review-due")).toHaveText("1 card to review");

  // ?review=1 alone opens the first entry (in reading order) with cards due, its part cards included.
  await page.goto("/?review=1");
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  const first = await storeState<string>(page, "s.entry.id");
  const second = Object.keys(due).find((e) => e !== first)!;
  expect(Object.keys(due)).toContain(first);
  await expect(page.locator(".review .q")).toHaveText("Which part is lit up?");
  await page.locator(".review .options button", { hasText: new RegExp(`^${nameOf(first)}$`) }).click();
  await page.locator(".review-next").click();

  // This entry is done; the review carries on at the other one.
  const onward = page.locator(".review-onward");
  await expect(onward).toHaveAttribute("data-entry", second);
  await expect(onward).toContainText("1 card to review");
  await onward.click();
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  expect(await storeState(page, "[s.entry.id, s.reviewing]")).toEqual([second, true]);
  await page.locator(".review .options button", { hasText: new RegExp(`^${nameOf(second)}$`) }).click();
  await page.locator(".review-next").click();

  // Every card is done: the stamp, and when the next one comes back.
  await expect(page.locator(".review-done .stamp")).toHaveAttribute("aria-label", "Today's review done");
  await expect(page.locator(".review-done .come-back")).toHaveText("The next card comes back tomorrow.");
  await expect(page.locator(".review-onward")).toHaveCount(0);
  await page.locator(".review-back").click();
  await expect(page.locator(".review-due")).toHaveCount(0);
});

test("the first answer to a question is kept; finishing the tour gives a slip the teacher page reads", async ({ page, context }) => {
  await page.clock.setFixedTime(MONDAY);
  await page.goto("/?entry=atp-synthase");
  await page.evaluate(() => localStorage.clear());
  await openView(page, "entry=atp-synthase", [], true);
  await expect(page.locator(".slip")).toHaveCount(0);
  for (const k of [2, 3]) await page.locator(`.step-bar button[data-step="${k}"]`).click(); // stops 2 and 3
  await page.locator(".check.predict .options button").nth(1).click(); // the right answer
  await page.locator(".confidence button[data-conf='1']").click(); // fairly sure: locked in
  await page.locator(".check.predict .options button").nth(0).click({ force: true }); // changing one's mind is no longer possible
  expect((await progress(page)).answers["atp-synthase"]["count-the-ring"].correct).toBe(true);

  await openView(page, "entry=atp-synthase&stop=2", [], true);
  await expect(page.locator(".check.predict .options button").nth(1)).toHaveAttribute("aria-pressed", "true");
  const code = (await page.locator(".slip code").textContent())!;
  expect(decodeSlip(code)).toMatchObject({ entry: 47, stops: 3, visited: 3, questions: 1, right: 1 });

  const teacher = await context.newPage();
  await teacher.goto("/?teacher=1");
  await teacher.locator(".teacher textarea").fill(`Ana: ${code}\nnot a code at all`);
  const row = teacher.locator(".teacher tbody tr").first();
  await expect(row).toContainText("Ana");
  await expect(row).toContainText("ATP synthase");
  await expect(row.locator("td").nth(2)).toHaveText("3 / 3");
  await expect(row.locator("td").nth(3)).toHaveText("1 / 1");
  await expect(teacher.locator(".teacher tr.invalid")).toHaveCount(1);
  await expect(teacher.locator(".teacher caption")).toHaveText("1 slip");
});

test("progress moves to another device as a file", async ({ page, browser }) => {
  await page.goto("/?entry=atp-synthase");
  await page.evaluate(() => localStorage.clear());
  await openView(page, "entry=atp-synthase", [], true);
  await page.locator(".part[data-part='c-ring']").click();
  await page.locator(".part[data-part='beta']").click();
  const download = page.waitForEvent("download");
  await page.locator(".journal-file button").click();
  const file = await (await download).path();
  expect(JSON.parse(readFileSync(file, "utf8")).format).toBe("atlas.progress/1");

  const other = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await openView(other, "entry=atp-synthase", [], true);
  await expect(other.locator(".parts h3 .found")).toContainText("0 of");
  await other.locator(".journal-file input[type=file]").setInputFiles(file);
  await expect(other.locator(".journal-note")).toHaveText("Progress loaded.");
  await expect(other.locator(".parts h3 .found")).toContainText("2 of");
  await other.locator(".journal-file input[type=file]").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from("{}") });
  await expect(other.locator(".journal-note")).toHaveText("That file is not progress saved from the Atlas.");
});
