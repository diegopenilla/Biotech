# Predicted against measured

Every specimen in the atlas is drawn from coordinates somebody measured: X-ray diffraction,
cryo-EM, NMR. Structure prediction now answers the same question in minutes and for any sequence,
so the honest question to put to it is the one a student would ask: **how close does the
prediction come to the measurement?**

Readers meet it on the site: each entry's "How do we know?" drawer says how close the prediction
came for that specimen, and links to [zoomarium.com/predicted](https://zoomarium.com/predicted),
which carries the whole table in all five languages (written by `app/site/`, no script, no
request to anyone).

This is that comparison, run over the atlas's own structures. The numbers are in
[predicted-vs-measured/results.md](predicted-vs-measured/results.md), one JSON per variant beside
it, and the whole thing is reproducible from this repository with no network:

```bash
cd pipeline
../.venv/bin/python -m atlas_pipeline.predicted --all --report            # refresh from the web
../.venv/bin/python -m atlas_pipeline.predicted --all --report --offline  # from the cache alone
../.venv/bin/python -m pytest tests/test_predicted.py
```

## How it is done

1. For each built variant, every deposited polymer entity is looked up at RCSB and its UniProt
   accession read (cached in `assets-src/alphafold/uniprot.json`).
2. That protein's AlphaFold DB model is downloaded once and cached under `assets-src/alphafold/`
   (CC BY 4.0; the provenance, version and SHA-256 of each file are in its `SOURCES.yaml`).
3. The model is superposed on the deposited chain by sequence alignment of Cα anchors, with
   outlier rejection (`biotite.structure.superimpose_homologs`).
4. What is recorded: Cα RMSD, TM-score, how many residues aligned out of how many were measured,
   the model's own confidence (pLDDT) over those residues, and the **sequence identity** of the
   aligned stretch.

That last number is a guard, not a result. A mismatched chain id reads as a catastrophically bad
prediction, and the first run of this code had exactly that bug: `biotite` version 2 returns
*label* chain ids by default, while a pack's `meta.json` records *author* ids, so the nucleosome's
H2A was being compared against a model of H3. Every comparison here is at least 98% identical over
its aligned residues; anything below 80% is set aside instead of reported.

## What it found

**61 protein chains across 46 variants. Median Cα RMSD 0.41 Å; 40 of 61 under 0.5 Å.**

For the ordinary case — a single well-folded protein, measured at decent resolution — prediction
and measurement are the same structure to within the width of an atom. Bacteriorhodopsin comes in
at 0.12 Å, haemoglobin's α chain at 0.17–0.35 Å, hen lysozyme at 0.45 Å.

**pLDDT is calibrated.** Where the model's mean confidence over the aligned residues was 95 or
above (n=43) the mean RMSD is **0.38 Å**. Where it was below 95 (n=18): **1.76 Å**. The model
knows what it does not know, which is the part worth teaching.

**Where it misses, it misses for reasons you can name.**

- **Amyloid fibril (10.14 Å, pLDDT 58.7).** The worst number in the table, and not really a
  failure: AlphaFold DB holds a single-chain model of amyloid-β, while the deposited structure is
  a stack of chains in a cross-β fibril. A monomer model cannot be that. Its own confidence, 58.7,
  says so before the superposition does.
- **Calmodulin (3.86 Å, pLDDT 85.5).** Superposed lobe by lobe, the **N lobe alone lands at
  0.36 Å and the C lobe at 0.35 Å** — each half is right to a third of an ångström. The whole-chain
  error is entirely the angle between them about the central helix, which is the flexibility
  calmodulin is known for. The prediction is not wrong about the protein; it is a single answer to
  a question that has many.
- **CFTR (2.73 Å), Cas9 (1.20 Å), hexokinase (1.57 Å).** Large multi-domain machines, where each
  domain is predicted well and their arrangement is a conformational choice the model had to guess.
- **Complement C3 (1.67 Å, pLDDT 81.5).** Big, flexible, and the model was unsure.

### Reading the TM-score

TM-score here is normalised over the whole measured chain, including residues the alignment could
not use, so a chain whose termini were not modelled scores lower than its RMSD suggests —
bacteriorhodopsin is 0.12 Å and 0.752. The "aligned / measured" column is the context for it.

## What is left out, and why

- **The big machines.** The ribosome (56 polymer entities) and respiratory complex I (44) are
  skipped by `--max-chains 6`. AlphaFold DB's models are per protein, so a 56-subunit assembly
  would be 56 separate comparisons that say nothing about the assembly itself.
- **Engineered constructs.** Six chains have no UniProt reference — an antibody from a hybridoma,
  a synthetic collagen peptide, a fusion partner — and one accession (P00720, the T4 lysozyme
  fusion tag) has no model in AlphaFold DB. Each is listed with its reason.
- **Chains under 20 residues**, which are fragments rather than folds.
- **Ligands and cofactors.** AlphaFold DB models are protein alone: no haem, no retinal, no
  guide RNA. Several of the comparisons here are therefore a little unfair to the measurement.
- **One copy per entity.** Where a deposition holds several copies of the same chain, the first is
  compared; the others are the same sequence in the same crystal.

## A note on reproducibility

RMSD and TM-score are written rounded (2 and 3 decimals). Superposition goes through an
eigen-decomposition, which is not bit-identical across platforms, so the tests compare the
recomputed numbers with a tolerance (±0.05 Å) rather than by hash — unlike the structure packs,
whose byte-exactness this repository does rely on.

## Credits

- **AlphaFold DB** models, CC BY 4.0 — Jumper et al. 2021, *Nature* 596:583
  ([doi:10.1038/s41586-021-03819-2](https://doi.org/10.1038/s41586-021-03819-2)); Varadi et al.
  2022, *Nucleic Acids Research* 50:D439 ([doi:10.1093/nar/gkab1061](https://doi.org/10.1093/nar/gkab1061)).
- **Measured structures:** RCSB PDB, CC0; each entry's own citation is on its page.
- **TM-score:** Zhang & Skolnick 2004, *Proteins* 57:702
  ([doi:10.1002/prot.20264](https://doi.org/10.1002/prot.20264)).
