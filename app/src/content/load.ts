import { parse } from "yaml";
import chapterYaml from "../../../content/chapters/powerhouse/chapter.yaml?raw";
import paletteYaml from "../../../content/palette.yaml?raw";
import factsYaml from "../../../content/facts/atp_synthase.yaml?raw";
import { ChapterSchema, MoleculeMetaSchema, PaletteSchema, type MoleculeMeta } from "./schema";

export const palette = PaletteSchema.parse(parse(paletteYaml));
export const chapter = ChapterSchema.parse(parse(chapterYaml));

type Fact = { value?: number; unit?: string; tolerance?: number; statement: string;
  by_organism?: Record<string, { value: number }> };
export const facts = (parse(factsYaml) as { facts: Record<string, Fact> }).facts;

export async function loadMeta(packId: string): Promise<MoleculeMeta> {
  const res = await fetch(`${import.meta.env.BASE_URL}packs/${packId}/meta.json`);
  if (!res.ok) throw new Error(`meta.json for ${packId}: HTTP ${res.status}`);
  return MoleculeMetaSchema.parse(await res.json());
}

/** sRGB hex -> [r, g, b] in 0..1, passed to shaders untouched (the canvas runs in `linear` mode). */
export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
