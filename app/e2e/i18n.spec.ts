import { expect, test, type Page } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { relative } from "node:path";
import ts from "typescript";
import {
  APP, boxesOverlap, codexIndex, expectTidyLabels, labelGeometry, openView, sourceFiles, storeState, waitForLabels,
} from "./helpers";

/**
 * Every word on the page is translatable, and longer languages still fit.
 *
 * The pseudo-locale (?lang=xx) wraps interface text as ⟦…⟧ (src/i18n) and page text as
 * ⦃…⦄ (pipeline), 40% longer and accented. Anything left outside the brackets skipped
 * translation; any label or control that overflows would overflow in German too.
 */

const en: Record<string, string> = JSON.parse(readFileSync(`${APP}/src/i18n/catalogs/en.json`, "utf8"));

/** Attributes that people read (or hear) and so must come from the catalog. */
const READ_ATTRIBUTES = new Set(["aria-label", "title", "placeholder", "alt", "data-tip"]);

test("components have no hard-coded words (they use t())", () => {
  const offenders: string[] = [];
  for (const file of sourceFiles().filter((f) => f.endsWith(".tsx"))) {
    const text = readFileSync(file, "utf8");
    const src = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const report = (node: ts.Node, what: string) => {
      const line = src.getLineAndCharacterOfPosition(node.getStart()).line;
      if (text.split("\n")[line].includes("i18n-ignore")) return;
      offenders.push(`${relative(APP, file)}:${line + 1} ${what}`);
    };
    const visit = (node: ts.Node) => {
      if (ts.isJsxText(node) && /\p{L}{2,}/u.test(node.text)) report(node, JSON.stringify(node.text.trim()));
      if (ts.isJsxAttribute(node) && READ_ATTRIBUTES.has(node.name.getText()) && node.initializer) {
        const init = node.initializer;
        const literal = ts.isStringLiteral(init) ? init : ts.isJsxExpression(init) && init.expression && ts.isStringLiteralLike(init.expression) ? init.expression : null;
        if (literal && /\p{L}{2,}/u.test(literal.text)) report(node, `${node.name.getText()}=${JSON.stringify(literal.text)}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(src);
  }
  expect(offenders).toEqual([]);
});

test("every catalog message is well formed", () => {
  for (const [key, message] of Object.entries(en)) {
    let depth = 0;
    for (const ch of message) {
      depth += ch === "{" ? 1 : ch === "}" ? -1 : 0;
      expect(depth, `${key}: braces`).toBeGreaterThanOrEqual(0);
    }
    expect(depth, `${key}: braces`).toBe(0);
  }
});

test("every language's interface catalog has every message, with the same placeholders", () => {
  const names = (m: string) => [...new Set([...m.matchAll(/\{(\w+)\s*[,}]/g)].map((x) => x[1]))].sort();
  const dir = `${APP}/src/i18n/catalogs`;
  for (const file of readdirSync(dir).filter((f) => f !== "en.json")) {
    const catalog: Record<string, string> = JSON.parse(readFileSync(`${dir}/${file}`, "utf8"));
    expect(Object.keys(catalog).sort(), file).toEqual(Object.keys(en).sort());
    for (const [key, message] of Object.entries(catalog)) {
      expect(names(message), `${file} ${key}`).toEqual(names(en[key]));
      expect(message.normalize("NFC"), `${file} ${key} is NFC`).toBe(message);
    }
  }
});

/** Text left after removing every bracketed (translated) run, innermost first. */
function untranslated(text: string): string {
  let rest = text;
  for (let prev = ""; prev !== rest; ) {
    prev = rest;
    rest = rest.replace(/⟦[^⟦⟧⦃⦄]*⟧|⦃[^⟦⟧⦃⦄]*⦄/g, " ");
  }
  // Numbers, units and punctuation are not words.
  return rest
    .replace(/(?<!\p{L})(nm|µm|mm)(?!\p{L})|Å/gu, " ")
    .replace(/[\s\d.,:;·%–—\-+/×()[\]№°'"’“”…✓?≈=<>~]+/gu, " ")
    .trim();
}

async function pageText(page: Page): Promise<{ text: string; attributes: string[] }> {
  return page.evaluate((attrs) => {
    // Provenance (citations, method, licence) is quoted as published: translate="no".
    const exempt = (el: Element) => el.closest("[translate='no']") !== null;
    const clone = document.body.cloneNode(true) as HTMLElement;
    // Leader labels may be wrapped or cut to fit; the same names are checked whole in the parts list.
    clone.querySelectorAll("[translate='no'], svg.leaders, script, style").forEach((el) => el.remove());
    const attributes: string[] = [];
    document.body.querySelectorAll("*").forEach((el) => {
      if (exempt(el)) return;
      for (const a of attrs) {
        const v = el.getAttribute(a);
        if (v && !(a === "title" && el.hasAttribute("data-cite"))) attributes.push(`${a}=${v}`);
      }
    });
    return { text: clone.textContent ?? "", attributes };
  }, [...READ_ATTRIBUTES]);
}

async function revealEverything(page: Page) {
  await page.locator(".part").first().click(); // discovers a part: shows the reset control
  await page.locator(".progress-reset button").click(); // and its confirmation
  await page.locator(".dock [data-action='cut']").click(); // the cut slider
  await page.locator(".dock [data-action='key']").click();
  const gene = page.locator(".dock [data-action='seq']"); // the gene reader, where the entry has a gene
  if (await gene.count()) {
    if ((await gene.getAttribute("aria-pressed")) !== "true") await gene.click();
    await page.locator('.seq [data-codon="1"]').click();
  }
  await page.locator(".contents-open").click();
  await page.locator(".contents input").fill("zzz"); // the empty-search message
}

for (const entry of ["atp-synthase", "ribosome", "hemoglobin", "myoglobin", "dna", "nucleosome", "rna-polymerase-ii", "trna", "sickle-cell-hemoglobin", "lysozyme", "chymotrypsin", "potassium-channel", "calmodulin", "cas9", "antibody", "cytochrome-c", "green-fluorescent-protein", "beta-globin-gene", "lysozyme-gene", "gfp-gene", "cftr-gene"]) {
  test(`pseudo-locale: no untranslated text on the ${entry} page`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const errors: string[] = [];
    await openView(page, `entry=${entry}&lang=xx`, errors);
    await waitForLabels(page);
    expect(await page.evaluate(() => document.documentElement.lang)).toBe("xx");
    await expect(page.locator(".review-badge")).toBeVisible(); // pseudo text counts as an unreviewed draft
    await revealEverything(page);
    const { text, attributes } = await pageText(page);
    expect(untranslated(text), "visible text outside ⟦⟧ / ⦃⦄").toBe("");
    expect(attributes.filter((a) => untranslated(a.slice(a.indexOf("=") + 1)) !== "")).toEqual([]);
    expect(errors).toEqual([]);
  });
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`pseudo-locale: 40% longer labels still fit, untangled, at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openView(page, "entry=atp-synthase&lang=xx");
    await waitForLabels(page);
    const geometry = await labelGeometry(page);
    expect(geometry.items.length).toBeGreaterThanOrEqual(viewport.width > 600 ? 6 : 3);
    expectTidyLabels(geometry);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
  });
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`with the cut slider open, labels still fit and nothing covers them, at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openView(page, "entry=atp-synthase&lang=xx");
    await page.locator(".dock [data-action='cut']").click();
    await expect(page.locator(".cut-bar input[type='range']")).toBeVisible();
    await expect(page.locator('body[data-ready="1"]')).toBeAttached();
    await waitForLabels(page);
    const geometry = await labelGeometry(page);
    expect(geometry.items.length).toBeGreaterThanOrEqual(viewport.width > 600 ? 5 : 3);
    expectTidyLabels(geometry);
    // The slider sits clear of every label, the dock and the scale ruler.
    const box = async (sel: string) => {
      const b = await page.locator(sel).boundingBox();
      return b && { x: b.x, y: b.y, w: b.width, h: b.height };
    };
    const bar = (await box(".cut-bar"))!;
    const { x: cx, y: cy } = geometry.canvas;
    for (const l of geometry.items) {
      const label = { x: cx + l.box.x, y: cy + l.box.y, w: l.box.w, h: l.box.h };
      expect(boxesOverlap(bar, label), `${l.part} label under the cut slider`).toBe(false);
    }
    for (const sel of [".dock-view", ".dock-tools"]) expect(boxesOverlap(bar, (await box(sel))!), sel).toBe(false);
    const ruler = await page.locator(".scale").isVisible() ? await box(".scale") : null;
    if (ruler) expect(boxesOverlap(bar, ruler), "scale ruler").toBe(false);
    expect(bar.x).toBeGreaterThanOrEqual(0);
    expect(bar.x + bar.w).toBeLessThanOrEqual(viewport.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
  });
}

test("pseudo-locale: no untranslated text on the home page, in either arrangement", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?persist=0&lang=xx");
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  expect(await page.evaluate(() => document.documentElement.lang)).toBe("xx");
  await page.locator(".cab-spec").first().hover(); // a specimen's name
  await page.locator(".home-arrange button[data-arrange='shelves']").click(); // the units' names
  await page.locator(".lang-button").click();
  const { text, attributes } = await pageText(page);
  expect(untranslated(text), "visible text outside ⟦⟧ / ⦃⦄").toBe("");
  expect(attributes.filter((a) => untranslated(a.slice(a.indexOf("=") + 1)) !== "")).toEqual([]);
  expect(errors).toEqual([]);
});

test("the browser's language picks the page language; ?lang= overrides it", async ({ browser }) => {
  for (const [locale, query, expected] of [
    ["en-US", "", "en"],
    ["de-DE", "", "de"],
    ["pt-PT", "", "pt-BR"], // a region falls back to the language we have
    ["it-IT", "", "en"], // not offered: the source language
    ["fr-CA", "&lang=xx", "xx"], // the pseudo-locale only ever by request
  ] as const) {
    const context = await browser.newContext({ locale });
    const page = await context.newPage();
    await openView(page, `entry=atp-synthase${query}`);
    expect(await page.evaluate(() => document.documentElement.lang), `${locale}${query}`).toBe(expected);
    await context.close();
  }
});

test("numbers follow the language: German-style decimals in the pseudo-locale", async ({ page }) => {
  await openView(page, "entry=atp-synthase&lang=xx");
  await expect(page.locator(".stats td.value").first()).toHaveText(/^\d+,\d nm$/);
  await openView(page, "entry=atp-synthase");
  await expect(page.locator(".stats td.value").first()).toHaveText(/^\d+\.\d nm$/);
});

const TRANSLATED = [
  { lang: "es", title: "ATP sintasa", contents: "Índice" },
  { lang: "pt-BR", title: "ATP sintase", contents: "Sumário" },
  { lang: "fr", title: "ATP synthase", contents: "Sommaire" },
  { lang: "de", title: "ATP-Synthase", contents: "Inhalt" },
];

for (const { lang, title, contents } of TRANSLATED) {
  test(`${lang}: the page and interface are in ${lang}, reviewed, and the labels fit`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const errors: string[] = [];
    await openView(page, `entry=atp-synthase&lang=${lang}`, errors);
    await waitForLabels(page);
    expect(await page.evaluate(() => document.documentElement.lang)).toBe(lang);
    await expect(page.locator("h1")).toHaveText(title);
    await expect(page.locator(".contents-open")).toHaveText(contents);
    await expect(page.locator(".review-badge")).toHaveCount(0); // every unit reviewed
    expectTidyLabels(await labelGeometry(page));
    expect(errors).toEqual([]);
  });
}

test("German on a phone: long words still fit", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openView(page, "entry=atp-synthase&lang=de");
  await waitForLabels(page);
  expectTidyLabels(await labelGeometry(page));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("the language control switches language and keeps the entry and the view", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openView(page, "entry=ribosome");
  const button = page.locator(".lang-button");
  const panel = page.locator(".lang-panel");
  await expect(button).toHaveAccessibleName("Language: English");
  await expect(panel).toBeHidden();
  await expect(page.locator(".review-badge")).toHaveCount(0); // English is the source

  // A view other than the first, to see that it survives the switch (it lives in the hash).
  const study = page.locator(".study").nth(2);
  const view = await study.getAttribute("data-view");
  await study.click();
  await expect.poll(() => page.evaluate(() => location.hash)).toContain(`view=${view}`);

  await button.click();
  await expect(panel).toBeVisible();
  await expect(panel.locator(".lang-list a")).toHaveText(["English", "Español", "Português (Brasil)", "Français", "Deutsch"]);
  await expect(panel.locator(".lang-list a[aria-current]")).toHaveAttribute("data-lang", "en");
  await panel.locator(".lang-list a[data-lang='fr']").click();
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  expect(new URL(page.url()).searchParams.get("lang")).toBe("fr");
  expect(new URL(page.url()).searchParams.get("persist")).toBe("0");
  await expect(page.locator("h1")).toHaveText("Ribosome");
  await expect(page.locator(".parts h3")).toContainText("Parties");
  expect(await page.evaluate(() => document.documentElement.lang)).toBe("fr");
  expect(await storeState(page, "s.view")).toBe(view);
  await expect(button).toHaveAccessibleName("Langue : Français");
  // Entry links carry the language: the contents, and previous / next.
  await page.locator(".contents-open").click();
  expect(new URL(await page.locator(".entry-card[data-entry='atp-synthase']").getAttribute("href") ?? "", page.url()).searchParams.get("lang")).toBe("fr");
  await page.keyboard.press("Escape");
  for (const link of await page.locator(".pager-link[href]").all()) {
    expect(new URL((await link.getAttribute("href"))!, page.url()).searchParams.get("lang")).toBe("fr");
  }
});

test("bilingual mode: a second language's names beside the first, turned on and off in the language control", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?entry=atp-synthase");
  await page.evaluate(() => localStorage.clear());
  await openView(page, "entry=atp-synthase&lang=en&stop=0", [], true);
  const button = page.locator(".lang-button");
  const panel = page.locator(".lang-panel");
  await button.click();
  await expect(panel.locator(".lang-chips input:checked")).toHaveValue(""); // none yet
  await expect(panel.locator(".lang-chips input[value='en']")).toHaveCount(0); // not the page's own language
  await panel.locator(".lang-chips input[value='es']").check();
  await expect(page.locator(".part[data-part='c-ring'] .alt")).toHaveText("anillo c");
  await expect(page.locator(".part[data-part='c-ring'] .alt")).toHaveAttribute("lang", "es");
  await expect(button).toHaveAccessibleName("Language: English, part names also in Español");
  await expect(button).toContainText("+ Español");

  // Escape closes the panel, back on its button; a selected part stays selected.
  await page.locator(".part[data-part='c-ring']").click();
  await button.click();
  await panel.locator(".lang-chips input[value='es']").focus();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(button).toBeFocused();
  expect(await storeState(page, "s.selected")).toBe("c-ring");
  await page.keyboard.press("Escape");
  expect(await storeState(page, "s.selected")).toBe(null);

  await waitForLabels(page);
  await expect(page.locator("g.leader-label[data-part='c-ring'] tspan.alt")).toHaveText("anillo c");
  expectTidyLabels(await labelGeometry(page));
  await expect(page.locator(".narrative .live-word[data-part='c-ring']")).toHaveAttribute("title", "anillo c");

  // Kept on this device; turned off the same way.
  await openView(page, "entry=atp-synthase", [], true);
  await expect(page.locator(".part[data-part='c-ring'] .alt")).toHaveText("anillo c");
  await button.click();
  await expect(panel.locator(".lang-chips input:checked")).toHaveValue("es");
  await panel.locator(".lang-chips input[value='']").check();
  await expect(page.locator(".part .alt")).toHaveCount(0);
  await expect(button).toHaveAccessibleName("Language: English");
  // A click elsewhere closes the panel.
  await page.locator("h1").click();
  await expect(panel).toBeHidden();
});

test("contents can be browsed by course unit", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openView(page, "entry=atp-synthase");
  await page.locator(".contents-open").click();
  await page.locator(".contents-browse [data-by='ap-bio']").click();
  const unit3 = page.locator("dialog.contents section", { has: page.locator("h3", { hasText: "Unit 3 · Cellular energetics" }) });
  await expect(unit3.locator(".entry-card[data-entry='atp-synthase']")).toHaveCount(1);
  const unit6 = page.locator("dialog.contents section", { has: page.locator("h3", { hasText: "Unit 6" }) });
  await expect(unit6.locator(".entry-card[data-entry='ribosome']")).toHaveCount(1);
  await page.locator(".contents-browse [data-by='chapters']").click();
  // Back to the atlas's own shape: units in course order (h3), their story chapters (h4).
  const index = codexIndex();
  await expect(page.locator("dialog.contents .unit-head h3")).toHaveText(
    index.units.map((u: { title: string }, i: number) => `Unit ${i + 1} ${u.title}`),
  );
  await expect(page.locator("dialog.contents .group-head h4")).toHaveText(index.chapters.map((c: { title: string }) => c.title));
});

test("“How do we know?” names the experiment and every number's source", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openView(page, "entry=atp-synthase");
  const drawer = page.locator("details.provenance");
  await drawer.locator("summary").click();
  await expect(drawer).toContainText("PDB 6ZQM");
  await expect(drawer).toContainText("electron microscopy");
  await expect(drawer.locator("h4")).toHaveText(["The structure", "Measured on this model"]);
  // The papers are not hidden in the drawer: they are the page's visible, numbered source list.
  const refs = page.locator("section.references li");
  await expect(refs.first()).toContainText("PDB 6ZQM");
  expect(await refs.count()).toBeGreaterThan(1);
});

test("numbered notes jump to their source and back", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openView(page, "entry=myoglobin");
  const lead = page.locator(".why-lead");
  await expect(lead).toContainText("oxygen");
  // Every note in the text points at an item of the list, numbered in page order from 2 (1 is the structure).
  const notes = page.locator("a.note");
  const targets = await notes.evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  for (const href of targets) await expect(page.locator(href!)).toHaveCount(1);
  const first = lead.locator("a.note").first();
  await expect(first).toHaveText("2");
  await first.click();
  await expect(page.locator("#ref-2")).toBeFocused();
  await expect(page.locator("#ref-2")).toBeInViewport();
  await expect(page.locator("#ref-2 a[href^='https://doi.org/']")).toBeVisible();
  await page.locator("#ref-2 .ref-back").click();
  await expect(first).toBeFocused();
});
