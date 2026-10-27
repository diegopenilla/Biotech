import {
  CodexIndexSchema,
  EntrySchema,
  MoleculeMetaSchema,
  type CodexIndex,
  type Entry,
  type MoleculeMeta,
} from "./schema";

/** Everything the app shows is compiled JSON under public/ (see pipeline/atlas_pipeline/compile.py). */
export const asset = (path: string) => `${import.meta.env.BASE_URL}${path}`;

async function getJson(path: string): Promise<unknown> {
  const res = await fetch(asset(path));
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}

export async function loadIndex(): Promise<CodexIndex> {
  return CodexIndexSchema.parse(await getJson("codex/index.json"));
}

export async function loadEntry(id: string): Promise<Entry> {
  return EntrySchema.parse(await getJson(`codex/${id}.json`));
}

export async function loadMeta(packPath: string): Promise<MoleculeMeta> {
  return MoleculeMetaSchema.parse(await getJson(`${packPath}meta.json`));
}
