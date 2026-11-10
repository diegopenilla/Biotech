import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import { BasesSchema, CodexIndexSchema, EntrySchema, MoleculeMetaSchema, SequenceSchema } from "../src/content/schema";
import { REPO } from "./helpers";

/** The JSON Schemas the pipeline validates against must be a fresh export of the app's zod schemas. */
const schemas: Record<string, z.ZodType> = {
  "codex-index": CodexIndexSchema,
  entry: EntrySchema,
  "molecule-meta": MoleculeMetaSchema,
  sequence: SequenceSchema,
  bases: BasesSchema,
};

for (const [name, schema] of Object.entries(schemas)) {
  test(`content/schema/${name}.schema.json is current (npm run schema)`, () => {
    const committed = JSON.parse(readFileSync(resolve(REPO, "content/schema", `${name}.schema.json`), "utf8"));
    expect(committed).toEqual(JSON.parse(JSON.stringify(z.toJSONSchema(schema, { target: "draft-2020-12", io: "input" }))));
  });
}
