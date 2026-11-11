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

/**
 * Where the learner is in the entry's lesson: its opening (the hook; only when the entry has
 * one), a tour stop, or the recap at the end.
 */
export type Phase = "begin" | "tour" | "recap";
export const PHASES: readonly Phase[] = ["begin", "tour", "recap"];

/** Coach marks, one bit each in `settings.coach`: each is shown once on this device, then never again. */
export const COACH = { cut: 1 } as const;

/** One step of the lesson, in order: Begin (when there is a hook), each stop, then Recap. */
export type Step = { phase: "begin" } | { phase: "tour"; stop: number } | { phase: "recap" };

export function lessonSteps(entry: Entry): Step[] {
  return [
    ...(entry.hook ? [{ phase: "begin" } as const] : []),
    ...entry.tour.map((_, stop) => ({ phase: "tour", stop }) as const),
    { phase: "recap" } as const,
  ];
}

/** The index of the learner's step in `lessonSteps`. */
export function stepIndex(s: Pick<CodexState, "entry" | "phase" | "stop">): number {
  const steps = lessonSteps(s.entry);
  if (s.phase === "begin" && s.entry.hook) return 0;
  if (s.phase === "recap") return steps.length - 1;
  return steps.findIndex((x) => x.phase === "tour" && x.stop === s.stop);
}

export interface CodexState extends ViewState {
  index: CodexIndex;
  entry: Entry;
  stop: number;
  /** The lesson's opening, a tour stop (`stop`), or its recap. */
  phase: Phase;
  /** The model shows the stop's question's `observe` view (after answering), not the stop's own. */
  observing: boolean;
  /** Where the learner was last in this entry before this visit (to offer "continue"), if anywhere. */
  resume: number | null;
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
  /**
   * The reader under the specimen (a gene's codons, or a duplex's base pairs): opened or closed
   * by the learner or by a step, or null for the page's own default (`readerOpen`).
   */
  seqOpen: boolean | null;
  /** The codon pointed at in the reader or on the model, and the one picked (1-based, along the coding sequence). */
  codonHover: number | null;
  codon: number | null;
  /** Bumped when the camera should turn to face a codon's residue. */
  codonFocus: { codon: number; nonce: number } | null;

  setVariant(v: string): void;
  setView(v: string): void;
  setLod(l: number): void;
  setCam(c: Cam | null): void;
  setCut(c: Cut | null): void;
  setLook(l: Look): void;
  toggleSeq(open: boolean): void;
  hoverCodon(codon: number | null): void;
  /** Pick a codon (null lets go); `face` also turns the model so its residue faces the reader. */
  selectCodon(codon: number | null, face?: boolean): void;
  /** Go to a tour stop: marks it visited and records it as `last` in the progress. */
  goToStop(i: number): void;
  /** Go to a step of the lesson (`lessonSteps`); reaching the recap marks the entry done. */
  goToStep(k: number): void;
  /** The next or previous step of the lesson (the `n` and `p` keys). */
  nextStep(): void;
  prevStep(): void;
  /** Fly to the current stop's `observe` view (its question answered) and light its part. */
  observe(): void;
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
  /**
   * Record the first answer to a tour stop's question (later answers don't replace it), with how
   * sure the learner said they were (0 guessing, 1 fairly sure, 2 certain).
   */
  answer(stop: string, key: string, choice: number, correct: boolean, conf?: 0 | 1 | 2): void;
  /** Record how the learner graded their own explanation (0 missed, 1 partly, 2 got it); never what they wrote. */
  explain(stop: string, key: string, grade: 0 | 1 | 2): void;
  /** Move a review card to its next box (right) or back to the first (wrong). */
  grade(card: string, correct: boolean): void;
  setReviewing(on: boolean): void;
  /** Add another device's progress (from an exported file) to this one's. */
  mergeProgress(p: Progress): void;
  /** The second language shown beside the page's (null: none). */
  setSecondLanguage(lang: string | null): void;
  /** Remember that a coach mark (one bit of COACH) has been seen, so it is not shown again. */
  seeCoach(mark: number): void;
  setAlt(alt: Entry | null): void;
}

export type CodexStore = ReturnType<typeof createCodexStore>;

/**
 * The framing a learner returns to with Reset: the current tour stop, default organism; once
 * the stop's question is answered and its `observe` view shown, that view; on the recap, the
 * entry's own opening view.
 */
export function baseline(entry: Entry, stop: number, observing = false, phase: Phase = "tour"): ViewState {
  if (phase === "recap") {
    return { variant: entry.default_variant, view: entry.default_view, lod: 0, cam: null, cut: null };
  }
  const s = entry.tour[stop];
  const o = observing ? s?.predict?.observe : undefined;
  return {
    variant: o?.variant ?? entry.default_variant,
    view: o?.view ?? s?.view ?? entry.default_view,
    lod: o?.lod ?? s?.lod ?? 0,
    cam: null,
    cut: null,
  };
}

/**
 * Whether the reader under the specimen is open. Left to itself it is open on a gene's own
 * page and wherever the model's bases can be read (`hasBases`), except while a question whose
 * answer the reader shows is still unanswered: then it waits for the answer.
 */
export function readerState(
  s: Pick<CodexState, "seqOpen" | "entry" | "phase" | "stop" | "observing" | "progress">,
  hasBases: boolean,
): "open" | "waiting" | "closed" {
  if (s.seqOpen !== null) return s.seqOpen ? "open" : "closed";
  // A gene's own page is about the reader: it stays open there.
  if (s.entry.gene?.reader) return "open";
  if (!hasBases) return "closed";
  const stop = s.phase === "tour" ? s.entry.tour[s.stop] : undefined;
  const asks = stop?.predict?.observe?.codon !== undefined && !s.observing &&
    s.progress.answers[s.entry.id]?.[stop.id]?.key !== stop.predict.key;
  // Waiting keeps the reader's place on the page (nothing moves when the answer opens it).
  return asks ? "waiting" : "open";
}

export const readerOpen = (s: Parameters<typeof readerState>[0], hasBases: boolean) => readerState(s, hasBases) === "open";

/** The codon a step lights in the gene reader: the stop's own, or its question's once answered. */
export function baselineCodon(entry: Entry, stop: number, observing = false, phase: Phase = "tour"): number | null {
  if (phase !== "tour") return null;
  const s = entry.tour[stop];
  return (observing ? s?.predict?.observe?.codon : undefined) ?? s?.codon ?? null;
}

export function isAtBaseline(s: CodexState): boolean {
  const b = baseline(s.entry, s.stop, s.observing, s.phase);
  return s.variant === b.variant && s.view === b.view && s.lod === b.lod && s.cam === null && s.cut === null &&
    s.selected === null && s.codon === baselineCodon(s.entry, s.stop, s.observing, s.phase);
}

export function createCodexStore(
  index: CodexIndex,
  entry: Entry,
  initial: Partial<ViewState & { stop: number; phase: Phase; reviewing: boolean; look: Look; seqOpen: boolean }>,
  persist: boolean,
) {
  let nonce = 0;
  const stop = Math.min(Math.max(initial.stop ?? 0, 0), Math.max(entry.tour.length - 1, 0));
  // Opening on no particular stop starts the lesson at its beginning (when it has one).
  const phase: Phase = initial.phase === "recap" || (initial.phase === "begin" && entry.hook) ? initial.phase
    : initial.phase === undefined && initial.stop === undefined && entry.hook ? "begin" : "tour";
  const base = baseline(entry, stop, false, phase);
  const before = readProgress(persist).last;
  const lastStop = before?.entry === entry.id ? entry.tour.findIndex((s) => s.id === before.stop) : -1;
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
    phase,
    observing: false,
    resume: phase === "begin" && lastStop > 0 ? lastStop : null,
    variant: initial.variant ?? base.variant,
    view: initial.view ?? base.view,
    lod: initial.lod ?? base.lod,
    cam: initial.cam ?? null,
    cut: initial.cut ?? null,
    look: initial.look ?? "shaded",
    seqOpen: initial.seqOpen ?? null,
    codonHover: null,
    codon: baselineCodon(entry, stop, false, phase),
    codonFocus: null,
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
    toggleSeq: (open) => set({ seqOpen: open, codon: null, codonHover: null }),
    hoverCodon: (codon) => {
      if (get().codonHover !== codon) set({ codonHover: codon });
    },
    selectCodon: (codon, face = false) =>
      set({ codon, ...(codon !== null && face ? { codonFocus: { codon, nonce: ++nonce } } : {}) }),
    goToStop: (i) => {
      const codon = baselineCodon(get().entry, i);
      // A stop that lights a codon opens the reader to show it; otherwise the reader goes back
      // to the page's default (a question may be waiting to be answered without it).
      set({ stop: i, phase: "tour", observing: false, ...baseline(get().entry, i), selected: null, codon,
            seqOpen: codon ? true : null });
      commit((p) => visit(p, i));
    },
    goToStep: (k) => {
      const step = lessonSteps(entry)[k];
      if (!step) return;
      if (step.phase === "tour") return get().goToStop(step.stop);
      const { stop } = get();
      set({ phase: step.phase, observing: false, ...baseline(entry, step.phase === "begin" ? 0 : stop, false, step.phase),
            ...(step.phase === "begin" ? { stop: 0 } : {}), selected: null, codon: null });
      if (step.phase === "recap") {
        // The end of the lesson: the entry is done (the first day counts) and where the learner was is its last stop.
        commit((p) => ({
          ...p,
          done: { ...p.done, [entry.id]: p.done[entry.id] ?? today() },
          last: { ...p.last, entry: entry.id, stop: entry.tour[entry.tour.length - 1]?.id ?? "", day: today() },
        }));
      }
    },
    nextStep: () => get().goToStep(stepIndex(get()) + 1),
    prevStep: () => get().goToStep(stepIndex(get()) - 1),
    observe: () => {
      const s = get();
      const o = s.phase === "tour" ? s.entry.tour[s.stop]?.predict?.observe : undefined;
      if (!o) return;
      set({ observing: true, ...baseline(s.entry, s.stop, true), ...(o.codon ? { codon: o.codon, seqOpen: true } : {}) });
      if (o.part) get().select(o.part);
    },
    hover: (part) => {
      if (get().hovered !== part) set({ hovered: part });
    },
    select: (part) => {
      if (!part) return set({ selected: null });
      set({ selected: part, pulse: { part, nonce: ++nonce } });
      if (get().reviewing || get().progress.discovered[entry.id]?.includes(part)) return;
      // A discovery also starts a field-journal card for that part (if it is one with a label).
      const found = entry.parts.find((p) => p.id === part);
      const labelled = (found?.label ?? false) && found?.review !== false;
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
    reset: () => {
      const s = get();
      set({ ...baseline(s.entry, s.stop, s.observing, s.phase), selected: null, hovered: null,
            codon: baselineCodon(s.entry, s.stop, s.observing, s.phase), codonHover: null });
    },
    resetProgress: () => {
      commit((p) => {
        const drop = <T,>(r: Record<string, T>) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== entry.id));
        const mine = (id: string) => id.split(":")[1] === entry.id;
        return {
          ...p,
          discovered: drop(p.discovered),
          visited: drop(p.visited),
          answers: drop(p.answers),
          explained: drop(p.explained),
          cards: Object.fromEntries(Object.entries(p.cards).filter(([id]) => !mine(id))),
          done: drop(p.done),
        };
      });
      set({ selected: null });
    },
    answer: (stopId, key, choice, correct, conf) =>
      commit((p) => {
        const mine = p.answers[entry.id] ?? {};
        if (mine[stopId]?.key === key) return p; // the first answer is the one that counts
        const id = predictCard(entry.id, stopId);
        const answer = { key, choice, correct, day: today(), tries: 1, ...(conf === undefined ? {} : { conf }) };
        return {
          ...p,
          answers: { ...p.answers, [entry.id]: { ...mine, [stopId]: answer } },
          cards: { ...p.cards, [id]: { ...p.cards[id], box: correct ? 1 : 0, due: today() + (correct ? INTERVALS[1] : 1) } },
        };
      }),
    explain: (stopId, key, grade) =>
      commit((p) => {
        const mine = p.explained[entry.id] ?? {};
        // Grading again replaces the grade (the learner may think better of it); other fields stay.
        return {
          ...p,
          explained: { ...p.explained, [entry.id]: { ...mine, [stopId]: { ...mine[stopId], key, grade, day: today() } } },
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
    seeCoach: (mark) =>
      commit((p) => ((p.settings.coach ?? 0) & mark ? p : { ...p, settings: { ...p.settings, coach: (p.settings.coach ?? 0) | mark } })),
    setAlt: (alt) => set({ alt }),
    };
  });
  // Cards made before a part was taken out of the review (`review: false`) are let go, so they
  // are neither counted as due nor asked.
  const retired = entry.parts.filter((p) => p.review === false).map((p) => partCard(entry.id, p.id));
  if (retired.some((id) => store.getState().progress.cards[id])) {
    store.setState({
      progress: commitProgress(persist, store.getState().progress, (p) => ({
        ...p,
        cards: Object.fromEntries(Object.entries(p.cards).filter(([id]) => !retired.includes(id))),
      })),
    });
  }
  // The page counts as visiting the stop it opens on, and becomes where the learner was last.
  // Opening on the lesson's Begin card keeps where the learner was in this entry, so it can offer to continue.
  store.setState({
    progress: commitProgress(persist, store.getState().progress, (p) =>
      phase === "begin" && p.last?.entry === entry.id ? p : visit(p, stop)),
  });
  // Another tab changed this device's progress: show it here too.
  if (persist) {
    window.addEventListener("storage", (e) => {
      if (e.key === PROGRESS_KEY) store.setState({ progress: readProgress(true) });
    });
  }
  return store;
}
