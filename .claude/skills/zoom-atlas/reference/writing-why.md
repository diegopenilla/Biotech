# Writing what a molecule is for (the `why` block) and citing it

Readers do not need to remember how many helices a protein has. They remember the answer to a
question they already had. So every page opens with what the molecule **does for a living thing**,
in plain words, with sources. The structure then explains **how** it does that.

The pilot is `content/entries/myoglobin/`. Read its `entry.yaml`, its facts at the bottom of
`content/facts/myoglobin.yaml` and its `i18n/*.yaml` before writing another one.

## Page order

1. **Subtitle: the job in one plain line.** "The protein that keeps oxygen on hand inside your
   muscles", not "A globin with one heme group".
2. **`why.lead`: where you meet it and what problem it solves.** 2–3 sentences, at most 60 words.
   Start from the reader's body or world: breathing, running, eating, being ill, a medicine, the sea.
3. **`why.points`: why it matters.** 2–3 points, at most 35 words each, each a concrete fact:
   an extreme (diving whales), a disease or injury, a medicine, everyday life (meat colour), or an
   honest open question (mice without myoglobin are fine, so scientists are still working it out).
4. **Wonder line** (unchanged): the one surprising fact, in the hand-written style.
5. **Tour:** the structure, each stop saying how the shape serves the job.

```yaml
subtitle: "The protein that keeps oxygen on hand inside your muscles"
why:
  lead:
    text: >-
      Your muscles run on the oxygen you breathe: …
    facts: [myoglobin_muscle_oxygen]
  points:
    - id: diving                       # stable id: translations and notes are keyed by it
      text: >-
        Diving mammals pack their muscles with many times more myoglobin …
      facts: [myoglobin_diving_mammals, myoglobin_sperm_whale_dives]
```

Every line cites at least one fact; the build refuses a line without. `{part-id}` live words work
here as in the tour, but use them sparingly: the lead is about life, not parts.

## Voice

- A curious 10-year-old should follow it; a biology student should find nothing wrong in it.
- Plain words. Explain a term the first time or leave it out ("mitochondria, where it is used").
- **No pitch.** No "amazing", "incredible", "tiny machine", "!", no rhetorical questions stacked up.
  The fact carries the surprise; if it needs an adjective to be interesting, pick another fact.
- **Truthful over tidy.** If scientists disagree or don't know, say so: that is interesting too.
  Don't round "about 45 minutes" up to "over an hour". Don't claim "every breath you take ends up in
  your muscles" when only some of it does.
- Second person ("your muscles") for human molecules; name the organism otherwise.
- No forced drama. If a molecule's link to daily life is modest, the lead is short.

## Hooks by kind of molecule

| Kind | Lead with | Examples |
|---|---|---|
| Human protein | the body: breathing, eating, moving, feeling, getting ill | myoglobin, hemoglobin, collagen, aquaporin |
| Relay step (a chain) | "you are here" on the path from food and air to energy | complex I, complex III, cytochrome c, complex IV |
| Non-human organism | that organism's problem, then why people study it | hemocyanin (horseshoe crab), bacteriorhodopsin, KcsA, GroEL, E. coli ATCase |
| Pathogen protein | what it does for the germ, then the medicines that block it | HIV protease |
| Tool or medicine | its natural job first, then the lab or clinic job | Taq, Cas9, GFP, aequorin, restriction enzyme, antibody drug |
| Disease state | what goes wrong and what it costs people | amyloid fibril, sickle-cell hemoglobin |
| Information molecule | what information it holds or moves, and at what scale | DNA, nucleosome (2 m of DNA in a nucleus), tRNA, ribosome |

The Breath and Powerhouse chapters share one thread; make it visible: air → hemoglobin carries
oxygen → myoglobin holds it in muscle → complex IV uses it → ATP synthase makes the energy.

## Research and citations

- **Never cite from memory.** Find the paper, then resolve its DOI on Crossref
  (`https://api.crossref.org/works/<doi>`) and its PMID on PubMed (esummary), and check authors,
  year, title and journal against your citation string. Read the abstract (PubMed efetch) and
  write the fact's `statement` only from what the paper actually says.
- Prefer, in order: the structure's own primary citation; the standard review of the topic
  (Annu Rev, Physiol Rev, NEJM review, Nat Rev); the classic primary paper. NCBI Bookshelf
  (StatPearls, open textbooks) by `url:` is fine for clinical or textbook facts.
- One paper per fact. If a claim needs two papers, make two facts and cite both from the line.
- Fact ids start with the entry id (`myoglobin_meat_colour`): fact ids, measure names, palette ids
  and glossary concepts are global across the atlas.
- Citation string shape: `Surname AB, Surname CD (Year) Title. Journal Vol:pages.` The source list
  sets authors and year from it.
- Paraphrase; never copy a sentence. No Campbell, OpenStax or PDB-101 text; no KEGG or Allen Cell data.
- Before committing run `python -m atlas_pipeline.sources check --prefix <entry>_` (network; an
  authoring aid, not run in CI) and fix every mismatch it prints.

## Retuning the tour

- Keep stop ids. Keep predict questions and options unless they are wrong: rewording one gives it
  a new key and detaches every reader's saved answer. A `reveal` may change freely.
- Add one clause per stop that ties the shape to the job ("That extra grip helps myoglobin keep its
  oxygen until the cell around it runs short."). Don't add numbers to tour text without a fact.

## Translating

Same flow as any text change (`adding-an-entry.md` §6): `i18n export --lang L` lists exactly the new
and changed units, fill `tr:`, `i18n import`, read each unit in context, `i18n review --by claude
--doc entry/<id>` and `--doc facts --path <entry>_`, `compile`. Citations stay in English as published.
