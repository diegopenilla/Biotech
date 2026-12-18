# Building Zoomarium

How the atlas is made, for anyone reading the code. The overview is in [the README](../README.md),
hosting and deploys are in [OPERATIONS.md](OPERATIONS.md), and why it is shaped this way is in
[DECISION.md](DECISION.md).

> Working on this repo with an AI agent? Start with the project skill `.claude/skills/zoom-atlas/`:
> the setup, the rules and the workflows.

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

## Site pages, icons and search

The build writes the site around the app from one source, `app/site/` (`sitePlugin` in `vite.config.ts`; served from memory by `npm run dev`):

| | |
|---|---|
| Legal pages | `/privacy`, `/licenses` and `/impressum` in English, and the same under `/es/`, `/pt-BR/`, `/fr/`, `/de/` (the locale id as the app spells it everywhere: `?lang=pt-BR`, `public/codex/pt-BR/`, `hreflang`). Plain HTML, no script, the app's paper, ink and fonts. The text is `app/site/words.mjs` (`OPERATOR`, `IMPRESSUM`, every language); the link names are the catalog keys `legal.*`. The home page's footer and the Contents link to them. |
| Privacy notice | Must stay true: it names `codex:v2` (and the `codex:v2:corrupt` backup), `?persist=0`, no cookies or third parties, no referrer, what the page counter sends ("What we count"), and Cloudflare's hosting logs. A new storage key, cookie or third party goes into `words.mjs` (all five languages) and `_headers` before it ships. |
| Impressum | § 18 MStV: the operator's name and postal address, as served at `/impressum` (the words live in `app/site/words.mjs`); `hello@zoomarium.com`. `noindex` and kept out of the sitemap, as the address is a home address. |
| Licences | `/licenses` credits the PDB (CC0), the cited sources, the fonts (OFL), the VR models (MIT) and the software; `/licenses.txt` carries every runtime package's licence text (from `package-lock.json`) and the list of PDB structures (from the packs' `meta.json`). |
| Head and icons | `index.html`: description, theme colour, icons, `manifest.webmanifest`, Open Graph and Twitter cards naming `https://zoomarium.com/og.png`. The build rewrites that head for every page of the app (`site/site.mjs` `appPages`: title, description, canonical, language alternates, share card, JSON-LD), and the app keeps the canonical link current as pages turn (`src/state/head.ts`). `npm run icons` renders `icon-192/512`, `icon-maskable-512`, `apple-touch-icon` the 1200×630 share card `og.png` and one card per ready entry (`og/<entry>.png`) from `public/favicon.svg` and the ready specimens (Playwright's Chromium; the PNGs are committed). |
| Search | Every ready entry has an address of its own, `/<entry>` in English and `/<lang>/<entry>` otherwise (home: `/`, `/<lang>/`). The build writes a file for each: the app's `index.html` with that page's head and its words as plain HTML under the opening screen (what it is for, the lesson's steps, parts, related entries, numbered sources), so a search engine, a link preview and a browser without script get the page; the app takes the words' place when it starts. An older link (`/?entry=<id>&lang=<lang>`) opens the same page and moves the address bar to the new address. `robots.txt` and `sitemap.xml` list those pages with their alternates in every language, and the privacy and licence pages. |
| Checks | `npm run build` ends with `scripts/check-site.mjs`: the head tags, icon sizes, every page in every language, no inline scripts, a page with its words for every ready entry in every language, every sitemap URL a real page, no Impressum in the sitemap. `e2e/privacy.spec.ts` loads every page on the production build. |

## Languages

English is the source. Spanish, Brazilian Portuguese, French and German are live. Claude translates and reviews them against a science glossary, checking terms in published sources in each language; there are no human reviewers. The process is in [TRANSLATING.md](TRANSLATING.md), and `python -m atlas_pipeline.i18n status` shows each language's state. Other languages overlay the English (see `content/i18n/locales.yaml`).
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

## Privacy, enforced

The free app is for every age, including children under 13, so it is private by construction:
- It makes no request to any other origin.
- It sets no cookies and keeps only the learner's progress in `localStorage` (none with `?persist=0`).
- It sends no referrer with outbound citation links.
- It counts pages itself: each page shown sends one `POST /hit` to zoomarium.com (`app/src/state/count.ts`) with the page's address and where the visit came from (a referring host such as google.com, or `app` for a page turned inside the app). The Worker (`app/worker/index.js`) adds 1 to that day's count in the D1 database `zoomarium-counts` and keeps nothing about the visitor: no IP, no browser details, no identifier. Browsers sending Global Privacy Control or Do Not Track, and automated ones (`navigator.webdriver`), send nothing. Only the production host counts; previews answer and count nothing.

`app/public/_headers` enforces this in production with a Content-Security-Policy, and `e2e/privacy.spec.ts` checks it against the production build (`vite preview` serves the same headers).

## The two model layers

**Predicted against measured.** `atlas_pipeline.predicted` compares each entry's deposited chains
with their AlphaFold DB models:

```bash
cd pipeline
../.venv/bin/python -m atlas_pipeline.predicted --all --report            # refresh from the web
../.venv/bin/python -m atlas_pipeline.predicted --all --report --offline  # from the cache alone
```

The models are cached in `assets-src/alphafold/` (CC BY 4.0, with `SOURCES.yaml`, `models.json` and
`uniprot.json` recording what came from where), the results are committed under
`docs/predicted-vs-measured/`, and each entry's "How do we know?" drawer carries its own line and a
link to `/predicted`, the static page with the whole table (`app/site/site.mjs` `predictions()`).
The reading is [predicted-vs-measured.md](predicted-vs-measured.md).

**Variant effects.** `atlas_pipeline.variants` scores every amino acid at every position with ESM-2
masked marginals:

```bash
python3.13 -m venv .venv-ml && .venv-ml/bin/pip install torch transformers biotite pyyaml
cd pipeline && ../.venv-ml/bin/python -m atlas_pipeline.variants --all
```

Scoring needs torch, so it lives in `.venv-ml` (untracked) and never touches the locked pipeline
environment, whose package versions the pack hashes depend on. The numbers are committed to
`docs/variant-effects/` and the reading is [variant-effects.md](variant-effects.md).

Neither path runs in the app or adds a request to a student page.
