import { currentLang, PSEUDO, t } from "../i18n";
import { SOURCE_LANG } from "../i18n/negotiate";

/**
 * Links to the site's static pages (privacy, licences and credits, Impressum), which the build writes from
 * site/site.mjs: /privacy in the source language, /<lang>/privacy in the others (the pseudo-locale has none of its
 * own and gets the source's). They leave the app (another path), so they load as ordinary pages.
 */
const PAGES = [
  ["privacy", "legal.privacy"],
  ["licenses", "legal.licenses"],
  ["impressum", "legal.impressum"],
] as const;

export function legalHref(page: (typeof PAGES)[number][0], lang = currentLang()): string {
  return lang === SOURCE_LANG || lang === PSEUDO ? `/${page}` : `/${lang}/${page}`;
}

export function LegalLinks({ className }: { className: string }) {
  return (
    <nav className={`legal-links ${className}`} aria-label={t("legal.nav")}>
      {PAGES.map(([page, key]) => (
        <a key={page} href={legalHref(page)} data-page={page}>
          {t(key)}
        </a>
      ))}
    </nav>
  );
}
