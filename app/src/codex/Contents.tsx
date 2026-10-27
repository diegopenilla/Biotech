import { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { asset } from "../content/load";
import type { CodexIndex } from "../content/schema";
import type { CodexStore } from "../state/codex";
import { entryHref } from "../state/params";

type IndexEntry = CodexIndex["entries"][number];

export const entryNumber = (n: number) => `№ ${String(n).padStart(3, "0")}`;

/**
 * The codex's table of contents: every registered entry, chapter by chapter (in zoom
 * order), then the rest by number. Entries not drawn yet are listed by name but can't be opened.
 */
export function Contents({ store }: { store: CodexStore }) {
  const index = store((s) => s.index);
  const current = store((s) => s.entry.id);
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");

  const groups = useMemo(() => {
    const byId = new Map(index.entries.map((e) => [e.id, e]));
    const inChapter = new Set(index.chapters.flatMap((c) => c.entries));
    const rest = index.entries.filter((e) => !inChapter.has(e.id)).sort((a, b) => a.number - b.number);
    return [
      ...index.chapters.map((c) => ({
        id: c.id,
        title: c.title,
        entries: c.entries.map((id) => byId.get(id)).filter((e) => e !== undefined),
      })),
      ...(rest.length ? [{ id: "more", title: index.chapters.length ? "More entries" : "Entries", entries: rest }] : []),
    ];
  }, [index]);

  const q = query.trim().toLowerCase();
  const visible = groups
    .map((g) => ({ ...g, entries: g.entries.filter((e) => `${entryNumber(e.number)} ${e.title}`.toLowerCase().includes(q)) }))
    .filter((g) => g.entries.length);
  const ready = index.entries.filter((e) => e.status === "available").length;
  const close = () => dialog.current?.close();

  return (
    <>
      <button className="contents-open" onClick={() => dialog.current?.showModal()} aria-haspopup="dialog">
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
          <path d="M2 3.5h10M2 7h10M2 10.5h6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
        Contents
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
              <h2 id="contents-title">Contents</h2>
              <p>
                {ready} of {index.entries.length} entries ready to open
              </p>
              <button className="close" onClick={close} aria-label="Close contents">
                ×
              </button>
            </header>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find an entry by name or №"
              aria-label="Find an entry"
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
            {!visible.length && <p className="empty">No entry matches “{query.trim()}”.</p>}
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
      {(current || locked) && <span className="state">{current ? "Open now" : "Not yet in the codex"}</span>}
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
