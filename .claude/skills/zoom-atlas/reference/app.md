# The app (`app/src/`)

## Boot and data

`App.tsx` boot:
1. Negotiate the language: `?lang=`, then `navigator.languages`, then English (`i18n/negotiate.ts`). The compiled languages come from `content/i18n/locales.yaml` at build time as `__LOCALES__`.
2. `initI18n(lang)`, then set `<html lang dir>`.
3. Load `codex/<lang>/index.json`.
4. Pick the entry: `?entry`, then the hash `e=`. With neither (or one not openable), the page is the **home page** (`codex/Home.tsx`); only `?ui=0` still falls back to the first available entry, and `?review=1` opens the first entry in reading order with cards due (`Journal.tsx entriesDue`).
5. Load `codex/<lang>/<entry>.json` and create the zustand store (`state/codex.ts`).
6. `?teacher=1` renders `codex/TeacherSlips.tsx` instead.

**Fetching:** `content/load.ts` `asset()` appends `?v=<build id>` to every fetch (cache busting), so `public/_headers` lets browsers keep `/codex/*` and `/packs/*` for a year (immutable); `.spk` files are sent as `application/x-protobuf`, a type Cloudflare compresses. Packs load via `useMolecule.ts` (`l0.spk` atoms, `l1.spk` residue beads, `meta.json`): meta and the lightest level first (the model is drawn as beads, `Molecule.partial`), then the atoms, which dissolve in over them; `body[data-ready]` waits for the atoms. Both stages stream, with a percentage in the inking caption.

**Loading and failing (never a blank page):**
- `index.html` draws the opening before any script (paper, top bar, the mark; inline `.boot` styles; a `<noscript>` line in five languages); `codex/Boot.tsx` draws the same until the codex is read, and "Try again" if it can't be.
- While a pack loads, the stage shows the entry's index `thumbnail` pulsing (`codex/InkPlate.tsx`), the dock (inert) and the turnaround strip at their heights; the canvas dissolves in over it once measured (`.specimen[data-drawn]`; the scale waits too). A failed pack says so with Try again (`useMolecule().retry`).
- No WebGL 2 (`render/webgl.ts canDrawWebGL`), a canvas that throws (`SpecimenBoundary`) or a graphics context lost for 3 s: `InkSpecimen` shows the current view's ink study with a note; the ledger, lesson, turnaround strip and page turns keep working, and no `.spk` is fetched. Tested in `e2e/resilience.spec.ts`.
- A pack whose `meta.seq` names a gene also loads `seq.json` (`Molecule.seq`, strict `SequenceSchema`), alongside the lightest level and independently of WebGL; if it fails, the page simply has no gene reader.

The packs also carry `trace.bin` (backbone guides + secondary structure), `chan.bin` (element + residue class per atom), units per chain and flag bit 3 (buried within its piece); the app does not read them yet. Formats: [pack-format.md](pack-format.md).

**URL state:**
- The hash (`state/urlHash.ts`) carries the view: `e v view lod stop sel cam`, plus `cut=nx,ny,nz,w` (only while a cut is on) and `look=illustration` (only when not shaded). A `?view=` query drops the hash's `cam` and `cut`.
- Query flags are in `state/params.ts`. `entryHref(id)` keeps the flags, including `lang`; `homeHref()` keeps them but drops the entry and its view.
- **Turning to another entry** happens in place (`App.tsx useEntryTurns`, `codex/pageTurn.ts`): a click on any link that `entryHref()` would make (previous/next, Contents, related entries, the home page's specimens and its way in), and the browser's back/forward (`popstate`), load the entry JSON, its second-language page and its default pack (`fetchPage`, cached; `preloadMolecule`) while the old page stays up (the pages on either side are prefetched once the page is drawn and idle, and any entry link on hover or focus), then `pushState` and swap in a fresh store (`CodexPage` is keyed by entry, so the specimen remounts). The swap runs inside a same-document view transition that waits for `body[data-ready]` (≤ 150 ms, so a click never feels slow) and turns the spread like a book leaf (codex.css, "turning the page": `html[data-turn=next|prev]` names `.topbar`, `.page-left`, `.page-right`; every leaf is opaque, home's pieces carry their own paper while turning; phones turn the whole screen as one sheet at its left edge, top bar included; reduced motion fades the old page out, then the new one in; the wait counts from the swap's start, because Chrome drops a turn whose update and new capture take over 4 s). After a turn focus goes to the new page's `h1` (kept on the pager when paging from it). The drawing style carries over; back restores the view from that history entry's hash. A link that changes other query flags (the language) still reloads. **Home** works the same way: a link `homeHref()` would make (the top bar's wordmark) or back to an address without an entry turns back (`prev`) to the home page; there the leaf names are `.home-top`, `.home-copy`, `.home-field`. Entry links prefetch on focus at once but on hover only after the pointer rests 150 ms, so sweeping across the home cabinet fetches nothing.

## Home page (`codex/Home.tsx`, `codex/homeLayout.ts`)

At the bare address. Left (`.home-copy`): eyebrow, headline, lede, the way in (`.home-start`: "Carry on with …" for `progress.last` if it is available, otherwise the first ready entry with a hook in reading order, `nav.ts readingOrder()`; a first visit leads with that entry's `invite`, "Start with the tiny motor that powers you", its title and `minutes` on a smaller line), then the three steps. Top: wordmark (`app.name` "Zoomarium", `home.tagline`), the Contents (`ContentsView`, the same dialog as an entry's, with no entry open) and `LanguageControl` (the language menu without a store; the second language is committed to progress directly). Right (`.home-field`): **the cabinet**:
- Every ready entry with a `thumbnail` (its side-view ink SVG) as a link (`.cab-spec[data-entry]`, in reading order for the keyboard). The SVGs are fetched once as text: the viewBox gives the drawing's size in ångström, so all are drawn at **one true scale** (`Layout.scale`, px per Å; the scale bar is 100 Å = 10 nm). Nothing about any molecule is hard-coded.
- Two arrangements (`.home-arrange`, a `.seg` radiogroup, not remembered): **Cloud** (`cloudLayout`: biggest first, each at the free spot nearest the middle on a stretched sunflower spiral; the largest scale that fits wins) and **Shelves** (`shelfLayout`: one shelf per course unit, `.cab-shelf` + `.cab-unit` name, a long unit carried evenly onto more shelves). Specimens move between them with CSS transitions on left/top/width/height.
- Motion: arrive biggest first (`--arrive`), bob twice (`--bob`) and stop, drift against the mouse (`--mx --my` × `--depth`, smaller drift more). Pointing at or focusing one turns it round (its pack's `meta.orbit` drawings, loaded on first use, 130 ms a frame), names it (`.cab-tag`: title, № · chapter; near the sides it aligns to that side) and fades the rest; a name being put away keeps its specimen on top while it fades. The spotlight: in Cloud, three times 3.4 s apart, a random specimen in view lights up (`.lit`), turns once and shows its name; it waits while the pointer is on `.home-copy` and ends for good at the first press, key, pointing or focus (WCAG 2.2.2). Reduced motion: none of it.
- While the drawings load, `.cab-wait` (the mark and `home.loading`) stands where the cabinet will be; if none arrive, `app.error` and Try again.
- Keyboard: the cabinet is one Tab stop (roving tabindex, the last one focused); the arrow keys go to the nearest specimen that way on screen, Home/End to the first and last in reading order. A visually hidden `h2` names it, `home.cabinetKeys` describes the keys.
- Touch: a tap names a specimen and adds "Tap again to open" (`home.tapAgain`); each specimen takes a press up to 44 px (`--hit`, never over a neighbour's drawing).
- Phones (≤ 900 px): one column, the page scrolls (`.home` is the scroll container), the cloud is 1.15 × the width tall and the shelves take the height they need.
- `body[data-ready="1"]` is set once the cabinet is laid out (tests and the page turn wait for it).

## Store (`state/codex.ts`) and progress (`state/progress.ts`)

**Store:** view state (variant, view, lod, cam, `cut`), `look`, stop, `phase` (`begin | tour | recap`), `observing`, `resume`, hovered/selected part, focus/pulse nonces, `progress`, `reviewing`, `alt` (the second-language entry), keyOpen, orbiting, and the gene reader's `seqOpen`, `codon`, `codonHover`, `codonFocus`.
- **The gene reader:** `seqOpen` starts true on a gene's own page (`entry.gene.reader`). `hoverCodon(c)` and `selectCodon(c, face?)` light a codon (1-based); `face` bumps `codonFocus`, and the camera turns so the residue faces the reader. A stop or an observe with `codon:` selects it and opens the reader (`baselineCodon`); Reset returns to it, and Escape or a click on the paper lets go. Nothing about the reader is stored in progress or the hash.
- **The lesson:** `lessonSteps(entry)` is Begin (only with a `hook`) → each stop → Recap; `stepIndex(s)` is where the learner is. `goToStep(k)`, `nextStep()`, `prevStep()` walk it. Opening with no `?stop=` and no hash stop starts at Begin; the hash carries `at=begin|recap` while there. Reaching the recap sets `done[entry]` (first day kept) and `last` (the last stop).
- `observe()` flies to the current stop's `predict.observe` (variant, view, lod) and selects its part; `observing` makes `baseline()` (Reset) return there instead of the stop's own view. Going to a stop clears it.
- `cut: [nx, ny, nz, w] | null` (`render/cut.ts`): spheres with `dot(xyz, n) > w` are removed, n pointing at the camera. Reset and tour stops clear it; `setView` keeps it (re-aimed, below).
- `look: "shaded" | "illustration"`: a preference, so Reset and tour stops leave it alone.
- `select(part)` records a discovery and, for a labelled part, starts a journal card.
- `goToStop(i)` and opening an entry mark the stop visited and record it as `last`.
- `answer(stop, key, choice, correct, conf)` records the first answer to a stop's question (with `conf` and `tries: 1`), keyed by `predict.key`, a hash of the English (question + options + answer; pinned in `pipeline/tests/test_content.py`).
- `explain(stop, key, grade)` records a self-grade (0 missed, 1 partly, 2 got it), keyed by `explain.key` (a hash of the English prompt). What the learner typed is never stored.
- `grade()` moves a card between Leitner boxes. Intervals: 0, 1, 3, 7, 21 days.

**Progress:** `codex:v2` in localStorage, `{ v: 2, ...slices }`:

| Slice | Shape | Written by |
|---|---|---|
| `discovered` | `{ [entry]: partId[] }` | `select` (any part, labelled or not) |
| `visited` | `{ [entry]: stopId[] }` | opening an entry, `goToStop` |
| `answers` | `{ [entry]: { [stopId]: { key, choice, correct, day, conf?, picks?, tries? } } }` | `answer` |
| `explained` | `{ [entry]: { [stopId]: { key, grade, day } } }` (grade 0–2) | `explain` |
| `cards` | `{ "part:<entry>:<part>" \| "predict:<entry>:<stop>": { box, due } }` | `select` (labelled parts), `answer`, `grade` |
| `done` | `{ [entry]: day }`: the day the entry's recap was first reached | reaching the recap (`goToStep`) |
| `last` | `{ entry, stop, day }`: where the learner was last (stop id) | opening an entry, `goToStop`, the recap (last stop) |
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
- Skip links before it (`.skip-link`, seen only on focus): "Skip to the lesson" (`#lesson`, hidden while reviewing) and "Skip to the specimen" (`#specimen`, the `.page-right` region; the next Tab reaches the dock). They focus without touching the hash.
- **`TopBar.tsx`** (`.topbar`, a running head across both pages):
  - the wordmark (`app.name`), a link home (`homeHref()`);
  - the breadcrumb, chapter › № entry (`.crumbs`; the chapter is a button that opens Contents at that chapter);
  - previous / next (`.pager-link[data-action=prev|next]`): links via `entryHref()` through the reading order from `nav.ts` (units in course order, their chapters, each in zoom order), skipping locked entries and carrying on across chapters; a dim stub (`aria-disabled`) at either end;
  - the Contents button;
  - **`LanguageMenu.tsx`:** one button (`.lang-button`, globe + current language, "+ second" when bilingual) opening `.lang-panel`: language links (`a[data-lang]`, reload keeping the hash) and "Also show part names in" radio chips (`.lang-chips input[value]`, `""` = off) for bilingual mode. Escape and a click elsewhere close it.
  - ≤ 900 px the breadcrumb stacks (chapter over entry, both ellipsized); ≤ 640 px the wordmark and the Contents label become screen-reader only and the language shows as a code (DE +ES); ≤ 480 px the entry's № is screen-reader only and the globe goes, so the entry's name stays whole. On coarse pointers the wordmark, chapter and pager reach 44 px through `::after` hit areas.
- `.page-left`: the `Ledger`.
- `.page-right`: the `Specimen` canvas, with `ControlsDock` and `OrbitStrip`. The dock is one row:
  - `.dock-view` on the left: segmented controls (`.seg`, radiogroups) for the variant (named "Form" when every variant has the same `organism`, otherwise "Organism"), the detail (Atoms / Residues) and the style (`.seg-icons`, `button[data-look=shaded|illustration]`, icon-only with translated `aria-label`s);
  - `.dock-tools` on the right: Reset view, then icon buttons Cut, Gene (only where the pack has a gene), Key, Copy link (`data-action=cut|seq|key|copy`, translated `aria-label`s; a VR button, `data-action=vr`, appears only with `?xremu=1`: VR has never been tried on a headset, so visitors are not offered it (hidden 2026-11-15); Cut and Gene are `aria-pressed`; the colour key drops below).
  - Short of room the view controls fold step by step (`FITS` in `SpecimenChrome.tsx`, measured by `crowded()`): words → a menu for the variants (`ChoiceMenu`, `data-action=variants`) → on phones one pill, `button.view-button[data-action=view]`, naming the variant in full (two lines at most) and opening `ViewSheet`: a modal `dialog.view-sheet` from the bottom with the variant, detail and style as 48 px radio rows (`data-variant`, `data-lod`, `data-look`); Escape, the close button or a tap on the backdrop put it away. Nothing in the dock scrolls or fades.
  - Clicks pass through the empty middle to the model. The first-visit Cut hint is shorter on phones (`dock.cutCoachShort`) and sits in the dock's row.
- **The cut:** the Cut tool sets a plane perpendicular to the current view, halfway in. While it is on, `CutBar` (`.cut-bar`, a `<label>` around an `<input type=range>` 0–95, "Cut depth", `aria-valuetext` "45% cut away") sits at the foot of the canvas: bottom-right on desktops (opposite the scale ruler), centred on phones; it lies below the label columns' margin, so it never covers a label. `Specimen`'s `overlay` prop draws it inside the stage.
- **The gene reader** (`codex/SequenceTrack.tsx`, `section.seq`, between the stage and the turnaround; on phones it takes the turnaround's place): the head (gene symbol, "148 codons in 3 exons", a link to the gene's page, the record's accession linking to ENA, close) with the readout line under it (`.seq-readout`, `role=status`: letters → message → amino acid, codon and residue numbers, a note for a changed, removed or unseen codon), then the band: row names, exon bars (`.seq-exon`, coloured like the part holding each exon's middle residue, a notch at each seam) and one `li.codon > button[data-codon]` per codon (46 px wide: DNA, mRNA, amino-acid symbol, a number every tenth).
  - `data-state=removed|unseen|stop` and `data-changed` mark codons; lit and picked ones are marked on their own elements (`data-lit`, `aria-pressed`, roving `tabindex`), so pointing along a long gene redraws nothing else. Arrow keys, Home and End move along it.
  - The lit residue is drawn by `SpherePackMesh`'s `marks` (sphere ranges from `content/sequence.ts marksAt`: residue beads, or the residue's atoms): the per-instance `aMark` attribute and `uMark` uniform light it (sanguine outline), dim everything else and pull it in front of the model (`MARK_DEPTH`), so a buried residue shows through. With no marks the shader draws exactly as before.
  - With the reader open, pointing at the model lights the residue's codon (`Scene` `onCodonHover`) and a click picks it instead of the part (`onCodonPick`). `__atlas.projectCodon(n)` gives the canvas px of a codon's residue beads; `__atlas.pickHit` also returns the `codon`.
  - Letters, symbols and accessions carry `translate="no"`; amino-acid names and every other word come from the catalog (`seq.*`, `dock.gene`).
- **The base reader** (`codex/BaseTrack.tsx`, `section.seq.bases`, the same band and styles): for a pack with `bases.json` (the DNA page). One column per base pair: the first strand's letter, two or three strokes for the hydrogen bonds (A·T two, G·C three; `content/bases.ts hydrogenBonds`), the partner's letter; rows are named by the strands' own part names. While it is open the model's bases take their letters' colours: `Specimen` adds the palette's `base_a|c|g|t|u` colours as extra columns of the colour table and `SpherePackMesh`'s `tints` (`aTint`, `uTint`) paints each base's atoms from them, with baked shadow eased; residue beads are not tinted. A lit pair marks both bases. The dock tool is the same `data-action=seq`, named "Bases" here.
- **When the reader is open** (`state/codex.ts readerOpen`): what the learner or a step last chose (`seqOpen` true or false), else the page's default: open on a gene's own page, and wherever the pack has bases, except while a question whose `observe` lights a place in the reader is still unanswered (the DNA page asks where the bases are before showing them). Going to a step resets the choice to that default.
- **Framing reserve:** `Specimen` measures the dock (top) and the scale ruler or the cut slider's row (bottom) and passes `frame` to `Scene`. Presets fit the model into the free band (`presetPose(…, heightShare)`, the ortho zoom likewise) and a camera view offset centres it there, so tall models (DNA side) clear the controls. `?ui=0` has no reserve.
- **Styles:** `Specimen.impostorStyle()`. Shaded: AO, facing shade, chain-interface darkening, depth fog, ink halo. Illustration: flat colour plus the ink halo. `?flat=1` (fidelity tests) wins over both: flat colour, no halo. Slab views and cuts are always drawn without AO and shade.
- On phones (≤ 900 px) the specimen sits on top and the ledger is a bottom sheet (38dvh, open `min(86dvh, …)`). Its handle (`.sheet-handle`, 44 px tall) toggles on a tap and follows a finger (`useSheetDrag` in `CodexPage.tsx`: pointer capture, `data-dragging` while held, settles by fling or the midpoint; pointercancel, lost capture or window blur let go and restore it; a second finger is ignored).
- A phone on its side (≤ 900 px wide, ≤ 500 px tall, landscape) shows the spread: notes left, specimen right, no sheet.
- The viewport is `viewport-fit=cover`; `.codex`, `.home` and the boot screen pad by `env(safe-area-inset-*)` (`--safe-t/r/b/l`). Search and explain fields are 16 px on coarse pointers (no iOS focus zoom). Study drawings that fail to load are hidden (`img[data-missing]`), their captions stay.
- Icons are inline SVG in `icons.tsx` (decorative; the control carries the name).

`Ledger.tsx` contains, top to bottom (the lesson comes right under the title, above the fold at 1440×900; on phones it is the first thing in the bottom sheet: the number and h1 are screen-reader only there, the running head names the entry, and the header follows the lesson):
- **EntryHeader:** number (never wraps), review badge, h1, subtitle, type pills.
- **ReviewDue** (`Journal.tsx`, `.review-due[data-action=review]`): "3 cards to review" while cards of this entry are due (the ones its review will really ask); a button opening the review here. Cards of other entries are counted on the home page and offered when a session ends. A part with `review: false` in entry.yaml never gets a "which part is lit up?" card (the DNA page's two strands), and cards made for it earlier are dropped when the page opens.
- **Lesson** (`Lesson.tsx`, `section.lesson[data-phase]`):
  - **StepBar** (`nav.step-bar`, `button[data-step=k]`, `aria-current="step"`; Begin and Recap are diamonds, stops dots) and "2 of 5". Always shown, even for a one-stop entry.
  - **Begin** (`.begin`): "The question", the hook (h2), its line, "about 6 min · 3 steps · 2 checks", the Begin button (`data-action=begin`, the one primary action) and, when the learner was further on before, "Continue at step N" (`data-action=resume`).
  - **A stop** (`.narrative`): title, text through `LiveText`, its checks (`Checks.tsx`), then Back / Next (`.step-nav`, `data-action=back|next`; Next is the filled primary action once the stop's question is answered, "Finish" before the recap). The `n` / `p` keys do the same, except in inputs, dialogs, with modifiers or while reviewing. A new step focuses its heading.
  - **Recap** (`.recap`): an ink stamp (`.stamp`, pressed in; static under reduced motion or `?motion=0`), "What you now know" and the recap lines (an entry without recap lines heads it "End of the lesson" instead), "Your surprise" (a wrong answer given fairly sure or certain), "Come back on <weekday> to keep it" (the entry's next due card, else tomorrow), the next entry in reading order with its hook (`a.recap-next[data-entry]`), and "Go through it again".
  - `LiveText.tsx` turns `{part}` / `{part|words}` into live-word buttons (lit with the part, click frames it); hook lines, feedback, reveals, model answers, points and recap lines all go through it.
- **Checks** (`Checks.tsx`, `aside.check`):
  - **PredictCheck** (`.check.predict`): options (`button[data-option]`, `aria-pressed`); a pick shows "How sure are you?" (`.confidence button[data-conf=0|1|2]`), which locks the answer. Then, in a `role=status` region, the verdict as icon + words (`.verdict.right|.wrong`, never colour alone; "you were sure" for a confident miss), "You said: …", that option's `feedback`, the reveal, and the model flies to `observe`. "Show it on the model" (`data-action=observe`) flies there again. A question answered before opens locked.
  - **ExplainCheck** (`.check.explain`): the prompt, a textarea that lives only in component state, "Show the model answer", the model answer and key points, and "How did yours compare?" (`.grade button[data-grade]`).
- **StatsLedger.**
- **PartsList:** found count, reset, alt names.
- **EntryAbout** (`.about`): the cited `why` block (lead, "Why it matters" points), wonder, habitat.
- **FieldJournal** (`Journal.tsx`): due cards, review, completion slip, save/load progress.
- **Sources:** PDB line, a "How do we know?" `Provenance` drawer, the gene's page ("Its gene") or what a gene builds ("What it builds", from `entry.gene`), related entries.

While reviewing, the ledger shows only the header and `ReviewSession` (once the specimen is loaded, since part cards ask about parts present in it), and labels are hidden. The review goes entry by entry: a session asks this entry's due cards, then offers the next entry with cards due (`a.review-onward[data-entry]`, a `reviewHref` link that loads afresh); when none is left, the recap's stamp and when the next card comes back. `state/progress.ts` counts due cards from progress alone (`dueByEntry`, `dueCount`, `nextDueDay`), for the home page too; the session, which has the entry's page, skips a card whose part or question has gone. `entryHref` drops `review`; `reviewHref(id?)` adds it.

Other components:
- **`Contents.tsx`:** a `<dialog>` listing the codex's units (`section.contents-unit[data-unit]`, h3 "Unit N · title", "n of m ready") and their chapters (`section.contents-group[data-group]`, h4 + one-line summary), with a unit rail (`nav.unit-rail`, `button[data-unit]`; a sticky column on desktop, a sideways-scrolling row of chips ≤ 900 px; hidden while searching); or flat groups by curriculum framework ("Browse by", h3). Groups come from `nav.ts` (`unitGroups`, `chapterGroups`, `curriculumGroups`). Ready entries are responsive cards (`a.entry-card[data-entry]`, titles wrap and hyphenate); locked ones are quiet chips (`li.entry-locked[data-entry]`). The open entry has `aria-current="page"`, its group `.contents-group.here`, its unit `.contents-unit.here` (and `aria-current="location"` in the rail), and each unit, group and card shows "3 of 9 parts found": labelled parts found (`labelledFound`: discoveries with a part card, which only labelled parts get) out of the index's `entries[].counts.parts`. The head (title, search, browse by) is sticky. Search is accent-folded and matches numbers. Opening scrolls to the current entry, or to a chapter (`ContentsHandle.open(id)`).
- **`LeaderLabels.tsx` + `labels.ts`:** an SVG overlay. `fitLabel` tries the full name, then `short`, then two lines, then 85%, then an ellipsis. The layout stacks labels by measured height and untangles crossing leaders. Column width is fixed (176 px, or 112 px under 560 px), because camera framing reserves it (`Scene.tsx`).
- **`Scene.tsx`:** three.js/R3F, sphere impostors, picking, camera rig, XR. Labels are off in XR, and there is no in-scene text yet.
  - **Clip:** `cut ?? spec.clip` is the one plane used for drawing (`SpherePackMesh`), picking (`pickSphere`) and label anchors (`placeAnchors`), so labels and clicks work on the cut face. Labels hide when it changes and re-ink once still.
  - **`CutAim`:** whenever the camera turns (orbit, flight to a study, keyboard), the cut is re-aimed along the new view at the same depth (`render/cut.ts reaim`). The first placement is not a turn, so a cut from a link stays exactly as shared.
  - **Cross-dissolve (`useCrossFade`):** a new layer (`molecule.path|lod`) dissolves in over 250 ms while the outgoing mesh stays mounted; both draw complementary halves of a 4×4 Bayer screen-door (`render/impostor/dither.glsl`, `uFade`, `uFadeOut`, `discard` on `gl_FragCoord`), so it needs no blending or MSAA. The outgoing layer is never picked; Probe and labels use only the incoming molecule. Each molecule has its own colour table (`Specimen`), so a fading variant keeps its colours. Instant under reduced motion. `ReadySignal` waits for flights and dissolves.
  - `__atlas.pick(x, y)` returns the part under canvas px; `__atlas.pickHit(x, y)` also returns the residue bead hit (Å).

## i18n (`i18n/`)

- `t(key, vars)`. Messages support `{name}` and `{n, plural, one {# x} other {# xs}}`. Keys are typed from `catalogs/en.json`; other catalogs load lazily.
- `format.ts`: `formatNumber`, `quantity(v, "nm")` (no-break space; narrow in French), `formatRange`, `formatPercent`, `paddedNumber`, `fold`.
- **New strings:**
  - Add them to `en.json` AND `es`, `pt-BR`, `fr`, `de`, translated and reviewed; the test checks every catalog has every key.
  - Never put molecule words in catalogs.
  - Quote provenance with `translate="no" lang="en"`.

## Site pages (`app/site/`)

- `site/site.mjs` (the Vite plugin `sitePlugin`) writes `/privacy`, `/licenses`, `/impressum` (English) and `/<lang>/…` for every live language, `sitemap.xml`, `robots.txt` and `licenses.txt` into `dist/`; `npm run dev` serves them from memory. It also writes a 404 page per language (`/404.html`, `/<lang>/404.html`: noindex, the way into the atlas and every ready entry by unit); Cloudflare serves the nearest one with status 404 (`wrangler.jsonc` `not_found_handling: "404-page"`), and so does `vite preview`. Plain HTML with an inline stylesheet and no script (CSP `script-src 'self'`); fonts are the app's own built files.
- `site/words.mjs` holds their text in every language (`OPERATOR`, `IMPRESSUM`; Claude translates, as for the app). Inline markup: `[label](url)`, `[label](@page)`, `` `code` ``, `{structures}`/`{packages}` counted at build.
- The app links to them through `codex/LegalLinks.tsx` (home footer, end of the Contents), with the catalog keys `legal.nav`, `legal.privacy`, `legal.licenses`, `legal.impressum`.
- **The app's own pages.** After the build, `sitePlugin`'s `writeBundle` calls `appPages(dist/index.html)` and writes one file per page and language: `index.html` and `<lang>/index.html` (home, with the contents: a link to every ready entry) and `<entry>.html`, `<lang>/<entry>.html`. Each is the built `index.html` with three marked places filled: `<!--page-head-->…<!--/page-head-->` (title, description, canonical, hreflang alternates, Open Graph, JSON-LD `LearningResource` with the curriculum alignment and the sources), `<!--boot-note-->…` (the no-script line, `textOnly` in `site/words.mjs`) and `<!--page-body-->` (an `<article class="pre">` inside `#root`, under the full-height opening screen: the why block, hook, stops, parts, recap, related entries, numbered sources, all from `public/codex/<lang>/<entry>.json` and the catalogs, with no new words). React replaces it on mount; without script a `<noscript>` style folds the opening screen away. Keep the three marks in `index.html`: the build stops without them. `npm run dev` does not write these pages (the dev server answers any path with `index.html`), so look at them with `npm run build && npm run preview`.
- **Addresses.** `state/params.ts`: `readPath` reads `/<entry>` and `/<lang>/<entry>`; `readParams` lets `?entry=`/`?lang=` win; `pageHref(entry, flags, lang)` builds every link (`entryHref`, `homeHref`, `reviewHref`, `languageHref`), keeping the session's flags in the query. `App.tsx` `settleAddress` moves the address bar to the page's own address at boot (an old `?entry=` link, a hash that names the entry, a page shown in the browser's language), except for drafts. `state/head.ts` keeps the canonical link current as pages turn. In tests, read an address with `entryOf(url)` / `langOf(url)` from `e2e/helpers.ts`, never `searchParams.get("entry")`.
- Icons and the share cards: `npm run icons` (`scripts/build-icons.mjs`), committed PNGs in `public/`: the icons, `og.png` (home) and `og/<entry>.png` for every ready entry (wordmark, number and its drawing; no words, so one serves every language). Run it after adding an entry; until then that entry's page shares `og.png`. It redraws `og.png` too.

## Styles

Everything is in `codex/codex.css`. Tokens: `--paper --paper-deep --ink --ink-2 --sepia --rule --sanguine --ok --serif --sans --hand`, and one type scale `--fs-11 --fs-13 --fs-15 --fs-17 --fs-20 --fs-26 --fs-34 --fs-44` (the ledger and review use it; other components can adopt it). The ledger's running text (why, stop text, questions' feedback and reveals, recap lines) is EB Garamond at `--fs-text` (17.5 px / 1.5); questions are serif at 20; Inter is for controls and labels; Caveat only for labels and short handwritten touches (wonder, "come back on…"). `--sepia` is #775a3d (4.85:1 on `--paper-deep`, AA at 11 px). Tiny controls get 44 px hit areas from a `::after` (step dots, source notes). Fonts are self-hosted (@fontsource): EB Garamond, Inter, Caveat. Caveat has no Greek, so it falls back to EB Garamond.

## Tests (`app/e2e/`)

`npm run test:e2e` runs everything (about 10 minutes locally, 50 on CI; `main` runs it before deploying). `npm run test:e2e:quick` runs schema, home, privacy and the i18n catalog checks: what pull requests run before their preview. Playwright retries once on CI only.

| Spec | Checks |
|---|---|
| `codex.spec.ts` | the molecule-code guard; labels; linking; selection; hash; the cut (picked on its face, re-aimed by a turn, `cut=` round trip); drawing style; keyboard; Contents; second entry |
| `home.spec.ts` | the bare address is home: every ready specimen in reading order, each a link, inside the cabinet; names on hover; Shelves names units; specimen → entry in place, wordmark/back → home, forward; "carry on" from `last`; phone overflow in both arrangements |
| `nav.spec.ts` | previous/next through the reading order; breadcrumb; Contents titles never overlap (de, xx; 1440 and 390 px); nothing wider than a 390 px phone |
| `fidelity.spec.ts` | GPU impostor silhouette vs CPU (IoU ≥ 0.98), whole and with an arbitrary cut; role colours; outlines |
| `views.spec.ts` | a screenshot per tour stop (to `test-results/shots`), each entry in Illustration (`*-illustration`), cuts (`*-cut`); phone layout with and without the cut (`phone`, `phone-cut`); emulated VR |
| `i18n.spec.ts` | AST scan for hard-coded text; catalog completeness; pseudo-locale sweep (entries and the home page); label fit (also with the cut slider open, which covers no label, dock or ruler); each language; language control; bilingual on/off; browse by unit; provenance |
| `lesson.spec.ts` | Begin → steps (n/p) → predict with confidence → feedback → observe (and Reset back to it) → explain (never stored) → recap (`done`, surprise, next hook, weekday); resume; an entry without a hook (and its recap heading); the lesson first (above the fold, first in the phone sheet); 44 px targets for dots and notes; reduced motion; the lesson in `xx`; labels and overflow at 1440/390 in en and de (screenshots `lesson-*`) |
| `journal.spec.ts` | slips; migration and corrupt backup; an older tab keeps unknown slices and fields; `last`; merging `done`/`last`; review cards (frozen clock); the review across entries (`?review=1`, the count, the hand-off, the stamp); first answer + teacher page; export/import |
| `privacy.spec.ts` | prod project, `vite preview` with `_headers`; the home page and an entry; the static pages in every language and the home page's links to them; sitemap, robots and the canonical link; the entry pages (their HTML, with script off, and the app opening on them); the 404 page; the opening in `index.html` |
| `mobile.spec.ts` | phones (emulated touch, CDP touch events): no sideways scroll and a dock that doesn't scroll at 360/390 px (en, fr, de), the variant named whole; the view sheet (choices, 44 px rows, Escape returns focus, backdrop tap); the notes sheet dragged by its handle, with touchcancel, blur and a second finger; a cancelled or off-canvas model drag doesn't stop the next; landscape spread; the Cut hint clear of labels (en, de); failed study drawings leave no broken image |
| `resilience.spec.ts` | the loading plate (nothing moves when the model arrives); beads before atoms with a percentage; a failed pack or codex with Try again; no WebGL; a lost graphics context |
| `schema.spec.ts` | the JSON Schema export is fresh |
| `sequence.spec.ts` | the gene reader: opens from the dock and spells the gene; a codon lights its residue and turns the model; the model lights its codon and a click picks it; scrolling to a far codon; keyboard; phone fit and 44 px codons (en, de); the gene's own page (opens on the reader, a stop's codon, the allele swaps the letters, links both ways, no WebGL); an entry without a gene has no tool |

**Selectors:** prefer stable hooks (`data-part`, `data-action`, class names) over English text, because pages may be translated.

## Known UI issues

The owner's 2026-10-28 report (crowded header, wrapping "Nr. 023", a bare second-language select, no app identity, chapter or previous/next; overlapping Contents cards; a stack of pills on the specimen) was addressed by the top bar, the language control, the Contents rework and the one-row dock above. Contents now says "3 of 9 parts found" (index `counts`), and the ledger counts the same way: labelled parts across every variant. Ions are listed but not counted. Still open:
- Contents counts a labelled part as found only if it has a review card, so discoveries migrated from v1 storage (no cards) don't count there.
- Previous/next are icon buttons (named by their tooltip and `aria-label`); there is no keyboard shortcut for them.
- The drawing style lives only in the hash and the store: a page turn carries it, but a reload or a new tab opened from a link starts shaded; remembering it needs a `settings` field in `state/progress.ts`.
- A cut removes whole spheres (centre beyond the plane), so its face is the bumpy layer of atoms just behind the plane, not a sliced surface.

Keep while changing the chrome: the notebook look, every string through `t()`, the phone bottom sheet, label-fit tests and the privacy rules.
