# The app (`app/src/`)

## Boot and data

`App.tsx` boot:
1. Negotiate the language: `?lang=`, then `navigator.languages`, then English (`i18n/negotiate.ts`). The compiled languages come from `content/i18n/locales.yaml` at build time as `__LOCALES__`.
2. `initI18n(lang)`, then set `<html lang dir>`.
3. Load `codex/<lang>/index.json`.
4. Pick the entry: `?entry`, then the hash `e=`, then the first available one (`codex.yaml` order).
5. Load `codex/<lang>/<entry>.json` and create the zustand store (`state/codex.ts`).
6. `?teacher=1` renders `codex/TeacherSlips.tsx` instead.

**Fetching:** `content/load.ts` `asset()` appends `?v=<build id>` to every fetch (cache busting). Packs load via `useMolecule.ts` (`l0.spk` atoms, `l1.spk` residue beads, `meta.json`).

**URL state:**
- The hash (`state/urlHash.ts`) carries the view: `e v view lod stop sel cam`.
- Query flags are in `state/params.ts`. `entryHref(id)` keeps the flags, including `lang`.
- Entry changes are full page loads; there is no router yet.

## Store (`state/codex.ts`) and progress (`state/progress.ts`)

**Store:** view state (variant, view, lod, cam), stop, hovered/selected part, focus/pulse nonces, `progress`, `reviewing`, `alt` (the second-language entry), keyOpen, orbiting.
- `select(part)` records a discovery and starts a journal card.
- `answer()` records the first answer to a stop's question, keyed by `predict.key`, a hash of the English.
- `grade()` moves a card between Leitner boxes. Intervals: 0, 1, 3, 7, 21 days.

**Progress:** `codex:v2` in localStorage.
- Each part is parsed separately; corrupt data is backed up to `codex:v2:corrupt`.
- Writes re-read storage first (safe across tabs); a `storage` event updates other tabs.
- v1 is migrated.
- `?persist=0` keeps everything in memory.
- Export/import file format: `atlas.progress/1`.

## Page layout

`codex/CodexPage.tsx` is the spread:
- `.page-left`: the `Ledger`.
- `.page-right`: the `Specimen` canvas, with `ControlsDock`, `ResetButton` and `OrbitStrip`.
- On phones (≤ 900 px) the specimen sits on top and the ledger is a bottom sheet.

`Ledger.tsx` contains, top to bottom:
- **EntryHeader:** number, LanguageMenu (the "also show" second-language select, then the language select), Contents button, review badge, h1, subtitle, type pills, wonder, habitat.
- **TourRibbon:** dots.
- **Narrative:** live words + MarginQuestion.
- **StatsLedger.**
- **PartsList:** found count, reset, alt names.
- **FieldJournal** (`Journal.tsx`): due cards, review, completion slip, save/load progress.
- **Sources:** PDB line, a "How do we know?" `Provenance` drawer, related entries.

While reviewing, the ledger shows only the header and `ReviewSession`, and labels are hidden.

Other components:
- **`Contents.tsx`:** a `<dialog>` grouping entries by chapter, or by curriculum framework ("Browse by"). Search is accent-folded and matches numbers.
- **`LeaderLabels.tsx` + `labels.ts`:** an SVG overlay. `fitLabel` tries the full name, then `short`, then two lines, then 85%, then an ellipsis. The layout stacks labels by measured height and untangles crossing leaders. Column width is fixed (176 px, or 112 px under 560 px), because camera framing reserves it (`Scene.tsx`).
- **`Scene.tsx`:** three.js/R3F, sphere impostors, picking, camera rig, XR. Labels are off in XR, and there is no in-scene text yet.

## i18n (`i18n/`)

- `t(key, vars)`. Messages support `{name}` and `{n, plural, one {# x} other {# xs}}`. Keys are typed from `catalogs/en.json`; other catalogs load lazily.
- `format.ts`: `formatNumber`, `quantity(v, "nm")` (no-break space; narrow in French), `formatRange`, `paddedNumber`, `fold`.
- **New strings:**
  - Add them to `en.json` AND `es`, `pt-BR`, `fr`, `de`, translated and reviewed; the test checks every catalog has every key.
  - Never put molecule words in catalogs.
  - Quote provenance with `translate="no" lang="en"`.

## Styles

Everything is in `codex/codex.css`. Tokens: `--paper --paper-deep --ink --ink-2 --sepia --rule --sanguine --ok --serif --sans --hand`. Fonts are self-hosted (@fontsource): EB Garamond, Inter, Caveat. Caveat has no Greek, so it falls back to EB Garamond.

## Tests (`app/e2e/`)

| Spec | Checks |
|---|---|
| `codex.spec.ts` | the molecule-code guard; labels; linking; selection; hash; keyboard; Contents; second entry |
| `fidelity.spec.ts` | GPU impostor silhouette vs CPU (IoU ≥ 0.98); role colours; outlines |
| `views.spec.ts` | a screenshot per tour stop (to `test-results/shots`); phone layout; emulated VR |
| `i18n.spec.ts` | AST scan for hard-coded text; catalog completeness; pseudo-locale sweep; label fit; each language; menu; bilingual; browse by unit; provenance |
| `journal.spec.ts` | slips; migration and corrupt backup; review cards (frozen clock); first answer + teacher page; export/import |
| `privacy.spec.ts` | prod project, `vite preview` with `_headers` |
| `schema.spec.ts` | the JSON Schema export is fresh |

**Selectors:** prefer stable hooks (`data-part`, `data-action`, class names) over English text, because pages may be translated.

## Known UI issues

Reported by the owner on 2026-10-28, from the German page:
- **Header crowding:** the top line holds the number, two selects and Contents. At German or French lengths, "Nr. 023" wraps onto two lines. The "Eine Sprache" (second language) select is confusing as a bare pill. The app needs proper navigation: app identity, chapter, previous/next entry, and a clear language control.
- **Contents dialog:** cards have a fixed width, so long titles ("Elektronentransportkette") overflow and the next card overlaps them. Locked cards dominate. The grouping and the current position are weak.
- **The specimen's top-right** carries many pills (variant, detail, Key, Copy link, VR) and the reset button sits top-left. It could be calmer.

Keep while fixing these: the notebook look, every string through `t()`, the phone bottom sheet, label-fit tests and the privacy rules.
