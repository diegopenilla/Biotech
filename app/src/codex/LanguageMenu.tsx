import { useEffect, useId, useRef, useState } from "react";
import type { CodexIndex } from "../content/schema";
import { currentLang, t } from "../i18n";
import type { CodexStore } from "../state/codex";
import { pageHref, readParams } from "../state/params";
import { CaretIcon, CheckIcon, GlobeIcon } from "./icons";

/** This page in another language: same entry, same flags, same view (the hash). */
export function languageHref(lang: string, search = window.location.search, hash = window.location.hash): string {
  return `${pageHref(readParams(search).entry, new URLSearchParams(search), lang)}${hash}`;
}

const code = (id: string) => id.split("-")[0].toUpperCase();

/**
 * One control for language. Choosing a language reloads the page in it, keeping the entry
 * and the view. "Also show" turns on bilingual mode: a second language's part names beside
 * the first, for learners studying in a language that is not their own (kept on this device).
 */
export function LanguageMenu({ store }: { store: CodexStore }) {
  const locales = store((s) => s.index.locales);
  const second = store((s) => s.progress.settings.second ?? null);
  const setSecond = store((s) => s.setSecondLanguage);
  return <LanguageControl locales={locales} second={second} setSecond={setSecond} />;
}

/** The language control itself, for pages without an entry's store (the home page). */
export function LanguageControl({ locales, second, setSecond }: {
  locales: CodexIndex["locales"];
  second: string | null;
  setSecond: (lang: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();

  // A press anywhere else closes the panel.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => root.current?.contains(e.target as Node) || setOpen(false);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  if (locales.length < 2) return null;
  const lang = currentLang();
  const here = locales.find((l) => l.id === lang) ?? locales[0];
  const also = locales.find((l) => l.id === second && l.id !== here.id) ?? null;
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };

  return (
    <div
      className={`lang-menu${open ? " open" : ""}`}
      ref={root}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        e.stopPropagation(); // closes the panel only; the selected part stays selected
        close();
      }}
      onBlur={(e) => open && !e.currentTarget.contains(e.relatedTarget as Node | null) && setOpen(false)}
    >
      <button
        ref={button}
        className="lang-button"
        data-action="language"
        aria-expanded={open}
        aria-controls={id}
        aria-label={also ? t("nav.languageBoth", { lang: here.name, second: also.name }) : t("nav.languageNow", { lang: here.name })}
        title={t("entry.language")}
        onClick={() => setOpen((o) => !o)}
      >
        <GlobeIcon />
        <span className="lang-name" lang={here.id} translate="no">
          {here.name}
        </span>
        <span className="lang-code" lang={here.id} translate="no">
          {code(here.id)}
        </span>
        {also && (
          <span className="lang-also" lang={also.id} translate="no">
            <span className="lang-name">+ {also.name}</span>
            <span className="lang-code">+{code(also.id)}</span>
          </span>
        )}
        <CaretIcon />
      </button>
      <div id={id} className="lang-panel" role="group" aria-label={t("entry.language")} tabIndex={-1} hidden={!open}>
        <p className="lang-heading" id={`${id}-lang`}>
          {t("entry.language")}
        </p>
        <ul className="lang-list" aria-labelledby={`${id}-lang`}>
          {locales.map((l) => (
            <li key={l.id}>
              <a
                href={languageHref(l.id)}
                hrefLang={l.id}
                lang={l.id}
                translate="no"
                data-lang={l.id}
                aria-current={l.id === here.id ? "true" : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  if (l.id === here.id) close();
                  else window.location.assign(languageHref(l.id)); // the hash now, not when the menu was drawn
                }}
              >
                {l.name}
                {l.id === here.id && <CheckIcon />}
              </a>
            </li>
          ))}
        </ul>
        <fieldset className="lang-second">
          <legend className="lang-heading">{t("nav.alsoShow")}</legend>
          <p className="lang-hint">{t("nav.alsoHint")}</p>
          <div className="lang-chips">
            <label>
              <input type="radio" name={`${id}-second`} value="" checked={!also} onChange={() => setSecond(null)} />
              <span>{t("nav.alsoNone")}</span>
            </label>
            {locales
              .filter((l) => l.id !== here.id)
              .map((l) => (
                <label key={l.id} lang={l.id} translate="no">
                  <input
                    type="radio"
                    name={`${id}-second`}
                    value={l.id}
                    checked={also?.id === l.id}
                    onChange={() => setSecond(l.id)}
                  />
                  <span>{l.name}</span>
                </label>
              ))}
          </div>
        </fieldset>
      </div>
    </div>
  );
}
