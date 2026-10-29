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
- `select(part)` records a discovery and, for a labelled part, starts a journal card.
- `goToStop(i)` and opening an entry mark the stop visited and record it as `last`.
- `answer()` records the first answer to a stop's question, keyed by `predict.key`, a hash of the English (question + options + answer; pinned in `pipeline/tests/test_content.py`).
- `grade()` moves a card between Leitner boxes. Intervals: 0, 1, 3, 7, 21 days.

**Progress:** `codex:v2` in localStorage, `{ v: 2, ...slices }`:

| Slice | Shape | Written by |
|---|---|---|
| `discovered` | `{ [entry]: partId[] }` | `select` (any part, labelled or not) |
| `visited` | `{ [entry]: stopId[] }` | opening an entry, `goToStop` |
| `answers` | `{ [entry]: { [stopId]: { key, choice, correct, day, conf?, picks?, tries? } } }` | `answer` |
| `cards` | `{ "part:<entry>:<part>" \| "predict:<entry>:<stop>": { box, due } }` | `select` (labelled parts), `answer`, `grade` |
| `done` | `{ [entry]: day }`: the day the entry's recap was first reached | nothing yet (the lesson arc) |
| `last` | `{ entry, stop, day }`: where the learner was last (stop id) | opening an entry, `goToStop` |
| `settings` | `{ second?, level?: "plain" \| "standard" \| "deep", coach? }` | `setSecondLanguage` (level and coach: nothing yet) |

Days are UTC days since 1970 (`today()`). `choice` stays an integer: checks that aren't one choice store `choice: -1` and their picks in `picks`. `conf` is the confidence given (0 guessing, 1 fairly sure, 2 certain).

**Never drop unknown data.** A tab still running an older build must not erase what a newer one stored:
- A slice the code doesn't know is kept verbatim and written back. Answers, cards, `last` and `settings` are `z.looseObject`s, so unknown fields inside them survive too.
- Every change spreads what it was given (`{ ...p, cards: { ...p.cards, [id]: { ...p.cards[id], box } } }`), never rebuilds a slice or an object from known fields only.
- A new field must be optional; never change the type of an existing one (e.g. `choice` from a number), or older code finds the slice damaged and drops it.
- `e2e/journal.spec.ts` seeds unknown slices and fields and checks they survive a write.

Otherwise:
- Each known slice is parsed separately; a slice that fails is dropped and the raw record is backed up to `codex:v2:corrupt`.
- Writes re-read storage first (safe across tabs); a `storage` event updates other tabs.
- v1 is migrated.
- `?persist=0` keeps everything in memory.
- Export/import file format: `atlas.progress/1`. Importing merges (`mergeProgress`): lists are unioned, this device's answers and settings win, a card keeps the higher box, `done` keeps the earliest day, `last` the most recent; an unknown slice is kept from this device, else from the file.

## Page layout

`codex/CodexPage.tsx` is a top bar over the spread:
- **`TopBar.tsx`** (`.topbar`, a running head across both pages):
  - the wordmark (`app.name`);
  - the breadcrumb, chapter › № entry (`.crumbs`; the chapter is a button that opens Contents at that chapter);
  - previous / next (`.pager-link[data-action=prev|next]`): links via `entryHref()` through the reading order from `nav.ts` (units in course order, their chapters, each in zoom order), skipping locked entries and carrying on across chapters; a dim stub (`aria-disabled`) at either end;
  - the Contents button;
  - **`LanguageMenu.tsx`:** one button (`.lang-button`, globe + current language, "+ second" when bilingual) opening `.lang-panel`: language links (`a[data-lang]`, reload keeping the hash) and "Also show part names in" radio chips (`.lang-chips input[value]`, `""` = off) for bilingual mode. Escape and a click elsewhere close it.
  - ≤ 900 px the breadcrumb stacks (chapter over entry, both ellipsized); ≤ 640 px the wordmark and the Contents label become screen-reader only and the language shows as a code (DE +ES).
- `.page-left`: the `Ledger`.
- `.page-right`: the `Specimen` canvas, with `ControlsDock` and `OrbitStrip`. The dock is one row: `.dock-view` (variant and detail segmented controls) on the left, `.dock-tools` on the right (Reset view, then icon buttons Key, Copy link, VR with `data-action` and translated `aria-label`s; the colour key drops below). Clicks pass through the empty middle to the model. On phones `.dock-view` scrolls sideways.
- On phones (≤ 900 px) the specimen sits on top and the ledger is a bottom sheet.
- Icons are inline SVG in `icons.tsx` (decorative; the control carries the name).

`Ledger.tsx` contains, top to bottom:
- **EntryHeader:** number (never wraps), review badge, h1, subtitle, type pills, wonder, habitat.
- **TourRibbon:** dots.
- **Narrative:** the stop's text through `LiveText` + MarginQuestion. `LiveText.tsx` turns `{part}` / `{part|words}` into live-word buttons (lit with the part, click frames it); use it for any page text that may name parts.
- **StatsLedger.**
- **PartsList:** found count, reset, alt names.
- **FieldJournal** (`Journal.tsx`): due cards, review, completion slip, save/load progress.
- **Sources:** PDB line, a "How do we know?" `Provenance` drawer, related entries.

While reviewing, the ledger shows only the header and `ReviewSession`, and labels are hidden.

Other components:
- **`Contents.tsx`:** a `<dialog>` listing the codex's units (`section.contents-unit[data-unit]`, h3 "Unit N · title", "n of m ready") and their chapters (`section.contents-group[data-group]`, h4 + one-line summary), with a unit rail (`nav.unit-rail`, `button[data-unit]`; a sticky column on desktop, a sideways-scrolling row of chips ≤ 900 px; hidden while searching); or flat groups by curriculum framework ("Browse by", h3). Groups come from `nav.ts` (`unitGroups`, `chapterGroups`, `curriculumGroups`). Ready entries are responsive cards (`a.entry-card[data-entry]`, titles wrap and hyphenate); locked ones are quiet chips (`li.entry-locked[data-entry]`). The open entry has `aria-current="page"`, its group `.contents-group.here`, its unit `.contents-unit.here` (and `aria-current="location"` in the rail), and each unit, group and card shows "3 of 9 parts found": labelled parts found (`labelledFound`: discoveries with a part card, which only labelled parts get) out of the index's `entries[].counts.parts`. The head (title, search, browse by) is sticky. Search is accent-folded and matches numbers. Opening scrolls to the current entry, or to a chapter (`ContentsHandle.open(id)`).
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
| `nav.spec.ts` | previous/next through the reading order; breadcrumb; Contents titles never overlap (de, xx; 1440 and 390 px); nothing wider than a 390 px phone |
| `fidelity.spec.ts` | GPU impostor silhouette vs CPU (IoU ≥ 0.98); role colours; outlines |
| `views.spec.ts` | a screenshot per tour stop (to `test-results/shots`); phone layout; emulated VR |
| `i18n.spec.ts` | AST scan for hard-coded text; catalog completeness; pseudo-locale sweep; label fit; each language; language control; bilingual on/off; browse by unit; provenance |
| `journal.spec.ts` | slips; migration and corrupt backup; an older tab keeps unknown slices and fields; `last`; merging `done`/`last`; review cards (frozen clock); first answer + teacher page; export/import |
| `privacy.spec.ts` | prod project, `vite preview` with `_headers` |
| `schema.spec.ts` | the JSON Schema export is fresh |

**Selectors:** prefer stable hooks (`data-part`, `data-action`, class names) over English text, because pages may be translated.

## Known UI issues

The owner's 2026-10-28 report (crowded header, wrapping "Nr. 023", a bare second-language select, no app identity, chapter or previous/next; overlapping Contents cards; a stack of pills on the specimen) was addressed by the top bar, the language control, the Contents rework and the one-row dock above. Contents now says "3 of 9 parts found" (index `counts`), and the ledger counts the same way: labelled parts across every variant. Ions are listed but not counted. Still open:
- Contents counts a labelled part as found only if it has a review card, so discoveries migrated from v1 storage (no cards) don't count there.
- Previous/next are icon buttons (named by their tooltip and `aria-label`); there is no keyboard shortcut for them.

Keep while changing the chrome: the notebook look, every string through `t()`, the phone bottom sheet, label-fit tests and the privacy rules.
