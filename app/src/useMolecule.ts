import { useCallback, useEffect, useState } from "react";
import { asset, loadBases, loadMeta, loadSequence } from "./content/load";
import type { Bases, MoleculeMeta, Sequence } from "./content/schema";
import { loadSpherePack, packBytes, type SpherePack } from "./io/spherePack";
import { canDrawWebGL } from "./render/webgl";

export interface Molecule {
  /** Pack directory, e.g. "packs/<entry>/<variant>/". */
  path: string;
  meta: MoleculeMeta;
  /**
   * Sphere packs indexed by LOD level. While the heavier levels are still on their way, the
   * lightest one (residue beads) holds their places, so the model is drawn early. Empty where
   * the browser cannot draw the model: the page then needs only meta.json.
   */
  lods: SpherePack[];
  /** Levels still loading, whose places the lightest level holds meanwhile. */
  partial?: number[];
  /** The gene that codes for some of its chains, codon by codon; null when the pack names none (or it failed to load). */
  seq: Sequence | null;
  /** The base pairs of a duplex, strand against strand; null when the pack names none (or it failed to load). */
  bases: Bases | null;
}

/**
 * One pack's loading: first a drawable molecule (meta.json and the lightest level, about a
 * tenth of the atoms' bytes), then the whole one. `progress` (0..1) is how far the bytes of
 * the stage under way have come, for the inking caption.
 */
interface Load {
  first: Promise<Molecule>;
  whole: Promise<Molecule>;
  readonly progress: number;
  listeners: Set<(progress: number) => void>;
}

const loads = new Map<string, Load>();
/** Molecules already loaded (whole or partial), so a page that opens on one draws it from its first render. */
const loaded = new Map<string, Molecule>();

function keep(molecule: Molecule): Molecule {
  loaded.set(molecule.path, molecule);
  return molecule;
}

function start(path: string): Load {
  const listeners = new Set<(progress: number) => void>();
  let progress = 0;
  const report = (got: number, total: number) => {
    progress = Math.min(got / total, 1);
    for (const l of listeners) l(progress);
  };
  const before = loaded.get(path);
  const first = before?.partial
    ? Promise.resolve(before) // asked again after the atoms failed: the beads are already here
    : loadMeta(path).then(async (meta) => {
        // The gene reader works without the model, and the model without it: a failure only leaves it out.
        const sequence = meta.seq
          ? loadSequence(path, meta.seq.file).catch((e: unknown) => (console.warn(e), null))
          : Promise.resolve(null);
        const pairs = meta.bases
          ? loadBases(path, meta.bases.file).catch((e: unknown) => (console.warn(e), null))
          : Promise.resolve(null);
        if (!canDrawWebGL()) return keep({ path, meta, lods: [], seq: await sequence, bases: await pairs });
        const light = meta.lods.reduce((best, l, i) => (l.count < meta.lods[best].count ? i : best), 0);
        const total = packBytes(meta.lods[light].count);
        const pack = await loadSpherePack(asset(path + meta.lods[light].file), (got) => report(got, total));
        const partial = meta.lods.map((_, i) => i).filter((i) => i !== light);
        return keep({ path, meta, lods: meta.lods.map(() => pack), ...(partial.length ? { partial } : {}), seq: await sequence, bases: await pairs });
      });
  const whole = first.then(async (drawn) => {
    if (!drawn.partial) return drawn;
    const rest = drawn.partial;
    const total = rest.reduce((n, i) => n + packBytes(drawn.meta.lods[i].count), 0);
    const got = rest.map(() => 0);
    report(0, total);
    const packs = await Promise.all(
      rest.map((i, k) =>
        loadSpherePack(asset(path + drawn.meta.lods[i].file), (n) => {
          got[k] = n;
          report(got.reduce((a, b) => a + b, 0), total);
        }),
      ),
    );
    const lods = drawn.lods.slice();
    rest.forEach((i, k) => (lods[i] = packs[k]));
    return keep({ path, meta: drawn.meta, lods, seq: drawn.seq, bases: drawn.bases });
  });
  const load: Load = {
    first,
    whole,
    listeners,
    get progress() {
      return progress;
    },
  };
  // A failed load is forgotten, so asking again fetches again.
  whole.catch(() => loads.get(path) === load && loads.delete(path));
  return load;
}

function begin(path: string): Load {
  let load = loads.get(path);
  if (!load) loads.set(path, (load = start(path)));
  return load;
}

/**
 * Fetch a pack ahead of showing it (e.g. before turning to another entry's page). Resolves
 * once the model can be drawn; its atoms keep coming after.
 */
export function preloadMolecule(path: string): Promise<Molecule> {
  return begin(path).first;
}

export interface MoleculeState {
  molecule: Molecule | null;
  error: string | null;
  /** How far the pack under way has come (0..1): the first drawing, or the atoms after it; null when nothing loads. */
  progress: number | null;
  /** Fetch again after a failure. */
  retry(): void;
}

export function useMolecule(path: string | null): MoleculeState {
  const [state, setState] = useState<Omit<MoleculeState, "retry">>(() => {
    const molecule = (path && loaded.get(path)) || null;
    return { molecule, error: null, progress: molecule && !molecule.partial ? null : 0 };
  });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!path) return;
    let live = true;
    const load = begin(path);
    const onProgress = (progress: number) => live && setState((s) => ({ ...s, progress }));
    load.listeners.add(onProgress);
    load.first
      .then((molecule) => {
        if (live) setState({ molecule, error: null, progress: molecule.partial ? load.progress : null });
        return load.whole;
      })
      .then((molecule) => live && setState({ molecule, error: null, progress: null }))
      .catch((e: unknown) => {
        console.warn(e); // the page says it calmly; the details are for whoever opens the console
        if (live) setState((s) => ({ molecule: s.molecule, error: String(e), progress: null }));
      });
    return () => {
      live = false;
      load.listeners.delete(onProgress);
    };
  }, [path, attempt]);
  const retry = useCallback(() => {
    setState((s) => ({ ...s, error: null, progress: 0 }));
    setAttempt((a) => a + 1);
  }, []);
  // Keep showing the previous molecule while the next one loads.
  return { ...state, retry };
}
