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
/** Molecules already loaded, so a page that opens on one draws it from its first render. */
const loaded = new Map<string, Molecule>();

async function load(path: string): Promise<Molecule> {
  const meta = await loadMeta(path);
  const lods = await Promise.all(meta.lods.map((l) => loadSpherePack(asset(path + l.file))));
  const molecule = { path, meta, lods };
  loaded.set(path, molecule);
  return molecule;
}

/** Fetch a pack ahead of showing it (e.g. before turning to another entry's page). */
export function preloadMolecule(path: string): Promise<Molecule> {
  if (!cache.has(path)) cache.set(path, load(path));
  const p = cache.get(path)!;
  p.catch(() => cache.get(path) === p && cache.delete(path));
  return p;
}

export function useMolecule(path: string | null): { molecule: Molecule | null; error: string | null } {
  const [state, setState] = useState<{ molecule: Molecule | null; error: string | null }>(() => ({
    molecule: (path && loaded.get(path)) || null,
    error: null,
  }));
  useEffect(() => {
    if (!path) return;
    let live = true;
    preloadMolecule(path)
      .then((molecule) => live && setState({ molecule, error: null }))
      .catch((e: unknown) => {
        if (live) setState((s) => ({ molecule: s.molecule, error: String(e) }));
      });
    return () => {
      live = false;
    };
  }, [path]);
  // Keep showing the previous molecule while the next one loads.
  return state;
}
