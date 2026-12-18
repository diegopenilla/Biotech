# Zoomarium

**The Biology Zoom Atlas — a free atlas of biology you can zoom into.**

### [zoomarium.com](https://zoomarium.com)

[![The ATP synthase page: its ledger on the left, the specimen labelled by hand on the right](docs/codex/atp-synthase-residues.png)](https://zoomarium.com/atp-synthase)

48 structures, built from the coordinates crystallographers and cryo-EM groups actually deposited,
in five languages, for students from about ten through college. Each one is a page you can turn: a
living 3D specimen on the right, labelled by hand, and a ledger on the left — what the molecule
does for a living thing, what it is made of, and every number carrying the paper it came from.

Free, for everyone, forever. No accounts, no ads, no cookies, and not one request to another origin.

## Look around

<table>
<tr>
<td width="33%" valign="top"><a href="https://zoomarium.com/hemoglobin"><img src="docs/readme/hemoglobin.png" alt="Haemoglobin" width="100%"></a><br><sub><b><a href="https://zoomarium.com/hemoglobin">Haemoglobin</a></b> · the oxygen carrier in your blood</sub></td>
<td width="33%" valign="top"><a href="https://zoomarium.com/dna"><img src="docs/readme/dna.png" alt="DNA" width="100%"></a><br><sub><b><a href="https://zoomarium.com/dna">DNA</a></b> · the double helix, base pairs inside</sub></td>
<td width="33%" valign="top"><a href="https://zoomarium.com/cas9"><img src="docs/readme/cas9.png" alt="Cas9" width="100%"></a><br><sub><b><a href="https://zoomarium.com/cas9">Cas9</a></b> · CRISPR's guided scissors</sub></td>
</tr>
<tr>
<td width="33%" valign="top"><a href="https://zoomarium.com/antibody"><img src="docs/readme/antibody.png" alt="Antibody" width="100%"></a><br><sub><b><a href="https://zoomarium.com/antibody">Antibody</a></b> · two arms that grip, one stem that calls for help</sub></td>
<td width="33%" valign="top"><a href="https://zoomarium.com/nucleosome"><img src="docs/readme/nucleosome.png" alt="Nucleosome" width="100%"></a><br><sub><b><a href="https://zoomarium.com/nucleosome">Nucleosome</a></b> · DNA wound twice around eight histones</sub></td>
<td width="33%" valign="top"><a href="https://zoomarium.com/ribosome"><img src="docs/readme/ribosome.png" alt="Ribosome" width="100%"></a><br><sub><b><a href="https://zoomarium.com/ribosome">Ribosome</a></b> · reads the message, builds the protein</sub></td>
</tr>
</table>

Forty-two more are in the cabinet on the [home page](https://zoomarium.com), every specimen drawn to
one scale, largest to smallest.

| | |
|---|---|
| In another language | [Deutsch](https://zoomarium.com/de/) · [Español](https://zoomarium.com/es/) · [Français](https://zoomarium.com/fr/) · [Português (BR)](https://zoomarium.com/pt-BR/) |
| How close a prediction comes | [zoomarium.com/predicted](https://zoomarium.com/predicted) — AlphaFold's models against the measured structures, 61 chains in one table |
| On a phone, and in VR | The same pages; a headset opens the specimen at life size |

## How a page works

- **Lead with the job.** Every page opens with what the molecule does for a living thing, each line cited, and only then with the structure that lets it.
- **Predict, then reveal.** A short tour asks before it tells, and says why an answer was right.
- **Find the parts.** The parts list and the hand-written leader labels are the same objects; finding one on the specimen ticks it off.
- **Every number has a source.** Measurements are taken on the model and compared with the literature, and the sources are listed at the foot of each page.
- **Progress stays on the device.** A field journal brings cards back on a spaced schedule. No account, nothing uploaded.

## Built from deposited coordinates

An mmCIF file from the PDB goes in; sphere packs, ink studies, measured values and a cited page in
five languages come out. The app holds no molecule-specific code — [an entry is data, not
code](docs/BUILDING.md#a-new-entry-is-data-not-code), a recipe in YAML — and every generated file is
committed and hash-checked, because the pipeline's output is bit-identical on macOS and Linux.

The build is in [docs/BUILDING.md](docs/BUILDING.md); hosting in [docs/OPERATIONS.md](docs/OPERATIONS.md).

## Two questions asked of the same molecules

Because every specimen is drawn from measured coordinates, the atlas can ask what a model gets right.

**[Predicted against measured](docs/predicted-vs-measured.md).** AlphaFold DB models against this
atlas's own deposited chains: 61 chains, **median Cα RMSD 0.41 Å**, with pLDDT shown to be
calibrated — where the model says it is unsure is where it is wrong. The whole table is on the site
at [/predicted](https://zoomarium.com/predicted).

**[What a language model makes of a sequence](docs/variant-effects.md).** ESM-2 scores every
possible amino-acid change at every position of lysozyme, β-globin and GFP. Shown nothing but the
chain of letters, it finds lysozyme's four disulfide bridges and haemoglobin's two haem histidines.
It says nothing about the sickle-cell change — **which is the most useful result on the page**:
haemoglobin S is not broken, it is sticky, and a model of what sequences usually look like cannot
see a gain of stickiness, only a loss.

## Private by construction

The atlas is for every age, including children under 13, so it is built to need no trust:

- no accounts, no cookies, no personal data;
- **no request to any other origin** — enforced by a Content-Security-Policy and checked against the production build on every run;
- progress kept in `localStorage` alone, and exportable to a file;
- the only measurement is the site's own page count — a page's address and where the visit came from, nothing about the visitor.

The notice is at [zoomarium.com/privacy](https://zoomarium.com/privacy), in every language.

## Five languages

English is the source; Spanish, Brazilian Portuguese, French and German are live, translated and
reviewed against a science glossary with the terms checked in published sources
([docs/TRANSLATING.md](docs/TRANSLATING.md)). Every visible word is translatable, and a test fails
the build if one is not.

## Credits and licences

- **Structures:** RCSB PDB, CC0 1.0. Each pack records its PDB ID, method, resolution, DOI, revision date and the SHA-256 of the source file.
- **Predicted structures:** AlphaFold DB, CC BY 4.0 (Jumper et al. 2021; Varadi et al. 2022), used only in the comparison, never in the app.
- **Fonts:** EB Garamond, Inter and Caveat (OFL), self-hosted. **XR models:** `@webxr-input-profiles/assets` (MIT).
- **Software:** every runtime package's licence is written to [/licenses.txt](https://zoomarium.com/licenses.txt); the credits page is [/licenses](https://zoomarium.com/licenses).

Further reading: [the design record](docs/DECISION.md) · [building it](docs/BUILDING.md) · [running it](docs/OPERATIONS.md) · [translating it](docs/TRANSLATING.md)
