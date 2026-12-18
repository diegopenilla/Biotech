# Zoomarium

**The Biology Zoom Atlas: a free atlas of biology you can zoom into — [zoomarium.com](https://zoomarium.com)**

48 structures, built from the coordinates crystallographers and cryo-EM groups actually deposited, in five languages, for students from about ten through college. Each one is a **Codex Entry**: a naturalist's-notebook page, with a living 3D specimen on the right and a ledger on the left — entry №, narrative, predict-then-reveal questions, and every number carrying the paper it came from.

No accounts, no ads, nothing to buy, and not one request to another origin: the app is built to be safe for children under 13 (see [Privacy](#privacy)).

[![The ATP synthase entry: its specimen on the right, its ledger on the left](docs/codex/atp-synthase-side.png)](https://zoomarium.com/atp-synthase)

### Start on the site

| | |
|---|---|
| One specimen | **[ATP synthase](https://zoomarium.com/atp-synthase)** — the turbine that makes your ATP, labelled by hand. Or [haemoglobin](https://zoomarium.com/hemoglobin), [lysozyme](https://zoomarium.com/lysozyme), [the ribosome](https://zoomarium.com/ribosome). |
| Everything, to scale | **[zoomarium.com](https://zoomarium.com)** — the cabinet: every ready specimen drawn at one scale, largest to smallest. |
| In another language | [Deutsch](https://zoomarium.com/de/) · [Español](https://zoomarium.com/es/) · [Français](https://zoomarium.com/fr/) · [Português (BR)](https://zoomarium.com/pt-BR/) |
| How close a prediction comes | **[zoomarium.com/predicted](https://zoomarium.com/predicted)** — 61 chains of AlphaFold model against the measured structure, in one table. |

### What is in here

The site is the output. This repository is the machine that builds it, and two questions asked of the same molecules:

- **A pipeline, not a CMS.** `pipeline/atlas_pipeline` turns an mmCIF file into sphere packs, ink studies and a cited page; [an entry is data, not code](#a-new-entry-is-data-not-code), and the output is bit-identical on macOS and Linux, so every generated file is committed and hash-checked.
- **[Predicted against measured](#predicted-against-measured).** AlphaFold DB models against this atlas's deposited chains: median Cα RMSD 0.41 Å over 61 chains, pLDDT shown to be calibrated, and the misses explained — [the reading](docs/predicted-vs-measured.md).
- **[What a language model makes of a sequence](#what-a-language-model-makes-of-a-sequence).** ESM-2 masked marginals at every position of lysozyme, β-globin and GFP. With no structure to look at it finds the disulfide cysteines and the haem histidines, and says nothing about the sickle-cell change — which is [the most useful result on the page](docs/variant-effects.md).

The pilot chapter, **The Powerhouse Zoom** (cell → mitochondrion → membrane → ATP synthase), and the audit of the Codex design are in [docs/DECISION.md](docs/DECISION.md).

> Working on this repo with an AI agent? Start with the project skill `.claude/skills/zoom-atlas/`: the setup, the rules and the workflows.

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
- It counts pages itself: each page shown sends one `POST /hit` to zoomarium.com (`app/src/state/count.ts`) with the page's address and where the visit came from (a referring host such as google.com, or `app` for a page turned inside the app). The Worker (`app/worker/index.js`) adds 1 to that day's count in the D1 database `zoomarium-counts` and keeps nothing about the visitor: no IP, no browser details, no identifier. Browsers sending Global Privacy Control or Do Not Track, and automated ones (`navigator.webdriver`), send nothing. Only the production host counts; previews answer and count nothing.

`app/public/_headers` enforces this in production with a Content-Security-Policy, and `e2e/privacy.spec.ts` checks it against the production build (`vite preview` serves the same headers).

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

## Production

| | |
|---|---|
| Site | https://zoomarium.com: the Cloudflare Worker `biotech` (`app/wrangler.jsonc` serves `dist/` as static assets; its one script, `app/worker/index.js`, runs only for `/hit`, the page counter), domain registered at Cloudflare and attached to the Worker as custom domains `zoomarium.com` and `www.zoomarium.com` (both in `routes`, so every deploy keeps them). `www.` redirects to the bare domain with a 301 that keeps the query string (a Redirect Rule set in the dashboard). The Worker keeps its first name; visitors only see the domain. https://biotech.jdchipox.workers.dev still answers. |
| Deploys | `.github/workflows/ci.yml` ("CI and deploy"): every pull request runs pytest, the build and the quick browser checks (`npm run test:e2e:quick`, about 10 minutes), then publishes a preview at `https://pr-<N>-biotech.jdchipox.workers.dev` and links it on the pull request. A merge to `main` runs the same short checks and then deploys to production. The whole browser suite (about 75 minutes) runs only when started by hand (`gh workflow run ci.yml`; it publishes nothing): the repository is private and runner minutes are metered. A change to docs alone runs nothing. Secrets: `CLOUDFLARE_API_TOKEN` (template "Edit Cloudflare Workers"), `CLOUDFLARE_ACCOUNT_ID`; without them the workflow tests and skips the upload. The deploy's commit (`GITHUB_SHA`) becomes the build id that cache-busts content fetches. The compiled codex and packs are committed, so the deploy needs no Python. |
| Until the switch | Cloudflare's own Workers Builds (connected to this repository) still deploys every push to `main`, tests or not. Once the secrets exist and the workflow has published once, disconnect it (Workers & Pages → biotech → Settings → Build), so the site has one deployer. |
| Headers | `app/public/_headers`: a Content-Security-Policy (nothing from any other origin), `Referrer-Policy: no-referrer`, `nosniff`, a Permissions-Policy and cache lifetimes. `e2e/privacy.spec.ts` checks them on the production build. A new third party must be added there and to the privacy notice. |
| Email | `hello@zoomarium.com` (Cloudflare Email Routing, forwarded to the maintainer), shown with the privacy notice and the Impressum. |
| Legal | `/privacy`, `/licenses` and `/impressum`, in every language (`/es`, `/pt-BR`, `/fr`, `/de` prefixes). The Impressum is the legal notice German law asks for; it is `noindex` and kept out of the sitemap. |
| Search | `robots.txt` and `sitemap.xml` are written by the build. Google Search Console: a Domain property for `zoomarium.com`, verified by a `google-site-verification` TXT record in Cloudflare DNS (keep it: removing it unverifies the property); `https://zoomarium.com/sitemap.xml` submitted 2026-11-18. Bing Webmaster Tools: imported from Search Console the same day (Bing also feeds DuckDuckGo, Yahoo and Ecosia). Search Console's Performance report (impressions, clicks, queries per page) shows how the site is found; the page counter (below) shows what is read. Don't turn on Cloudflare Web Analytics or Microsoft Clarity: both add a tracking script from another origin. |
| Counts | The page counter's D1 database `zoomarium-counts` (binding `COUNTS`), table `hits` (day, path, src, n; `app/worker/migrations/`, applied with `npx wrangler d1 migrations apply zoomarium-counts --remote`). Read it from `app/`: `npm run counts` (per day: pages shown, visits, visits referred by another site), `npm run counts:pages`, `npm run counts:sources` (last 30 days). `src` is `direct`, `app` (a page turned in the app), `site` (from another page of the site), a referring host, or `other`; a visit is a count whose `src` is neither `app` nor `site`. The deploy token needs **D1: Edit** besides the Workers template, because the Worker binds the database. |
| Git | Push over SSH (`git push git@github.com:diegopenilla/zoomarium.git <branch>`): pushes that touch `.github/workflows/` need it, because the HTTPS token lacks the `workflow` scope. |

Workflow: build locally → pull request (its preview link) → review → merge, which deploys.

## Predicted against measured

Every specimen is drawn from measured coordinates, so the atlas can ask what a prediction gets
right. `atlas_pipeline.predicted` compares each entry's deposited chains with their AlphaFold DB
models and records how far apart they sit:

```bash
cd pipeline
../.venv/bin/python -m atlas_pipeline.predicted --all --report            # refresh from the web
../.venv/bin/python -m atlas_pipeline.predicted --all --report --offline  # from the cache alone
```

On the site, each entry's "How do we know?" drawer carries its own line ("…within 0.45 Å of the
ones measured here") and links to `/predicted`, a static page in all five languages with the whole
table (`app/site/site.mjs` `predictions()`, words in `app/site/words.mjs`).

The models are cached in `assets-src/alphafold/` (CC BY 4.0, with `SOURCES.yaml`, `models.json`
and `uniprot.json` recording what came from where), the results are committed under
`docs/predicted-vs-measured/`, and the reading of them is [docs/predicted-vs-measured.md](docs/predicted-vs-measured.md):
61 chains, median Cα RMSD 0.41 Å, and the misses explained. Nothing in this path runs in the app
or adds a request to a student page.

## What a language model makes of a sequence

A second question for the same molecules: shown only the chain of letters, which letters can be
changed? `atlas_pipeline.variants` scores every amino acid at every position with ESM-2
(masked marginals) and commits the numbers to `docs/variant-effects/`.

```bash
python3.13 -m venv .venv-ml && .venv-ml/bin/pip install torch transformers biotite pyyaml
cd pipeline && ../.venv-ml/bin/python -m atlas_pipeline.variants --all
```

Scoring needs torch, so it lives in `.venv-ml` (untracked) and never touches the locked pipeline
environment, whose package versions the pack hashes depend on. The reading is in
[docs/variant-effects.md](docs/variant-effects.md): the model finds lysozyme's disulfides and
haemoglobin's haem histidines unaided, and says nothing about the sickle-cell change — which is
the most useful thing on the page.

## Data and licences

- **Structures:** RCSB PDB, CC0 1.0. Each pack's `meta.json` records the PDB ID, method, resolution, DOI, revision date and SHA-256 of the source file.
- **Fact sheet values:** cited in `content/facts/`.
- **Predicted structures:** AlphaFold DB, CC BY 4.0 (Jumper et al. 2021; Varadi et al. 2022), cached in `assets-src/alphafold/` and used only in the comparison above, never in the app.
- **Fonts:** EB Garamond, Inter and Caveat, self-hosted via `@fontsource` (OFL).
- **Software:** every runtime package's licence text is written to `/licenses.txt` at build time; the credits page is `/licenses`.
- **XR controller and hand models:** a self-hosted subset of `@webxr-input-profiles/assets` (MIT).
