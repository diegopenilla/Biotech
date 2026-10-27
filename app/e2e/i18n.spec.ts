import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { relative } from "node:path";
import ts from "typescript";
import { APP, expectTidyLabels, labelGeometry, openView, sourceFiles, waitForLabels } from "./helpers";

/**
 * Every word on the page is translatable, and longer languages still fit.
 *
 * The pseudo-locale (?lang=xx) wraps interface text as ⟦…⟧ (src/i18n) and page text as
 * ⦃…⦄ (pipeline), 40% longer and accented. Anything left outside the brackets skipped
 * translation; any label or control that overflows would overflow in German too.
 */

const en: Record<string, string> = JSON.parse(readFileSync(`${APP}/src/i18n/catalogs/en.json`, "utf8"));

/** Attributes that people read (or hear) and so must come from the catalog. */
const READ_ATTRIBUTES = new Set(["aria-label", "title", "placeholder", "alt"]);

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
  await page.locator(".dock [data-action='key']").click();
  await page.locator(".contents-open").click();
  await page.locator(".contents input").fill("zzz"); // the empty-search message
}

for (const entry of ["atp-synthase", "ribosome"]) {
  test(`pseudo-locale: no untranslated text on the ${entry} page`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const errors: string[] = [];
    await openView(page, `entry=${entry}&lang=xx`, errors);
    await waitForLabels(page);
    expect(await page.evaluate(() => document.documentElement.lang)).toBe("xx");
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

test("the browser's language picks the page language; ?lang= overrides it", async ({ browser }) => {
  for (const [locale, query, expected] of [
    ["en-US", "", "en"],
    ["de-DE", "", "en"], // not offered yet: falls back to the source language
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
