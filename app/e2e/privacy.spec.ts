import { expect, test, type Page } from "@playwright/test";
import { openView } from "./helpers";

/**
 * The free app is for every age, including under-13s, so it must be private by construction:
 * no request to any other origin, no cookies, nothing stored but discoveries (and nothing at
 * all with ?persist=0), and no referrer on outbound citation links.
 *
 * Runs against the production build (`vite preview`), which serves public/_headers, so a
 * Content-Security-Policy violation also fails here before it can reach a deploy.
 */

test.use({ viewport: { width: 1440, height: 900 } });

const ALLOWED_KEYS = ["codex:v2"];

function watch(page: Page) {
  const offsite: string[] = [];
  const violations: string[] = [];
  const origin = new URL(test.info().project.use.baseURL!).origin;
  page.on("request", (r) => {
    const url = r.url();
    if (url.startsWith("data:") || url.startsWith("blob:")) return;
    if (new URL(url).origin !== origin) offsite.push(url);
  });
  page.on("console", (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) violations.push(m.text());
  });
  return { offsite, violations };
}

async function storageKeys(page: Page): Promise<string[]> {
  return page.evaluate(() => Object.keys(localStorage).sort());
}

test("production headers forbid other origins and the referrer", async ({ request }) => {
  const res = await request.get("/");
  const csp = res.headers()["content-security-policy"] ?? "";
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("connect-src 'self'");
  expect(csp).not.toContain("unsafe-eval");
  expect(res.headers()["referrer-policy"]).toBe("no-referrer");
});

test("the home page contacts no other origin and stores nothing", async ({ page, context }) => {
  const { offsite, violations } = watch(page);
  await page.goto("/");
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  await page.locator(".cab-spec").nth(2).hover(); // turns it round: its other drawings load
  await page.waitForTimeout(800);
  await page.locator(".home-arrange button[data-arrange='shelves']").click();
  expect(offsite).toEqual([]);
  expect(violations).toEqual([]);
  expect(await storageKeys(page)).toEqual([]);
  expect(await context.cookies()).toEqual([]);
});

test("exploring an entry contacts no other origin and stores only discoveries", async ({ page, context }) => {
  const { offsite, violations } = watch(page);
  const errors: string[] = [];
  await openView(page, "entry=atp-synthase&stop=0", errors, true);

  // Everything a learner can do on the page.
  await page.locator(".part[data-part='c-ring']").click();
  await page.locator(".live-word").first().click();
  // The lesson: a prediction with its confidence, and an explanation typed in the learner's own
  // words, which must never be stored or sent.
  await page.locator(".step-bar button[data-step='3']").click();
  await page.locator(".check.predict .options button").first().click();
  await page.locator(".confidence button[data-conf='2']").click();
  await page.locator(".explain-draft textarea").fill("my private explanation");
  await page.locator(".explain-show").click();
  await page.locator(".grade button[data-grade='1']").click();
  await page.locator(".step-next[data-action='next']").click();
  await expect(page.locator(".recap")).toBeVisible();
  const stored = await page.evaluate(() => Object.values(localStorage).join("\n") + location.href);
  expect(stored).not.toContain("my private explanation");
  await page.locator("[data-action='again']").click();
  await page.locator(".step-bar button[data-step='1']").click();
  await page.locator(".study").nth(2).click();
  await page.locator(".dock [data-action='key']").click();
  await page.locator(".dock [role='radio']").last().click(); // detail level / organism
  await page.locator(".contents-open").click();
  await expect(page.locator("dialog[open]")).toBeVisible();
  await page.keyboard.press("Escape");
  // Bilingual mode: the second language's page comes from this site too, and the choice is
  // kept inside the one progress record.
  await page.locator(".lang-button").click();
  await page.locator(".lang-chips input[value='es']").check();
  await expect(page.locator(".part .alt").first()).toBeVisible();
  await page.keyboard.press("Escape");

  // Then open a second entry from the contents, and turn a page from there.
  await page.locator(".contents-open").click();
  await page.locator(".entry-card[data-entry='ribosome']").click();
  // The page turns in place once the entry has loaded: until then the old page is still up.
  await page.waitForURL((url) => url.searchParams.get("entry") === "ribosome");
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  await page.locator(".part").first().click();
  const turn = page.locator(".pager-link[href]").first();
  const next = await turn.getAttribute("data-entry");
  await turn.click();
  await page.waitForURL((url) => url.searchParams.get("entry") === next);
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();

  expect(offsite, "requests to other origins").toEqual([]);
  expect(violations, "Content-Security-Policy violations").toEqual([]);
  expect(errors).toEqual([]);
  expect(await context.cookies()).toEqual([]);
  expect(await storageKeys(page)).toEqual(ALLOWED_KEYS);
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);

  // Citation links leave without telling the other site where the learner came from.
  const outbound = await page.locator("a[href^='http']").evaluateAll((links) =>
    links.filter((a) => new URL((a as HTMLAnchorElement).href).origin !== location.origin).map((a) => a.getAttribute("rel") ?? ""),
  );
  expect(outbound.length).toBeGreaterThan(0);
  for (const rel of outbound) expect(rel).toContain("noreferrer");
});

test("with ?persist=0 nothing is written to the device", async ({ page }) => {
  await openView(page, "entry=atp-synthase");
  await page.locator(".part[data-part='c-ring']").click();
  await page.locator(".part").nth(2).click();
  expect(await storageKeys(page)).toEqual([]);
});

test("VR mode contacts no other origin", async ({ page }) => {
  const { offsite, violations } = watch(page);
  const errors: string[] = [];
  await openView(page, "entry=atp-synthase&xremu=1", errors);
  await page.locator(".dock [data-action='vr']").click();
  await expect(page.locator('body[data-xr="1"]')).toBeAttached({ timeout: 60_000 });
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  expect(offsite, "requests to other origins").toEqual([]);
  expect(violations, "Content-Security-Policy violations").toEqual([]);
  expect(errors).toEqual([]);
});
