import { expect, test } from "@playwright/test";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { ALWAYS, scope, WALK, WORDS_SPECS } from "../scripts/e2e-scope";
import { APP } from "./helpers";

/**
 * Which browser tests a push to main runs (scripts/e2e-scope.ts). The rules skip the slow 3D
 * and per-entry specs only when nothing but words or docs changed; anything else, or anything
 * unclear, runs everything. No browser here: these are the rules themselves.
 */

const full = (files: string[] | null) => expect(scope(files).mode).toBe("full");

test("a change to code, structure, data or the workflow runs the whole suite", () => {
  for (const f of [
    "app/src/Scene.tsx", "app/src/codex/codex.css", "app/src/i18n/catalogs/de.json", "app/e2e/views.spec.ts",
    "app/scripts/e2e-scope.ts", "app/index.html", "app/vite.config.ts", "app/package-lock.json",
    "pipeline/atlas_pipeline/build_molecule.py", "content/palette.yaml", "content/codex.yaml",
    "content/entries/dna/recipe.yaml", "content/entries/dna/entry.yaml", "content/genes/hbb.yaml",
    "content/i18n/locales.yaml", "app/public/packs/dna/b-dna/meta.json", "app/public/packs/dna/b-dna/l0.spk",
    "assets-src/pdb/1BNA.cif.gz", ".github/workflows/ci.yml", "app/site/words.mjs", "something/new/we/never/saw.txt",
  ]) {
    full([f]);
    full(["README.md", f]); // docs beside it change nothing
    full(["content/i18n/de/facts.yaml", f]); // nor do words
  }
});

test("translations, facts and the compiled pages made from them skip the 3D and per-entry specs", () => {
  const words = [
    "content/i18n/de/facts.yaml", "content/i18n/fr/lock.yaml", "content/entries/cftr-gene/i18n/pt-BR.yaml",
    "content/facts/genes.yaml", "content/glossary.yaml", "app/public/codex/es/cftr-gene.json", "app/public/codex/en/index.json",
  ];
  const s = scope(words);
  expect(s.mode).toBe("some");
  expect(s.specs).toEqual([...ALWAYS, ...WORDS_SPECS]);
  expect(s.skip).toBe(WALK);
  // What they leave out is exactly the expensive, text-independent part.
  for (const heavy of ["e2e/views.spec.ts", "e2e/fidelity.spec.ts", "e2e/resilience.spec.ts", "e2e/dock.spec.ts", "e2e/codex.spec.ts", "e2e/sequence.spec.ts"]) {
    expect(s.specs).not.toContain(heavy);
  }
  // What they keep is what changed words can break: text that must still fit, in every language.
  for (const kept of ["e2e/i18n.spec.ts", "e2e/nav.spec.ts", "e2e/lesson.spec.ts", "e2e/privacy.spec.ts"]) expect(s.specs).toContain(kept);
  expect(scope(["README.md", ...words]).specs).toEqual(s.specs);
});

test("docs alone need no browser test", () => {
  for (const files of [[], ["README.md"], ["docs/DECISION.md", ".claude/skills/zoom-atlas/SKILL.md", ".gitignore"]]) {
    expect(scope(files)).toMatchObject({ mode: "none", specs: [] });
  }
});

test("when the changes cannot be worked out, everything runs", () => {
  full(null);
  expect(scope(null).reason).toContain("could not");
});

test("every spec a rule names exists, so a rename cannot silently skip a test", () => {
  const specs = new Set(readdirSync(resolve(APP, "e2e")).filter((f) => f.endsWith(".spec.ts")).map((f) => `e2e/${f}`));
  for (const s of [...ALWAYS, ...WORDS_SPECS]) expect(specs, s).toContain(s);
});

test("the test the rules skip is really named in nav.spec.ts", async () => {
  const { readFileSync } = await import("node:fs");
  expect(readFileSync(resolve(APP, "e2e/nav.spec.ts"), "utf8")).toContain(WALK);
});
