import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { decodeSlip, encodeSlip } from "../src/state/slip";
import { openView, storeState } from "./helpers";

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

test("the first answer to a question is kept; finishing the tour gives a slip the teacher page reads", async ({ page, context }) => {
  await page.clock.setFixedTime(MONDAY);
  await page.goto("/?entry=atp-synthase");
  await page.evaluate(() => localStorage.clear());
  await openView(page, "entry=atp-synthase", [], true);
  await expect(page.locator(".slip")).toHaveCount(0);
  for (const i of [1, 2]) await page.locator(".tour-ribbon button").nth(i).click();
  await page.locator(".margin-question .options button").nth(1).click(); // the right answer
  await page.locator(".margin-question .options button").nth(0).click(); // changing one's mind doesn't count
  expect((await progress(page)).answers["atp-synthase"]["count-the-ring"].correct).toBe(true);

  await openView(page, "entry=atp-synthase&stop=2", [], true);
  await expect(page.locator(".margin-question .options button").nth(1)).toHaveAttribute("aria-pressed", "true");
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
