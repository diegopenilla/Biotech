import { useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { asset } from "../content/load";
import { t } from "../i18n";
import { fold, paddedNumber } from "../i18n/format";
import type { CodexStore } from "../state/codex";
import { entryHref } from "../state/params";
import { ContentsIcon } from "./icons";
import { chapterGroups, curriculumGroups, type IndexEntry } from "./nav";

export const entryNumber = (n: number) => t("entry.number", { number: paddedNumber(n) });

export interface ContentsHandle {
  /** Open the contents; with a chapter id, at that chapter. */
  open(chapter?: string): void;
}

/**
 * The codex's table of contents: every registered entry, chapter by chapter (in zoom
 * order), then the rest by number; or by a course's units ("Browse by"). Entries ready to
 * open are cards; those not drawn yet are listed quietly by name. The entry open now and
 * its chapter are marked, and each group says how many parts the learner has found there.
 */
export function Contents({ store, ref }: { store: CodexStore; ref?: React.Ref<ContentsHandle> }) {
  const index = store((s) => s.index);
  const current = store((s) => s.entry.id);
  const discovered = store((s) => s.progress.discovered);
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  // "chapters" or a course framework id: AP Biology units, NGSS, textbook chapters.
  const [by, setBy] = useState("chapters");
  // Where to scroll once the dialog has rendered: a chapter, or (null) the entry open now.
  const [scrollTo, setScrollTo] = useState<{ chapter: string | null } | null>(null);

  const show = (chapter?: string) => {
    if (chapter) setBy("chapters");
    setScrollTo({ chapter: chapter ?? null });
    dialog.current?.showModal();
  };
  useImperativeHandle(ref, () => ({ open: show }));

  useEffect(() => {
    if (!scrollTo || !dialog.current) return;
    const d = dialog.current;
    const target = scrollTo.chapter
      ? d.querySelector(`[data-group="${CSS.escape(scrollTo.chapter)}"]`)
      : d.querySelector(".entry-card[aria-current='page']");
    target?.scrollIntoView({ block: scrollTo.chapter ? "start" : "nearest" });
    setScrollTo(null);
  }, [scrollTo]);

  const groups = useMemo(() => {
    const fallback = (id: string) =>
      t(id === "untagged" ? "contents.untagged" : index.chapters.length ? "contents.more" : "contents.all");
    return (curriculumGroups(index, by) ?? chapterGroups(index)).map((g) => ({ ...g, title: g.title ?? fallback(g.id) }));
  }, [index, by]);

  // Accent- and case-insensitive; a bare number finds its entry ("12" or "012").
  const q = fold(query.trim());
  const digits = /^\d+$/.test(q) ? Number(q) : null;
  const visible = groups
    .map((g) => ({
      ...g,
      entries: g.entries.filter((e) => e.number === digits || fold(`${entryNumber(e.number)} ${e.title}`).includes(q)),
    }))
    .filter((g) => g.entries.length);
  const ready = index.entries.filter((e) => e.status === "available").length;
  const found = (e: IndexEntry) => discovered[e.id]?.length ?? 0;
  const close = () => dialog.current?.close();

  return (
    <>
      <button className="contents-open" onClick={() => show()} aria-haspopup="dialog">
        <ContentsIcon />
        <span className="label">{t("contents.open")}</span>
      </button>
      {createPortal(
        <dialog
          ref={dialog}
          className="contents"
          aria-labelledby="contents-title"
          onClose={() => setQuery("")}
          onClick={(e) => e.target === e.currentTarget && close()} // a click on the backdrop
        >
          <div className="contents-inner">
            <header className="contents-head">
              <div>
                <h2 id="contents-title">{t("contents.title")}</h2>
                <p>{t("contents.ready", { ready, total: index.entries.length })}</p>
              </div>
              <button className="close" onClick={close} aria-label={t("contents.close")}>
                <span aria-hidden>×</span>
              </button>
              <div className="contents-tools">
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("contents.search")}
                  aria-label={t("contents.searchLabel")}
                />
                {index.curricula.length > 0 && (
                  <label className="contents-browse">
                    <span>{t("contents.browse")}</span>
                    <select value={by} onChange={(e) => setBy(e.target.value)}>
                      <option value="chapters">{t("contents.byChapter")}</option>
                      {index.curricula.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            </header>
            {visible.map((g) => {
              const open = g.entries.filter((e) => e.status === "available");
              const later = g.entries.filter((e) => e.status !== "available");
              const here = g.entries.some((e) => e.id === current);
              const parts = g.entries.reduce((n, e) => n + found(e), 0);
              return (
                <section
                  key={g.id}
                  className={`contents-group${here ? " here" : ""}`}
                  data-group={g.id}
                  aria-labelledby={`contents-group-${g.id}`}
                >
                  <div className="group-head">
                    <h3 id={`contents-group-${g.id}`}>{g.title}</h3>
                    {parts > 0 && <span className="group-found">{t("contents.found", { n: parts })}</span>}
                  </div>
                  {open.length > 0 && (
                    <ul className="cards">
                      {open.map((e) => (
                        <li key={e.id}>
                          <EntryCard entry={e} current={e.id === current} found={found(e)} onCurrent={close} />
                        </li>
                      ))}
                    </ul>
                  )}
                  {later.length > 0 && (
                    <div className="later">
                      <span className="later-label">{t("contents.locked")}</span>
                      <ul>
                        {later.map((e) => (
                          <li key={e.id} className="entry-locked" data-entry={e.id}>
                            <span className="number">{entryNumber(e.number)}</span> <span className="title">{e.title}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </section>
              );
            })}
            {!visible.length && <p className="empty">{t("contents.empty", { query: query.trim() })}</p>}
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}

function EntryCard({ entry, current, found, onCurrent }: { entry: IndexEntry; current: boolean; found: number; onCurrent(): void }) {
  return (
    <a
      className={`entry-card${current ? " current" : ""}`}
      data-entry={entry.id}
      href={entryHref(entry.id)}
      aria-current={current ? "page" : undefined}
      onClick={(e) => {
        if (!current) return;
        e.preventDefault(); // already here: just close, don't reload and lose the view
        onCurrent();
      }}
    >
      <span className="thumb" aria-hidden>
        {entry.thumbnail && <img src={asset(entry.thumbnail)} alt="" draggable={false} />}
      </span>
      <span className="card-text">
        <span className="number">{entryNumber(entry.number)}</span>
        <span className="title">{entry.title}</span>
        {current && <span className="state">{t("contents.current")}</span>}
        {found > 0 && <span className="found">{t("contents.found", { n: found })}</span>}
      </span>
    </a>
  );
}
