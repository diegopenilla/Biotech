import { currentLang, PSEUDO } from "../i18n";
import { SOURCE_LANG } from "../i18n/negotiate";

/**
 * The page's address on the production site, for its canonical link: the home page or an entry, in the language it
 * shows, and nothing else (no view, flags or hash). It spells the address as site/site.mjs does in sitemap.xml
 * (?entry=<id>&lang=<lang>; the source language needs no ?lang), so search engines see one address per page and
 * language whichever host or link brought them (previews, workers.dev, a link with ?persist=0).
 *
 * index.html carries no canonical link of its own: one in the HTML would name the home page for every entry.
 */
export function canonicalUrl(entry: string | null, lang = currentLang()): string {
  const q = new URLSearchParams();
  if (entry) q.set("entry", entry);
  if (lang !== SOURCE_LANG && lang !== PSEUDO) q.set("lang", lang);
  const s = q.toString();
  return `${__SITE__}/${s ? `?${s}` : ""}`;
}

/** Point the document's canonical link at this page (the home page when `entry` is null). */
export function setCanonical(entry: string | null) {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement("link");
    link.rel = "canonical";
    document.head.append(link);
  }
  link.href = canonicalUrl(entry);
}
