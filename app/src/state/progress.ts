import { z } from "zod";

/**
 * What a learner has done, kept on this device only (localStorage "codex:v2"; nothing with
 * ?persist=0). No account, no server: the free app collects no personal data.
 *
 *   discovered  parts found, per entry
 *   visited     tour stops seen, per entry
 *   answers     the first answer to each predict-then-reveal question, per entry and stop
 *   cards       field-journal review cards (Leitner boxes), "part:<entry>:<part>" / "predict:<entry>:<stop>"
 *   explained   how the learner graded their own explanation (missed, partly, got it), per entry and stop
 *   done        the day each entry's recap was first reached, per entry
 *   last        where the learner was last: entry, tour stop id, day
 *   settings    the second language shown beside the first (bilingual mode), reading level, coach marks seen
 *
 * Safe by construction:
 * - Each slice is validated on its own, so one damaged slice does not wipe the rest.
 * - Anything unreadable is copied to "codex:v2:corrupt" before it can be overwritten.
 * - Every write re-reads storage and applies the change to that, so two open tabs never
 *   undo each other.
 * - Unknown data is never dropped. A slice this version doesn't know, and a field it doesn't
 *   know inside an answer, a card, `last` or the settings, is kept as it is and written back,
 *   so a tab still running an older build can't erase what a newer one stored.
 * - Version 1 (discoveries only) is read once and carried over.
 */

export const PROGRESS_KEY = "codex:v2";
const LEGACY_KEY = "codex:v1";
const CORRUPT_KEY = "codex:v2:corrupt";

const int = z.number().int();
const Answer = z.looseObject({
  key: z.string(),
  /** The option chosen; -1 for checks that are not one choice (their answer is in `picks`). */
  choice: int,
  correct: z.boolean(),
  day: int,
  /** How sure the learner said they were: 0 guessing, 1 fairly sure, 2 certain. */
  conf: z.union([z.literal(0), z.literal(1), z.literal(2)]).optional(),
  /** The options picked, in order, by checks that take several. */
  picks: z.array(int).optional(),
  /** Attempts made at the check. */
  tries: int.optional(),
});
/** A self-graded explanation. What the learner wrote is never stored: only how they graded it. */
const Explained = z.looseObject({
  key: z.string(),
  /** 0 missed, 1 partly, 2 got it. */
  grade: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  day: int,
});
const Card = z.looseObject({ box: int.min(0), due: int });
const Last = z.looseObject({ entry: z.string(), stop: z.string(), day: int });
const Settings = z.looseObject({
  second: z.string().optional(),
  level: z.enum(["plain", "standard", "deep"]).optional(),
  /** Coach marks seen so far. */
  coach: int.optional(),
});
const byEntry = <T extends z.ZodType>(item: T) => z.record(z.string(), item);

const SLICES = {
  discovered: byEntry(z.array(z.string())),
  visited: byEntry(z.array(z.string())),
  answers: byEntry(z.record(z.string(), Answer)),
  explained: byEntry(z.record(z.string(), Explained)),
  cards: z.record(z.string(), Card),
  done: byEntry(int),
  last: Last,
  settings: Settings,
};
const known = (slice: string): slice is keyof typeof SLICES => Object.hasOwn(SLICES, slice);

export type Answer = z.infer<typeof Answer>;
export type Explained = z.infer<typeof Explained>;
export type Card = z.infer<typeof Card>;
export type Last = z.infer<typeof Last>;
export type Settings = z.infer<typeof Settings>;

export interface Progress {
  discovered: Record<string, string[]>;
  visited: Record<string, string[]>;
  answers: Record<string, Record<string, Answer>>;
  explained: Record<string, Record<string, Explained>>;
  cards: Record<string, Card>;
  done: Record<string, number>;
  last?: Last;
  settings: Settings;
  /** Slices written by a newer version that this one doesn't know: kept verbatim, written back. */
  [slice: string]: unknown;
}

export const emptyProgress = (): Progress => ({
  discovered: {}, visited: {}, answers: {}, explained: {}, cards: {}, done: {}, settings: {},
});

/** Days since 1970 (UTC): review cards are due on a day, not at an instant. */
export const today = () => Math.floor(Date.now() / 86_400_000);

/** Days until a card in box n comes back (Leitner): same day, 1, 3, 7, 21. */
export const INTERVALS = [0, 1, 3, 7, 21];

export const partCard = (entry: string, part: string) => `part:${entry}:${part}`;
export const predictCard = (entry: string, stop: string) => `predict:${entry}:${stop}`;

/** How many review cards are due by `day`, per entry (read from the card ids above). */
export function dueByEntry(p: Progress, day = today()): Map<string, number> {
  const due = new Map<string, number>();
  for (const [id, card] of Object.entries(p.cards)) {
    const entry = id.split(":")[1];
    if (entry && card.due <= day) due.set(entry, (due.get(entry) ?? 0) + 1);
  }
  return due;
}

/**
 * Parse stored data slice by slice; `damaged` if any slice had to be dropped. Slices this
 * version doesn't know are kept as they are (all but `v`, the format version, rewritten on save).
 */
export function parseProgress(data: unknown): { progress: Progress; damaged: boolean } {
  const progress = emptyProgress();
  let damaged = typeof data !== "object" || data === null || Array.isArray(data);
  const record = (damaged ? {} : data) as Record<string, unknown>;
  for (const [name, value] of Object.entries(record)) {
    if (value === undefined || name === "v") continue;
    if (!known(name)) {
      progress[name] = value;
      continue;
    }
    const r = SLICES[name].safeParse(value);
    if (r.success) (progress as Record<string, unknown>)[name] = r.data;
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
 * A change spreads the progress it is given (`{ ...p, cards }`), so unknown slices ride along.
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

/**
 * Union of two progress records (importing a file): nothing already done is lost. Where both
 * hold something, `a` (this device) wins, except that a card keeps the higher box, an entry
 * keeps the earliest day it was done, and `last` is whichever is more recent.
 */
export function mergeProgress(a: Progress, b: Progress): Progress {
  const union = (x: Record<string, string[]>, y: Record<string, string[]>) => {
    const out = { ...x };
    for (const [k, v] of Object.entries(y)) out[k] = [...new Set([...(out[k] ?? []), ...v])];
    return out;
  };
  const answers = { ...a.answers };
  for (const [entry, stops] of Object.entries(b.answers)) answers[entry] = { ...stops, ...(answers[entry] ?? {}) };
  const explained = { ...a.explained };
  for (const [entry, stops] of Object.entries(b.explained)) explained[entry] = { ...stops, ...(explained[entry] ?? {}) };
  const cards = { ...a.cards };
  for (const [id, card] of Object.entries(b.cards)) {
    const mine = cards[id];
    if (!mine || card.box > mine.box) cards[id] = card;
  }
  const done = { ...b.done };
  for (const [entry, day] of Object.entries(a.done)) done[entry] = Math.min(day, done[entry] ?? day);
  const last = a.last && b.last ? (b.last.day > a.last.day ? b.last : a.last) : (a.last ?? b.last);
  const unknown = (p: Progress) => Object.fromEntries(Object.entries(p).filter(([name]) => !known(name)));
  return {
    ...unknown(b),
    ...unknown(a),
    discovered: union(a.discovered, b.discovered),
    visited: union(a.visited, b.visited),
    answers,
    explained,
    cards,
    done,
    ...(last ? { last } : {}),
    settings: { ...b.settings, ...a.settings },
  };
}

/**
 * How many labelled parts of an entry have been found (Contents counts them against the
 * index's `counts.parts`). Finding a labelled part starts its review card, so they are the
 * found parts that have one; finding an unlabelled one (an ion) doesn't.
 */
export const labelledFound = (p: Progress, entry: string): number =>
  (p.discovered[entry] ?? []).filter((part) => p.cards[partCard(entry, part)] !== undefined).length;

/**
 * Review cards due by `day`, counted per entry (only the entries in `entries`, when given).
 * A question card counts once its question has an answer. This reads progress alone: a card
 * whose part or question has since left its entry still counts here; the review session,
 * which has the entry's page, skips it.
 */
export function dueByEntry(p: Progress, entries?: Iterable<string>, day = today()): Map<string, number> {
  const only = entries ? new Set(entries) : null;
  const due = new Map<string, number>();
  for (const [id, card] of Object.entries(p.cards)) {
    const [kind, entry, target] = id.split(":");
    if (card.due > day || (only && !only.has(entry))) continue;
    if (kind === "predict" ? !p.answers[entry]?.[target] : kind !== "part") continue;
    due.set(entry, (due.get(entry) ?? 0) + 1);
  }
  return due;
}

/** How many review cards are due by `day` across every entry (or only those in `entries`): "3 cards to review". */
export function dueCount(p: Progress, entries?: Iterable<string>, day = today()): number {
  let n = 0;
  for (const k of dueByEntry(p, entries, day).values()) n += k;
  return n;
}

/** The day the next card not yet due comes back, or null when none is waiting. */
export function nextDueDay(p: Progress, day = today()): number | null {
  const later = Object.values(p.cards).map((c) => c.due).filter((d) => d > day);
  return later.length ? Math.min(...later) : null;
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
