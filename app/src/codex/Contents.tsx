import { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { asset } from "../content/load";
import type { CodexIndex } from "../content/schema";
import { t } from "../i18n";
import { fold, paddedNumber } from "../i18n/format";
import type { CodexStore } from "../state/codex";
import { entryHref } from "../state/params";

type IndexEntry = CodexIndex["entries"][number];

export const entryNumber = (n: number) => t("entry.number", { number: paddedNumber(n) });

/**
 * The codex's table of contents: every registered entry, chapter by chapter (in zoom
 * order), then the rest by number. Entries not drawn yet are listed by name but can't be opened.
 */
export function Contents({ store }: { store: CodexStore }) {
  const index = store((s) => s.index);
  const current = store((s) => s.entry.id);
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  // "chapters" or a course framework id: AP Biology units, NGSS, textbook chapters.
  const [by, setBy] = useState("chapters");

  const groups = useMemo(() => {
    const byNumber = (a: IndexEntry, b: IndexEntry) => a.number - b.number;
    const fw = index.curricula.find((c) => c.id === by);
    if (fw) {
      const tagged = fw.groups.map((g) => ({
        id: g.id,
        title: g.title,
        entries: index.entries.filter((e) => e.curriculum?.[fw.id]?.includes(g.id)).sort(byNumber),
      }));
      const untagged = index.entries.filter((e) => !e.curriculum?.[fw.id]?.length).sort(byNumber);
      return [...tagged, ...(untagged.length ? [{ id: "untagged", title: t("contents.untagged"), entries: untagged }] : [])];
    }
    const byId = new Map(index.entries.map((e) => [e.id, e]));
    const inChapter = new Set(index.chapters.flatMap((c) => c.entries));
    const rest = index.entries.filter((e) => !inChapter.has(e.id)).sort((a, b) => a.number - b.number);
    return [
      ...index.chapters.map((c) => ({
        id: c.id,
        title: c.title,
        entries: c.entries.map((id) => byId.get(id)).filter((e) => e !== undefined),
      })),
      ...(rest.length
        ? [{ id: "more", title: t(index.chapters.length ? "contents.more" : "contents.all"), entries: rest }]
        : []),
    ];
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
  const close = () => dialog.current?.close();

  return (
    <>
      <button className="contents-open" onClick={() => dialog.current?.showModal()} aria-haspopup="dialog">
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
          <path d="M2 3.5h10M2 7h10M2 10.5h6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
        {t("contents.open")}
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
            <header>
              <h2 id="contents-title">{t("contents.title")}</h2>
              <p>{t("contents.ready", { ready, total: index.entries.length })}</p>
              <button className="close" onClick={close} aria-label={t("contents.close")}>
                ×
              </button>
            </header>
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
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("contents.search")}
              aria-label={t("contents.searchLabel")}
            />
            {visible.map((g) => (
              <section key={g.id} aria-label={g.title}>
                <h3>{g.title}</h3>
                <ul>
                  {g.entries.map((e) => (
                    <li key={e.id}>
                      <EntryCard entry={e} current={e.id === current} onCurrent={close} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {!visible.length && <p className="empty">{t("contents.empty", { query: query.trim() })}</p>}
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}

function EntryCard({ entry, current, onCurrent }: { entry: IndexEntry; current: boolean; onCurrent(): void }) {
  const locked = entry.status === "locked";
  const body = (
    <>
      <span className="thumb" aria-hidden>
        {entry.thumbnail ? <img src={asset(entry.thumbnail)} alt="" draggable={false} /> : "?"}
      </span>
      <span className="number">{entryNumber(entry.number)}</span>
      <span className="title">{entry.title}</span>
      {(current || locked) && <span className="state">{t(current ? "contents.current" : "contents.locked")}</span>}
    </>
  );
  if (locked) {
    return (
      <div className="entry-card locked" data-entry={entry.id}>
        {body}
      </div>
    );
  }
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
      {body}
    </a>
  );
}
