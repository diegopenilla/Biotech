/**
 * Export the app's zod schemas for compiled content as JSON Schema, so the Python
 * pipeline can validate what it writes against exactly what the app accepts.
 *
 *   npm run schema        (node --experimental-strip-types scripts/export-schema.ts)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { BasesSchema, CodexIndexSchema, EntrySchema, MoleculeMetaSchema, SequenceSchema } from "../src/content/schema.ts";

const out = resolve(dirname(fileURLToPath(import.meta.url)), "../../content/schema");
mkdirSync(out, { recursive: true });

const schemas: Record<string, z.ZodType> = {
  "codex-index": CodexIndexSchema,
  entry: EntrySchema,
  "molecule-meta": MoleculeMetaSchema,
  sequence: SequenceSchema,
  bases: BasesSchema,
};
for (const [name, schema] of Object.entries(schemas)) {
  const json = z.toJSONSchema(schema, { target: "draft-2020-12", io: "input" });
  writeFileSync(resolve(out, `${name}.schema.json`), JSON.stringify(json, null, 1) + "\n");
  console.log(`wrote content/schema/${name}.schema.json`);
}
