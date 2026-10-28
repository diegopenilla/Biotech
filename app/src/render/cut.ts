import type { SpherePack } from "../io/spherePack";

/**
 * The learner's cut: a plane in the molecule's frame (Å) that removes every sphere with
 * dot(xyz, n) > w, the same test as a slice view's clip. n points towards the camera, so the
 * cut takes away the side nearest the viewer and shows the inside face-on.
 */
export type Cut = [number, number, number, number];

/** The deepest cut the slider allows: almost everything is gone, a thin back slab is left. */
export const CUT_MAX = 0.95;
/** Where a new cut starts: through the middle, so the first press already shows the inside. */
export const CUT_START = 0.5;

/** Lowest and highest dot(centre, n) over the atoms. */
export function extentAlong(pack: SpherePack, n: readonly number[]): [number, number] {
  const p = pack.xyzr;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < pack.count; i++) {
    const d = p[i * 4] * n[0] + p[i * 4 + 1] * n[1] + p[i * 4 + 2] * n[2];
    if (d < lo) lo = d;
    if (d > hi) hi = d;
  }
  return pack.count ? [lo, hi] : [0, 0];
}

/** The cut along unit normal n at depth fraction f: 0 removes nothing, 1 removes everything. */
export function cutAt(pack: SpherePack, n: readonly number[], f: number): Cut {
  const [lo, hi] = extentAlong(pack, n);
  const depth = Math.min(Math.max(f, 0), CUT_MAX);
  return [n[0], n[1], n[2], hi - depth * (hi - lo)];
}

/** How deep a cut goes, as the fraction of the model it removes along its normal (0..CUT_MAX). */
export function cutDepth(pack: SpherePack, cut: Cut): number {
  const [lo, hi] = extentAlong(pack, cut);
  return hi > lo ? Math.min(Math.max((hi - cut[3]) / (hi - lo), 0), CUT_MAX) : 0;
}

/** The same depth, re-aimed along a new normal (the view turned). */
export function reaim(pack: SpherePack, cut: Cut, n: readonly number[]): Cut {
  return cutAt(pack, n, cutDepth(pack, cut));
}
