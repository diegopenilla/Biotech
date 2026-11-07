# Biology Zoom Atlas

> Working on this repo with an AI agent? Start with the project skill `.claude/skills/zoom-atlas/`: the setup, the rules and the workflows.

A web-first, WebXR-ready **multiscale zoom atlas** for introductory biology (aligned to AP Biology and NGSS). Every structure is a **Codex Entry**: a naturalist's-notebook page.
- On the right, a living 3D specimen with handwritten leader labels and ink studies.
- On the left, a ledger: entry №, live-word narrative, predict-then-reveal questions, cited measurements and parts.

The pilot chapter is **The Powerhouse Zoom** (cell → mitochondrion → membrane → ATP synthase). Why it was chosen, and the audit of the Codex design, are in [docs/DECISION.md](docs/DECISION.md).

![ATP synthase codex entry](docs/codex/atp-synthase-side.png)

## A new entry is data, not code

Add `content/entries/<id>/recipe.yaml` (which structures, roles, parts, frame, measures and views) and `entry.yaml` (title, narrative, stats, tour), then register it in `content/codex.yaml`.

The scaffolder writes all three from a PDB ID:

```bash
cd pipeline
../.venv/bin/python -m atlas_pipeline.new 4HHB --id hemoglobin --number 23 --title "Haemoglobin"
../.venv/bin/python -m atlas_pipeline.compile --build --entry hemoglobin --draft   # then open ?entry=hemoglobin&draft=1
```

What the scaffolder produces:
- A **buildable recipe**, with generic roles, one part per entity, a principal-axes frame and a side view.
- A **draft page**, with every line to write marked `TODO`.
- A **registry entry** in `content/codex.yaml`, marked `locked`.

The build refuses an entry whose text still says TODO, so a draft can be previewed but not shipped. Draft output in `app/public` fails the tests on purpose: delete it, or finish the entry, before committing.

**Crystal structures often deposit only part of the molecule.** 1HHO is half a haemoglobin and 1J4N is one quarter of an aquaporin. For these, set `assembly: "1"` on the variant (or pass `--assembly 1`) to build the biological assembly. Each copy becomes its own chain instance, and `meta.json` records the assembly.

Chains deposited as one atom per residue stop the build unless the variant sets `coarse: true`; such chains are then drawn as residue beads.

The pipeline compiles both into `app/public/codex/` and `app/public/packs/`. The app holds no molecule-specific code, and a test enforces it. The ribosome (PDB 7K00) and hemoglobin entries were added this way. Hemoglobin shows two states as variants: deoxy (4HHB) and oxy (1HHO). The oxy state is built from its biological assembly, because the file deposits only half the tetramer.

## Layout

```
content/
  palette.yaml             semantic colours (never change between chapters)
  codex.yaml               registry: entry numbers, available / planned, chapters, course-shaped units
  facts/*.yaml             cited numbers (the build refuses an unsourced fact)
  entries/<id>/recipe.yaml pipeline: source PDBs, role rules, parts, frame, measures, views
  entries/<id>/entry.yaml  page: title, wonder line, parts' names/notes, stats, tour
  schema/*.schema.json     JSON Schema of the compiled files, exported from the app's zod schemas
assets-src/                cached source structures (PDB mmCIF, CC0)
pipeline/atlas_pipeline/   mmCIF -> sphere packs (.spk), ink SVG studies, meta.json, codex JSON
app/                       Vite + React + three.js / React Three Fiber + WebXR
  public/codex, packs/     generated (committed; tests fail if they are stale)
docs/                      decision record, codex screenshots
```

## Quick start

```bash
# Pipeline (Python 3.11+; CI uses 3.13)
python3.13 -m venv .venv && .venv/bin/pip install -c pipeline/requirements-lock.txt -e "pipeline[test]"
cd pipeline
../.venv/bin/python -m atlas_pipeline.fetch 7K00            # only for a new structure
../.venv/bin/python -m atlas_pipeline.compile --build       # build every entry's packs + compile JSON
../.venv/bin/python -m pytest                               # fidelity tests

# App
cd ../app && npm ci
npm run dev          # opens http://localhost:5280 (or the next free port)
npm run build        # typecheck + production build
npm run test:e2e     # Playwright: fidelity, Codex interactions, pages, phone, emulated VR, privacy
UPDATE_DOCS=1 npm run test:e2e   # also refresh the review screenshots in docs/codex/
npm run schema       # after changing src/content/schema.ts: re-export content/schema/*.json
```

CI (`.github/workflows/ci.yml`) runs the pipeline tests and the build + Playwright suite on every pull request. Pipeline dependencies are pinned in `pipeline/requirements-lock.txt`, because the stale-asset tests compare output hashes. The pipeline's outputs are bit-identical on macOS and Linux x86 (no BLAS or libm maths in the ink path), so packs built locally pass CI.

Screenshots from a test run go to `app/test-results/shots/`; `docs/codex/` changes only with `UPDATE_DOCS=1`.

## Languages

English is the source. Spanish, Brazilian Portuguese, French and German are live. Claude translates and reviews them against a science glossary, checking terms in published sources in each language; there are no human reviewers. The process is in [docs/TRANSLATING.md](docs/TRANSLATING.md), and `python -m atlas_pipeline.i18n status` shows each language's state. Other languages overlay the English (see `content/i18n/locales.yaml`).
- **Interface text** lives in `app/src/i18n/catalogs/<lang>.json`, read with `t(key, vars)`. Messages use a small ICU subset: `{name}` and `{n, plural, one {…} other {…}}`. Numbers and units go through `Intl` (`app/src/i18n/format.ts`).
- **Page text** is compiled per language into `app/public/codex/<lang>/`.
- **Choosing a language:** the app takes `?lang=`, else the browser's language, else English. The menu next to Contents appears once more than one language is live.

`?lang=xx` is a pseudo-locale for testing. Every interface string shows as `⟦…⟧` and every page string as `⦃…⦄`, 40% longer, accented, and with German number formatting. `e2e/i18n.spec.ts` fails if any text on the page escapes the brackets, or if longer labels overflow or tangle. A TypeScript-AST scan also fails on any hard-coded word in a component. Mark deliberate exceptions with `// i18n-ignore`, and provenance quoted as published with `translate="no"`.

Leader labels fit their margin column in this order:
1. the full name;
2. the entry's `short` name;
3. two lines, broken at spaces, hyphens or soft hyphens;
4. 85% size;
5. an ellipsis, with the full name in the tooltip.

## Learning on the page

- **Field journal.** Every part a learner finds, and every question they answer, becomes a review card. Cards come back on a Leitner schedule: the same day, then 1, 3, 7 and 21 days. "Which part is lit up?" hides the names and lights the part, with distractors drawn from the same entry. No authoring is needed. `?review=1` opens the review.
- **Completion slip.** Finishing a tour gives a 20-character code holding the entry, stops, right answers, parts found and the day, with no name. A teacher pastes codes into `?teacher=1` to read them; nothing leaves the device.
- **Bilingual mode.** "Also show a second language" puts the second language's part names under the first, in the parts list, the leader labels and the live-word tooltips.
- **How do we know?** Each entry's sources line opens a drawer: the experiment, what was measured on the model (and how), and every cited paper.
- **Browse by course.** Contents groups entries by AP Biology unit or NGSS performance expectation (`content/curricula/`, tagged in `codex.yaml`).
- **Progress stays on the device** (`localStorage` `codex:v2`; `app/src/state/progress.ts`):
  - each part is validated separately;
  - unreadable data is backed up before anything overwrites it;
  - writes merge with other tabs;
  - "Save progress to a file" and "Load progress from a file" move it to another device without an account.

## Privacy

The free app is for every age, including children under 13, so it is private by construction:
- It makes no request to any other origin.
- It sets no cookies and keeps only the learner's progress in `localStorage` (none with `?persist=0`).
- It sends no referrer with outbound citation links.

`app/public/_headers` enforces this in production with a Content-Security-Policy, and `e2e/privacy.spec.ts` checks it against the production build (`vite preview` serves the same headers).

## Site pages, icons and search

The build writes the site around the app from one source, `app/site/` (`sitePlugin` in `vite.config.ts`; served from memory by `npm run dev`):

| | |
|---|---|
| Legal pages | `/privacy`, `/licenses` and `/impressum` in English, and the same under `/es/`, `/pt-BR/`, `/fr/`, `/de/` (the locale id as the app spells it everywhere: `?lang=pt-BR`, `public/codex/pt-BR/`, `hreflang`). Plain HTML, no script, the app's paper, ink and fonts. The text is `app/site/words.mjs` (`OPERATOR`, `IMPRESSUM`, every language); the link names are the catalog keys `legal.*`. The home page's footer and the Contents link to them. |
| Privacy notice | Must stay true: it names `codex:v2` (and the `codex:v2:corrupt` backup), `?persist=0`, no cookies or third parties, no referrer, and Cloudflare's hosting logs. A new storage key, cookie or third party goes into `words.mjs` (all five languages) and `_headers` before it ships. |
| Impressum | § 18 MStV: Diego Penilla, Stephanstraße 14, 10559 Berlin; `hello@zoomarium.com`. `noindex` and kept out of the sitemap, as the address is a home address. |
| Licences | `/licenses` credits the PDB (CC0), the cited sources, the fonts (OFL), the VR models (MIT) and the software; `/licenses.txt` carries every runtime package's licence text (from `package-lock.json`) and the list of PDB structures (from the packs' `meta.json`). |
| Head and icons | `index.html`: description, theme colour, icons, `manifest.webmanifest`, Open Graph and Twitter cards naming `https://zoomarium.com/og.png`. No static canonical: the app sets it for the page it shows (`src/state/head.ts`, the same address as the sitemap). `npm run icons` renders `icon-192/512`, `icon-maskable-512`, `apple-touch-icon` and the 1200×630 share card `og.png` from `public/favicon.svg` and the ready specimens (Playwright's Chromium; the PNGs are committed). |
| Search | `robots.txt` and `sitemap.xml`: the home page, every ready entry as the app addresses it (`/?entry=<id>&lang=<lang>`, English without `lang`) with its alternates in every language, and the privacy and licence pages. |
| Checks | `npm run build` ends with `scripts/check-site.mjs`: the head tags, icon sizes, every page in every language, no inline scripts, every sitemap URL a real page or ready entry, no Impressum in the sitemap. `e2e/privacy.spec.ts` loads every page on the production build. |

## Deploy (Cloudflare)

The site is a static-assets Worker. `app/wrangler.jsonc` serves `dist/`, and `public/_headers`, copied into `dist/`, sets the security policy. Connect the repository in Cloudflare (Workers & Pages → Create → Import a repository) with these settings:
- **root directory:** `app` (under Advanced settings)
- **build command:** `npm run build`
- **deploy command:** `npx wrangler deploy`

The Worker name must match `name` in `wrangler.jsonc` (`biotech`). The compiled codex and packs are committed, so the deploy needs no Python. The deploy's commit (`WORKERS_CI_COMMIT_SHA`) becomes the build id that cache-busts content fetches.

## Data and licences

- **Structures:** RCSB PDB, CC0 1.0. Each pack's `meta.json` records the PDB ID, method, resolution, DOI, revision date and SHA-256 of the source file.
- **Fact sheet values:** cited in `content/facts/`.
- **Fonts:** EB Garamond, Inter and Caveat, self-hosted via `@fontsource` (OFL).
- **Software:** every runtime package's licence text is written to `/licenses.txt` at build time; the credits page is `/licenses`.
- **XR controller and hand models:** a self-hosted subset of `@webxr-input-profiles/assets` (MIT).
