import type { CodexIndex } from "../content/schema";

export type IndexEntry = CodexIndex["entries"][number];

export interface EntryGroup {
  id: string;
  /** The chapter's (or course unit's) title; null for the entries outside every chapter. */
  title: string | null;
  /** A chapter's one-line summary. */
  summary?: string;
  entries: IndexEntry[];
}

export interface UnitGroup {
  id: string;
  title: string;
  /** 1-based position in the course. */
  number: number;
  chapters: EntryGroup[];
}

const byNumber = (a: IndexEntry, b: IndexEntry) => a.number - b.number;

/**
 * The codex's units in course order, each with its chapters, each chapter's entries in zoom
 * order. The pipeline places every entry in exactly one chapter and every chapter in one unit.
 */
export function unitGroups(index: CodexIndex): UnitGroup[] {
  const byId = new Map(index.entries.map((e) => [e.id, e]));
  const chapters = new Map(index.chapters.map((c) => [c.id, c]));
  return index.units.map((u, i) => ({
    id: u.id,
    title: u.title,
    number: i + 1,
    chapters: u.chapters
      .map((id) => chapters.get(id))
      .filter((c) => c !== undefined)
      .map((c) => ({
        id: c.id,
        title: c.title,
        summary: c.summary,
        entries: c.entries.map((id) => byId.get(id)).filter((e) => e !== undefined),
      })),
  }));
}

/**
 * The codex in reading order: unit by unit, each chapter in zoom order, then any entries no
 * chapter holds, by number. The Contents lists it this way, and previous/next pages through it.
 */
export function chapterGroups(index: CodexIndex): EntryGroup[] {
  const groups = unitGroups(index).flatMap((u) => u.chapters);
  const placed = new Set(groups.flatMap((g) => g.entries.map((e) => e.id)));
  const rest = index.entries.filter((e) => !placed.has(e.id)).sort(byNumber);
  return [...groups, ...(rest.length ? [{ id: "more", title: null, entries: rest }] : [])];
}

/** The unit a chapter belongs to. */
export function unitOf(index: CodexIndex, chapter: string): UnitGroup | undefined {
  return unitGroups(index).find((u) => u.chapters.some((c) => c.id === chapter));
}

/** Entries grouped by a course framework's units, then the ones not tagged for it. */
export function curriculumGroups(index: CodexIndex, framework: string): EntryGroup[] | null {
  const fw = index.curricula.find((c) => c.id === framework);
  if (!fw) return null;
  const tagged = fw.groups.map((g) => ({
    id: g.id,
    title: g.title,
    entries: index.entries.filter((e) => e.curriculum?.[fw.id]?.includes(g.id)).sort(byNumber),
  }));
  const untagged = index.entries.filter((e) => !e.curriculum?.[fw.id]?.length).sort(byNumber);
  return [...tagged, ...(untagged.length ? [{ id: "untagged", title: null, entries: untagged }] : [])];
}

/** Every entry once, in reading order (an entry two chapters list counts at the first). */
export function readingOrder(index: CodexIndex): IndexEntry[] {
  const seen = new Set<string>();
  return chapterGroups(index)
    .flatMap((g) => g.entries)
    .filter((e) => !seen.has(e.id) && seen.add(e.id));
}

/** The chapter an entry belongs to (the first, if several list it). */
export function chapterOf(index: CodexIndex, id: string): CodexIndex["chapters"][number] | undefined {
  return index.chapters.find((c) => c.entries.includes(id));
}

/**
 * The entries before and after this one in reading order, skipping those not drawn yet.
 * At a chapter's end, "next" carries on into the following chapter, as a book does.
 */
export function neighbours(index: CodexIndex, id: string): { prev?: IndexEntry; next?: IndexEntry } {
  const order = readingOrder(index);
  const at = order.findIndex((e) => e.id === id);
  if (at < 0) return {};
  const ready = (e: IndexEntry) => e.status === "available";
  return {
    prev: order.slice(0, at).reverse().find(ready),
    next: order.slice(at + 1).find(ready),
  };
}
