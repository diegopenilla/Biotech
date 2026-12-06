import { expect, test, type Page } from "@playwright/test";
import { entryOf, openView } from "./helpers";

/**
 * The free app is for every age, including under-13s, so it must be private by construction:
 * no request to any other origin, no cookies, nothing stored but discoveries (and nothing at
 * all with ?persist=0), no referrer on outbound citation links, and a page counter that sends
 * this site a page's address and nothing about the visitor.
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
  await page.locator(".dock [role='radio']:visible").last().click(); // detail level / organism (one in view; the organisms may sit in a closed menu)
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
  await page.waitForURL((url) => entryOf(url) === "ribosome");
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  await page.locator(".part").first().click();
  const turn = page.locator(".pager-link[href]").first();
  const next = await turn.getAttribute("data-entry");
  await turn.click();
  await page.waitForURL((url) => entryOf(url) === next);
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

/**
 * The page counter (src/state/count.ts): each page shown sends one POST /hit to this site, with its address as the
 * sitemap spells it and where the visit came from, and nothing else. Browsers driven by automation send nothing, so
 * these tests unset navigator.webdriver to see what a visitor's browser sends.
 */
async function countedHits(page: Page, privacy?: "gpc" | "dnt") {
  await page.addInitScript((p) => {
    Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false });
    if (p === "gpc") Object.defineProperty(Navigator.prototype, "globalPrivacyControl", { get: () => true });
    if (p === "dnt") Object.defineProperty(Navigator.prototype, "doNotTrack", { get: () => "1" });
  }, privacy);
  const hits: { url: string; method: string; body: unknown; cookie?: string }[] = [];
  await page.route("**/hit", async (route) => {
    const r = route.request();
    hits.push({ url: r.url(), method: r.method(), body: JSON.parse(r.postData() ?? "null"), cookie: (await r.allHeaders()).cookie });
    await route.fulfill({ status: 204 });
  });
  return hits;
}

test("each page shown counts itself once, on this site, with its address and where the visit came from", async ({ page }) => {
  const hits = await countedHits(page);
  const { offsite, violations } = watch(page);
  await page.goto("/es/hemoglobin?persist=0&view=side");
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  await expect.poll(() => hits.length).toBe(1);
  expect(new URL(hits[0].url).origin).toBe(new URL(page.url()).origin);
  expect(new URL(hits[0].url).pathname + new URL(hits[0].url).search).toBe("/hit");
  expect(hits[0].method).toBe("POST");
  expect(hits[0].cookie).toBeUndefined();
  // The address without its query, and no referrer: the visit started here.
  expect(hits[0].body).toEqual({ p: "/es/hemoglobin", f: "" });

  // A page turned inside the app counts as a step of the same visit.
  await page.locator(".pager-link[data-action='next']").click();
  await page.waitForURL((url) => url.pathname !== "/es/hemoglobin");
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  await expect.poll(() => hits.length).toBe(2);
  expect(hits[1].body).toEqual({ p: new URL(page.url()).pathname, f: "app" });

  expect(offsite).toEqual([]);
  expect(violations).toEqual([]);
});

for (const privacy of ["gpc", "dnt"] as const) {
  test(`a browser that asks for privacy (${privacy}) sends no count`, async ({ page }) => {
    const hits = await countedHits(page, privacy);
    await page.goto("/hemoglobin?persist=0");
    await expect(page.locator('body[data-ready="1"]')).toBeAttached();
    await page.waitForTimeout(500);
    expect(hits).toEqual([]);
  });
}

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

test("the privacy, licence and Impressum pages load nothing from elsewhere, in every language, and the app links to them", async ({ page, context, request }) => {
  const { offsite, violations } = watch(page);
  const langs = ["en", "es", "pt-BR", "fr", "de"];
  const path = (lang: string, p: string) => (lang === "en" ? `/${p}` : `/${lang}/${p}`);
  for (const lang of langs) {
    for (const p of ["privacy", "licenses", "impressum"]) {
      const res = await page.goto(path(lang, p));
      expect(res?.status(), path(lang, p)).toBe(200);
      expect(res?.headers()["content-security-policy"], path(lang, p)).toContain("default-src 'self'");
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expect(page.locator("h1")).toBeVisible();
      // The page names itself and each of its languages; the Impressum alone asks not to be indexed.
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://zoomarium.com${path(lang, p)}`);
      await expect(page.locator('meta[name="robots"][content="noindex"]')).toHaveCount(p === "impressum" ? 1 : 0);
      expect(await page.locator("script").count(), "no script on a static page").toBe(0);
    }
  }
  // The privacy notice names the one thing the app stores.
  await page.goto("/privacy");
  await expect(page.locator("main")).toContainText("codex:v2");
  await expect(page.locator("main")).toContainText("?persist=0");
  // …and what the page counter sends.
  await expect(page.locator("main h2", { hasText: "What we count" })).toBeVisible();
  expect((await request.get("/licenses.txt")).ok()).toBe(true);

  // The home page's footer and the contents link to the pages in the page's language.
  await page.goto("/?persist=0&lang=de");
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  await expect(page.locator(".home-legal a")).toHaveCount(3);
  await page.locator(".home-legal a[data-page='privacy']").click();
  await page.waitForURL("**/de/privacy");
  await expect(page.locator("h1")).toHaveText("Datenschutz");

  expect(offsite).toEqual([]);
  expect(violations).toEqual([]);
  expect(await context.cookies()).toEqual([]);
  expect(await storageKeys(page)).toEqual([]);
});

test("search engines get a sitemap of real pages and a canonical address for each page the app shows", async ({ page, request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Sitemap: https://zoomarium.com/sitemap.xml");
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("<loc>https://zoomarium.com/fr/atp-synthase</loc>");
  expect(sitemap).not.toContain("?entry=");
  expect(sitemap).not.toContain("impressum");
  // An older link (?entry=&lang=) opens the same page, which names its own address and moves the address bar to it.
  await page.goto("/?persist=0&entry=atp-synthase&lang=fr&view=side");
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://zoomarium.com/fr/atp-synthase");
  expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe("/fr/atp-synthase?persist=0&view=side");
  await page.goto("/?persist=0");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://zoomarium.com/");
});

test("an unknown address gets a real 404 page in its language, leading to the atlas and every entry", async ({ page }) => {
  const { offsite, violations } = watch(page);
  for (const [path, lang, home] of [
    ["/no-such-page", "en", "/"],
    ["/de/nirgendwo", "de", "/de/"],
  ]) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(404);
    expect(res?.headers()["content-security-policy"], path).toContain("default-src 'self'");
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    await expect(page.locator('meta[name="robots"][content="noindex"]')).toHaveCount(1);
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
    expect(await page.locator("script").count(), "no script on a static page").toBe(0);
    await expect(page.locator(`a.open[href="${home}"]`)).toBeVisible();
    expect(await page.locator(".entries a").count()).toBeGreaterThan(40);
  }
  await page.locator(".entries a").first().click();
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  expect(offsite).toEqual([]);
  expect(violations).toEqual([]);
});

test("every entry has an address of its own whose HTML carries the page's words, head and sources", async ({ page, request, browser }) => {
  for (const [path, lang, title, why] of [
    ["/hemoglobin", "en", "Hemoglobin", "Each breath brings oxygen into your lungs"],
    ["/es/hemoglobin", "es", "Hemoglobina", "Cada vez que respiras"],
  ]) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
    const html = await res.text();
    expect(html).toContain(`<html lang="${lang}"`);
    expect(html).toContain(`<title>${title} · Zoomarium</title>`);
    expect(html).toContain(`<link rel="canonical" href="https://zoomarium.com${path}" />`);
    expect(html).toContain(`<link rel="alternate" hreflang="de" href="https://zoomarium.com/de/hemoglobin" />`);
    expect(html).toContain(`<h1>${title}</h1>`);
    expect(html).toContain(why);
    expect(html).toContain("https://doi.org/10.1016/0022-2836(84)90472-8"); // a source, as a link
    const data = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)![1]);
    expect(data).toMatchObject({ "@type": "LearningResource", name: title, inLanguage: lang, isAccessibleForFree: true });
  }
  // The home page lists every ready entry, in its language.
  const home = await (await request.get("/de/")).text();
  expect(home).toContain('<html lang="de"');
  expect(home).toContain('<a href="/de/hemoglobin">');

  // Without script: the words are the page, and its links lead to other pages of words.
  const plain = await browser.newContext({ javaScriptEnabled: false, baseURL: test.info().project.use.baseURL });
  const reader = await plain.newPage();
  await reader.goto("/es/hemoglobin");
  await expect(reader.locator("article h1")).toHaveText("Hemoglobina");
  await expect(reader.locator(".boot-mark")).toBeHidden();
  await expect(reader.locator(".boot-note")).toContainText("JavaScript");
  await reader.locator("article a[href='/es/myoglobin']").click();
  await expect(reader.locator("article h1")).toHaveText("Mioglobina");
  await plain.close();

  // With script: the app opens on the same address, in the path's language, and loads nothing from elsewhere.
  const { offsite, violations } = watch(page);
  await page.goto("/es/hemoglobin?persist=0");
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await expect(page.locator("article.pre")).toHaveCount(0); // the app has taken the words' place
  await expect(page.locator("h1")).toHaveText("Hemoglobina");
  expect(new URL(page.url()).pathname).toBe("/es/hemoglobin");
  // Turning the page keeps to addresses of this kind, in place.
  await page.locator(".pager-link[data-action='next']").click();
  await page.waitForURL((url) => /^\/es\/[a-z0-9-]+$/.test(url.pathname) && url.pathname !== "/es/hemoglobin");
  expect(new URL(page.url()).search).toBe("?persist=0");
  expect(offsite).toEqual([]);
  expect(violations).toEqual([]);
});

test("before any script has run, the page shows paper, the top bar and the mark, and says when JavaScript is off", async ({ request }) => {
  const html = await (await request.get("/")).text();
  const root = html.slice(html.indexOf('<div id="root">'));
  expect(root).toContain('class="boot"');
  expect(root).toMatch(/<noscript>[\s\S]*JavaScript[\s\S]*<\/noscript>/);
});
