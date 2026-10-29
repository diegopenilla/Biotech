# Decision record: pilot chapter

**Status:** accepted, M0 delivered · **Date:** 2026-10-26

## TL;DR

The pilot is **"The Powerhouse Zoom"**: cell → mitochondrion → inner membrane → ATP synthase → atoms. It covers Campbell's *A Tour of the Cell* and *Cellular Respiration*. Every asset on that path either comes from atomic coordinates (PDB, CC0) or is generated from published dimensions. That means we can build it at high fidelity **without artists**, and check the fidelity automatically.

## The constraint that decided it

> We must be able to draw it, with reliable 3D assets, at high fidelity.

So each candidate was scored on one question: *can the 3D assets be generated from authoritative data?*

| Candidate | Asset source | Can we build it ourselves? | License | Verdict |
|---|---|---|---|---|
| **Cell → protein (mitochondrion / ATP synthase)** | PDB atoms + procedural geometry from published dimensions | **Yes**: the coordinates are ground truth | PDB = CC0 | **Pilot** |
| Central dogma (DNA → RNA → ribosome) | PDB + exact B-DNA geometry | Yes | CC0 | Chapter 2 (proves the reuse) |
| Mitosis | Allen Cell data / procedural | Medium: chromosome dynamics are hard | Allen ToU (non-commercial) | Later |
| Homologous limbs / morphology | CT scans or sculpted meshes | **No**: needs cleanup, plus mesh correspondence before morphing | Mostly CC BY-NC | Later, once an asset source is secured |
| Tree of life / ecology | OpenTree + specimens / dioramas | The tree yes, specimens and art no | Mixed | Later |

Because the pilot uses only CC0 data, **the commercial-vs-free decision can wait** without blocking anything.

## Decisions taken

- **Audience:** AP Biology and introductory undergraduates.
- **Platform:** web first, with WebXR available from day one (desktop and VR run the same shaders and scene).
- **Renderer:** our own illustrative molecular renderer, not an embedded Mol\*. Mol\* can't live inside our R3F/WebXR scene and would break the house style.
  - Ray-cast sphere impostors.
  - Flat semantic colour.
  - Baked ambient occlusion.
  - Depth-aware outline halos drawn in the shader. There's no post-processing, so everything works per eye in a headset.
- **Content is data:**
  - `content/palette.yaml`: semantic colours, never changed between chapters.
  - `content/facts/*.yaml`: every number carries a citation.
  - `content/entries/<id>/{recipe,entry}.yaml`: entities plus an authored tour with predict-then-reveal stops; `content/codex.yaml` orders entries into story chapters and course-shaped units.
- **Asset pipeline:** Python (biotite + gemmi) turns mmCIF into multi-LOD sphere packs in a canonical frame. Every asset records its source SHA-256, DOI, licence and method (measured / derived).

## Structures used

| Use | PDB | Resolution | Paper |
|---|---|---|---|
| Hero model | 6ZQM | 3.29 Å | Spikes, Montgomery & Walker 2020, PNAS |
| Rotary states (Process lens, M2) | 6ZPO / 6ZQN | 4.0 Å | same series |
| E. coli homolog (Evolution lens) | 6OQR | 3.1 Å | Sobti et al. 2020, Nat Commun |
| Spinach chloroplast homolog | 6FKF | 3.15 Å | Hahn et al. 2018, Science |

## M0 evidence (fidelity spike)

The pipeline reproduces the literature from the raw coordinates:

| Measure | Bovine | E. coli | Chloroplast | Literature |
|---|---|---|---|---|
| c subunits in rotor ring | **8** | **10** | **14** | 8 / 10 / 14 (Watt 2010; Jiang 2001; Seelert 2000) |
| F1 head diameter | 11.7 nm | 11.9 nm | 11.9 nm | ~11 nm (Abrahams 1993) |
| c-ring outer diameter | 5.1 nm | 5.8 nm | 6.5 nm | grows with c count ✓ |

The renderer is checked against the data:
- **Silhouette test.** The GPU impostor render matches an independent CPU rasterisation of every atom sphere with **IoU 0.991**.
- **Colour test.** Every functional role appears in its palette colour.
- **Outline test.** Outlines are present.
- **VR test.** An emulated Meta Quest 3 session starts and renders the same scene.

(M0 screenshots were superseded by the Codex pages in [`docs/codex/`](codex/).)

## The Living Codex (27 Oct 2026)

@Camper's spec found the render strong but the page reading as a settings panel. It proposed wrapping each structure in a **Codex Entry**:
- a Pokédex frame;
- Leonardo-style studies and leader labels;
- explorable-explanation links between words and parts.

We adopted the direction, after fixing 14 points.

**Science fixes:**
- **Wonder line cited and reworded:** "your ATP synthases together…", per Dimroth et al. 2006.
- **Rotation rate:** shown as 130–350 turns/s with the conditions: isolated F1 (Yasuda 2001) vs whole FoF1 at 37 °C (Ueno 2005).
- **Proton path:** must go through two half-channels and ride the ring. A straight path through subunit a would teach a misconception.
- **Rotation direction:** synthesis turns anticlockwise seen from the matrix.
- **IF1:** the hero structures contain the inhibitor IF1, so it is hidden when synthesis is animated.
- **No organism morph:** organisms have no atom correspondence, so switching cross-dissolves rather than morphing.

**Architecture fixes:**
- **Parts are defined by role rules,** not chain IDs.
- **Views are framed relative to parts.**
- **Stats point at cited facts.**
- **The PDB entries are already resolved.**
- **The "second entry with no code changes" criterion needed a Phase 0 the spec didn't list.** Today's ATP-specific code had to move into data.
- **XR is kept working.**
- **We render our own art and self-host fonts.**

**Built (Phase 0 + 1):**
- **Recipe-driven pipeline,** proved by a second entry: the E. coli 70S ribosome (7K00, 1.98 Å, 142k atoms), added as YAML only.
- **Pipeline-drawn ink studies:** vector SVG, traced from a z-buffer of the atoms, IoU ≥ 0.97 against the atom silhouette.
- **The Codex page:**
  - live words, leader labels, parts list and model, all linked;
  - orbit strip, log scale ruler and cited stats;
  - Reset, a shareable hash, keyboard orbit, reduced motion, a phone bottom sheet.

**Checks:**
- **Pipeline:** 56 tests.
- **Playwright:** 22 tests:
  - fidelity, with silhouette IoU 0.991;
  - a guard that the app has no molecule-specific code;
  - label geometry: on its part, no overlaps, no crossings;
  - linking, hash and keyboard;
  - every entry's tour pages, phone and emulated VR.

**Finish-up pass (closing the plan's P0+P1 promises):**
- **"Reset progress"** control for discoveries, with a confirm step.
- **JSON Schema contract:**
  - `npm run schema` exports the app's zod schemas to `content/schema/`;
  - pytest validates every compiled file against them;
  - Playwright checks the export is fresh.
- **Richer part selectors:**
  - selector keys `roles`, `chains`, `entity` (regex), `ligand` and `residues` combine with AND;
  - `any:` combines several selectors with OR.
- **Per-variant `chains:` selection** for multi-copy depositions, recorded as `source.chain_selection`.
- **CI on every PR:** pytest with locked versions, build, and the Playwright suite.

**Deviations from the plan, and why:**
- **Picking:** brute force over residue beads instead of a uniform grid. At ≤ 10k beads it is fast enough.
- **Per-view visibility bitmasks:** replaced by a runtime visibility test, which also covers user-chosen angles.
- **`align_to` frames and chain-level highlight (`sel=beta:D`):** moved to Phase 2/3, where they are first used.

**Next, in the agreed order:**
1. Motion-data spike: rotor angles measured from 6ZPO/6ZQM/6ZQN.
2. Codex layer: discoveries and stamps, source drawer, export plate, related entries.
3. Motion rendering: rotor, schematic proton path, slice line with hatched cap.

## Next milestones

- **M1:** procedural lipid bilayer, mitochondrion and cell, plus a navigator that zooms across nested scale bands (µm → nm → Å). In VR the world scales, not the user.
- **M2:** lenses:
  - **Structure.**
  - **Scale:** live ruler and time scale.
  - **Process:** rotor rotation interpolated between the deposited states 6ZPO → 6ZQM → 6ZQN; rotor angles are measured, not assumed to be 120°.
  - **Evolution:** bovine / E. coli / chloroplast side by side.
- **M3:** tour engine with camera paths; about 8 stops for the pilot.
- **M4:** on-device Quest performance pass.

## Notes and risks

- **"New chapter = new content" holds for the runtime only.** Procedural generators (membrane, organelles) are code that grows chapter by chapter.
- **Text in VR:** DOM panels don't render in immersive mode. Tour text needs an in-scene backend before M3.
- **Licensing:** we align to Campbell's chapters and learning objectives, but we don't reproduce its text or figures.
