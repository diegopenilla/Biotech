import { useEffect, useState } from "react";
import type { CodexIndex, Entry, Fact, TourStop } from "../content/schema";
import { currentLang, t } from "../i18n";
import { formatRange, quantity, formatNumber } from "../i18n/format";
import type { CodexStore } from "../state/codex";
import { entryHref } from "../state/params";
import type { Molecule } from "../useMolecule";
import { Contents, entryNumber } from "./Contents";

/** Left page of the spread: identity, tour, narrative with live words, stats, parts, sources. */
export function Ledger({ store, molecule }: { store: CodexStore; molecule: Molecule | null }) {
  const entry = store((s) => s.entry);
  return (
    <div className="ledger">
      <EntryHeader store={store} entry={entry} />
      <TourRibbon store={store} />
      <Narrative store={store} />
      <StatsLedger entry={entry} molecule={molecule} />
      <PartsList store={store} molecule={molecule} />
      <Sources entry={entry} molecule={molecule} />
    </div>
  );
}

function sourceHref(f: Fact): string | undefined {
  const src = f.source ?? Object.values(f.by_organism ?? {})[0]?.source;
  if (!src) return undefined;
  if (src.doi) return `https://doi.org/${src.doi}`;
  if (src.pmid) return `https://pubmed.ncbi.nlm.nih.gov/${src.pmid}/`;
  return src.url;
}

function EntryHeader({ store, entry }: { store: CodexStore; entry: Entry }) {
  const wonder = entry.wonder;
  const wonderFact = wonder ? entry.facts[wonder.fact] : undefined;
  const index = store((s) => s.index);
  return (
    <header className="entry-header">
      <div className="entry-topline">
        <div className="entry-number">{entryNumber(entry.number)}</div>
        <LanguageMenu index={index} />
        <Contents store={store} />
      </div>
      {entry.i18n.status !== "source" && entry.i18n.status !== "reviewed" && (
        <p className="review-badge" title={t("entry.reviewNote")}>
          {t("entry.reviewBadge")}
        </p>
      )}
      <h1>{entry.title}</h1>
      {entry.subtitle && <p className="subtitle">{entry.subtitle}</p>}
      <ul className="types" aria-label={t("entry.types")}>
        {entry.types.map((t) => (
          <li key={t.id}>{t.label}</li>
        ))}
      </ul>
      {wonder && (
        <p className="wonder">
          {wonder.text}
          {wonderFact && (
            <a className="cite" data-cite href={sourceHref(wonderFact)} target="_blank" rel="noreferrer" title={wonderFact.source?.citation}>
              {t("entry.source")}
            </a>
          )}
        </p>
      )}
      {entry.habitat && (
        <p className="habitat">
          <span>{t("entry.habitat")}</span> {entry.habitat}
        </p>
      )}
    </header>
  );
}

function TourRibbon({ store }: { store: CodexStore }) {
  const entry = store((s) => s.entry);
  const stop = store((s) => s.stop);
  const goToStop = store((s) => s.goToStop);
  if (entry.tour.length < 2) return null;
  return (
    <nav className="tour-ribbon" aria-label={t("tour.nav")}>
      <ol>
        {entry.tour.map((s, i) => (
          <li key={s.id} className={i === stop ? "current" : i < stop ? "done" : ""}>
            <button onClick={() => goToStop(i)} aria-current={i === stop ? "step" : undefined} title={s.title}>
              <span className="dot" />
              <span className="sr">{t("tour.stop", { n: i + 1, title: s.title })}</span>
            </button>
          </li>
        ))}
      </ol>
      <span className="tour-count">{t("tour.count", { n: stop + 1, total: entry.tour.length })}</span>
    </nav>
  );
}

const LIVE = /\{([a-z0-9-]+)(?:\|([^}]*))?\}/g;

function Narrative({ store }: { store: CodexStore }) {
  const entry = store((s) => s.entry);
  const stop = store((s) => s.stop);
  const here = entry.tour[stop];
  if (!here) return null;
  const pieces: (string | { part: string; text: string })[] = [];
  let last = 0;
  for (const m of here.text.matchAll(LIVE)) {
    pieces.push(here.text.slice(last, m.index));
    const part = entry.parts.find((p) => p.id === m[1]);
    pieces.push({ part: m[1], text: m[2] ?? part?.name ?? m[1] });
    last = m.index! + m[0].length;
  }
  pieces.push(here.text.slice(last));
  return (
    <section className="narrative" aria-live="polite">
      <h2>{here.title}</h2>
      <p>
        {pieces.map((p, i) => (typeof p === "string" ? p : <LiveWord key={i} store={store} part={p.part} text={p.text} />))}
      </p>
      {here.predict && <MarginQuestion key={here.id} predict={here.predict} />}
    </section>
  );
}

function LiveWord({ store, part, text }: { store: CodexStore; part: string; text: string }) {
  const lit = store((s) => (s.hovered ?? s.selected) === part);
  const color = store((s) => s.entry.parts.find((p) => p.id === part)?.color ?? "#2b2118");
  const { hover, frame } = store.getState();
  return (
    <button
      className={`live-word${lit ? " lit" : ""}`}
      data-part={part}
      style={{ "--part": color } as React.CSSProperties}
      onMouseEnter={() => hover(part)}
      onMouseLeave={() => hover(null)}
      onFocus={() => hover(part)}
      onBlur={() => hover(null)}
      onClick={() => frame(part)}
      aria-label={t("tour.liveWord", { name: text })}
    >
      {text}
    </button>
  );
}

function MarginQuestion({ predict }: { predict: NonNullable<TourStop["predict"]> }) {
  const [choice, setChoice] = useState<number | null>(null);
  useEffect(() => setChoice(null), [predict]);
  return (
    <aside className="margin-question">
      <p className="q">
        <span className="qmark" aria-hidden>
          ?
        </span>
        {predict.question}
      </p>
      <div className="options" role="group" aria-label={t("tour.prediction")}>
        {predict.options.map((o, i) => (
          <button
            key={i}
            onClick={() => setChoice(i)}
            aria-pressed={choice === i}
            className={choice === null ? "" : i === predict.answer ? "right" : i === choice ? "wrong" : ""}
          >
            {o}
          </button>
        ))}
      </div>
      {choice !== null && <p className="reveal">{predict.reveal}</p>}
    </aside>
  );
}

/** A measured or cited value. Measures are in Å; unit "nm" shows them in nanometres. */
function formatValue(v: number, unit?: string): string {
  if (unit === "nm") return quantity(v / 10, "nm", 1);
  return formatNumber(v, Number.isInteger(v) ? 0 : 1);
}

function StatsLedger({ entry, molecule }: { entry: Entry; molecule: Molecule | null }) {
  if (!entry.stats.length) return null;
  const organism = molecule?.meta.source.organism;
  return (
    <section className="stats" aria-label={t("stats.label")}>
      <h3>{t("stats.label")}</h3>
      <table>
        <tbody>
          {entry.stats.map((s) => {
            const m = s.measure ? molecule?.meta.measures[s.measure] : undefined;
            const f = s.fact ? entry.facts[s.fact] : undefined;
            const lit = f?.by_organism && organism ? f.by_organism[organism]?.value : f?.value;
            const ok = m && lit !== undefined
              ? Math.abs(m.value - lit) <= Math.max(lit * (f?.tolerance ?? 0), 1e-9)
              : undefined;
            return (
              <tr key={s.id}>
                <th>{s.label}</th>
                <td className="value">
                  {m ? formatValue(m.value, s.unit) : f?.range ? formatRange(f.range[0], f.range[1], s.unit_label) : "—"}
                </td>
                <td className="lit">
                  {f && (
                    <a href={sourceHref(f)} target="_blank" rel="noreferrer" title={f.statement}>
                      {lit !== undefined && m ? t("stats.literature", { value: formatValue(lit, s.unit) }) : t("stats.source")}
                      {ok === true && <span className="ok" aria-label={t("stats.matches")}> ✓</span>}
                    </a>
                  )}
                  {!f && m && molecule && (
                    <a href={molecule.meta.source.url} target="_blank" rel="noreferrer" title={m.method} data-cite>
                      {t("stats.model")}
                    </a>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

function PartsList({ store, molecule }: { store: CodexStore; molecule: Molecule | null }) {
  const entry = store((s) => s.entry);
  const lit = store((s) => s.hovered ?? s.selected);
  const selected = store((s) => s.selected);
  const found = store((s) => s.discovered[s.entry.id]);
  const { hover, toggle } = store.getState();
  const present = new Set(molecule?.meta.parts.filter((p) => p.atoms > 0).map((p) => p.id) ?? []);
  const parts = entry.parts.filter((p) => present.has(p.id));
  const discovered = parts.filter((p) => found?.includes(p.id)).length;
  const [confirming, setConfirming] = useState(false);
  const resetProgress = store((s) => s.resetProgress);
  return (
    <section className="parts" aria-label={t("parts.label")}>
      <h3>
        {t("parts.label")} <span className="found">{t("parts.found", { found: discovered, total: parts.length })}</span>
      </h3>
      {discovered > 0 && (
        <div className="progress-reset">
          {confirming ? (
            <>
              <span>{t("parts.resetAsk")}</span>
              <button
                onClick={() => {
                  resetProgress();
                  setConfirming(false);
                }}
              >
                {t("parts.resetForget")}
              </button>
              <button onClick={() => setConfirming(false)}>{t("parts.resetKeep")}</button>
            </>
          ) : (
            <button onClick={() => setConfirming(true)}>{t("parts.reset")}</button>
          )}
        </div>
      )}
      <ul>
        {parts.map((p) => (
          <li key={p.id}>
            <button
              className={`part${lit === p.id ? " lit" : ""}${found?.includes(p.id) ? " found" : ""}`}
              data-part={p.id}
              onMouseEnter={() => hover(p.id)}
              onMouseLeave={() => hover(null)}
              onFocus={() => hover(p.id)}
              onBlur={() => hover(null)}
              onClick={() => toggle(p.id)}
              aria-pressed={selected === p.id}
            >
              <span className="swatch" style={{ background: p.color ?? undefined }} aria-hidden />
              <span className="name">{p.name}</span>
              {p.note && <span className="note">{p.note}</span>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Sources({ entry, molecule }: { entry: Entry; molecule: Molecule | null }) {
  if (!molecule) return null;
  const s = molecule.meta.source;
  return (
    <footer className="sources">
      <a href={s.url} target="_blank" rel="noreferrer">
        {t("sources.pdb", { id: s.pdb_id })}
      </a>{" "}
      {/* Provenance is quoted as published, in English. */}
      <span lang="en" translate="no">
        · {s.method}
        {s.resolution ? `, ${quantity(s.resolution, "Å")}` : ""} · {s.citation_title} ({s.journal}, {s.year})
      </span>{" "}
      ·{" "}
      <a href={`https://doi.org/${s.doi}`} target="_blank" rel="noreferrer">
        {t("sources.doi")}
      </a>{" "}
      · <span lang="en" translate="no">{s.license}</span>
      {entry.related.length > 0 && (
        <div className="related">
          <span>{t("sources.related")}</span>
          {entry.related.map((r) =>
            r.status === "available" ? (
              <a key={r.id} href={entryHref(r.id)}>
                {entryNumber(r.number)} {r.title}
              </a>
            ) : (
              <span key={r.id} className="locked" title={t("sources.locked")}>
                {entryNumber(r.number)} {r.title}
              </span>
            ),
          )}
        </div>
      )}
    </footer>
  );
}

/** The languages on offer; choosing one reloads the page in it, keeping the entry and the view. */
function LanguageMenu({ index }: { index: CodexIndex }) {
  if (index.locales.length < 2) return null;
  const lang = currentLang();
  return (
    <label className="language">
      <span className="sr">{t("entry.language")}</span>
      <select
        value={index.locales.some((l) => l.id === lang) ? lang : index.locales[0].id}
        onChange={(e) => {
          const q = new URLSearchParams(window.location.search);
          q.set("lang", e.target.value);
          window.location.assign(`?${q.toString()}${window.location.hash}`);
        }}
      >
        {index.locales.map((l) => (
          <option key={l.id} value={l.id} lang={l.id} translate="no">
            {l.name}
          </option>
        ))}
      </select>
    </label>
  );
}
