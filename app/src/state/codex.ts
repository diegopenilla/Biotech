import { create } from "zustand";
import type { CodexIndex, Entry } from "../content/schema";
import type { Cut } from "../render/cut";
import {
  commitProgress, INTERVALS, mergeProgress, partCard, predictCard, PROGRESS_KEY, readProgress, today, type Progress,
} from "./progress";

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
  /** The learner's cut plane (render/cut.ts), or null; it replaces a slice view's own clip. */
  cut: Cut | null;
}

/** How the specimen is drawn: shaded (soft light, ambient occlusion, depth haze) or as a flat ink illustration. */
export type Look = "shaded" | "illustration";
export const LOOKS: readonly Look[] = ["shaded", "illustration"];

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
  /** What the learner has done on this device (state/progress.ts). */
  progress: Progress;
  /** The field journal's review session is open (labels and part names are hidden). */
  reviewing: boolean;
  /** This entry in the learner's second language (bilingual mode), or null. */
  alt: Entry | null;
  keyOpen: boolean;
  /** True while the user drags the camera; labels hide and re-ink when it settles. */
  orbiting: boolean;
  /** Bumped by keyboard orbiting: turn the camera by (az, el) degrees. */
  nudge: { az: number; el: number; nonce: number } | null;
  /** Drawing style; a preference, so Reset and tour stops leave it alone. */
  look: Look;

  setVariant(v: string): void;
  setView(v: string): void;
  setLod(l: number): void;
  setCam(c: Cam | null): void;
  setCut(c: Cut | null): void;
  setLook(l: Look): void;
  /** Go to a tour stop: marks it visited and records it as `last` in the progress. */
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
  /** Forget this entry's discoveries, visits, answers, review cards and done day (here and in this device's storage). */
  resetProgress(): void;
  /** Record the first answer to a tour stop's question (later answers don't replace it). */
  answer(stop: string, key: string, choice: number, correct: boolean): void;
  /** Move a review card to its next box (right) or back to the first (wrong). */
  grade(card: string, correct: boolean): void;
  setReviewing(on: boolean): void;
  /** Add another device's progress (from an exported file) to this one's. */
  mergeProgress(p: Progress): void;
  /** The second language shown beside the page's (null: none). */
  setSecondLanguage(lang: string | null): void;
  setAlt(alt: Entry | null): void;
}

export type CodexStore = ReturnType<typeof createCodexStore>;

/** The framing a learner returns to with Reset: the current tour stop, default organism. */
export function baseline(entry: Entry, stop: number): ViewState {
  const s = entry.tour[stop];
  return { variant: entry.default_variant, view: s?.view ?? entry.default_view, lod: s?.lod ?? 0, cam: null, cut: null };
}

export function isAtBaseline(s: CodexState): boolean {
  const b = baseline(s.entry, s.stop);
  return s.variant === b.variant && s.view === b.view && s.lod === b.lod && s.cam === null && s.cut === null &&
    s.selected === null;
}

export function createCodexStore(
  index: CodexIndex,
  entry: Entry,
  initial: Partial<ViewState & { stop: number; reviewing: boolean; look: Look }>,
  persist: boolean,
) {
  let nonce = 0;
  const stop = Math.min(Math.max(initial.stop ?? 0, 0), Math.max(entry.tour.length - 1, 0));
  const base = baseline(entry, stop);
  // Arriving at a stop marks it visited and remembers it as where the learner was last.
  const visit = (p: Progress, i: number): Progress => {
    const id = entry.tour[i]?.id;
    const seen = p.visited[entry.id] ?? [];
    const here = { ...p, last: { entry: entry.id, stop: id ?? "", day: today() } };
    return !id || seen.includes(id) ? here : { ...here, visited: { ...p.visited, [entry.id]: [...seen, id] } };
  };
  const store = create<CodexState>()((set, get) => {
    const commit = (change: (p: Progress) => Progress) => set({ progress: commitProgress(persist, get().progress, change) });
    return {
    index,
    entry,
    stop,
    variant: initial.variant ?? base.variant,
    view: initial.view ?? base.view,
    lod: initial.lod ?? base.lod,
    cam: initial.cam ?? null,
    cut: initial.cut ?? null,
    look: initial.look ?? "shaded",
    hovered: null,
    selected: null,
    focus: null,
    pulse: null,
    progress: readProgress(persist),
    reviewing: initial.reviewing ?? false,
    alt: null,
    keyOpen: false,
    orbiting: false,
    nudge: null,

    setVariant: (variant) => set({ variant }),
    setView: (view) => set({ view, cam: null }),
    setLod: (lod) => set({ lod }),
    setCam: (cam) => set({ cam }),
    setCut: (cut) => set({ cut }),
    setLook: (look) => set({ look }),
    goToStop: (i) => {
      set({ stop: i, ...baseline(get().entry, i), selected: null });
      commit((p) => visit(p, i));
    },
    hover: (part) => {
      if (get().hovered !== part) set({ hovered: part });
    },
    select: (part) => {
      if (!part) return set({ selected: null });
      set({ selected: part, pulse: { part, nonce: ++nonce } });
      if (get().reviewing || get().progress.discovered[entry.id]?.includes(part)) return;
      // A discovery also starts a field-journal card for that part (if it is one with a label).
      const labelled = entry.parts.find((p) => p.id === part)?.label ?? false;
      commit((p) => {
        const found = p.discovered[entry.id] ?? [];
        if (found.includes(part)) return p;
        const id = partCard(entry.id, part);
        return {
          ...p,
          discovered: { ...p.discovered, [entry.id]: [...found, part] },
          cards: labelled && !p.cards[id] ? { ...p.cards, [id]: { box: 0, due: today() + 1 } } : p.cards,
        };
      });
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
      commit((p) => {
        const drop = <T,>(r: Record<string, T>) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== entry.id));
        const mine = (id: string) => id.split(":")[1] === entry.id;
        return {
          ...p,
          discovered: drop(p.discovered),
          visited: drop(p.visited),
          answers: drop(p.answers),
          cards: Object.fromEntries(Object.entries(p.cards).filter(([id]) => !mine(id))),
          done: drop(p.done),
        };
      });
      set({ selected: null });
    },
    answer: (stopId, key, choice, correct) =>
      commit((p) => {
        const mine = p.answers[entry.id] ?? {};
        if (mine[stopId]?.key === key) return p; // the first answer is the one that counts
        const id = predictCard(entry.id, stopId);
        return {
          ...p,
          answers: { ...p.answers, [entry.id]: { ...mine, [stopId]: { key, choice, correct, day: today() } } },
          cards: { ...p.cards, [id]: { box: correct ? 1 : 0, due: today() + (correct ? INTERVALS[1] : 1) } },
        };
      }),
    grade: (card, correct) =>
      commit((p) => {
        const box = correct ? Math.min((p.cards[card]?.box ?? 0) + 1, INTERVALS.length - 1) : 0;
        // The card's other fields (written by a newer version, perhaps) stay as they are.
        return { ...p, cards: { ...p.cards, [card]: { ...p.cards[card], box, due: today() + (correct ? INTERVALS[box] : 0) } } };
      }),
    setReviewing: (reviewing) => set({ reviewing, selected: null, hovered: null }),
    mergeProgress: (other) => commit((p) => mergeProgress(p, other)),
    setSecondLanguage: (lang) =>
      commit((p) => {
        const { second: _, ...settings } = p.settings; // the other settings stay
        return { ...p, settings: lang ? { ...settings, second: lang } : settings };
      }),
    setAlt: (alt) => set({ alt }),
    };
  });
  // The page counts as visiting the stop it opens on, and becomes where the learner was last.
  store.setState({ progress: commitProgress(persist, store.getState().progress, (p) => visit(p, stop)) });
  // Another tab changed this device's progress: show it here too.
  if (persist) {
    window.addEventListener("storage", (e) => {
      if (e.key === PROGRESS_KEY) store.setState({ progress: readProgress(true) });
    });
  }
  return store;
}
