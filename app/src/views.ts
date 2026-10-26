import { Vector3, Vector4 } from "three";
import type { ViewId } from "./content/schema";
import type { Molecule } from "./useMolecule";

/** A canonical camera framing, in the molecule's frame (Å). */
export interface ViewSpec {
  id: ViewId;
  target: Vector3;
  /** Unit vector from target towards the camera. */
  direction: Vector3;
  up: Vector3;
  /** Height and width (Å) that must fit in the viewport. */
  extent: [number, number];
  /** Spheres with dot(xyz, n) > w are removed (Illustrate-style slab cut). */
  clip: Vector4 | null;
}

export const VIEW_IDS: ViewId[] = ["side", "top", "membrane"];
export const VIEW_LABELS: Record<ViewId, string> = {
  side: "Side",
  top: "Slice through F1",
  membrane: "Slice through membrane",
};

const MARGIN = 1.08;
// Membrane slice keeps atoms below this height (Å above the c-ring centre)…
const MEMBRANE_CUT = 8;
// …and frames what lies within this many Å below the cut.
const SLAB_DEPTH = 28;

/** Bounding box (x/z) of atoms whose centres lie in [yLo, yHi]. */
function slabBounds(m: Molecule, yLo: number, yHi: number) {
  const a = m.lods[0].xyzr;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < a.length; i += 4) {
    const y = a[i + 1];
    if (y < yLo || y > yHi) continue;
    const r = a[i + 3];
    x0 = Math.min(x0, a[i] - r);
    x1 = Math.max(x1, a[i] + r);
    z0 = Math.min(z0, a[i + 2] - r);
    z1 = Math.max(z1, a[i + 2] + r);
  }
  return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, size: Math.max(x1 - x0, z1 - z0) };
}

function slice(id: ViewId, m: Molecule, cutY: number): ViewSpec {
  const b = slabBounds(m, cutY - SLAB_DEPTH, cutY);
  return {
    id,
    target: new Vector3(b.cx, cutY, b.cz),
    direction: new Vector3(0, 1, 0),
    up: new Vector3(0, 0, -1),
    extent: [b.size * MARGIN, b.size * MARGIN],
    clip: new Vector4(0, 1, 0, cutY),
  };
}

export function viewSpec(id: ViewId, m: Molecule): ViewSpec {
  const ms = m.meta.measures;
  switch (id) {
    case "side":
      return {
        id,
        target: new Vector3(0, (ms.y_min + ms.y_max) / 2, 0),
        direction: new Vector3(0, 0, 1),
        up: new Vector3(0, 1, 0),
        extent: [ms.height * MARGIN, m.radialExtent * 2 * MARGIN],
        clip: null,
      };
    case "top":
      return slice(id, m, ms.f1_center_y);
    case "membrane":
      return slice(id, m, MEMBRANE_CUT);
  }
}
