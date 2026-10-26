# Biology Zoom Atlas

A web-first, WebXR-ready **multiscale zoom atlas** for introductory biology (Campbell-aligned, AP/undergrad). One reusable pattern runs through every chapter:

**Scene** (entities with levels of detail) → **Lenses** (Structure · Process · Scale · Evolution) → **Tour** (authored stops with predict-then-reveal).

The pilot chapter is **The Powerhouse Zoom** (cell → mitochondrion → membrane → ATP synthase). The reasons it was chosen are in [docs/DECISION.md](docs/DECISION.md).

![ATP synthase, side view](docs/m0/side.png)

## Layout

```
content/      palette.yaml (semantic colours), facts/*.yaml (cited numbers), chapters/*/chapter.yaml
assets-src/   cached source structures (PDB mmCIF, CC0) + SOURCES.yaml
pipeline/     Python: mmCIF -> multi-LOD sphere packs (.spk) + meta.json, with fidelity tests
app/          Vite + React + three.js / React Three Fiber + WebXR viewer
  public/packs/   generated assets (committed; a test fails if they are stale)
docs/         decision record, milestone screenshots
```

## Quick start

```bash
# Pipeline
python3 -m venv .venv && .venv/bin/pip install -e "pipeline[test]"
cd pipeline
../.venv/bin/python -m atlas_pipeline.fetch 6ZQM                     # only needed for new entries
../.venv/bin/python -m atlas_pipeline.build_molecule 6ZQM --name atp_synthase
../.venv/bin/python -m pytest                                        # fidelity tests

# App
cd ../app && npm ci
npm run dev          # http://localhost:5173
npm run build        # typecheck + production build
npm run test:e2e     # Playwright: silhouette, palette, outlines, views, emulated VR
```

**Useful URL parameters:**
- `?stop=0..2`: start at a tour stop.
- `?entity=atp_synthase_ecoli`: start on another organism.
- `?view=side|top|membrane`: pick the camera view.
- `?lod=0|1`: atoms or residue beads.
- `?xremu=1`: emulated Meta Quest 3 (click **Enter VR**).
- `?flat=1&ortho=1&ui=0`: the framing the tests use.

## Data and licences

- **Structures:** RCSB PDB, CC0 1.0. Each pack's `meta.json` records the PDB ID, DOI, revision date and SHA-256 of the source file.
- **Fact sheet values:** cited in `content/facts/`.
- **XR controller and hand models:** a self-hosted subset of `@webxr-input-profiles/assets` (MIT).
