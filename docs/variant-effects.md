# What a language model makes of a sequence

The atlas already shows a protein's atoms, and (in [predicted-vs-measured.md](predicted-vs-measured.md))
how close a prediction of those atoms comes. This asks a different question of the same molecules:
**shown nothing but the chain of letters, which letters can be changed?**

ESM-2 is a model trained only to fill in missing residues in protein sequences. Mask one position,
ask what belongs there, and compare every one of the 20 amino acids with the one that is really
there (masked marginals, Meier et al. 2021). A strongly negative score means the model finds that
change unlikely — the usual stand-in for "this is more likely to break something".

```bash
cd pipeline
../.venv-ml/bin/python -m atlas_pipeline.variants --all     # torch + transformers; see README
../.venv/bin/python -m pytest tests/test_variants.py        # the committed numbers, no torch
```

The model runs once, here, and the numbers are committed. Nothing in the app or on a page ever
contacts a model.

## What it found

**Lysozyme (P00698): the model finds the disulfides and the active site.** Of the eight least
replaceable positions, **seven are cysteines** — all four of the bridges that staple the fold
together. The two catalytic residues, Glu35 and Asp52 of the mature protein, rank 24th and 14th
most intolerant of 147 positions. Nobody told it any of this; it reads sequences.

**Haemoglobin β (P68871): it finds the haem pocket, and misses sickle-cell.** The least
replaceable positions are Phe43, **His64 and His93** — in mature numbering Phe42, the distal
histidine E7 and the proximal histidine F8, which is to say the three residues that hold the haem
and the oxygen. That is the active site, from sequence alone.

Then the one that matters more. The sickle change, Glu6→Val of the mature protein (E7V here),
scores **−3.76, better than the median change in this protein, at a position ranked 88th of 147
for intolerance.** The model does not think it is remarkable — and it is right not to, on its own
terms. Haemoglobin S is not broken: it carries oxygen. One surface glutamate becomes a valine, the
molecule gains a sticky patch, and the molecules polymerise into fibres that deform the cell. A
model of what sequences usually look like cannot see a gain of stickiness, only a loss of fitness.
**The lesson is not that the model failed; it is what kind of question these models answer.**

**GFP (P42212): no signal at the chromophore.** Serine 65, tyrosine 66 and glycine 67 make the
chromophore itself, and the model flags none of them; at position 66 its guesses are nearly flat
(every residue near a log-probability of −2.4). Checked against a direct forward pass, so it is
the model's view and not a bug in ours. Fluorescent proteins are a small, oddly varied family, and
a famous improvement to GFP — S65T — is a change at exactly one of these positions.

## What this is not

These numbers say how usual a sequence looks to a model trained on sequences. They are **not a
prediction of disease, and nothing here is clinical**. A variant that matters medically can look
ordinary to the model (sickle-cell, above), and a variant the model dislikes can be harmless.

## Limits worth naming

- **Substitutions only.** The method scores one letter swapped for another, so a deletion is out
  of reach — including F508del, the commonest cystic-fibrosis variant. The CFTR page's own story
  is a deletion, which is why CFTR is not scored here.
- **Length.** Attention costs grow fast, and CFTR is 1,480 residues; scoring it whole would take
  about an hour of this machine's GPU. Only proteins up to a few hundred residues are scored.
- **One model, one size.** ESM-2 650M, the smallest size with reliable zero-shot behaviour.
  Larger models and ensembles score better on benchmarks.
- **Numbering.** Scores follow UniProt, which counts residues the mature protein has lost — the
  initiator methionine for haemoglobin, an 18-residue signal peptide for lysozyme. Every statement
  above gives both numbers, and the tests check them.

## Reproducibility

Scores are written rounded to two decimals. A forward pass is not bit-identical between a GPU and
a CPU, so the tests check what the numbers mean — that the cysteines and the haem histidines come
out least replaceable, that sickle-cell does not — rather than the digits.

## Credits

- **ESM-2**, Lin et al. 2023, *Science* 379:1123 ([doi:10.1126/science.ade2574](https://doi.org/10.1126/science.ade2574)),
  weights under the MIT licence.
- **Zero-shot variant scoring:** Meier et al. 2021, *NeurIPS*
  ([doi:10.1101/2021.07.09.450648](https://doi.org/10.1101/2021.07.09.450648)).
- **Sequences:** UniProt, as carried by the AlphaFold DB models cached in `assets-src/alphafold/`.
