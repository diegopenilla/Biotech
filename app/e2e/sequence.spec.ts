import { expect, test, type Page } from "@playwright/test";
import { entryJson, openView, storeState } from "./helpers";

/**
 * The gene reader: the coding DNA behind a chain of the model, one codon per column under the
 * specimen. A codon lights its amino acid in the fold, and a residue lights its three letters.
 */

const PROTEIN = "entry=hemoglobin";
const VARIANT = "entry=sickle-cell-hemoglobin";
/** The gene's own page: one chain, coloured by exon, with an allele as its second form. */
const GENE = "beta-globin-gene";

const openReader = async (page: Page) => {
  await page.locator(".dock [data-action='seq']").click();
  await expect(page.locator(".seq")).toBeVisible();
};

const cell = (page: Page, codon: number) => page.locator(`.seq [data-codon="${codon}"]`);

/** Page px of each residue bead a codon became, and what a click there would pick. */
async function residuesOf(page: Page, codon: number) {
  const canvas = (await page.locator(".specimen-canvas canvas").boundingBox())!;
  return page.evaluate(
    ({ codon, x0, y0 }) => {
      const atlas = (window as any).__atlas;
      return (atlas.projectCodon(codon) as [number, number][]).map(([x, y]) => ({
        x: x + x0,
        y: y + y0,
        codon: atlas.pickHit(x, y)?.codon ?? null,
      }));
    },
    { codon, x0: canvas.x, y0: canvas.y },
  );
}

test.use({ viewport: { width: 1440, height: 900 } });

test("the reader opens from the dock and spells the gene as DNA, message and amino acids", async ({ page }) => {
  const errors: string[] = [];
  await openView(page, PROTEIN, errors);
  await expect(page.locator(".seq")).toHaveCount(0);
  await openReader(page);
  await expect(page.locator(".dock [data-action='seq']")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".seq-symbol")).toHaveText("HBB");
  await expect(page.locator(".seq .codon")).toHaveCount(148); // 147 amino acids and the stop
  await expect(cell(page, 1).locator(".seq-dna")).toHaveText("ATG");
  await expect(cell(page, 1).locator(".seq-rna")).toHaveText("AUG");
  await expect(cell(page, 1).locator(".seq-aa")).toHaveText("Met");
  // The starting methionine is not in the finished chain; the stop adds nothing.
  await expect(page.locator('.seq .codon[data-state="removed"]')).toHaveCount(1);
  await expect(page.locator('.seq .codon[data-state="stop"] .seq-dna')).toHaveText("TAA");
  await expect(cell(page, 7).locator(".seq-dna")).toHaveText("GAG");
  await expect(page.locator(".seq .codon[data-changed]")).toHaveCount(0);
  await expect(page.locator(".seq-exon")).toHaveCount(3);
  // Its source is named, and links to the record.
  await expect(page.locator(".seq-source")).toHaveAttribute("href", /ebi\.ac\.uk\/ena\/browser\/view\/AAA16334\.1$/);
  await page.locator(".seq [data-action='seq-close']").click();
  await expect(page.locator(".seq")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a codon lights its amino acid in the fold, and the model turns to show it", async ({ page }) => {
  await openView(page, VARIANT);
  await openReader(page);
  // This form of the gene has one letter changed: it is marked, with what it usually reads.
  await expect(page.locator(".seq .codon[data-changed]")).toHaveCount(1);
  await expect(cell(page, 7).locator(".seq-dna")).toHaveText("GTG");
  await expect(cell(page, 7).locator(".seq-dna b")).toHaveText("T");
  await cell(page, 7).click();
  await expect(cell(page, 7)).toHaveAttribute("aria-pressed", "true");
  expect(await storeState<number>(page, "s.codon")).toBe(7);
  const readout = page.locator(".seq-readout");
  await expect(readout).toContainText("GTG");
  await expect(readout).toContainText("GUG");
  await expect(readout).toContainText("valine");
  await expect(readout).toContainText("codon 7");
  await expect(readout).toContainText("amino acid 6");
  await expect(readout).toContainText("GAG"); // the usual sequence
  await expect(readout).toContainText("glutamic acid");
  // After the turn, a click where the residue is drawn picks that very codon (one of the two β chains faces us).
  await expect.poll(async () => (await residuesOf(page, 7)).some((r) => r.codon === 7), { timeout: 15_000 }).toBe(true);
  expect(await residuesOf(page, 7)).toHaveLength(2);
  // Reset lets go of it.
  await page.locator(".dock [data-action='reset']").click();
  expect(await storeState<number | null>(page, "s.codon")).toBeNull();
});

test("pointing at the model lights its three letters, and a click picks them", async ({ page }) => {
  await openView(page, VARIANT);
  await openReader(page);
  await cell(page, 7).click(); // turns the residue to face us
  await expect.poll(async () => (await residuesOf(page, 7)).some((r) => r.codon === 7), { timeout: 15_000 }).toBe(true);
  await page.keyboard.press("Escape");
  expect(await storeState<number | null>(page, "s.codon")).toBeNull();
  await expect(cell(page, 7)).toHaveAttribute("aria-pressed", "false");
  const spot = (await residuesOf(page, 7)).find((r) => r.codon === 7)!;
  await page.mouse.move(spot.x, spot.y);
  await expect(page.locator('.seq [data-codon="7"][data-lit]')).toBeAttached();
  await expect(page.locator(".seq-readout")).toContainText("valine");
  await page.mouse.click(spot.x, spot.y);
  await expect(cell(page, 7)).toHaveAttribute("aria-pressed", "true");
  // With the reader open the click reads the residue; the part it belongs to stays unselected.
  expect(await storeState<string | null>(page, "s.selected")).toBeNull();
});

test("a codon far along the gene is brought into view when the model points at it", async ({ page }) => {
  await openView(page, PROTEIN);
  await openReader(page);
  await page.evaluate(() => (window as any).__atlas.store.getState().hoverCodon(140));
  await expect(page.locator('.seq [data-codon="140"][data-lit]')).toBeInViewport();
  await expect(page.locator(".seq-readout")).toContainText("codon 140");
});

test("the reader works from the keyboard", async ({ page }) => {
  await openView(page, PROTEIN);
  await openReader(page);
  await cell(page, 1).focus();
  await expect(page.locator(".seq-readout")).toContainText("methionine");
  await page.keyboard.press("ArrowRight");
  await expect(cell(page, 2)).toBeFocused();
  await expect(page.locator(".seq-readout")).toContainText("valine");
  await page.keyboard.press("End");
  await expect(cell(page, 148)).toBeFocused();
  await expect(page.locator(".seq-readout")).toContainText("stop codon");
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(cell(page, 2)).toHaveAttribute("aria-pressed", "true");
  // Tab reaches the reader at the picked codon, not at each of its 148.
  await expect(page.locator('.seq [data-codon][tabindex="0"]')).toHaveCount(1);
  await expect(cell(page, 2)).toHaveAttribute("tabindex", "0");
});

for (const lang of ["en", "de"]) {
  test(`on a phone the reader fits, with codons big enough to touch (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openView(page, `${PROTEIN}&lang=${lang}`);
    // The dock still keeps one row with the gene tool in it.
    const middles = await page.locator(".dock-view > *, .dock-tools > .tool").evaluateAll((els) =>
      els.map((e) => e.getBoundingClientRect()).filter((r) => r.width).map((r) => r.top + r.height / 2),
    );
    expect(Math.max(...middles) - Math.min(...middles)).toBeLessThanOrEqual(3);
    await openReader(page);
    await cell(page, 3).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    const box = (await cell(page, 3).boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    const reader = (await page.locator(".seq").boundingBox())!;
    expect(reader.x).toBeGreaterThanOrEqual(0);
    expect(reader.x + reader.width).toBeLessThanOrEqual(390);
    // The model keeps most of the stage, and the notes' sheet does not cover the letters.
    const stage = (await page.locator(".specimen-stage").boundingBox())!;
    expect(stage.height).toBeGreaterThan(200);
    const sheet = (await page.locator(".page-left").boundingBox())!;
    expect(reader.y + reader.height).toBeLessThanOrEqual(sheet.y + 1);
    await page.screenshot({ path: `test-results/shots/sequence-phone-${lang}.png` });
  });
}

test("an entry without a gene has no gene tool", async ({ page }) => {
  await openView(page, "entry=myoglobin");
  await expect(page.locator(".dock [data-action='cut']")).toBeVisible();
  await expect(page.locator(".dock [data-action='seq']")).toHaveCount(0);
});

// --- the gene's own page ------------------------------------------------------------------

test("a gene's page opens on the reader, with the exon bars in the colours of the fold", async ({ page }) => {
  const errors: string[] = [];
  await openView(page, `entry=${GENE}&stop=1`, errors);
  await expect(page.locator(".seq")).toBeVisible();
  await expect(page.locator(".dock [data-action='seq']")).toHaveAttribute("aria-pressed", "true");
  const entry = entryJson(GENE);
  const colours = await page.locator(".seq-exon").evaluateAll((els) => els.map((e) => (e as HTMLElement).style.getPropertyValue("--exon")));
  expect(colours).toEqual(["exon-1", "exon-2", "exon-3"].map((id) => entry.parts.find((p: { id: string }) => p.id === id).color));
  expect(new Set(colours).size).toBe(3);
  // One chain: each codon has one residue in the model.
  expect(await page.evaluate(() => (window as any).__atlas.projectCodon(50).length)).toBe(1);
  // A live word for an exon lights its stretch of the chain, as on any page.
  await page.locator('.narrative .live-word[data-part="exon-2"]').hover();
  expect(await storeState<string>(page, "s.hovered")).toBe("exon-2");
  expect(errors).toEqual([]);
});

test("a stop lights its codon, and the other allele swaps the letter and the amino acid", async ({ page }) => {
  await openView(page, `entry=${GENE}&stop=2`);
  await expect(cell(page, 7)).toHaveAttribute("aria-pressed", "true");
  const readout = page.locator(".seq-readout");
  await expect(readout).toContainText("GAG");
  await expect(readout).toContainText("glutamic acid");
  await expect(readout).toContainText("amino acid 6");
  await expect(page.locator(".seq .codon[data-changed]")).toHaveCount(0);
  await expect(page.locator(".dock .reset")).toHaveCount(0); // the stop's own codon is not a change of view
  const entry = entryJson(GENE);
  await page.locator(".dock [role='radio']", { hasText: entry.variants[1].label }).click();
  await expect(cell(page, 7).locator(".seq-dna")).toHaveText("GTG");
  await expect(page.locator(".seq .codon[data-changed]")).toHaveCount(1);
  await expect(cell(page, 7)).toHaveAttribute("aria-pressed", "true"); // the codon stays picked across the swap
  await expect(readout).toContainText("valine");
  await expect(readout).toContainText("GAG"); // what it usually reads
  // Every other letter is the same.
  const letters = async () => (await page.locator(".seq .seq-dna").allTextContents()).join("");
  const sickle = await letters();
  await page.locator(".dock [data-action='reset']").click();
  await expect(cell(page, 7).locator(".seq-dna")).toHaveText("GAG");
  const usual = await letters();
  expect([...usual].filter((c, i) => c !== sickle[i])).toHaveLength(1);
  expect(await storeState<number>(page, "s.codon")).toBe(7);
});

test("answering a question can light a codon: the start codon, cut off the finished chain", async ({ page }) => {
  await openView(page, `entry=${GENE}&stop=0`);
  expect(await storeState<number | null>(page, "s.codon")).toBeNull();
  await page.locator(".check.predict [data-option='2']").click();
  await page.locator(".confidence [data-conf='1']").click();
  await expect.poll(() => storeState<number | null>(page, "s.codon")).toBe(1);
  await expect(cell(page, 1)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".seq-readout")).toContainText("methionine");
  await expect(page.locator(".seq-readout")).toContainText("cut off");
  // The model has no residue for it: nothing to pick there.
  expect(await page.evaluate(() => (window as any).__atlas.projectCodon(1))).toEqual([]);
});

test("a gene and what it builds link to each other, and the page turns in place", async ({ page }) => {
  await openView(page, `entry=${GENE}`);
  const builds = page.locator(".sources .gene-links a");
  await expect(builds).toHaveCount(2);
  await expect(builds.first()).toHaveAttribute("data-entry", "hemoglobin");
  await builds.first().click();
  await expect(page.locator("h1")).toHaveText(entryJson("hemoglobin").title);
  expect(new URL(page.url()).searchParams.get("entry")).toBe("hemoglobin");
  // A protein's page keeps the reader closed until asked, and points back to the gene.
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
  await expect(page.locator(".seq")).toHaveCount(0);
  await expect(page.locator(".sources .gene-links a")).toHaveAttribute("data-entry", GENE);
  await openReader(page);
  await page.locator(".seq-page").click();
  await expect(page.locator("h1")).toHaveText(entryJson(GENE).title);
  await expect(page.locator(".seq")).toBeVisible();
});

test("without WebGL the gene can still be read", async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return /webgl/.test(type) ? null : (get as (...a: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof get;
  });
  await page.goto(`/?persist=0&entry=${GENE}`);
  await expect(page.locator(".ink-only .ink-plate img")).toBeVisible();
  await expect(page.locator(".seq .codon")).toHaveCount(148);
  await cell(page, 7).click();
  await expect(cell(page, 7)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".seq-readout")).toContainText("glutamic acid");
  expect(await page.evaluate(() => performance.getEntriesByType("resource").some((r) => r.name.includes(".spk")))).toBe(false);
});

test("the gene's page fits a phone, the lesson under the letters", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openView(page, `entry=${GENE}&stop=2`);
  await expect(page.locator(".seq")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await expect(cell(page, 7)).toBeInViewport();
  await page.screenshot({ path: "test-results/shots/sequence-gene-phone.png" });
});

// --- the other genes: a signal peptide, a fused residue, a long gene with letters lost ------

test("a signal peptide is spelled by the gene but is not in the model", async ({ page }) => {
  await openView(page, "entry=lysozyme-gene&stop=0");
  await expect(page.locator('.seq .codon[data-state="removed"]')).toHaveCount(18);
  await expect(page.locator(".seq-exon")).toHaveCount(4);
  await cell(page, 10).click();
  await expect(page.locator(".seq-readout")).toContainText("signal peptide");
  expect(await page.evaluate(() => (window as any).__atlas.projectCodon(10))).toEqual([]);
  // Codon 53 is the enzyme's amino acid 35.
  await cell(page, 53).click();
  await expect(page.locator(".seq-readout")).toContainText("GAG");
  await expect(page.locator(".seq-readout")).toContainText("amino acid 35");
});

test("three codons can stand for one group in the fold, and the model may differ from the gene", async ({ page }) => {
  await openView(page, "entry=gfp-gene&stop=1");
  await expect(page.locator(".seq-exon")).toHaveCount(0); // read from the message: no seams are claimed
  await expect(page.locator(".seq-count")).not.toContainText("exon");
  await expect(cell(page, 66)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".seq-readout")).toContainText("tyrosine");
  await expect(page.locator(".seq-readout")).toContainText("joined with its neighbours");
  // Codons 65, 66 and 67 all light the same residue.
  const beads = await page.evaluate(() => [65, 66, 67].map((c) => JSON.stringify((window as any).__atlas.projectCodon(c))));
  expect(new Set(beads).size).toBe(1);
  await expect(page.locator(".seq .codon[data-differs]")).toHaveCount(2);
  await cell(page, 65).click();
  await expect(page.locator(".seq-readout")).toContainText("serine");
  await expect(page.locator(".seq-readout")).toContainText("this model has threonine");
});

test("a long gene scrolls to a stop's codon, and an allele with three letters lost stays in step", async ({ page }) => {
  await openView(page, "entry=cftr-gene&stop=1");
  await expect(page.locator(".seq .codon")).toHaveCount(1481);
  await expect(page.locator(".seq-exon")).toHaveCount(27);
  await expect(cell(page, 508)).toBeInViewport();
  await expect(cell(page, 508)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".seq-readout")).toContainText("phenylalanine");
  await expect(page.locator(".seq-readout")).toContainText("amino acid 508");
  expect(await page.locator('.seq .codon[data-state="unseen"]').count()).toBeGreaterThan(100); // stretches the model lacks
  const entry = entryJson("cftr-gene");
  await page.locator(".dock [data-action='variants'], .dock [role='radio']", { hasText: /./ }).first().waitFor();
  const choice = page.locator(".dock [role='radio']", { hasText: entry.variants[1].label });
  if (!(await choice.isVisible())) await page.locator(".dock [data-action='variants']").click();
  await page.locator("[role='radio']", { hasText: entry.variants[1].label }).click();
  await expect(page.locator(".seq .codon")).toHaveCount(1480);
  await expect(page.locator('.seq .codon[data-changed="deletion"]')).toHaveCount(1);
  await cell(page, 507).click();
  const readout = page.locator(".seq-readout");
  await expect(readout).toContainText("ATT");
  await expect(readout).toContainText("3 letters are missing");
  await expect(readout).toContainText("ATC TTT");
  // The next codon is the usual gene's 509: glycine, numbered 509 in the model.
  await cell(page, 508).click();
  await expect(readout).toContainText("glycine");
  await expect(readout).toContainText("amino acid 509");
});

// --- the base reader: a duplex, base against base -------------------------------------------

test("DNA shows its bases: letter against letter below, coloured in the model", async ({ page }) => {
  const errors: string[] = [];
  await openView(page, "entry=dna&stop=0", errors);
  const reader = page.locator(".seq.bases");
  await expect(reader).toBeVisible(); // open without asking
  await expect(page.locator(".dock [data-action='seq']")).toHaveAttribute("aria-pressed", "true");
  await expect(reader.locator(".base-pair")).toHaveCount(12);
  const letters = await reader.locator(".base").allTextContents();
  expect(letters.filter((_, i) => i % 2 === 0).join("")).toBe("CGCGAATTCGCG");
  expect(letters.filter((_, i) => i % 2 === 1).join("")).toBe("GCGCTTAAGCGC");
  // Two hydrogen bonds between A and T, three between G and C.
  await expect(cell(page, 1).locator(".base-bonds i")).toHaveCount(3);
  await expect(cell(page, 5).locator(".base-bonds i")).toHaveCount(2);
  await cell(page, 5).click();
  const readout = reader.locator(".seq-readout");
  await expect(readout).toContainText("adenine");
  await expect(readout).toContainText("thymine");
  await expect(readout).toContainText("2 hydrogen bonds");
  // A pair is two bases, one on each strand; pointing at either in the model lights the pair.
  expect(await page.evaluate(() => (window as any).__atlas.projectCodon(5).length)).toBe(2);
  await expect.poll(async () => (await residuesOf(page, 5)).some((r) => r.codon === 5), { timeout: 15_000 }).toBe(true);
  // With the bases shown, the model has more colours than its two strands.
  const colours = async () => {
    const shot = await page.locator(".specimen-canvas canvas").screenshot();
    return page.evaluate(async (b64) => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const c = new OffscreenCanvas(img.width, img.height).getContext("2d")!;
      c.drawImage(img, 0, 0);
      const d = c.getImageData(0, 0, img.width, img.height).data;
      const hues = new Set<number>();
      for (let i = 0; i < d.length; i += 16) {
        const [r, g, b] = [d[i], d[i + 1], d[i + 2]];
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        if (max - min < 50) continue; // paper, ink and greys
        const h = max === r ? ((g - b) / (max - min) + 6) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
        hues.add(Math.round(h)); // six sectors of the colour wheel
      }
      return hues.size;
    }, shot.toString("base64"));
  };
  await page.keyboard.press("Escape");
  const withBases = await colours();
  await page.locator(".seq [data-action='seq-close']").click();
  await expect(reader).toHaveCount(0);
  await expect.poll(colours).toBeLessThan(withBases);
  expect(errors).toEqual([]);
});

test("the bases wait for the question that asks where they are", async ({ page }) => {
  await openView(page, "entry=dna&stop=1");
  // The band keeps its place, with no letters yet, so nothing moves when the answer opens it.
  const band = page.locator(".seq.bases");
  await expect(band).toHaveAttribute("data-waiting", "");
  await expect(band.locator(".base")).toHaveCount(0);
  await expect(page.locator(".dock [data-action='seq']")).toHaveAttribute("aria-pressed", "false");
  const before = (await page.locator(".specimen-stage").boundingBox())!;
  await page.locator(".check.predict [data-option='1']").click();
  await page.locator(".confidence [data-conf='2']").click();
  await expect(band.locator(".base-pair")).toHaveCount(12);
  await expect(cell(page, 6)).toHaveAttribute("aria-pressed", "true");
  expect((await page.locator(".specimen-stage").boundingBox())!.height).toBe(before.height);
  // The next step shows them from the start.
  await page.locator(".step-nav [data-action='next']").click();
  await expect(page.locator(".seq.bases")).toBeVisible();
});

test("in a narrow window, Next lands each step at the same place and the model does not move", async ({ page }) => {
  await page.setViewportSize({ width: 750, height: 950 });
  await openView(page, "entry=dna&stop=0");
  const place = () =>
    page.evaluate(() => {
      const sheet = document.querySelector(".page-left")!.getBoundingClientRect();
      return {
        stage: Math.round(document.querySelector(".specimen-stage")!.getBoundingClientRect().height),
        bar: Math.round(document.querySelector(".step-bar")!.getBoundingClientRect().top - sheet.top),
      };
    });
  const seen = [];
  for (let i = 0; i < 2; i++) {
    await page.locator(".page-left").evaluate((el) => (el.scrollTop = el.scrollHeight)); // down at the Next button
    await page.locator(".step-nav [data-action='next']").click();
    await expect(page.locator(".lesson h2, .lesson h3").first()).toBeInViewport();
    seen.push(await place());
  }
  expect(seen[1]).toEqual(seen[0]);
  expect(seen[0].bar).toBeGreaterThanOrEqual(24); // the step bar clear of the sheet's handle
});

test("the DNA review asks about base pairing, never which strand is which", async ({ page }) => {
  await page.addInitScript(() => {
    // Cards from before the strands were taken out of the review.
    localStorage.setItem("codex:v2", JSON.stringify({ v: 2, cards: { "part:dna:strand-1": { box: 0, due: 0 }, "part:dna:strand-2": { box: 0, due: 0 } }, discovered: { dna: ["strand-1", "strand-2"] } }));
  });
  await openView(page, "entry=dna&stop=0", [], true);
  await expect(page.locator(".review-due")).toHaveCount(0);
  expect(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("codex:v2")!).cards))).toEqual([]);
  await page.locator(".part").first().click(); // finding a strand starts no card
  expect(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("codex:v2")!).cards))).toEqual([]);
});
