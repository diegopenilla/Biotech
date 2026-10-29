import { MathUtils, Vector3, Vector4 } from "three";
import type { MoleculeMeta, ResolvedView } from "./content/schema";
import type { Cam } from "./state/codex";

/** A camera framing in the molecule's frame (Å), resolved by the pipeline (views.py). */
export interface ViewSpec {
  id: string;
  target: Vector3;
  /** Unit vector from target towards the camera. */
  direction: Vector3;
  up: Vector3;
  /** Height and width (Å) that must fit in the viewport. */
  extent: [number, number];
  /** Spheres with dot(xyz, n) > w are removed (Illustrate-style slab cut). */
  clip: Vector4 | null;
  ink: string;
}

export function allViews(meta: MoleculeMeta): ResolvedView[] {
  return [...meta.views, ...meta.orbit];
}

export function viewSpec(meta: MoleculeMeta, id: string): ViewSpec {
  const v = allViews(meta).find((x) => x.id === id) ?? meta.views[0];
  return {
    id: v.id,
    target: new Vector3(...v.target),
    direction: new Vector3(...v.direction).normalize(),
    up: new Vector3(...v.up),
    extent: v.extent,
    clip: v.clip ? new Vector4(...v.clip) : null,
    ink: v.ink,
  };
}

/** Camera pose in Å: where it looks, from which direction, how far. */
export interface Pose {
  target: Vector3;
  direction: Vector3;
  dist: number;
}

/**
 * The camera keeps up = +Y so orbiting stays level. Views looking straight down
 * the Y axis are nudged a hair towards their own up vector, which makes three's
 * lookAt produce exactly the screen orientation the pipeline's ink drawings use.
 */
export function cameraDirection(spec: ViewSpec): Vector3 {
  const d = spec.direction.clone();
  if (Math.abs(d.y) > 0.999) d.addScaledVector(spec.up, -2e-3).normalize();
  return d;
}

/**
 * The view's own framing. `aspect` is the width the model may use over the full viewport
 * height; `heightShare` the share of that height it may use (the rest is kept for the
 * controls drawn over the specimen).
 */
export function presetPose(spec: ViewSpec, aspect: number, fovDeg: number, heightShare = 1): Pose {
  const t = Math.tan(MathUtils.degToRad(fovDeg / 2));
  const [h, w] = spec.extent;
  return {
    target: spec.target.clone(),
    direction: cameraDirection(spec),
    dist: Math.max(h / 2 / (t * heightShare), w / 2 / (t * aspect)),
  };
}

/** Unit vector from the target towards the camera: a stored camera's, or else the view's own. */
export function viewDirection(meta: MoleculeMeta, view: string, cam: Cam | null): Vector3 {
  return cam ? poseFromCam(cam).direction : cameraDirection(viewSpec(meta, view));
}

export function poseFromCam(cam: Cam): Pose {
  const az = MathUtils.degToRad(cam.az);
  const el = MathUtils.degToRad(cam.el);
  return {
    target: new Vector3(...cam.target),
    direction: new Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)),
    dist: cam.dist,
  };
}

export function camFromPose(p: Pose): Cam {
  const d = p.direction.clone().normalize();
  return {
    az: MathUtils.radToDeg(Math.atan2(d.x, d.z)),
    el: MathUtils.radToDeg(Math.asin(MathUtils.clamp(d.y, -1, 1))),
    dist: p.dist,
    target: p.target.toArray() as [number, number, number],
  };
}

/** Spherical interpolation of unit vectors (falls back to lerp when nearly parallel). */
export function slerpDirection(a: Vector3, b: Vector3, t: number, out = new Vector3()): Vector3 {
  const dot = MathUtils.clamp(a.dot(b), -1, 1);
  const angle = Math.acos(dot);
  if (angle < 1e-3) return out.copy(a).lerp(b, t).normalize();
  if (Math.PI - angle < 1e-3) {
    // Opposite directions: swing around +Y.
    const axis = new Vector3(0, 1, 0);
    return out.copy(a).applyAxisAngle(axis, Math.PI * t).normalize();
  }
  const s = Math.sin(angle);
  return out
    .copy(a)
    .multiplyScalar(Math.sin((1 - t) * angle) / s)
    .addScaledVector(b, Math.sin(t * angle) / s)
    .normalize();
}
