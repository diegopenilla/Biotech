import { useMemo, useRef } from "react";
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
