import { asset, loadMeta } from "../content/load";

/**
 * The ink drawings outside an entry's page (the home page's cabinet, the contents' cards):
 * each fetched once as text, so its viewBox gives its size in ångström, and a specimen's
 * turnaround, its pack's orbit drawings shown in turn.
 */

/** One ink drawing, ready to show: an object URL and its size in ångström (its viewBox). */
export interface Ink {
  url: string;
  w: number;
  h: number;
}

/** How long each view of a turnaround stays up. */
export const FRAME_MS = 130;

const inks = new Map<string, Promise<Ink>>();

export function loadInk(path: string): Promise<Ink> {
  let ink = inks.get(path);
  if (!ink) {
    ink = fetch(asset(path))
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`${path}: HTTP ${r.status}`))))
      .then((svg) => {
        const box = /viewBox="([^"]+)"/.exec(svg)?.[1].split(/[\s,]+/).map(Number) ?? [];
        if (box.length !== 4 || !(box[2] > 0 && box[3] > 0)) throw new Error(`${path}: no viewBox`);
        return { url: URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })), w: box[2], h: box[3] };
      });
    ink.catch(() => inks.delete(path));
    inks.set(path, ink);
  }
  return ink;
}

/** The drawings of a specimen turning round (its pack's orbit views), loaded on first use. */
const orbits = new Map<string, Promise<Ink[]>>();

export function loadOrbit(pack: string): Promise<Ink[]> {
  let frames = orbits.get(pack);
  if (!frames) {
    frames = loadMeta(pack).then((meta) => Promise.all(meta.orbit.map((o) => loadInk(pack + o.ink))));
    frames.catch(() => orbits.delete(pack));
    orbits.set(pack, frames);
  }
  return frames;
}

export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Turn a specimen round `turns` times (Infinity: until stopped): `show` gets each orbit
 * drawing in turn, then null (back to its resting drawing). Returns the way to stop it; a
 * pack without orbit drawings stays still.
 */
export function turnRound(pack: string, turns: number, show: (ink: Ink | null, all: Ink[]) => void, done?: () => void): () => void {
  let timer = 0;
  let stopped = false;
  let frames: Ink[] = [];
  const stop = () => {
    if (stopped) return;
    stopped = true;
    window.clearInterval(timer);
    show(null, frames);
  };
  loadOrbit(pack).then(
    (all) => {
      if (stopped || !all.length) return;
      frames = all;
      let frame = 0;
      let left = turns * all.length;
      timer = window.setInterval(() => {
        show(all[++frame % all.length], all);
        if (--left <= 0) {
          stop();
          done?.();
        }
      }, FRAME_MS);
    },
    () => undefined, // no orbit drawings: the specimen stays still
  );
  return stop;
}
