import { create } from "zustand";
import { z } from "zod";
import type { CodexIndex, Entry } from "../content/schema";

/** Camera relative to a target, in the molecule's frame: degrees and Ångström. */
export interface Cam {
  az: number;
  el: number;
  dist: number;
  target: [number, number, number];
}

export interface ViewState {
  variant: string;
  view: string;
  lod: number;
  cam: Cam | null; // null = the view's own framing
}

export interface CodexState extends ViewState {
  index: CodexIndex;
  entry: Entry;
  stop: number;
  hovered: string | null;
  selected: string | null;
  /** Bumped when a part should be framed by the camera (e.g. a live word was clicked). */
  focus: { part: string; nonce: number } | null;
  /** Bumped when a part should pulse twice. */
  pulse: { part: string; nonce: number } | null;
  discovered: Record<string, string[]>;
  keyOpen: boolean;
  /** True while the user drags the camera; labels hide and re-ink when it settles. */
  orbiting: boolean;
  /** Bumped by keyboard orbiting: turn the camera by (az, el) degrees. */
  nudge: { az: number; el: number; nonce: number } | null;

  setVariant(v: string): void;
  setView(v: string): void;
  setLod(l: number): void;
  setCam(c: Cam | null): void;
  goToStop(i: number): void;
  hover(part: string | null): void;
  select(part: string | null): void;
  /** Select a part, or clear the selection when that part is already selected. */
  toggle(part: string): void;
  frame(part: string): void;
  toggleKey(open?: boolean): void;
  setOrbiting(o: boolean): void;
  turn(az: number, el: number): void;
  reset(): void;
  /** Forget this entry's discoveries (here and in this device's storage). */
  resetProgress(): void;
}

export type CodexStore = ReturnType<typeof createCodexStore>;

const STORAGE_KEY = "codex:v1";
const Persisted = z.object({ discovered: z.record(z.string(), z.array(z.string())) });

function readPersisted(enabled: boolean): Record<string, string[]> {
  if (!enabled) return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? Persisted.parse(JSON.parse(raw)).discovered : {};
  } catch {
    return {};
  }
}

function writePersisted(enabled: boolean, discovered: Record<string, string[]>) {
  if (!enabled) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ discovered }));
  } catch {
    // storage unavailable (private mode, blocked): discoveries just aren't kept
  }
}

/** The framing a learner returns to with Reset: the current tour stop, default organism. */
export function baseline(entry: Entry, stop: number): ViewState {
  const s = entry.tour[stop];
  return { variant: entry.default_variant, view: s?.view ?? entry.default_view, lod: s?.lod ?? 0, cam: null };
}

export function isAtBaseline(s: CodexState): boolean {
  const b = baseline(s.entry, s.stop);
  return s.variant === b.variant && s.view === b.view && s.lod === b.lod && s.cam === null && s.selected === null;
}

export function createCodexStore(index: CodexIndex, entry: Entry, initial: Partial<ViewState & { stop: number }>, persist: boolean) {
  let nonce = 0;
  const stop = Math.min(Math.max(initial.stop ?? 0, 0), Math.max(entry.tour.length - 1, 0));
  const base = baseline(entry, stop);
  return create<CodexState>()((set, get) => ({
    index,
    entry,
    stop,
    variant: initial.variant ?? base.variant,
    view: initial.view ?? base.view,
    lod: initial.lod ?? base.lod,
    cam: initial.cam ?? null,
    hovered: null,
    selected: null,
    focus: null,
    pulse: null,
    discovered: readPersisted(persist),
    keyOpen: false,
    orbiting: false,
    nudge: null,

    setVariant: (variant) => set({ variant }),
    setView: (view) => set({ view, cam: null }),
    setLod: (lod) => set({ lod }),
    setCam: (cam) => set({ cam }),
    goToStop: (i) => set({ stop: i, ...baseline(get().entry, i), selected: null }),
    hover: (part) => {
      if (get().hovered !== part) set({ hovered: part });
    },
    select: (part) => {
      const { entry, discovered } = get();
      if (!part) return set({ selected: null });
      const found = discovered[entry.id] ?? [];
      const next = found.includes(part) ? discovered : { ...discovered, [entry.id]: [...found, part] };
      if (next !== discovered) writePersisted(persist, next);
      set({ selected: part, discovered: next, pulse: { part, nonce: ++nonce } });
    },
    toggle: (part) => get().select(get().selected === part ? null : part),
    frame: (part) => {
      get().select(part);
      set({ focus: { part, nonce: ++nonce } });
    },
    toggleKey: (open) => set((s) => ({ keyOpen: open ?? !s.keyOpen })),
    setOrbiting: (orbiting) => set({ orbiting }),
    turn: (az, el) => set({ nudge: { az, el, nonce: ++nonce } }),
    reset: () => set({ ...baseline(get().entry, get().stop), selected: null, hovered: null }),
    resetProgress: () => {
      const { entry, discovered } = get();
      const next = { ...discovered };
      delete next[entry.id];
      writePersisted(persist, next);
      set({ discovered: next, selected: null });
    },
  }));
}
