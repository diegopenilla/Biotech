---
name: zoom-atlas
description: How the Biology Zoom Atlas repo works and the rules for changing it. Covers the PDB → pipeline → codex JSON → React/three.js app flow, adding entries, translations (5 languages), the learning features, privacy rules, tests, and deploy. Load before any work in this repo, whether adding an entry, changing the app UI, the pipeline or translations, or deploying.
---

# Biology Zoom Atlas

A free, multilingual, web-first (WebXR-ready) atlas of biology structures for students aged about 10 through college.
- Its name is **Zoomarium** (https://zoomarium.com), with "Biology Zoom Atlas" as the line under it (`app.name`, `home.tagline`).
- The bare address is the home page: what the atlas is, a way in, and a cabinet of every ready specimen drawn to one scale ([reference/app.md](reference/app.md#home-page-codexhometsx-codexhomelayoutts)).
- Each structure is a **Codex Entry**, a naturalist's-notebook page: a ledger (text) on the left and a living 3D specimen on the right.
- The 3D models are built from real PDB atomic coordinates.
- Every number on a page cites its source.
- Live site: https://zoomarium.com (also https://biotech.jdchipox.workers.dev; a Cloudflare Worker serving static files; a merge to `main` deploys it once the tests pass).

Read these before changing things:
- [reference/adding-an-entry.md](reference/adding-an-entry.md): the full workflow for a new molecule.
- [reference/adding-a-gene.md](reference/adding-a-gene.md): tying a gene's coding DNA to a structure (the gene reader), and a gene's own page.
- [reference/app.md](reference/app.md): the React app (state, i18n, layout, tests).
- [reference/writing-why.md](reference/writing-why.md): how a page says what the molecule is *for* (the cited `why` block), the voice, and how to research and verify sources.
- [reference/pack-format.md](reference/pack-format.md): the binary packs (spk flags, units, trace.bin, chan.bin) and the determinism rules.
- [docs/TRANSLATING.md](../../../docs/TRANSLATING.md): the translation tooling in depth.
- `README.md` and `docs/DECISION.md`: the original design record.

## Product rules (decided by the owner; don't change them without asking)

- **Free forever, no ads.** Every entry, language and learning feature stays free. Later, teachers and schools will pay for classroom tools: classes, assignments, progress. That backend is planned on Neon Postgres + Stripe and isn't built yet.
- **Safe for under-13s by construction.**
  - No accounts in the free app, no personal data, no cookies.
  - **Zero requests to any other origin.** `app/public/_headers` sets a CSP, and `app/e2e/privacy.spec.ts` checks the production build. Never add third-party analytics, CDNs, web fonts from Google, or third-party embeds.
  - **The one usage signal is the site's own page counter** (decided by the owner 2026-12-06): `src/state/count.ts` → `POST /hit` → `worker/index.js` → D1 `zoomarium-counts`. It sends a page's address and its referring host, nothing about the visitor, and nothing under GPC, Do Not Track or automation. Widening what it sends needs the owner's yes and the privacy notice ("What we count") in all five languages.
  - Progress lives only in `localStorage` key `codex:v2`.
  - The privacy notice (`app/site/words.mjs`, served at `/privacy` in every language) says exactly this; anything new the app stores or contacts must be written there, in all five languages, before it ships.
- **Languages:** English is the source; es, pt-BR, fr and de are live. **Claude translates and reviews** (`i18n review --by claude`); there are no human reviewers. Check science terms against published sources in each language and keep to `content/glossary.yaml`.
- **Differentiation:** notebook loop (predict → observe → collect → review), bilingual mode, curriculum alignment (AP Bio and NGSS, with the trademark note in Contents; no textbook names, Campbell was dropped 2026-11-04), citations everywhere. **No AI chat tutor.**
- **Content honesty:**
  - Every stat and wonder line cites a real source with a DOI, PMID or URL, and the build refuses one without.
  - **Never invent a citation.** Prefer the structure's own primary citation, read from the mmCIF (`_citation`).
  - Tour text must be scientifically correct; when unsure, say less.
  - **Lead with the job.** Every page opens with what the molecule does for a living thing (subtitle + `why` block, each line cited), then the structure as the how. No pitch: no hype words; the fact carries the surprise.
  - Sources show as numbered notes in the text and a visible list at the bottom of the page (note 1 is the structure). Check citations with `python -m atlas_pipeline.sources check`.
- **Don't reproduce copyrighted text:** Campbell, OpenStax (now NC), PDB-101 article text. Avoid KEGG and Allen Cell data (non-commercial terms).

## Repo map

```
content/                 everything that is data (YAML), the only place molecule-specific things live
  codex.yaml             registry: entries (id, number, title, status available|locked, curriculum, pdb for planned
                         ones); chapters (story, zoom order, one-line summary); units (course-shaped, Campbell's order)
  entries/<id>/          recipe.yaml (pipeline), entry.yaml (page text), i18n/<lang>.yaml (translations)
  genes/<id>.yaml        a gene: its coding record, removed pieces, alleles (bound to variants in recipe.yaml)
  facts/*.yaml           cited numbers (the build refuses an unsourced fact)
  palette.yaml           semantic colours per role (never change existing ones; one owner-approved exception, noted in the file)
  types.yaml, glossary.yaml, curricula/*.yaml
  i18n/locales.yaml      languages + visibility (live|beta|hidden|pseudo)
  i18n/<lang>/           shared translations (codex, palette, facts, types, curricula, glossary) + lock.yaml
  schema/*.schema.json   JSON Schema exported from the app's zod schemas (npm run schema)
assets-src/pdb/          cached mmCIF files (CC0); CI has no network, so commit new ones
assets-src/genes/        cached INSDC coding records (.embl, no use restrictions), one per gene
pipeline/atlas_pipeline/ Python: fetch, new (scaffolder), build_molecule, compile, i18n, ink, views, measures,
                         gene (seq.json), new_gene (gene scaffolder), bases (bases.json)
app/                     Vite + React 19 + three.js/R3F + @react-three/xr + zustand + zod
  public/codex/<lang>/   compiled pages (committed; tests fail if stale)
  public/packs/<e>/<v>/  l0/l1 .spk, trace.bin, chan.bin, ink/*.svg, meta.json, seq.json where a gene is
                         bound (committed, hash-checked)
  src/                   no molecule-specific code allowed (a test greps for it)
.claude/skills/zoom-atlas/ this skill
```

## Setup and everyday commands

```bash
# Python 3.11+ (CI uses 3.13). The venv lives at the repo root.
python3.13 -m venv .venv && .venv/bin/pip install -c pipeline/requirements-lock.txt -e "pipeline[test]"
cd pipeline
../.venv/bin/python -m atlas_pipeline.compile --build            # rebuild all packs + compile every language
../.venv/bin/python -m atlas_pipeline.compile                    # recompile JSON only (text changes)
../.venv/bin/python -m atlas_pipeline.i18n status                # translation state per language
../.venv/bin/python -m pytest -q                                 # ~130 tests, ~30 s

cd ../app && npm ci
npm run dev            # http://localhost:5280 (BROWSER=none to skip opening a tab)
npm run build          # tsc + vite build
npm run test:e2e       # Playwright, ~10 min: "dev" project + "prod" project (privacy, on vite preview)
npm run schema         # after editing src/content/schema.ts
```

The app's addresses and URL flags:
- A page's address is its path: `/` (home) and `/<entry>` in English, `/<lang>/` and `/<lang>/<entry>` in the other languages. The older `?entry=` and `&lang=` still open the same pages (and win over the path); the app then moves the address bar to the path.
- `&variant=` `&view=` `&lod=` `&stop=`
- `?persist=0`: don't save progress.
- `?review=1`: open the journal review.
- `?teacher=1`: decode completion slips.
- `?draft=1`: preview a locked entry compiled with `--draft`.
- `?lang=xx`: the pseudo-locale (it has no path of its own, so it stays in the query).
- `?xremu=1`: emulated Quest, and the only place the dock's VR button shows (VR is untested on a real headset, so it is hidden from visitors).
- `?ui=0&flat=1&ortho=1`: the bare specimen, as the fidelity tests use it.

## Invariants that tests enforce (know them before you edit)

- **Generated files are committed and must be current.**
  - After content changes, run `compile`. After recipe or pipeline changes, run `compile --build`.
  - `test_committed_packs_are_current` compares SHA-256 hashes.
  - `test_app_serves_exactly_the_compiled_outputs` forbids leftover files.
- **The pipeline is bit-identical across platforms.** Don't put BLAS (`@`, `np.dot`, `np.linalg.norm`), libm transcendental functions or SIMD-sensitive maths into `ink.py`, the view basis or any new pack data (`annotate.py` works in integer milli-Å). A pack built on macOS must match the Linux CI.
- **No molecule-specific code in `app/src/`.**
  - `e2e/codex.spec.ts` fails if any `src` file matches `/c[-_]ring|f1[-_ ]|\batp\b|synthase|ribosom|bovine|6zqm|7k00/i`.
  - That includes comments and the i18n catalogs.
- **A gene must spell its structure.** A variant bound to a gene (`gene:` in recipe.yaml) builds only if the cached record matches its sha256 and translates, residue for residue, to the structure's deposited sequence (declared alleles and differences aside). See [reference/adding-a-gene.md](reference/adding-a-gene.md).
- **Strict schemas.** `atlas.entry/2`, `atlas.codex/3`, `atlas.molecule/3` and `atlas.sequence/1` are zod `strictObject`s.
  - A new field must be added in `app/src/content/schema.ts`, then `npm run schema`, or pytest (JSON Schema) fails.
  - `e2e/schema.spec.ts` fails if the export is stale.
- **Every visible word is translatable.**
  - `e2e/i18n.spec.ts` scans the TSX AST for hard-coded words and readable attributes (`// i18n-ignore` to exempt a line).
  - It also sweeps `?lang=xx` for text outside ⟦⟧ or ⦃⦄. Provenance quoted as published carries `translate="no" lang="en"`.
  - Every catalog in `app/src/i18n/catalogs/*.json` must have every key of `en.json`, with the same placeholders.
- **Labels must fit.** Leader labels stay inside the canvas, don't overlap and don't cross (tested in en, xx, de; 1440 and 390 px).
- **Privacy** (`privacy.spec.ts`, prod build): no request to another origin, no CSP violation, no cookies, only `codex:v2` in localStorage. It also loads the static pages (privacy, licences, Impressum) in every language.
- **The site checks** (`scripts/check-site.mjs`, the last step of `npm run build`): head tags and icons, the static pages in every language with no inline script, a page of real HTML for the home page and every ready entry in every language (title, description, canonical, alternates, JSON-LD, the entry's title and why block in the text), and `sitemap.xml` listing exactly those pages plus the indexable static pages. An entry id cannot be a name the site already uses (`privacy`, `licenses`, `impressum`, `assets`, `codex`, `packs`, `og`, a language id). A language made live needs its words in `app/site/words.mjs` or the build stops. See [reference/app.md](reference/app.md#site-pages-appsite).
- **Translations.**
  - A translated unit needs a line in `content/i18n/<lang>/lock.yaml` (`i18n sync`).
  - Its `{live-word}` ids must match the English, and every option of a question must be translated.
  - Reviewed part names must use the glossary word.

## Git, CI, deploy

- Work happens in pull requests to `main` (GitHub's default branch since 2026-10-29); a merge to `main` deploys. The old `claude/inspiring-goldberg-s4y5xq` branch is retired.
- **CI and deploy** (`.github/workflows/ci.yml`), the same setup as PlanetHunt:
  - every pull request: pytest, the build, the quick browser checks (`npm run test:e2e:quick`: schema, home, privacy and the i18n catalog checks), then a preview at `https://pr-<N>-biotech.jdchipox.workers.dev`, linked on the pull request;
  - `main`: the same short checks, then `wrangler deploy` to production. A pull request or push is about 11 runner minutes in all;
  - **the whole browser suite does not run on its own** (owner's decision, 2026-11-16: an ordinary push should stay quick; it was also a cost decision while the repository was private — since 2026-12-18 it is public, so runner minutes are free). It is about 75 minutes (`views.spec`, a screenshot of every tour stop of every entry, is 22; `i18n` 11; `nav` 11) and grows with every entry. Start it by hand when a change warrants it (the 3D drawing, layout, labels, the lesson, navigation): `gh workflow run ci.yml`, which tests and publishes nothing; or run the specs the change touches locally before pushing. Don't add a scheduled run or a full run on push back without asking;
  - a change to docs alone (`**.md`, `docs/`, `.claude/`) runs nothing;
  - secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`; without them it tests and skips the upload;
  - an i18n status table goes to the job summary.
- **Until the switch:** Cloudflare's own Workers Builds still deploys every push to `main`. Once the secrets exist and the workflow has published once, the owner disconnects it in the dashboard (Workers & Pages → biotech → Settings → Build).
- **Push over SSH:** `git push git@github.com:diegopenilla/zoomarium.git <branch>` (the repository was renamed from `Biotech` on 2026-12-18; GitHub still redirects the old name). The HTTPS token lacks the `workflow` scope, so pushes that touch `.github/workflows/` fail over HTTPS. Large pushes over HTTPS also need `-c http.postBuffer=524288000`.
- **The Worker** is `biotech` (`app/wrangler.jsonc`, static assets from `dist/`, `preview_urls` on). It keeps that name; the public address is **zoomarium.com** (custom domains `zoomarium.com` and `www.zoomarium.com`, both in `routes` in `wrangler.jsonc` so every deploy keeps them). `www.` → root is a 301 Redirect Rule in the dashboard (keeps the query string). Email: `hello@zoomarium.com` (Cloudflare Email Routing, forwarded to the owner). The README's "Production" section has the whole table.
- **Cloudflare CLI:** wrangler is logged in on the owner's Mac (OAuth). From `app/` you can run:
  - `npx wrangler deployments list` (history);
  - `npx wrangler rollback` (undo a bad deploy);
  - `npx wrangler tail biotech` (live logs).
  
  `npx wrangler deploy` by hand is normally wrong — merges deploy through the workflow. **While GitHub Actions is blocked on billing** (since 2026-12-12 jobs do not start, so neither checks nor the deploy run), a merge to `main` ships nothing: verify locally (`npm run build`, `npm run test:e2e:quick` plus the specs the change touches), then deploy by hand with `GITHUB_SHA=$(git rev-parse HEAD) npm run build && npx wrangler deploy` from `app/`, so the build id still cache-busts content fetches.
- Commit messages end with the `Co-Authored-By` line the session gives you.

## Roadmap (the approved plan: M0–M5 done, M6 started)

- **M6 Catalog:** the whole map is planned in `content/codex.yaml`: 8 course-shaped units (Campbell's order, our titles), 21 story chapters, ~95 entries, each planned one with its `pdb:` (IDs checked on RCSB 2026-10-29). Build them chapter by chapter with `python -m atlas_pipeline.new --id <planned id>` and the steps in [reference/adding-an-entry.md](reference/adding-an-entry.md). **44 entries live (2026-10-30)**: Breath, Central Dogma, Folded to Fit, Enzymes at Work, Gates and Pumps, Signals, Tools of Biotech, Defenders, Powerhouse (molecules) and Tree of Life (except the flagellar motor) are complete. Next: Copying DNA, Gene Switches (proteasome 1RYP), Invaders, Light to Sugar, Tracks and Motors, One Cell Becomes Two, Messengers, Nerves and Senses, Molecular Fossils, Green Machinery, Earth's Chemists. Lessons from parallel chapter agents: measure names are global (facts are checked against every entry with that measure name), so use entry-specific names; palette ids and glossary concepts are global too, so check before adding one; merges that move a planned registry line can leave it twice in codex.yaml. **Why-first rewrite (2026-11-04):** all 44 live pages lead with a cited `why` block (the build now requires one); ~250 sources, checked with `atlas_pipeline.sources check`. Parallel chapter agents all append to `content/i18n/<lang>/{facts,lock}.yaml` and sometimes to the same `content/facts/*.yaml`: merge the i18n files key by key, and a facts file by keeping both appended blocks (never by re-dumping it, which drops its comments).
- **Learning track (the plan's appendix):** L0 foundations and L1 the lesson arc are done (Begin → stops → Recap, checks with confidence, per-option feedback, observe, explain, recap; see [reference/adding-an-entry.md](reference/adding-an-entry.md) §4). The first eight entries (hemoglobin, myoglobin, DNA, nucleosome, RNA polymerase II, tRNA, ribosome, ATP synthase) have full lessons; the other 36 still need their hook, feedback, observe, explain and recap backfilled. Next: L2 tasks on the model.
- **M7 Motion:** interpolate between deposited states (hemoglobin 4HHB↔1HHO; ATP synthase 6ZPO/6ZQM/6ZQN), build-it puzzles, reading levels (explorer, student, scholar).
- **M8 Reach:** started 2026-11-15, ahead of the remaining waves, because nothing else pays off while nobody can find the site (the ranking is in `~/.claude/plans/we-ve-got-a-project-groovy-firefly.md`). Done: a page per language and entry with its words in the HTML, hreflang, sitemap, JSON-LD and a share image per entry ([reference/app.md](reference/app.md#site-pages-appsite)). Search Console and Bing Webmaster Tools are set up and the sitemap submitted (2026-11-18; README "Production"). Left: a home page that does not load the 3D code, a same-origin service worker for offline use, a Meta Quest store listing. After it, in order: a teacher front door with no backend (a For teachers page, browse by standard from home, slips kept and exported as CSV, a print sheet per entry, AP Unit 5 tags), then the lesson backfill.
- **M9 Teacher plan:** Neon + Stripe, nickname-only class codes, a legal review first.
- **Navigation and UI polish** (requested 2026-10-28): top bar, language control, Contents and dock reworked; what is left is in [reference/app.md](reference/app.md#known-ui-issues).
