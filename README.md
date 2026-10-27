# Biology Zoom Atlas

A web-first, WebXR-ready **multiscale zoom atlas** for introductory biology (Campbell-aligned, AP/undergrad). Every structure is a **Codex Entry**: a naturalist's-notebook page.
- On the right, a living 3D specimen with handwritten leader labels and ink studies.
- On the left, a ledger: entry №, live-word narrative, predict-then-reveal questions, cited measurements and parts.

The pilot chapter is **The Powerhouse Zoom** (cell → mitochondrion → membrane → ATP synthase). Why it was chosen, and the audit of the Codex design, are in [docs/DECISION.md](docs/DECISION.md).

![ATP synthase codex entry](docs/codex/atp-synthase-side.png)

## A new entry is data, not code

Add `content/entries/<id>/recipe.yaml` (which structures, roles, parts, frame, measures and views) and `entry.yaml` (title, narrative, stats, tour), then register it in `content/codex.yaml`.

The pipeline compiles both into `app/public/codex/` and `app/public/packs/`. The app holds no molecule-specific code, and a test enforces it. The ribosome entry (PDB 7K00) was added this way.

## Layout

```
content/
  palette.yaml             semantic colours (never change between chapters)
  codex.yaml               registry: entry numbers, available / locked, chapters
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
# Pipeline
python3 -m venv .venv && .venv/bin/pip install -e "pipeline[test]"
cd pipeline
../.venv/bin/python -m atlas_pipeline.fetch 7K00            # only for a new structure
../.venv/bin/python -m atlas_pipeline.compile --build       # build every entry's packs + compile JSON
../.venv/bin/python -m pytest                               # fidelity tests

# App
cd ../app && npm ci
npm run dev          # opens http://localhost:5280 (or the next free port)
npm run build        # typecheck + production build
npm run test:e2e     # Playwright: fidelity, Codex interactions, pages, phone, emulated VR
npm run schema       # after changing src/content/schema.ts: re-export content/schema/*.json
```

CI (`.github/workflows/ci.yml`) runs the pipeline tests and the build + Playwright suite on every pull request. Pipeline dependencies are pinned in `pipeline/requirements-lock.txt`, because the stale-asset tests compare output hashes.

**The URL hash carries the shareable view** (`#e=…&v=…&view=…&lod=…&stop=…&sel=…&cam=…`); **Copy link** copies it.

**Query flags for development and tests:**
- `?entry=ribosome`, `?variant=ecoli`, `?view=f1-slice`, `?lod=1`, `?stop=2`: pick what the page opens on.
- `?xremu=1`: emulated Meta Quest 3 (click **Enter VR**).
- `?ui=0&flat=1&ortho=1`: the specimen alone, in the framing the fidelity tests use.
- `?persist=0`: don't keep discoveries in localStorage.

## Data and licences

- **Structures:** RCSB PDB, CC0 1.0. Each pack's `meta.json` records the PDB ID, method, resolution, DOI, revision date and SHA-256 of the source file.
- **Fact sheet values:** cited in `content/facts/`.
- **Fonts:** EB Garamond, Inter and Caveat, self-hosted via `@fontsource` (OFL).
- **XR controller and hand models:** a self-hosted subset of `@webxr-input-profiles/assets` (MIT).
