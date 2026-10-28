# Translating the Atlas

English is the source. Every other language overlays it and stays in sync through a lock file, so a translation can never silently fall behind the English.

| Language | Status | Files |
|---|---|---|
| Español (`es`) | live, reviewed | `content/i18n/es/`, `content/entries/*/i18n/es.yaml`, `app/src/i18n/catalogs/es.json` |
| Português (Brasil) (`pt-BR`) | live, reviewed | same pattern |
| Français (`fr`) | live, reviewed | same pattern |
| Deutsch (`de`) | live, reviewed | same pattern |

**Who reviews:** Claude drafts and reviews every translation; there are no human reviewers.

**Review pass:**
- Read each unit against the English and the glossary, and check the grammar of every live word in context (articles, German case).
- Check the science terms against published sources in that language: Wikipedia, textbooks, reviews.
- Mark the units with `i18n review --by claude`.

**Still guaranteed by the tooling:**
- Text that changes after review becomes a draft again.
- Text whose English changes falls back to English until it is translated again.

`python -m atlas_pipeline.i18n status` (run from `pipeline/`) prints the current state of each language.

## What gets translated where

| Text | File |
|---|---|
| Buttons, menus and messages | `app/src/i18n/catalogs/<lang>.json`, same keys as `en.json` |
| An entry's page: title, tour, part names and notes, stats | `content/entries/<id>/i18n/<lang>.yaml`, same shape as `entry.yaml` |
| Entry, chapter and unit titles, chapter summaries | `content/i18n/<lang>/codex.yaml` (`entries:`, `chapters:`, `units:`, `summaries:`) |
| Colour-key labels | `content/i18n/<lang>/palette.yaml` |
| Cited facts (tooltips, scale landmarks) | `content/i18n/<lang>/facts.yaml` |
| Type pills | `content/i18n/<lang>/types.yaml` |
| The agreed word for each science term | `content/i18n/<lang>/glossary.yaml` |

## Rules a translation must follow

The build checks these and refuses a translation that breaks them.

- **Same ids.** Translate values, never keys. An unknown part or stop id is an error.
- **Live words.** `{c-ring}` in a tour text becomes a link to that part, showing the part's translated name. Keep every `{id}` the English has, in any order your grammar needs. When the name must change form (German case, Romance articles), write `{id|the inflected words}`. For example `{central-stalk|zentralen Stiel}`.
- **Questions.** Translate every option of a predict-then-reveal question. The order stays the same, because the answer is stored as a position.
- **Numbers.** Use your language's decimal separator inside text ("2,7"). Numbers the app formats itself, such as stats and the scale ruler, are handled automatically.
- **Glossary.** A part tied to a concept (`term:` in the English `entry.yaml`) must use the glossary word once reviewed. If the glossary word is wrong, fix it in `glossary.yaml` first.
- **No leftovers.** No `TODO`. Text must be Unicode NFC (editors on macOS sometimes paste decomposed accents).
- **Citations stay as published.** Author names, journals and paper titles are never translated.

## Draft, reviewed, stale

`content/i18n/<lang>/lock.yaml` records, for each translated unit:
- the hash of the English it was translated from;
- the hash of the translation as reviewed;
- its status and reviewer.

The tool writes this file; never edit it by hand.

| State | What the reader sees |
|---|---|
| **draft** | The translation, with a "translation in review" note on the page |
| **reviewed** | The translation, no note (once every unit on the page is reviewed) |
| **stale**: the English changed after translating | **The English**, until someone translates the new text. An outdated science statement is never shown. |
| **missing** | The English |

## Reviewing

1. Open the page in the app with `?lang=<lang>`: `npm run dev`, then for example `http://localhost:5280/?entry=atp-synthase&lang=es`. Read it as a student would, next to the English (`?lang=en`).
2. Fix wording directly in the YAML or JSON files.
3. Mark what you have checked:
   ```bash
   cd pipeline
   ../.venv/bin/python -m atlas_pipeline.i18n review --lang es --by <your-name> --doc entry/atp-synthase
   ../.venv/bin/python -m atlas_pipeline.compile
   ```
   Narrow the scope with `--path tour.count-the-ring`, or review the shared files with `--doc codex`, `palette`, `facts` or `types`.
4. Commit the overlay, the lock and the recompiled `app/public/codex/`. CI checks they agree.

Editing a reviewed unit later turns it back into a draft until it is reviewed again.

## Translating new or changed text

```bash
cd pipeline
../.venv/bin/python -m atlas_pipeline.i18n export --lang es > work-es.yaml   # missing + stale units, with the glossary
# fill in every `tr:` (by hand, or draft with an AI model, then review)
../.venv/bin/python -m atlas_pipeline.i18n import --lang es work-es.yaml     # writes overlays + lock as drafts
../.venv/bin/python -m atlas_pipeline.compile
```

`import` skips any unit whose English changed after the export, so nothing is imported against the wrong source. After editing an overlay by hand, run `i18n sync --lang <lang>` so the lock knows about new units.

## Adding a language

1. Add it to `content/i18n/locales.yaml` with `visibility: hidden`.
2. Copy `app/src/i18n/catalogs/en.json` to `<lang>.json` and translate it.
3. Fill `content/i18n/<lang>/glossary.yaml` first, then export, translate and import.
4. Run the e2e suite with `?lang=<lang>` added to the language tests. Long languages must fit the leader labels and the phone layout.
5. Switch it to `beta` (offered, with the review note), and to `live` once the main entries are reviewed.

Right-to-left languages need `dir: rtl` and a layout pass, because the spread is not yet mirrored.
