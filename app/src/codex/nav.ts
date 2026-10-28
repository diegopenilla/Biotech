import type { CodexIndex } from "../content/schema";

export type IndexEntry = CodexIndex["entries"][number];

export interface EntryGroup {
  id: string;
  /** The chapter's (or course unit's) title; null for the entries outside every chapter. */
  title: string | null;
  entries: IndexEntry[];
}

const byNumber = (a: IndexEntry, b: IndexEntry) => a.number - b.number;

/**
 * The codex in reading order: each chapter in zoom order, then the entries no chapter holds,
 * by number. The Contents lists it this way, and previous/next pages through it.
 */
export function chapterGroups(index: CodexIndex): EntryGroup[] {
  const byId = new Map(index.entries.map((e) => [e.id, e]));
  const inChapter = new Set(index.chapters.flatMap((c) => c.entries));
  const rest = index.entries.filter((e) => !inChapter.has(e.id)).sort(byNumber);
  return [
    ...index.chapters.map((c) => ({
      id: c.id,
      title: c.title,
      entries: c.entries.map((id) => byId.get(id)).filter((e) => e !== undefined),
    })),
    ...(rest.length ? [{ id: "more", title: null, entries: rest }] : []),
  ];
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

/** The chapter an entry belongs to (the first, if several list it). */
export function chapterOf(index: CodexIndex, id: string): CodexIndex["chapters"][number] | undefined {
  return index.chapters.find((c) => c.entries.includes(id));
}

/**
 * The entries before and after this one in reading order, skipping those not drawn yet.
 * At a chapter's end, "next" carries on into the following chapter, as a book does.
 */
export function neighbours(index: CodexIndex, id: string): { prev?: IndexEntry; next?: IndexEntry } {
  const seen = new Set<string>();
  const order = chapterGroups(index)
    .flatMap((g) => g.entries)
    .filter((e) => !seen.has(e.id) && seen.add(e.id));
  const at = order.findIndex((e) => e.id === id);
  if (at < 0) return {};
  const ready = (e: IndexEntry) => e.status === "available";
  return {
    prev: order.slice(0, at).reverse().find(ready),
    next: order.slice(at + 1).find(ready),
  };
}
