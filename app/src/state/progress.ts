import { z } from "zod";

/**
 * What a learner has done, kept on this device only (localStorage "codex:v2"; nothing with
 * ?persist=0). No account, no server: the free app collects no personal data.
 *
 *   discovered  parts found, per entry
 *   visited     tour stops seen, per entry
 *   answers     the first answer to each predict-then-reveal question, per entry and stop
 *   cards       field-journal review cards (Leitner boxes), "part:<entry>:<part>" / "predict:<entry>:<stop>"
 *   settings    the second language shown beside the first (bilingual mode)
 *
 * Safe by construction:
 * - Each slice is validated on its own, so one damaged slice does not wipe the rest.
 * - Anything unreadable is copied to "codex:v2:corrupt" before it can be overwritten.
 * - Every write re-reads storage and applies the change to that, so two open tabs never
 *   undo each other.
 * - Version 1 (discoveries only) is read once and carried over.
 */

export const PROGRESS_KEY = "codex:v2";
const LEGACY_KEY = "codex:v1";
const CORRUPT_KEY = "codex:v2:corrupt";

const Answer = z.object({ key: z.string(), choice: z.number().int(), correct: z.boolean(), day: z.number().int() });
const Card = z.object({ box: z.number().int().min(0), due: z.number().int() });
const byEntry = <T extends z.ZodType>(item: T) => z.record(z.string(), item);

const SLICES = {
  discovered: byEntry(z.array(z.string())),
  visited: byEntry(z.array(z.string())),
  answers: byEntry(z.record(z.string(), Answer)),
  cards: z.record(z.string(), Card),
  settings: z.object({ second: z.string().optional() }),
};

export interface Progress {
  discovered: Record<string, string[]>;
  visited: Record<string, string[]>;
  answers: Record<string, Record<string, z.infer<typeof Answer>>>;
  cards: Record<string, z.infer<typeof Card>>;
  settings: { second?: string };
}
export type Answer = z.infer<typeof Answer>;
export type Card = z.infer<typeof Card>;

export const emptyProgress = (): Progress => ({ discovered: {}, visited: {}, answers: {}, cards: {}, settings: {} });

/** Days since 1970 (UTC): review cards are due on a day, not at an instant. */
export const today = () => Math.floor(Date.now() / 86_400_000);

/** Days until a card in box n comes back (Leitner): same day, 1, 3, 7, 21. */
export const INTERVALS = [0, 1, 3, 7, 21];

export const partCard = (entry: string, part: string) => `part:${entry}:${part}`;
export const predictCard = (entry: string, stop: string) => `predict:${entry}:${stop}`;

/** Parse stored data slice by slice; `damaged` if any slice had to be dropped. */
export function parseProgress(data: unknown): { progress: Progress; damaged: boolean } {
  const progress = emptyProgress();
  let damaged = typeof data !== "object" || data === null;
  const record = (damaged ? {} : data) as Record<string, unknown>;
  for (const [name, schema] of Object.entries(SLICES)) {
    if (record[name] === undefined) continue;
    const r = schema.safeParse(record[name]);
    if (r.success) (progress as unknown as Record<string, unknown>)[name] = r.data;
    else damaged = true;
  }
  return { progress, damaged };
}

function backup(raw: string) {
  try {
    if (localStorage.getItem(CORRUPT_KEY) === null) localStorage.setItem(CORRUPT_KEY, raw);
  } catch {
    // storage unavailable: nothing to protect
  }
}

/** This device's progress (empty when storage is off or unavailable). */
export function readProgress(enabled: boolean): Progress {
  if (!enabled) return emptyProgress();
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (raw === null) return fromLegacy();
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch {
      backup(raw);
      return emptyProgress();
    }
    const { progress, damaged } = parseProgress(data);
    if (damaged) backup(raw);
    return progress;
  } catch {
    return emptyProgress();
  }
}

function fromLegacy(): Progress {
  const progress = emptyProgress();
  const raw = localStorage.getItem(LEGACY_KEY);
  if (raw === null) return progress;
  try {
    const r = SLICES.discovered.safeParse(JSON.parse(raw).discovered);
    if (r.success) progress.discovered = r.data;
  } catch {
    // an unreadable v1 record has nothing worth carrying over
  }
  return progress;
}

/**
 * Apply a change: to what is stored now (another tab may have written since this page read
 * it), or to `memory` when storage is off. Returns the new progress for the page to show.
 */
export function commitProgress(enabled: boolean, memory: Progress, change: (p: Progress) => Progress): Progress {
  if (!enabled) return change(memory);
  const next = change(readProgress(true));
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({ v: 2, ...next }));
  } catch {
    // storage full or blocked: the page keeps the progress until it closes
  }
  return next;
}

/** Union of two progress records (importing a file): nothing already done is lost. */
export function mergeProgress(a: Progress, b: Progress): Progress {
  const union = (x: Record<string, string[]>, y: Record<string, string[]>) => {
    const out = { ...x };
    for (const [k, v] of Object.entries(y)) out[k] = [...new Set([...(out[k] ?? []), ...v])];
    return out;
  };
  const answers = { ...a.answers };
  for (const [entry, stops] of Object.entries(b.answers)) answers[entry] = { ...stops, ...(answers[entry] ?? {}) };
  const cards = { ...a.cards };
  for (const [id, card] of Object.entries(b.cards)) {
    const mine = cards[id];
    if (!mine || card.box > mine.box) cards[id] = card;
  }
  return {
    discovered: union(a.discovered, b.discovered),
    visited: union(a.visited, b.visited),
    answers,
    cards,
    settings: { ...b.settings, ...a.settings },
  };
}

/** A file a learner can keep or move to another device (no account needed). */
export const EXPORT_FORMAT = "atlas.progress/1";

export function exportProgress(p: Progress): string {
  return JSON.stringify({ format: EXPORT_FORMAT, exported: new Date().toISOString().slice(0, 10), progress: p }, null, 1);
}

export function importProgress(text: string): Progress | null {
  try {
    const data = JSON.parse(text);
    if (data?.format !== EXPORT_FORMAT) return null;
    const { progress } = parseProgress(data.progress);
    return progress;
  } catch {
    return null;
  }
}
