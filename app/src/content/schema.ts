import { z } from "zod";

// No eval-compiled parsers: the site's Content-Security-Policy forbids 'unsafe-eval'.
z.config({ jitless: true });

/** Schemas for the JSON compiled by pipeline/atlas_pipeline/compile.py and build_molecule.py. */

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "expected #rrggbb");
const vec3 = z.tuple([z.number(), z.number(), z.number()]);

const Source = z.object({
  citation: z.string(),
  doi: z.string().optional(),
  pmid: z.number().optional(),
  url: z.string().optional(),
});

export const FactSchema = z.object({
  statement: z.string(),
  unit: z.string().optional(),
  value: z.number().optional(),
  range: z.tuple([z.number(), z.number()]).optional(),
  tolerance: z.number().optional(),
  measure: z.string().optional(),
  source: Source.optional(),
  by_organism: z.record(z.string(), z.object({ value: z.number(), source: Source })).optional(),
});
export type Fact = z.infer<typeof FactSchema>;

const RegistryRef = z.object({
  id: z.string(),
  number: z.number().int(),
  title: z.string(),
  status: z.enum(["available", "locked"]),
});
export type RegistryRef = z.infer<typeof RegistryRef>;

export const CodexIndexSchema = z.object({
  schema: z.literal("atlas.codex/1"),
  palette: z.object({
    background: hex,
    outline: hex,
    accent: hex,
    colors: z.record(z.string(), hex),
    labels: z.record(z.string(), z.string()),
  }),
  entries: z.array(RegistryRef.extend({ thumbnail: z.string().optional() })),
  chapters: z.array(z.object({ id: z.string(), title: z.string(), entries: z.array(z.string()) })),
  scale: z.record(z.string(), FactSchema),
});
export type CodexIndex = z.infer<typeof CodexIndexSchema>;

const Predict = z.object({
  question: z.string(),
  options: z.array(z.string()).min(2),
  answer: z.number().int().min(0),
  reveal: z.string(),
});

export const EntrySchema = z.object({
  schema: z.literal("atlas.entry/1"),
  id: z.string(),
  number: z.number().int(),
  title: z.string(),
  subtitle: z.string().nullish(),
  types: z.array(z.string()),
  wonder: z.object({ text: z.string(), fact: z.string() }).nullish(),
  habitat: z.string().nullish(),
  zoom_trail: z.array(RegistryRef),
  related: z.array(RegistryRef),
  default_variant: z.string(),
  variants: z.array(
    z.object({ id: z.string(), label: z.string(), organism: z.string(), pdb: z.string(), pack: z.string() }),
  ),
  parts: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      note: z.string().nullish(),
      label: z.boolean(),
      color: hex.nullable(),
    }),
  ),
  groups: z.array(z.object({ id: z.string(), parts: z.array(z.string()) })),
  stats: z.array(
    z.object({ label: z.string(), measure: z.string().optional(), unit: z.string().optional(), fact: z.string().optional() }),
  ),
  facts: z.record(z.string(), FactSchema),
  default_view: z.string(),
  views: z.array(z.object({ id: z.string(), label: z.string() })),
  tour: z.array(
    z.object({
      id: z.string(),
      view: z.string(),
      lod: z.number().int().min(0),
      title: z.string(),
      text: z.string(),
      predict: Predict.optional(),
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
    doi: z.string(),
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
