import type { Vector3, Vector4 } from "three";
import { FLAG_BURIED, type SpherePack } from "../io/spherePack";

/**
 * Whether the impostor shader draws sphere i. Picking and label visibility use
 * this so they agree with what is on screen.
 */
export function sphereVisible(pack: SpherePack, i: number, clip: Vector4 | null, cullBuried: boolean): boolean {
  const p = pack.xyzr;
  if (clip) return p[i * 4] * clip.x + p[i * 4 + 1] * clip.y + p[i * 4 + 2] * clip.z <= clip.w;
  return !(cullBuried && pack.attr[i * 4 + 2] & FLAG_BURIED);
}

/** Nearest sphere hit by a model-space ray (direction normalised), or null. t is in Å. */
export function pickSphere(
  pack: SpherePack,
  origin: Vector3,
  dir: Vector3,
  clip: Vector4 | null,
  cullBuried: boolean,
): { index: number; t: number } | null {
  const p = pack.xyzr;
  let best = Infinity;
  let index = -1;
  for (let i = 0; i < pack.count; i++) {
    const ox = p[i * 4] - origin.x, oy = p[i * 4 + 1] - origin.y, oz = p[i * 4 + 2] - origin.z;
    const tc = ox * dir.x + oy * dir.y + oz * dir.z;
    if (tc < 0) continue;
    const r = p[i * 4 + 3];
    const d2 = ox * ox + oy * oy + oz * oz - tc * tc;
    if (d2 > r * r) continue;
    const t = tc - Math.sqrt(r * r - d2);
    if (t < best && sphereVisible(pack, i, clip, cullBuried)) {
      best = t;
      index = i;
    }
  }
  return index < 0 ? null : { index, t: best };
}
