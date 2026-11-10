import { useMemo, useRef, type MouseEvent } from "react";
import { t } from "../i18n";
import type { CodexStore } from "../state/codex";
import { entryHref, homeHref } from "../state/params";
import { Contents, entryNumber, type ContentsHandle } from "./Contents";
import { MarkIcon, NextIcon, PrevIcon } from "./icons";
import { LanguageMenu } from "./LanguageMenu";
import { chapterOf, neighbours, type IndexEntry } from "./nav";

/**
 * The running head across the spread: the atlas's name (the way home), where this entry sits
 * (chapter › entry), the pages before and after it, the contents and the language.
 */
export function TopBar({ store }: { store: CodexStore }) {
  const index = store((s) => s.index);
  const entry = store((s) => s.entry);
  const contents = useRef<ContentsHandle>(null);
  const chapter = chapterOf(index, entry.id);
  const { prev, next } = useMemo(() => neighbours(index, entry.id), [index, entry.id]);
  return (
    <header className="topbar">
      <a className="wordmark" href={homeHref()} title={t("nav.home")}>
        <MarkIcon />
        <span className="wordmark-name">{t("app.name")}</span>
      </a>
      <nav className="crumbs" aria-label={t("nav.breadcrumb")}>
        <ol>
          {chapter && (
            <li className="crumb-chapter">
              <button data-chapter={chapter.id} onClick={() => contents.current?.open(chapter.id)} title={t("nav.chapterHint")}>
                {chapter.title}
              </button>
            </li>
          )}
          <li className="crumb-entry">
            <span aria-current="page">
              <span className="crumb-number">{entryNumber(entry.number)}</span> {entry.title}
            </span>
          </li>
        </ol>
      </nav>
      <div className="topbar-tools">
        <nav className="pager" aria-label={t("nav.pager")}>
          <PageLink to={prev} dir="prev" />
          <PageLink to={next} dir="next" />
        </nav>
        <Contents ref={contents} store={store} />
        <LanguageMenu store={store} />
      </div>
    </header>
  );
}

/**
 * Ways past what comes first for the keyboard (the running head; the ledger with its notes and
 * sources, before the specimen's controls), seen only while they have focus. They move focus
 * without touching the address, whose hash holds the view.
 */
export function SkipLinks({ store }: { store: CodexStore }) {
  const reviewing = store((s) => s.reviewing);
  const skip = (e: MouseEvent, to: string) => {
    e.preventDefault();
    const target = document.getElementById(to);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest" });
  };
  return (
    <>
      {!reviewing && (
        <a className="skip-link" href="#lesson" onClick={(e) => skip(e, "lesson")}>
          {t("nav.skipLesson")}
        </a>
      )}
      <a className="skip-link" href="#specimen" onClick={(e) => skip(e, "specimen")}>
        {t("nav.skipSpecimen")}
      </a>
    </>
  );
}

/** Previous or next entry: a link that keeps the session's flags (language too), or a dim stub at either end. */
function PageLink({ to, dir }: { to?: IndexEntry; dir: "prev" | "next" }) {
  const icon = dir === "prev" ? <PrevIcon /> : <NextIcon />;
  if (!to) {
    const none = t(dir === "prev" ? "nav.prevNone" : "nav.nextNone");
    return (
      <a className="pager-link" data-action={dir} aria-disabled="true" aria-label={none} data-tip={none}>
        {icon}
      </a>
    );
  }
  const name = t(dir === "prev" ? "nav.prev" : "nav.next", { title: `${entryNumber(to.number)} ${to.title}` });
  return (
    <a className="pager-link" data-action={dir} data-entry={to.id} href={entryHref(to.id)} rel={dir} aria-label={name} data-tip={name}>
      {icon}
    </a>
  );
}
