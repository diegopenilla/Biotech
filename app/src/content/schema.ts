import { z } from "zod";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "expected #rrggbb");

export const PaletteSchema = z
  .object({
    background: hex,
    outline: hex,
    families: z.record(z.string(), hex),
    keys: z
      .array(z.object({ id: z.string(), family: z.string(), color: hex, label: z.string() }))
      .max(16, "the impostor shader holds at most 16 palette entries"),
  })
  .superRefine((p, ctx) => {
    for (const k of p.keys) {
      if (!(k.family in p.families)) {
        ctx.addIssue({ code: "custom", message: `palette key ${k.id}: unknown family ${k.family}` });
      }
    }
  });
export type Palette = z.infer<typeof PaletteSchema>;

/** meta.json written by pipeline/atlas_pipeline/build_molecule.py */
export const MoleculeMetaSchema = z.object({
  schema: z.literal("atlas.molecule/1"),
  id: z.string(),
  name: z.string(),
  units: z.literal("angstrom"),
  frame: z.object({ description: z.string() }),
  source: z.object({
    pdb_id: z.string(),
    title: z.string(),
    organism: z.string(),
    doi: z.string(),
    citation_title: z.string(),
    year: z.number(),
    revision_date: z.string(),
    sha256: z.string(),
    license: z.string(),
    url: z.string(),
  }),
  palette_keys: z.array(z.string()),
  chains: z.array(
    z.object({
      id: z.string(),
      label_id: z.string(),
      entity: z.string(),
      description: z.string(),
      polymer: z.boolean(),
      role: z.string(),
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
  measures: z.object({
    c_ring_subunits: z.number(),
    f1_diameter: z.number(),
    f1_axis_tilt_deg: z.number(),
    f1_center_y: z.number(),
    c_ring_outer_diameter: z.number(),
    height: z.number(),
    y_min: z.number(),
    y_max: z.number(),
    bounding_radius: z.number(),
  }),
  completeness: z.record(z.string(), z.number()),
});
export type MoleculeMeta = z.infer<typeof MoleculeMetaSchema>;

export const ViewId = z.enum(["side", "top", "membrane"]);
export type ViewId = z.infer<typeof ViewId>;

/** A chapter is a data pack: entities + an authored tour. New chapter = new YAML, not new code. */
export const ChapterSchema = z.object({
  id: z.string(),
  title: z.string(),
  audience: z.string(),
  campbell_units: z.array(z.string()),
  entities: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      kind: z.enum(["molecule", "membrane", "organelle", "cell"]),
      scale_band: z.enum(["um", "nm", "angstrom"]),
      pack: z.string(),
      organism: z.string(),
      facts: z.string().optional(),
    }),
  ),
  tour: z.array(
    z.object({
      id: z.string(),
      entity: z.string(),
      view: ViewId,
      lod: z.number().int().min(0),
      title: z.string(),
      body: z.string(),
      predict: z
        .object({
          question: z.string(),
          options: z.array(z.string()).min(2),
          answer: z.number().int().min(0),
          reveal: z.string(),
        })
        .optional(),
    }),
  ),
});
export type Chapter = z.infer<typeof ChapterSchema>;
