# Pack format (`app/public/packs/<entry>/<variant>/`)

Written by `pipeline/atlas_pipeline/build_molecule.py` (with `annotate.py` for units, trace and chan), one directory per variant. Every file is committed and hash-checked (`meta.json` `output_sha256`, `test_committed_packs_are_current`), so every byte must come out the same on macOS arm64 and Linux x86-64:
- New per-atom data is **integer** wherever possible. Contacts and distances use coordinates rounded to milli-Ångström (exact for deposited mmCIF, which has three decimals) and exact `int64` squared distances; a k-d tree may propose candidates, but integers decide.
- No BLAS (`@`, `np.dot`, `np.linalg.norm`), no libm transcendentals, no float reductions in anything that decides a byte. Use integers or `math.fsum`.
- Coordinates: assembly operators are applied with plain multiplies and adds (`_exact_multi_matmul` stands in for biotite's matmul), and the canonical frame (from SVDs and means) is rounded as meta.json records it (origin 0.001 Å, rotation 1e-6) before `to_frame` applies it elementwise. Before P1, assembly entries (ATCase, bacteriorhodopsin) and a few others differed in the last bits between macOS and Linux.
- **Check across platforms** after a format change: copy `pipeline/`, `content/`, `assets-src/` into a `--platform linux/amd64 python:3.13-slim` container, `pip install -c pipeline/requirements-lock.txt biotite gemmi numpy scipy pyyaml scikit-image`, run `build_variant` for every variant into a scratch dir with `PYTHONPATH=pipeline`, and compare each file's SHA-256 (and meta.json's) with the committed packs. P1: 758 files of 48 variants identical.

| File | What | Indexed by |
|---|---|---|
| `l0.spk` | every heavy atom (SPK1 v2) | atom |
| `l1.spk` | one bead per residue (SPK1 v2) | residue (all residues, hetero too) |
| `trace.bin` | per polymer residue: guide atoms + secondary structure (SPT1) | trace residue |
| `chan.bin` | per l0 atom: element + residue class (SPC1) | l0 atom |
| `ink/<view>.svg` | flat drawings per view and orbit angle, `path[data-part]` in Å | |
| `bases.json` | `atlas.bases/1`, only where the recipe names a duplex's strands: letters, base pairs, and each base's atoms | nucleotide |
| `seq.json` | `atlas.sequence/1`, only where the recipe binds a gene: the coding DNA, codon by codon, mapped to residue beads and atoms | codon |
| `meta.json` | `atlas.molecule/3`: roles, parts, chains, trace, chan, lods, counts, measures, views, provenance | |

All binaries are little-endian with a 16-byte header `char[4] magic, uint32 version, uint32 count, uint32 reserved`, padded to a multiple of 4 bytes.

## l0.spk / l1.spk (SPK1, version 2; `spk.py`)

`float32 xyzr[count*4]` (Å, canonical frame), `uint8 attr[count*4]` (role index into `meta.roles`, ambient occlusion 255 = open, flags, leaf part index into `meta.parts`), `uint16 chain[count]` (index into `meta.chains`).

Flags:
| Bit | Name | Meaning |
|---|---|---|
| 0 (1) | `FLAG_BURIED` | no solvent-accessible surface in the whole molecule; culled when drawn from outside |
| 1 (2) | `FLAG_INTERFACE` | exposed and within 5 Å of another chain instance (the seam) |
| 2 (4) | `FLAG_HETERO` | ligand / non-polymer |
| 3 (8) | `FLAG_BURIED_UNIT` | buried within its own **piece** (its part ∩ its chain instance, SASA of that piece alone). Bit 3 implies bit 0 (tested). Cull on bit 3 instead of bit 0 when a piece is isolated or taken apart, so it reads solid, not as a hollow shell. |

For l1 beads a flag is set when every atom of the residue has it (buried) or any has it (interface).

## meta.chains[i].unit

`meta.chains` lists chain instances in spk `chain` order (`id` author chain, `label_id`, `entity`, `description`, `polymer`, `role`, `copy` in assemblies). `unit` is the piece it moves with when taken apart:
- each polymer instance is its own unit, numbered 0.. in instance order;
- a hetero instance joins the polymer instance it has the most heavy-atom contacts with (pairs within 4.5 Å, integer distances; ties go to the lower instance), or, touching none, the instance with the nearest atom.

`meta.counts.units` is the number of units.

## trace.bin (SPT1, version 1)

`int32 guide[count*4]` (l0 atom indices, −1 = absent), then `uint8 attr[count*4]`: kind, flags, leaf part index, role index (as in l0).

- **Records:** one per polymer residue that has a backbone guide, in l0 order (so grouped by chain instance).
- **Guides:** protein `CA, C, O, N`; nucleotide `P, C1′, far base atom (purine N1, pyrimidine N3), major-groove base atom (purine N7, pyrimidine C5)`. Cα-only (coarse) chains have just `CA`.
- **Kind:** 0 coil, 1 helix, 2 strand, 3 nucleotide. Helices are the deposited `struct_conf` rows that are right-handed (`HELX_P`/`HELX_RH*` with `pdbx_PDB_helix_class` 1–5; collagen's polyproline class 10 stays coil); strands are `struct_sheet_range` and win over a helix. Matched by `label_asym_id` + `label_seq_id`, so assembly copies share their chain's spans.
- **Flags:** bit 0 = break: a new segment starts here (new chain instance, a `label_seq_id` gap, a change of polymer type, or guide atoms farther apart than 4.6 Å Cα–Cα / 8 Å P–P).
- `meta.trace = {file, count, method, detail}`; `method` is `deposited` when the mmCIF deposits secondary structure for a protein in the pack, else `none` (DNA, tRNA: kinds are nucleotide only).
- `test_trace_spans_equal_gemmi` checks every chain's kinds against gemmi's reading of the mmCIF.

## chan.bin (SPC1, version 1)

`uint8 chan[count*2]` per l0 atom: atomic number (0 = unknown), residue class.
- Residue classes, in order: `chem_hydrophobic`, `chem_polar`, `chem_charged`, `chem_nucleotide`, `chem_ligand` (`meta.chan.classes`; each is a palette key, family `chemistry`). Amino acids (modified ones by their parent, from the CCD) split by the sign of the Kyte & Doolittle 1982 hydropathy index (I V L F C M A hydrophobic); D, E, K, R are charged; the rest polar. DNA/RNA residues are nucleotides; every hetero atom is a ligand.
- `meta.chan = {file, count, elements, classes, detail}`; `elements` lists the symbols present (for a key that shows only what is there).

## seq.json (`atlas.sequence/1`)

Written by `gene.py` only for a variant whose recipe binds a gene ([adding-a-gene.md](adding-a-gene.md)); `meta.seq = {file, gene, codons}` names it, and it is in `output_sha256` like every pack file. Strings and integers only (compact JSON, ASCII), so it is the same on every platform. The app validates it with the strict `SequenceSchema`.

| Field | Content |
|---|---|
| `gene` | `id`, `symbol`, `organism`, `source {db, accession, parent, url, sha256, terms}` |
| `allele` | the named allele this structure carries, or null |
| `cds` | this allele's coding strand, 5′→3′, start codon to stop codon |
| `protein` | one letter per codon, `*` for the stop |
| `chem` | `classes` (palette keys, the first three of `chan.bin`'s) and `codons`: a digit per codon indexing them, `-` for the stop |
| `exons` | lengths in letters of the coding pieces of this allele, in reading order (one piece: the record does not say where the seams are) |
| `removed` | pieces cut off the finished protein: `{kind, codons: [first, last]}` |
| `changes` | what the allele changes: `{edit, kind: substitution \| deletion, codon, letters, ref, alt, aa_ref, aa_alt}`. `codon` is numbered along this allele, `letters` along the reference; `ref`/`aa_ref` are the usual codons and amino acids there, `alt`/`aa_alt` what the allele has instead |
| `differences` | codons where the model's protein is not what the gene codes for: `{codon, coded, model}` (one-letter amino acids) |
| `chains` | one per chain instance the gene makes |

Each of `chains` maps residues to codons and to the packs:
- `chain`: index into `meta.chains` (the spk `chain` column);
- `bead0`: its first l1 bead. A chain's residues are consecutive beads, and bead `k` is exactly the l0 atoms `atoms[k] .. atoms[k+1]` (`atoms` has one more item than there are residues);
- `codon[k]`: the residue's first codon, 1-based along `cds` (0 for a residue not from the gene, such as an expression tag); `span[k]`, present only where some residue stands for more than one codon (a chromophore fused from three amino acids);
- `auth[k]`: the residue number the structure's authors gave it (what the page calls "amino acid 6").

Residues the model leaves out simply have no entry, so a codon may map to no residue; a codon maps to one residue per copy of the chain. `test_gene.py` checks all of it against gemmi and against `l0.spk`, `l1.spk` and `chan.bin`.

## bases.json (`atlas.bases/1`)

Written by `bases.py` only for a variant whose recipe names a duplex's two strands (`bases: { strands: [A, B] }`, author chain ids; the DNA page); `meta.bases = {file, pairs}` names it and it is in `output_sha256`. Strings and integers only.

- `strands` (two): `chain` (index into `meta.chains`), `bead0` (first l1 bead; nucleotides are consecutive beads), `letters` (5′→3′), `auth` (author numbers), `atoms` (l0 offsets, one more than there are nucleotides) and `base`: the l0 offset of each nucleotide's first base atom, so its base is `base[k] .. atoms[k+1]` (the build refuses a residue whose base atoms are not listed together after the sugar and phosphate).
- `pairs`: `[index in the first strand, index in the second]`, along the first strand. A pair is a purine's N1 within 3.4 Å of a pyrimidine's N3, decided on integer milli-Ångström distances; each base pairs once.
- `test_bases.py` checks letters, atom counts and base atoms against gemmi, and that the pairs are Watson–Crick and antiparallel.

## Index fields

`codex/<lang>/index.json` entries that are available carry, next to `counts`:
- `pack`: the default variant's pack directory (`packs/<entry>/<variant>/`);
- `radius`: its `bounding_radius` measure (Å from the canonical origin), for drawing entries at one true scale;
- `parts`: how many parts that pack colours (`meta.parts` length; `counts.parts` is only the labelled ones).
