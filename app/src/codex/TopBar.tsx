import { useMemo, useRef } from "react";
import { t } from "../i18n";
import type { CodexIndex } from "../content/schema";
import type { CodexStore } from "../state/codex";
import { entryHref } from "../state/params";
import { Contents, entryNumber, type ContentsHandle } from "./Contents";
import { MarkIcon, NextIcon, PrevIcon } from "./icons";
import { LanguageMenu } from "./LanguageMenu";
import { chapterOf, neighbours, type IndexEntry } from "./nav";

/**
 * The running head across the spread: the atlas's name, where this entry sits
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
      <div className="wordmark">
        <MarkIcon />
        <span className="wordmark-name" translate="no">{t("app.name")}</span>
      </div>
      <div className="topbar-where">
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
        {chapter && <ChapterTrail index={index} name={chapter.title} ids={chapter.entries} here={entry.id} />}
      </div>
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
 * The chapter as a string of beads, in zoom order: this page is the lit one, the drawn
 * pages are links, the ones not drawn yet are empty rings. A glance says how far in you are.
 */
function ChapterTrail({ index, name, ids, here }: { index: CodexIndex; name: string; ids: string[]; here: string }) {
  const entries = ids.map((id) => index.entries.find((e) => e.id === id)).filter((e) => e !== undefined);
  if (entries.length < 2) return null;
  return (
    <nav className="trail" aria-label={name}>
      <ol>
        {entries.map((e) => {
          const label = `${entryNumber(e.number)} ${e.title}`;
          if (e.id === here) {
            return (
              <li key={e.id}>
                <span className="bead bead-here" aria-current="page" aria-label={label} title={label} />
              </li>
            );
          }
          if (e.status !== "available") {
            return (
              <li key={e.id} aria-hidden>
                <span className="bead bead-locked" />
              </li>
            );
          }
          return (
            <li key={e.id}>
              <a className="bead" data-entry={e.id} href={entryHref(e.id)} aria-label={label} title={label} />
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** Previous or next entry: a link that keeps the session's flags (language too), or a dim stub at either end. */
function PageLink({ to, dir }: { to?: IndexEntry; dir: "prev" | "next" }) {
  const icon = dir === "prev" ? <PrevIcon /> : <NextIcon />;
  if (!to) {
    const none = t(dir === "prev" ? "nav.prevNone" : "nav.nextNone");
    return (
      <a className="pager-link" data-action={dir} aria-disabled="true" aria-label={none} title={none}>
        {icon}
      </a>
    );
  }
  const name = t(dir === "prev" ? "nav.prev" : "nav.next", { title: `${entryNumber(to.number)} ${to.title}` });
  return (
    <a className="pager-link" data-action={dir} data-entry={to.id} href={entryHref(to.id)} rel={dir} aria-label={name} title={name}>
      {icon}
    </a>
  );
}
