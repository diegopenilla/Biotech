import { z } from "zod";

// No eval-compiled parsers: the site's Content-Security-Policy forbids 'unsafe-eval'.
z.config({ jitless: true });

/** Schemas for the JSON compiled by pipeline/atlas_pipeline/compile.py and build_molecule.py. */

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "expected #rrggbb");
const vec3 = z.tuple([z.number(), z.number(), z.number()]);

// Pages and the index are strict: a key the app does not know is a pipeline/app mismatch,
// and the exported JSON Schema (additionalProperties: false) makes pytest catch it.

const Source = z.strictObject({
  citation: z.string(),
  doi: z.string().optional(),
  pmid: z.number().optional(),
  url: z.string().optional(),
});

export const FactSchema = z.strictObject({
  statement: z.string(),
  /** Short name where the fact is drawn as a landmark (the scale ruler's "hair", "cell"). */
  label: z.string().optional(),
  unit: z.string().optional(),
  value: z.number().optional(),
  range: z.tuple([z.number(), z.number()]).optional(),
  tolerance: z.number().optional(),
  measure: z.string().optional(),
  source: Source.optional(),
  by_organism: z.record(z.string(), z.strictObject({ value: z.number(), source: Source })).optional(),
});
export type Fact = z.infer<typeof FactSchema>;

/**
 * How a document's text relates to the source language. `fallback` and `draft` list field
 * paths ("parts.<id>.note", "tour.<stop>.predict.reveal") whose text is English
 * (not yet translated) or an unreviewed translation.
 */
const I18n = z.strictObject({
  status: z.enum(["source", "reviewed", "draft", "partial"]),
  fallback: z.array(z.string()),
  draft: z.array(z.string()),
});
export type I18nInfo = z.infer<typeof I18n>;

const Locale = z.strictObject({
  id: z.string(),
  /** The language's own name for itself (endonym). */
  name: z.string(),
  dir: z.enum(["ltr", "rtl"]),
  visibility: z.enum(["live", "beta"]),
});
export type Locale = z.infer<typeof Locale>;

const RegistryRef = z.strictObject({
  id: z.string(),
  number: z.number().int(),
  title: z.string(),
  status: z.enum(["available", "locked"]),
});
export type RegistryRef = z.infer<typeof RegistryRef>;

export const CodexIndexSchema = z.strictObject({
  schema: z.literal("atlas.codex/3"),
  lang: z.string(),
  i18n: I18n,
  locales: z.array(Locale),
  palette: z.strictObject({
    background: hex,
    outline: hex,
    accent: hex,
    colors: z.record(z.string(), hex),
    labels: z.record(z.string(), z.string()),
  }),
  entries: z.array(
    RegistryRef.extend({
      thumbnail: z.string().optional(),
      /** Course units the entry supports, by framework id ("ap-bio": ["3"]). */
      curriculum: z.record(z.string(), z.array(z.string())).optional(),
      /** What a ready entry holds: labelled parts, tour stops, and checks (predict questions). */
      counts: z
        .strictObject({ parts: z.number().int().min(0), stops: z.number().int().min(0), checks: z.number().int().min(0) })
        .optional(),
      /** The default variant's pack directory, for drawing the entry outside its page (the line-up). */
      pack: z.string().optional(),
      /** Bounding radius of that pack in Å, from its canonical origin (true scale). */
      radius: z.number().positive().optional(),
      /** How many parts that pack colours (its meta.json `parts`). */
      parts: z.number().int().min(0).optional(),
      /** The entry's hook question (its lesson's opening), shown as "Next: …" at the end of the one before. */
      hook: z.string().optional(),
    }),
  ),
  /** Units shaped like a biology course, in its order; each lists its chapters in reading order. */
  units: z.array(z.strictObject({ id: z.string(), title: z.string(), chapters: z.array(z.string()) })),
  /** Story chapters in reading order, each listing its entries in zoom order. */
  chapters: z.array(
    z.strictObject({ id: z.string(), title: z.string(), summary: z.string().optional(), entries: z.array(z.string()) }),
  ),
  curricula: z.array(
    z.strictObject({ id: z.string(), name: z.string(), groups: z.array(z.strictObject({ id: z.string(), title: z.string() })) }),
  ),
  scale: z.record(z.string(), FactSchema),
});
export type CodexIndex = z.infer<typeof CodexIndexSchema>;

/** Where the model goes once a question is answered: a view that shows the answer, with a part lit. */
const Observe = z.strictObject({
  view: z.string(),
  lod: z.number().int().min(0).optional(),
  variant: z.string().optional(),
  part: z.string().optional(),
});

const Predict = z.strictObject({
  /** The kind of check; only one choice so far (absent means "choice"). More kinds join this union. */
  kind: z.enum(["choice"]).optional(),
  question: z.string(),
  options: z.array(z.string()).min(2),
  answer: z.number().int().min(0),
  reveal: z.string(),
  /** Feedback on each option, in the options' order: why that answer is right, or what it misses. */
  feedback: z.array(z.string()).optional(),
  observe: Observe.optional(),
  /** Identifies the question in every language (a hash of its English): answers are stored by it. */
  key: z.string(),
});
export type Predict = z.infer<typeof Predict>;

/** Explain in your own words, then compare with a model answer and grade yourself. */
const Explain = z.strictObject({
  /** Identifies the prompt in every language (a hash of its English): self-grades are stored by it. */
  key: z.string(),
  prompt: z.string(),
  model: z.string(),
  points: z.array(z.string()).min(1),
});
export type Explain = z.infer<typeof Explain>;

export const EntrySchema = z.strictObject({
  schema: z.literal("atlas.entry/2"),
  lang: z.string(),
  i18n: I18n,
  id: z.string(),
  number: z.number().int(),
  title: z.string(),
  subtitle: z.string().nullish(),
  types: z.array(z.strictObject({ id: z.string(), label: z.string() })),
  /**
   * What the molecule is for, before how it is built: a lead (where you meet it, the problem it
   * solves) and a few points on why it matters. Every line cites facts, shown as numbered notes.
   */
  why: z
    .strictObject({
      lead: z.strictObject({ text: z.string(), facts: z.array(z.string()).min(1) }),
      points: z.array(z.strictObject({ id: z.string(), text: z.string(), facts: z.array(z.string()).min(1) })),
    })
    .nullish(),
  wonder: z.strictObject({ text: z.string(), fact: z.string() }).nullish(),
  habitat: z.string().nullish(),
  /** The lesson's opening question, and a line under it. */
  hook: z.strictObject({ question: z.string(), text: z.string().optional() }).optional(),
  /** About how long the lesson takes, in minutes. */
  minutes: z.number().int().min(1).optional(),
  /** What the learner now knows: the lesson's closing lines. */
  recap: z.array(z.string()).optional(),
  zoom_trail: z.array(RegistryRef),
  related: z.array(RegistryRef),
  default_variant: z.string(),
  variants: z.array(
    z.strictObject({ id: z.string(), label: z.string(), organism: z.string(), pdb: z.string(), pack: z.string() }),
  ),
  parts: z.array(
    z.strictObject({
      id: z.string(),
      name: z.string(),
      /** A shorter name for tight places (leader labels on a phone). */
      short: z.string().nullish(),
      note: z.string().nullish(),
      label: z.boolean(),
      color: hex.nullable(),
    }),
  ),
  groups: z.array(z.strictObject({ id: z.string(), parts: z.array(z.string()) })),
  stats: z.array(
    z.strictObject({
      id: z.string(),
      label: z.string(),
      measure: z.string().optional(),
      /** Format code for the value: "nm" shows a measure (Å) in nanometres. Never translated. */
      unit: z.enum(["nm"]).optional(),
      /** Unit text shown after a cited value, e.g. "turns/s". Translated with the page. */
      unit_label: z.string().optional(),
      fact: z.string().optional(),
    }),
  ),
  facts: z.record(z.string(), FactSchema),
  default_view: z.string(),
  views: z.array(z.strictObject({ id: z.string(), label: z.string() })),
  tour: z.array(
    z.strictObject({
      id: z.string(),
      view: z.string(),
      lod: z.number().int().min(0),
      title: z.string(),
      text: z.string(),
      predict: Predict.optional(),
      explain: Explain.optional(),
    }),
  ),
});
export type Entry = z.infer<typeof EntrySchema>;
export type TourStop = Entry["tour"][number];

const ResolvedView = z.object({
  id: z.string(),
  target: vec3,
  direction: vec3,
  up: vec3,
  extent: z.tuple([z.number(), z.number()]),
  clip: z.tuple([z.number(), z.number(), z.number(), z.number()]).nullable(),
  ink: z.string(),
});

/** meta.json written per variant by build_molecule.py */
export const MoleculeMetaSchema = z.object({
  schema: z.literal("atlas.molecule/3"),
  id: z.string(),
  entry: z.string(),
  variant: z.string(),
  units: z.literal("angstrom"),
  source: z.object({
    pdb_id: z.string(),
    title: z.string(),
    organism: z.string(),
    method: z.string(),
    resolution: z.number().nullable(),
    /** The primary citation's DOI; null (or "?" in older packs) when the mmCIF has none. */
    doi: z.string().nullable(),
    /** The primary citation's PubMed id, when the mmCIF has one. */
    pmid: z.number().int().nullable().optional(),
    citation_title: z.string(),
    journal: z.string(),
    year: z.number(),
    revision_date: z.string(),
    sha256: z.string(),
    license: z.string(),
    url: z.string(),
    chain_selection: z.array(z.string()).nullable(),
    /** The biological assembly built, when the deposited coordinates are only part of the molecule. */
    assembly: z.strictObject({ id: z.string(), details: z.string(), oligomeric_count: z.number().int() }).nullable(),
    /** Author chain ids deposited as one atom per residue, drawn as residue beads. */
    coarse_chains: z.array(z.string()),
  }),
  roles: z.array(z.string()),
  parts: z.array(
    z.object({
      id: z.string(),
      atoms: z.number().int(),
      roles: z.array(z.string()).optional(),
      chains: z.array(z.string()).optional(),
      instances: z.number().int().optional(),
      centroid: vec3.optional(),
      radius: z.number().optional(),
      anchors: z.array(z.array(z.number()).length(6)).optional(),
    }),
  ),
  /** Chain instances, indexed by the spk `chain` column. */
  chains: z.array(
    z.object({
      id: z.string(),
      label_id: z.string(),
      entity: z.string(),
      description: z.string(),
      polymer: z.boolean(),
      role: z.string(),
      /** Symmetry copy, in a biological assembly. */
      copy: z.number().int().optional(),
      /** The piece it moves with when taken apart: each polymer instance is a unit; ligands join their host. */
      unit: z.number().int().min(0),
    }),
  ),
  /** trace.bin (SPT1): per polymer residue, guide atoms into l0 and secondary structure. */
  trace: z.object({
    file: z.string(),
    count: z.number().int().min(0),
    method: z.enum(["deposited", "none"]),
    detail: z.string(),
  }),
  /** chan.bin (SPC1): per l0 atom, atomic number and residue class (an index into `classes`, palette keys). */
  chan: z.object({
    file: z.string(),
    count: z.number().int().min(0),
    elements: z.array(z.string()),
    classes: z.array(z.string()),
    detail: z.string(),
  }),
  lods: z.array(
    z.object({
      level: z.number().int(),
      file: z.string(),
      count: z.number().int(),
      method: z.enum(["measured", "derived", "procedural", "interpolated"]),
      detail: z.string(),
    }),
  ),
  counts: z.record(z.string(), z.number()),
  measures: z.record(z.string(), z.object({ value: z.number(), unit: z.string(), method: z.string() })),
  // Packs are language-neutral: view names come from the entry (Entry.views).
  views: z.array(ResolvedView.extend({ kind: z.enum(["elevation", "slice"]) })),
  orbit: z.array(ResolvedView.extend({ angle: z.number() })),
});
export type MoleculeMeta = z.infer<typeof MoleculeMetaSchema>;
export type ResolvedView = z.infer<typeof ResolvedView>;
