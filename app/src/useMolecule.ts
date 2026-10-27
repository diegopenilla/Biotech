import { useEffect, useState } from "react";
import { asset, loadMeta } from "./content/load";
import type { MoleculeMeta } from "./content/schema";
import { loadSpherePack, type SpherePack } from "./io/spherePack";

export interface Molecule {
  /** Pack directory, e.g. "packs/<entry>/<variant>/". */
  path: string;
  meta: MoleculeMeta;
  /** Sphere packs indexed by LOD level. */
  lods: SpherePack[];
}

const cache = new Map<string, Promise<Molecule>>();

async function load(path: string): Promise<Molecule> {
  const meta = await loadMeta(path);
  const lods = await Promise.all(meta.lods.map((l) => loadSpherePack(asset(path + l.file))));
  return { path, meta, lods };
}

export function useMolecule(path: string | null): { molecule: Molecule | null; error: string | null } {
  const [state, setState] = useState<{ molecule: Molecule | null; error: string | null }>({
    molecule: null,
    error: null,
  });
  useEffect(() => {
    if (!path) return;
    let live = true;
    if (!cache.has(path)) cache.set(path, load(path));
    cache
      .get(path)!
      .then((molecule) => live && setState({ molecule, error: null }))
      .catch((e: unknown) => {
        cache.delete(path);
        if (live) setState((s) => ({ molecule: s.molecule, error: String(e) }));
      });
    return () => {
      live = false;
    };
  }, [path]);
  // Keep showing the previous molecule while the next one loads.
  return state;
}
