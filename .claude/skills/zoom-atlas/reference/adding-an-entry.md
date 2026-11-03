# Adding an entry

An entry is data only: `content/entries/<id>/{recipe,entry}.yaml`, cited facts, a registry line, translations. No app code changes. Hemoglobin (`content/entries/hemoglobin/`) is the most complete example: two states as variants, one built from a biological assembly, three tour stops, a predict question and four translations.

## 1. Pick the structure

- Check the PDB entry on rcsb.org: the method, resolution and paper.
  - **Biological assembly:** is the deposited model the whole molecule? Compare "deposited polymer instances" with assembly 1:
    ```bash
    curl -s https://data.rcsb.org/rest/v1/core/entry/1HHO | jq .rcsb_entry_info.deposited_polymer_entity_instance_count
    curl -s https://data.rcsb.org/rest/v1/core/assembly/1HHO/1 | jq .rcsb_assembly_info.polymer_entity_instance_count
    ```
    If they differ, set `assembly: "1"` on the variant.
  - **More than one copy deposited** (e.g. 2HBS holds two tetramers): pick one with `chains: [A, B, C, D]`.
  - **Cα-only chains** stop the build unless the variant sets `coarse: true`.
  - **Size:** more than a few hundred thousand atoms is too heavy for phones and the Quest (no symmetry instancing yet).
- Fetch it and **commit the `.cif.gz`** (CI has no network): `../.venv/bin/python -m atlas_pipeline.fetch 1MBN`. Add a line to `assets-src/SOURCES.yaml` with its use, organism and the DOI from the mmCIF `_citation`.

## 2. Scaffold

Most entries are already **planned** in `content/codex.yaml`: a `locked` line with its number, title, curriculum and `pdb:`, already listed in a chapter. Scaffold one by its id alone:

```bash
cd pipeline
../.venv/bin/python -m atlas_pipeline.new --id sickle-cell-hemoglobin [--assembly 1]     # uses the line's pdb:
../.venv/bin/python -m atlas_pipeline.compile --build --entry sickle-cell-hemoglobin --draft   # then open ?entry=…&draft=1
```

Something new that isn't planned needs everything, and goes at the end of a chapter:

```bash
../.venv/bin/python -m atlas_pipeline.new 1MBN --id myoglobin --number 22 --title "Myoglobin" --chapter breath
```

Either way the scaffolder writes:
- a buildable `recipe.yaml`: generic roles, one part per entity, principal frame, side view;
- an `entry.yaml` full of `TODO`.

It checks the registry before writing anything. It refuses an id that is already available, and a number, title, chapter or PDB that contradicts the planned line; change the line first if the plan changed. Numbers must be unique; group them sensibly near related entries. **Delete draft output before committing** (`--draft` output in `app/public` fails the tests on purpose), or finish the entry.

## 3. Recipe (geometry)

- **Roles:** regex on the lower-cased entity description, or ligand comp ids, mapped to palette keys.
  - Add specific roles to `content/palette.yaml` under a sensible `family`.
  - Never recolour existing keys; colours are semantic across the codex. The one sanctioned exception (hemoglobin's `globin_alpha` and `globin_beta`, 2026-10) is noted in `palette.yaml`; any other recolour needs the owner's say-so, and the packs that use the key must be rebuilt (`compile --build --entry <id>`), because the ink studies bake colours.
  - Key ids must be unique (the loader refuses duplicates). A key whose grouping comes from the literature carries `source: {citation, doi}`, checked like a fact. The `chem_*` keys are the residue classes of `chan.bin` (see [pack-format.md](pack-format.md)), not part roles.
- **Parts:** what a student should name. Combine selectors (`roles`, `chains`, `entity`, `ligand`, `residues`) with AND, or OR them with `any:`. Every atom must belong to exactly one part.
  - Colours follow roles, and roles follow entities. When one entity holds parts that need different colours (the two strands of a self-complementary DNA, the arms of a tRNA), give the part its own palette key with `role:`.
- **Frame:** `principal` with `up_from`/`up_toward` parts, or `ring_axis`. Make different states or organisms face the same way.
  - Without `up_toward`, +Y is the longest principal axis with its sign fixed by skew (for molecules with no natural "top", such as a palindromic DNA).
- **Measures:** `count_instances`, `centroid_y`, `ring_diameter`, `radial_diameter`. Generic `height`, `width` etc. are always there.
- **Views:** `elevation` (direction, up), or `slice` (normal, `through: {centroid: [parts]}` or `{y:}`, depth).

## 4. Page text (`entry.yaml`)

- **Header:**
  - title, subtitle (one line on what it does), `types` (ids from `content/types.yaml`), habitat, related.
  - An optional `wonder` line, which must cite a fact.
- **Parts:**
  - a `name` (what a student would say);
  - an optional `note`, `short` (for tight labels), `term` (a glossary concept), `label: false` for ions and small stuff.
- **Stats:**
  - `measure` (from the model) and/or `fact` (cited). Without a measure, the row shows the fact's range or single value (and `unit_label`); a fact with neither is refused.
  - `unit: nm` formats Å measures. Display units like "turns/s" go in `unit_label`.
- **Tour:**
  - Two to four stops, each with view, lod, title, text.
  - In the text, `{part-id}` becomes a live word; `{part-id|other words}` sets its wording.
  - At least one `predict` question (options, answer index, reveal) aimed at a known misconception.
  - The build rejects any other key on a stop (`STOP_KEYS` in `content.py`) or a question (`PREDICT_KEYS`), and an `answer` that isn't the index of an option.
  - Rewording a published question's English, options or answer gives it a new key, which detaches the answers learners saved; `test_content.py` pins the published keys.

**Facts** (`content/facts/<topic>.yaml`):
- Each fact has a statement, value or range, unit, an optional `measure` + `tolerance` to check the model against literature, and a source (citation + doi or pmid or url).
- **Only cite papers you have verified.** The structure's own primary citation (read it from the mmCIF) is always safe.

## 5. Register and tag

In `content/codex.yaml`:
- set `status: available`;
- add `curriculum: { ap-bio: [...], ngss: [...], campbell-12e: [...] }`, with ids from `content/curricula/*.yaml` (add groups if needed, with translations);
- check the entry sits in the right chapter, in zoom order (every entry belongs to exactly one chapter).

## 6. Build, translate, review

```bash
../.venv/bin/python -m atlas_pipeline.compile --build --entry myoglobin
for l in es pt-BR fr de; do
  ../.venv/bin/python -m atlas_pipeline.i18n export --lang $l > /tmp/work-$l.yaml   # fill every `tr:`
  ../.venv/bin/python -m atlas_pipeline.i18n import --lang $l /tmp/work-$l.yaml
done
# review each unit in context (grammar of live words, glossary, science terms checked against sources), then
for l in es pt-BR fr de; do ../.venv/bin/python -m atlas_pipeline.i18n review --lang $l --by claude; done
../.venv/bin/python -m atlas_pipeline.compile
../.venv/bin/python -m atlas_pipeline.i18n status        # every live language: 100% reviewed, no ! lines
```

Translation gotchas:
- In Romance languages, articles before live words must agree with the part's translated name.
- German needs case: use `{id|inflected form}`.
- French puts a no-break space (U+00A0) before `: ; ? !`.
- Decimal commas in es, pt, fr, de: write "2,7" inside text.
- New glossary concepts go in `content/glossary.yaml` and each `content/i18n/<lang>/glossary.yaml`.

## 7. Check and ship

```bash
../.venv/bin/python -m pytest -q
cd ../app && npm run build && npm run test:e2e
```

- `views.spec.ts` writes a screenshot per tour stop to `app/test-results/shots/`. **Look at them**:
  - framing;
  - labels on the right parts;
  - colours distinguishable;
  - the phone layout.
- Add the entry to the pseudo-locale sweep list in `e2e/i18n.spec.ts`.
- `UPDATE_DOCS=1 npm run test:e2e` refreshes `docs/codex/` when you want new README pictures.
