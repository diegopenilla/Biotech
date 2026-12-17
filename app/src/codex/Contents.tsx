import { useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { asset } from "../content/load";
import { t } from "../i18n";
import { fold, paddedNumber } from "../i18n/format";
import type { CodexIndex } from "../content/schema";
import type { CodexStore } from "../state/codex";
import { entryHref } from "../state/params";
import { labelledFound, type Progress } from "../state/progress";
import { ContentsIcon } from "./icons";
import { reducedMotion, turnRound, type Ink } from "./inks";
import { LegalLinks } from "./LegalLinks";
import { chapterGroups, curriculumGroups, unitGroups, type EntryGroup, type IndexEntry, type UnitGroup } from "./nav";

export const entryNumber = (n: number) => t("entry.number", { number: paddedNumber(n) });

export interface ContentsHandle {
  /** Open the contents; with a chapter id, at that chapter. */
  open(chapter?: string): void;
}

/**
 * The codex's table of contents: every registered entry, unit by unit (shaped like a biology
 * course), chapter by chapter (in zoom order), with a rail to jump between units; or by a
 * course's units ("Browse by"). Entries ready to open are cards; those not drawn yet are
 * listed quietly by name. The entry open now, its chapter and its unit are marked, and each
 * unit, group and card says how many of its labelled parts the learner has found there
 * ("3 of 9 parts found").
 */
export function Contents({ store, ref }: { store: CodexStore; ref?: React.Ref<ContentsHandle> }) {
  const index = store((s) => s.index);
  const current = store((s) => s.entry.id);
  const progress = store((s) => s.progress);
  return <ContentsView ref={ref} index={index} current={current} progress={progress} />;
}

/** The contents itself, for pages without an entry's store (the home page: no entry is open). */
export function ContentsView({ index, current, progress, ref }: {
  index: CodexIndex;
  current: string | null;
  progress: Progress;
  ref?: React.Ref<ContentsHandle>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const browseId = useId();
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
    // The rail shows the unit you are in (on phones it is a row of chips that may start off screen).
    d.querySelector(".unit-rail .here")?.scrollIntoView({ block: "nearest", inline: "center" });
    const target = scrollTo.chapter
      ? d.querySelector(`[data-group="${CSS.escape(scrollTo.chapter)}"]`)
      : d.querySelector(".entry-card[aria-current='page']");
    target?.scrollIntoView({ block: scrollTo.chapter ? "start" : "nearest" });
    setScrollTo(null);
  }, [scrollTo]);

  // The sticky head's height, so the unit rail and scrolled-to sections stay clear of it.
  const head = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const h = head.current;
    const d = dialog.current;
    if (!h || !d || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => d.style.setProperty("--head-h", `${h.offsetHeight}px`));
    ro.observe(h);
    return () => ro.disconnect();
  }, []);

  const byUnits = by === "chapters";
  const units = useMemo(() => (byUnits ? unitGroups(index) : []), [index, byUnits]);
  // Course modes list flat groups; the chapters mode lists units, plus any entry no chapter holds.
  const groups = useMemo(() => {
    const fallback = (id: string) =>
      t(id === "untagged" ? "contents.untagged" : index.chapters.length ? "contents.more" : "contents.all");
    const flat = curriculumGroups(index, by) ?? chapterGroups(index).filter((g) => g.id === "more");
    return flat.map((g) => ({ ...g, title: g.title ?? fallback(g.id) }));
  }, [index, by]);

  // Accent- and case-insensitive; a bare number finds its entry ("12" or "012").
  const q = fold(query.trim());
  const digits = /^\d+$/.test(q) ? Number(q) : null;
  const matching = (g: EntryGroup) => ({
    ...g,
    entries: g.entries.filter((e) => e.number === digits || fold(`${entryNumber(e.number)} ${e.title}`).includes(q)),
  });
  const visible = groups.map(matching).filter((g) => g.entries.length);
  const visibleUnits = units
    .map((u) => ({ ...u, chapters: u.chapters.map(matching).filter((g) => g.entries.length) }))
    .filter((u) => u.chapters.length);
  const ready = index.entries.filter((e) => e.status === "available").length;
  // Labelled parts found, out of the entry's labelled parts (none counted without that total).
  const total = (e: IndexEntry) => e.counts?.parts ?? 0;
  const found = (e: IndexEntry) => Math.min(labelledFound(progress, e.id), total(e));
  const foundText = (entries: IndexEntry[]) =>
    t("contents.found", {
      found: entries.reduce((n, e) => n + found(e), 0),
      total: entries.reduce((n, e) => n + total(e), 0),
    });
  const close = () => dialog.current?.close();
  const entriesOf = (u: UnitGroup) => u.chapters.flatMap((g) => g.entries);
  const hereUnit = units.find((u) => entriesOf(u).some((e) => e.id === current))?.id;
  const jump = (unit: string) =>
    dialog.current?.querySelector(`.contents-unit[data-unit="${CSS.escape(unit)}"]`)?.scrollIntoView({ block: "start" });

  const group = (g: EntryGroup, Heading: "h3" | "h4") => {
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
          <Heading id={`contents-group-${g.id}`}>{g.title}</Heading>
          {parts > 0 && <span className="group-found">{foundText(g.entries)}</span>}
        </div>
        {g.summary && <p className="group-summary">{g.summary}</p>}
        {open.length > 0 && (
          <ul className="cards">
            {open.map((e) => (
              <li key={e.id}>
                <EntryCard entry={e} current={e.id === current} found={found(e)} total={total(e)} onCurrent={close} />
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
  };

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
            <header className="contents-head" ref={head}>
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
                  <div className="contents-browse">
                    <span id={browseId}>{t("contents.browse")}</span>
                    <div className="seg" role="radiogroup" aria-labelledby={browseId}>
                      {[{ id: "chapters", name: t("contents.byChapter") }, ...index.curricula].map((c) => (
                        <button key={c.id} role="radio" aria-checked={by === c.id} data-by={c.id} onClick={() => setBy(c.id)}>
                          {c.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </header>
            <div className={`contents-body${byUnits && !q ? " with-rail" : ""}`}>
              {byUnits && !q && (
                <nav className="unit-rail" aria-label={t("contents.units")}>
                  <ol>
                    {units.map((u) => {
                      const all = entriesOf(u);
                      return (
                        <li key={u.id}>
                          <button
                            className={u.id === hereUnit ? "here" : undefined}
                            data-unit={u.id}
                            aria-current={u.id === hereUnit ? "location" : undefined}
                            onClick={() => jump(u.id)}
                          >
                            <span className="unit-number">{t("contents.unit", { number: u.number })}</span>
                            <span className="unit-title">{u.title}</span>
                            <span className="unit-ready">
                              {t("contents.unitReady", {
                                ready: all.filter((e) => e.status === "available").length,
                                total: all.length,
                              })}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </nav>
              )}
              <div className="contents-list">
                {visibleUnits.map((u) => {
                  const all = entriesOf(units.find((x) => x.id === u.id)!);
                  const parts = all.reduce((n, e) => n + found(e), 0);
                  return (
                    <section
                      key={u.id}
                      className={`contents-unit${u.id === hereUnit ? " here" : ""}`}
                      data-unit={u.id}
                      aria-labelledby={`contents-unit-${u.id}`}
                    >
                      <div className="unit-head">
                        <h3 id={`contents-unit-${u.id}`}>
                          <span className="unit-number">{t("contents.unit", { number: u.number })}</span>{" "}
                          <span className="unit-title">{u.title}</span>
                        </h3>
                        <span className="unit-found">
                          <span>
                            {t("contents.unitReady", {
                              ready: all.filter((e) => e.status === "available").length,
                              total: all.length,
                            })}
                          </span>
                          {parts > 0 && <span className="unit-parts">{foundText(all)}</span>}
                        </span>
                      </div>
                      {u.chapters.map((g) => group(g, "h4"))}
                    </section>
                  );
                })}
                {visible.map((g) => group(g, "h3"))}
                {!visible.length && !visibleUnits.length && (
                  <p className="empty">{t("contents.empty", { query: query.trim() })}</p>
                )}
                {!byUnits && <p className="contents-trademarks">{t("contents.trademarks")}</p>}
                <LegalLinks className="contents-legal" />
              </div>
            </div>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}

function EntryCard({ entry, current, found, total, onCurrent }: {
  entry: IndexEntry;
  current: boolean;
  found: number;
  total: number;
  onCurrent(): void;
}) {
  // Pointing at a card turns its specimen round, as on the home page (its pack's orbit drawings).
  const img = useRef<HTMLImageElement>(null);
  const stop = useRef<(() => void) | null>(null);
  const still = () => {
    stop.current?.();
    stop.current = null;
  };
  const turn = () => {
    if (!entry.pack || !entry.thumbnail || stop.current || reducedMotion()) return;
    const show = (ink: Ink | null, all: Ink[]) => {
      const el = img.current;
      if (!el) return;
      // Every view at the scale that fits the widest one, so the specimen turns without swelling.
      const scale = el.parentElement!.clientWidth / Math.max(...all.map((i) => Math.max(i.w, i.h)));
      el.src = ink ? ink.url : asset(entry.thumbnail!);
      el.style.width = ink ? `${ink.w * scale}px` : "";
      el.style.height = ink ? `${ink.h * scale}px` : "";
    };
    stop.current = turnRound(entry.pack, Infinity, show);
  };
  useEffect(() => still, []);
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
      onPointerEnter={(e) => e.pointerType !== "touch" && turn()}
      onPointerLeave={still}
      onFocus={turn}
      onBlur={still}
    >
      <span className="thumb" aria-hidden>
        {entry.thumbnail && <img ref={img} src={asset(entry.thumbnail)} alt="" draggable={false} />}
      </span>
      <span className="card-text">
        <span className="number">{entryNumber(entry.number)}</span>
        <span className="title">{entry.title}</span>
        {current && <span className="state">{t("contents.current")}</span>}
        {found > 0 && <span className="found">{t("contents.found", { found, total })}</span>}
      </span>
    </a>
  );
}
