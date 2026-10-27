/**
 * Query flags for tests and development (the shareable view lives in the URL hash):
 *   entry=<id>  variant=<id>  view=<id>  lod=0|1  stop=<tour index>
 *   ortho=1  ui=0 (specimen only)  flat=1 (no halo/AO/shade/fog/seams)  halo=0  cull=0
 *   xremu=1 (emulated Meta Quest 3)  persist=0 (no localStorage)  motion=0 (no camera flights)
 */
export interface Params {
  entry: string | null;
  variant: string | null;
  view: string | null;
  lod: number | null;
  stop: number | null;
  ortho: boolean;
  ui: boolean;
  flat: boolean;
  halo: boolean;
  cull: boolean;
  xremu: boolean;
  persist: boolean;
  motion: boolean;
}

export function readParams(search = window.location.search): Params {
  const q = new URLSearchParams(search);
  const flag = (k: string, dflt: boolean) => (q.has(k) ? q.get(k) !== "0" : dflt);
  const num = (k: string) => (q.has(k) ? Number(q.get(k)) : null);
  const flat = flag("flat", false);
  return {
    entry: q.get("entry"),
    variant: q.get("variant"),
    view: q.get("view"),
    lod: num("lod"),
    stop: num("stop"),
    ortho: flag("ortho", false),
    ui: flag("ui", true),
    flat,
    halo: flag("halo", !flat),
    cull: flag("cull", true),
    xremu: flag("xremu", false),
    persist: flag("persist", true),
    motion: flag("motion", true),
  };
}

export const params = readParams();
