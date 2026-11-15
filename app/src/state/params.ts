import { currentLang, PSEUDO } from "../i18n";
import { LOCALES, SOURCE_LANG } from "../i18n/negotiate";

/**
 * Query flags for tests and development (the shareable view lives in the URL hash):
 *   entry=<id>  variant=<id>  view=<id>  lod=0|1  stop=<tour index>
 *   ortho=1  ui=0 (specimen only)  flat=1 (no halo/AO/shade/fog/seams)  halo=0  cull=0
 *   xremu=1 (emulated Meta Quest 3)  persist=0 (no localStorage)  motion=0 (no camera flights)
 *   draft=1 (open a locked entry compiled with `compile --draft`, to preview it while writing)
 *   lang=<id> (language; also chosen in the page's language menu, and kept on entry links: in their path, see
 *   readPath, except the pseudo-locale, which stays ?lang=xx)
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

/**
 * The page and language an address names in its path, as the site spells them (site/site.mjs writes a page of real
 * text at each): /<entry> and / in the source language, /<lang>/<entry> and /<lang>/ in the others. The older
 * spelling, ?entry=<id>&lang=<lang>, still opens the same pages and wins where both are given.
 */
export function readPath(pathname = window.location.pathname): { entry: string | null; lang: string | null } {
  const parts = pathname.split("/").filter(Boolean);
  const lang = LOCALES.find((l) => l.visibility !== "pseudo" && l.id === parts[0])?.id ?? null;
  const rest = lang ? parts.slice(1) : parts;
  return { entry: rest.length === 1 && /^[a-z0-9][a-z0-9-]*$/.test(rest[0]) ? rest[0] : null, lang };
}

export function readParams(search = window.location.search, pathname = window.location.pathname): Params {
  const q = new URLSearchParams(search);
  const path = readPath(pathname);
  const flag = (k: string, dflt: boolean) => (q.has(k) ? q.get(k) !== "0" : dflt);
  const num = (k: string) => (q.has(k) ? Number(q.get(k)) : null);
  const flat = flag("flat", false);
  return {
    entry: q.get("entry") ?? path.entry,
    lang: q.get("lang") ?? path.lang,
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

/**
 * The address of a page: the home page (`entry` null) or an entry, in the language on show, with the flags to keep.
 * The language is part of the path, except the source language (no prefix) and the pseudo-locale (?lang=xx).
 */
export function pageHref(entry: string | null, q = new URLSearchParams(), lang = currentLang()): string {
  q.delete("entry");
  if (lang === PSEUDO) q.set("lang", lang);
  else q.delete("lang");
  const rest = q.toString();
  return `/${lang === SOURCE_LANG || lang === PSEUDO ? "" : `${lang}/`}${entry ?? ""}${rest ? `?${rest}` : ""}`;
}

/** Link to another entry: keeps this session's flags (persist, flat, …) but not this entry's view or review. */
export function entryHref(id: string, search = window.location.search): string {
  const q = new URLSearchParams(search);
  for (const k of ["variant", "view", "lod", "stop", "review"]) q.delete(k);
  return pageHref(id, q);
}

/**
 * Link to the field journal's review of an entry's due cards; with no entry, of the first
 * entry in reading order that has some (App.tsx). It loads the page afresh, not in place.
 */
export function reviewHref(id?: string, search = window.location.search): string {
  const q = new URLSearchParams(search);
  for (const k of ["variant", "view", "lod", "stop"]) q.delete(k);
  q.set("review", "1");
  return pageHref(id ?? null, q);
}

/** Link to the home page: keeps this session's flags (language too) but no entry or view. */
export function homeHref(search = window.location.search): string {
  const q = new URLSearchParams(search);
  for (const k of ["variant", "view", "lod", "stop", "review"]) q.delete(k);
  return pageHref(null, q);
}
