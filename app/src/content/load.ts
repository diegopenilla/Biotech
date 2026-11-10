import {
  CodexIndexSchema,
  EntrySchema,
  MoleculeMetaSchema,
  BasesSchema,
  SequenceSchema,
  type Bases,
  type CodexIndex,
  type Entry,
  type MoleculeMeta,
  type Sequence,
} from "./schema";

/**
 * Everything the app shows is compiled under public/ (see pipeline/atlas_pipeline/compile.py).
 * The build id in the query keeps a browser from mixing cached JSON or packs from an older
 * deploy with this build's code (a schema bump would otherwise fail to parse).
 */
export const asset = (path: string) => `${import.meta.env.BASE_URL}${path}?v=${__BUILD_ID__}`;

async function getJson(path: string): Promise<unknown> {
  const res = await fetch(asset(path));
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}

/** The codex in one language: registry, palette, scale landmarks and the languages on offer. */
export async function loadIndex(lang: string): Promise<CodexIndex> {
  return CodexIndexSchema.parse(await getJson(`codex/${lang}/index.json`));
}

/** One entry's page in one language (untranslated text falls back to English, listed in `i18n`). */
export async function loadEntry(id: string, lang: string): Promise<Entry> {
  return EntrySchema.parse(await getJson(`codex/${lang}/${id}.json`));
}

export async function loadMeta(packPath: string): Promise<MoleculeMeta> {
  return MoleculeMetaSchema.parse(await getJson(`${packPath}meta.json`));
}

/** The gene bound to a pack (seq.json), for packs whose meta names one. */
export async function loadSequence(packPath: string, file: string): Promise<Sequence> {
  return SequenceSchema.parse(await getJson(`${packPath}${file}`));
}

/** The base pairs of a duplex (bases.json), for packs whose meta names them. */
export async function loadBases(packPath: string, file: string): Promise<Bases> {
  return BasesSchema.parse(await getJson(`${packPath}${file}`));
}
