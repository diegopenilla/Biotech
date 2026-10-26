import { useEffect, useState } from "react";
import { loadMeta } from "./content/load";
import type { MoleculeMeta } from "./content/schema";
import { loadSpherePack, type SpherePack } from "./io/spherePack";

export interface Molecule {
  meta: MoleculeMeta;
  /** Sphere packs indexed by LOD level. */
  lods: SpherePack[];
  /** Max distance (Å) of any atom surface from the rotor axis. */
  radialExtent: number;
}

const cache = new Map<string, Promise<Molecule>>();

async function load(packId: string): Promise<Molecule> {
  const meta = await loadMeta(packId);
  const base = `${import.meta.env.BASE_URL}packs/${packId}/`;
  const lods = await Promise.all(meta.lods.map((l) => loadSpherePack(base + l.file)));
  const l0 = lods[0];
  let radialExtent = 0;
  for (let i = 0; i < l0.count; i++) {
    const x = l0.xyzr[i * 4], z = l0.xyzr[i * 4 + 2];
    radialExtent = Math.max(radialExtent, Math.hypot(x, z) + l0.xyzr[i * 4 + 3]);
  }
  return { meta, lods, radialExtent };
}

export function useMolecule(packId: string): { molecule: Molecule | null; error: string | null } {
  const [state, setState] = useState<{ id: string; molecule: Molecule | null; error: string | null }>({
    id: packId,
    molecule: null,
    error: null,
  });
  useEffect(() => {
    let live = true;
    if (!cache.has(packId)) cache.set(packId, load(packId));
    cache
      .get(packId)!
      .then((molecule) => live && setState({ id: packId, molecule, error: null }))
      .catch((e: unknown) => {
        cache.delete(packId);
        if (live) setState({ id: packId, molecule: null, error: String(e) });
      });
    return () => {
      live = false;
    };
  }, [packId]);
  // Keep showing the previous molecule while the next one loads.
  return { molecule: state.molecule, error: state.error };
}
