# Adding a gene

A gene is data only: one YAML file, one cached databank record, a `gene:` line on the recipe variants whose chains it codes for. No app code changes. The build then writes `seq.json` beside the packs ([pack-format.md](pack-format.md#seqjson-atlassequence1)), and the app's **gene reader** (`codex/SequenceTrack.tsx`) shows the coding DNA, its message and the amino acids, each codon tied to its residue in the model.

Beta-globin is the model to copy: `content/genes/hbb.yaml`, `assets-src/genes/AAA16334.1.embl`, the bindings in `content/entries/{hemoglobin,sickle-cell-hemoglobin}/recipe.yaml`, and the gene's own page `content/entries/beta-globin-gene/`. The other three each show one more case:

| Gene | Page | Shows |
|---|---|---|
| `hbb` | `beta-globin-gene` | a removed starting methionine; exons; an allele with one letter swapped, with its own structure (2HBS) |
| `lyz` | `lysozyme-gene` | a signal peptide of 18 codons, so codon and residue numbers differ by 18; a record that names no gene |
| `gfp` | `gfp-gene` | a record of the spliced message (no exon seams claimed); a residue fused from three codons (the chromophore); engineered `differences` |
| `cftr` | `cftr-gene` | a long gene (1,481 codons, 27 exons); stretches the model lacks; an added tag; an allele with three letters lost, with its own structure (8EIQ) |

## 1. Scaffold it from the databanks

```bash
cd pipeline
../.venv/bin/python -m atlas_pipeline.new_gene --entry lysozyme --chains A            # looks the record up
../.venv/bin/python -m atlas_pipeline.new_gene --entry hemoglobin --chains B D --accession AAA16334.1
../.venv/bin/python -m atlas_pipeline.new_gene --entry sickle-cell-hemoglobin --chains B D \
    --allele "c.20A>T" --allele-name sickle                                           # a variant structure
```

This is the only step that goes online. It:
1. reads the entry's cached mmCIF: the chains' deposited sequence and the UniProt accession the structure names for them (`_struct_ref`);
2. asks UniProt's JSON for the INSDC coding records of that protein (UniProt is only an index here; nothing of it is stored);
3. fetches candidates from the European Nucleotide Archive, translates each and lays it against the structure's sequence. The first that spells the structure wins, a record that keeps the gene's coding pieces apart (so the exon seams are known) before a record of the spliced message;
4. writes `content/genes/<id>.yaml` and caches the record as `assets-src/genes/<protein id>.embl`;
5. prints the `gene: { … }` line to add to each variant in the recipe.

**Commit the `.embl` file** (CI has no network) and add a line under `genes:` in `assets-src/SOURCES.yaml`.

Why INSDC records: their terms are the cleanest (no use restrictions or licensing requirements; credit by citing the record). The licences page and `licenses.txt` list every record automatically from the packs. Don't swap in RefSeq or Ensembl sequences without adding their terms there, in all five languages.

## 2. The gene file (`content/genes/<id>.yaml`)

```yaml
gene: hbb                      # the file's name
symbol: HBB                    # must be the record's /gene name, when it has one
organism: homo_sapiens
page: beta-globin-gene         # optional: the entry that is the gene's own page
source:
  db: ENA
  accession: AAA16334.1        # the protein id of the coding record
  sha256: e8f2…                # of the cached file; the build refuses a mismatch
removed:                       # pieces cut off the finished protein
  - { kind: initiator_met, codons: [1, 1], fact: beta_globin_initiator_met_removed }
alleles:
  sickle: ["c.20A>T"]          # c.<letter><ref>><alt>, or c.<first>_<last>del
exons: [92, 223, 129]          # only for a record of the spliced message; otherwise read from the record
```

- **`removed`** kinds: `initiator_met`, `signal_peptide`, `propeptide`, `transit_peptide`. Each needs a **cited fact** (`content/facts/genes.yaml`) saying so; the scaffolder writes `fact: TODO`, which the build refuses. Verify the source as for any fact ([writing-why.md](writing-why.md#research-and-citations)).
- **`alleles`** are numbered along the coding DNA from the A of ATG (HGVS `c.`). Every allele must apply to the record: the reference letter has to be there. An allele that loses letters can be bound to a structure only if it keeps the reading frame (a multiple of three lost). Its `seq.json` then holds the allele's own letters: codons after the gap are numbered one lower than in the reference (the reader shows a notch on the codon the lost letters left, and the residues keep the authors' numbers), and the exon the letters came from is that much shorter.
- A record with one coding piece (a cDNA) claims nothing about exons: the reader then shows no exon bars and no exon count.

## 3. Bind it in the recipe

```yaml
variants:
  - { id: deoxy, pdb: 4HHB, …, gene: { id: hbb, chains: [B, D] } }
  - { id: one-molecule, pdb: 2HBS, …, gene: { id: hbb, chains: [B, D], allele: sickle } }
```

| Key | Meaning |
|---|---|
| `id`, `chains` | the gene, and the author chain ids it codes for (every symmetry copy is included) |
| `allele` | the named allele this structure carries |
| `differences` | where the crystallised protein is not what the gene codes for (engineered, or another common form), e.g. `[S65T, Q80R]`: gene letter, codon (numbered along the bound allele), structure letter. The reader marks these codons and says what the model has |
| `construct` | `[first, last]` codons, when only a piece was crystallised |
| `tags` | `true` when the deposited sequence runs past the gene's last codon (an expression tag) |

One gene per entry. **The build refuses a gene that does not spell its structure**: the structure's deposited sequence must equal the translation residue for residue, apart from what is declared, and the error names the first codon that differs. A residue standing for several codons (a chromophore fused from three amino acids) takes all of them.

Rebuild the entry (`compile --build --entry <id>`): `seq.json` appears, `meta.json` gains `seq` and the measures `<gene>_letters`, `<gene>_codons` and (where the seams are known) `<gene>_exons`, which a page's stats may show.

## 4. What the app does with it

- A pack with `meta.seq` gets a **Gene** tool in the dock (`data-action=seq`). It opens the reader under the specimen: one column per codon (DNA, mRNA, amino acid), exon bars with a notch at each seam, hatching for removed pieces and for stretches the model lacks, the changed codon of an allele marked.
- A codon's readout also says what is unusual there: the usual letters where an allele changed or lost some, the amino acid the model has where it differs from the gene, that a residue is joined with its neighbours into one group (one residue for several codons), that a piece is cut off, or that the model lacks the stretch.
- Pointing at a codon lights its residue in every copy of the chain (shown through the dimmed model, so a buried residue is visible); a click also turns the model to face it. Pointing at a residue lights its codon; with the reader open, a click on the model picks the codon instead of the part.
- Where the gene has a `page`, protein pages link to it ("Its gene" in the ledger, "The gene's page" in the reader), and the gene's page lists what it builds.

## 5. The gene's own page

An ordinary entry ([adding-an-entry.md](adding-an-entry.md)) whose recipe keeps **one chain** the gene makes, so codons and residues map one to one:
- `chains: [B]` on each variant, and a role rule for every entity of the deposition (the build asks for one even for chains that are dropped);
- parts by exon (`residues: [first, last]` in author numbers, each with its own palette `role:`), plus the residue an allele changes. The reader colours each exon bar like the part that holds the exon's middle residue;
- one variant per allele that has a structure: the Form control then swaps the letters and the model together;
- `page: <entry id>` in the gene file makes the page open on the reader.

A tour stop, or a question's `observe`, may light a codon: `codon: 7`. It opens the reader on that codon and lights its residue; Reset returns to it.

## 6. Tests

- `pipeline/tests/test_gene.py`: the record parser, alleles, the refusals, and for every bound variant that `seq.json` matches the schema, gemmi's independent read of the structure, and the packs it points into. `test_every_cached_record_belongs_to_a_gene` fails on a stray `.embl`.
- `app/e2e/sequence.spec.ts`: the reader in the browser (codon → residue → codon, keyboard, phone, the gene page, no WebGL).
- Add the gene's page to the pseudo-locale sweep in `e2e/i18n.spec.ts`, as for any entry.
