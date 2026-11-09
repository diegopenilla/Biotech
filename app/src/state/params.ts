/**
 * Query flags for tests and development (the shareable view lives in the URL hash):
 *   entry=<id>  variant=<id>  view=<id>  lod=0|1  stop=<tour index>
 *   ortho=1  ui=0 (specimen only)  flat=1 (no halo/AO/shade/fog/seams)  halo=0  cull=0
 *   xremu=1 (emulated Meta Quest 3)  persist=0 (no localStorage)  motion=0 (no camera flights)
 *   draft=1 (open a locked entry compiled with `compile --draft`, to preview it while writing)
 *   lang=<id> (language; also chosen in the page's language menu, and kept on entry links)
 *   review=1 (open the field journal's review)   teacher=1 (decode students' completion slips)
 */
export interface Params {
  entry: string | null;
  lang: string | null;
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
  draft: boolean;
  review: boolean;
  teacher: boolean;
}

export function readParams(search = window.location.search): Params {
  const q = new URLSearchParams(search);
  const flag = (k: string, dflt: boolean) => (q.has(k) ? q.get(k) !== "0" : dflt);
  const num = (k: string) => (q.has(k) ? Number(q.get(k)) : null);
  const flat = flag("flat", false);
  return {
    entry: q.get("entry"),
    lang: q.get("lang"),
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
    draft: flag("draft", false),
    review: flag("review", false),
    teacher: flag("teacher", false),
  };
}

export const params = readParams();

/** Link to another entry: keeps this session's flags (persist, flat, …) but not this entry's view or review. */
export function entryHref(id: string, search = window.location.search): string {
  const q = new URLSearchParams(search);
  for (const k of ["variant", "view", "lod", "stop", "review"]) q.delete(k);
  q.set("entry", id);
  return `?${q.toString()}`;
}

/**
 * Link to the field journal's review of an entry's due cards; with no entry, of the first
 * entry in reading order that has some (App.tsx). It loads the page afresh, not in place.
 */
export function reviewHref(id?: string, search = window.location.search): string {
  const q = new URLSearchParams(search);
  for (const k of ["entry", "variant", "view", "lod", "stop"]) q.delete(k);
  if (id) q.set("entry", id);
  q.set("review", "1");
  return `?${q.toString()}`;
}

/** Link to the home page: keeps this session's flags (language too) but no entry or view. */
export function homeHref(search = window.location.search): string {
  const q = new URLSearchParams(search);
  for (const k of ["entry", "variant", "view", "lod", "stop", "review"]) q.delete(k);
  const rest = q.toString();
  return rest ? `?${rest}` : window.location.pathname;
}
