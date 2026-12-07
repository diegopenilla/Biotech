import { currentLang } from "../i18n";
import { countPage } from "./count";
import { pageHref } from "./params";

/**
 * The page's address on the production site, for its canonical link: the home page or an entry, in the language it
 * shows, and nothing else (no view, flags or hash). It spells the address as site/site.mjs does in sitemap.xml
 * (/<entry>, /<lang>/<entry>; the source language has no prefix), so search engines see one address per page and
 * language whichever host or link brought them (previews, workers.dev, an old ?entry= link, a link with ?persist=0).
 * The pseudo-locale has no pages of its own: it names the source language's.
 */
export function canonicalUrl(entry: string | null, lang = currentLang()): string {
  return `${__SITE__}${pageHref(entry, new URLSearchParams(), lang).split("?")[0]}`;
}

/** Point the document's canonical link at this page (the home page when `entry` is null), and count it (./count.ts). */
export function setCanonical(entry: string | null) {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement("link");
    link.rel = "canonical";
    document.head.append(link);
  }
  link.href = canonicalUrl(entry);
  countPage(new URL(link.href).pathname);
}
