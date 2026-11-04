import { expect, test } from "@playwright/test";
import { openView } from "./helpers";

/** The stats table: a stat shows its measure, else its fact's cited range or single value, never a bare dash. */

test.use({ viewport: { width: 1440, height: 900 } });

test("a stat backed by a single cited value shows that value, its unit and its source", async ({ page }) => {
  // Turn the heme stat into a fact-only one (no measure): its fact holds the single value 4.
  await page.route(/\/codex\/en\/hemoglobin\.json/, async (route) => {
    const res = await route.fetch();
    const doc = await res.json();
    doc.stats = doc.stats.map((s: { id: string; measure?: string }) =>
      s.id === "heme_count" ? { id: s.id, label: "Heme groups", fact: "hemoglobin_hemes", unit_label: "per tetramer" } : s,
    );
    await route.fulfill({ response: res, json: doc });
  });
  await openView(page, "entry=hemoglobin");
  const row = page.locator(".stats tr", { hasText: "Heme groups" });
  await expect(row.locator("td.value")).toHaveText("4 per tetramer");
  await expect(row.locator("td.lit a")).toHaveAttribute("href", "https://doi.org/10.1016/0022-2836(84)90472-8");
  await expect(page.locator(".stats td.value", { hasText: /^—$/ })).toHaveCount(0);
});

test("every stat of every page shows a number", async ({ page }) => {
  for (const entry of ["hemoglobin", "atp-synthase", "taq-polymerase", "dna"]) {
    await openView(page, `entry=${entry}`);
    await expect(page.locator(".stats td.value").first()).toBeVisible();
    await expect(page.locator(".stats td.value", { hasText: /^—$/ })).toHaveCount(0);
  }
});

/** The structure paper link under the page: a DOI, else PubMed, else none (the PDB link is the source). */
test("the structure paper links to its DOI or PubMed id, never to doi.org/?", async ({ page }) => {
  const hrefs = () =>
    page.locator("footer.sources > a").evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));

  await openView(page, "entry=hemoglobin");
  expect(await hrefs()).toEqual(["https://www.rcsb.org/structure/4HHB", "https://doi.org/10.1016/0022-2836(84)90472-8"]);

  // 1HVR's mmCIF has no DOI: its pack carries the primary citation's PubMed id instead.
  await openView(page, "entry=hiv-protease");
  expect(await hrefs()).toEqual(["https://www.rcsb.org/structure/1HVR", "https://pubmed.ncbi.nlm.nih.gov/8278812/"]);
  await expect(page.locator("footer.sources > a").nth(1)).toHaveText("PubMed");

  // A pack with neither (or an old "?" DOI) draws no paper link: the PDB link is the source.
  await page.route(/\/packs\/hiv-protease\/[^/]+\/meta\.json/, async (route) => {
    const res = await route.fetch();
    const meta = await res.json();
    meta.source.doi = "?";
    delete meta.source.pmid;
    await route.fulfill({ response: res, json: meta });
  });
  await openView(page, "entry=hiv-protease");
  expect(await hrefs()).toEqual(["https://www.rcsb.org/structure/1HVR"]);
});
