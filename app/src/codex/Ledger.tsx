import { useMemo, useState } from "react";
import type { Entry } from "../content/schema";
import { t } from "../i18n";
import { formatRange, quantity, formatNumber } from "../i18n/format";
import type { CodexStore } from "../state/codex";
import { entryHref } from "../state/params";
import type { Molecule } from "../useMolecule";
import { entryNumber } from "./Contents";
import { FieldJournal, ReviewDue, ReviewSession } from "./Journal";
import { Lesson } from "./Lesson";
import { LiveText } from "./LiveText";
import { legalHref } from "./LegalLinks";
import { jumpTo, pageNotes, sourceHref, splitCitation, STRUCTURE_NOTE, type PageNotes } from "./sources";

/**
 * Left page of the spread: the title and the job in a line, then the lesson (its steps, text
 * with live words and checks) at once; why it matters, stats, parts and sources follow.
 */
export function Ledger({ store, molecule }: { store: CodexStore; molecule: Molecule | null }) {
  const entry = store((s) => s.entry);
  const reviewing = store((s) => s.reviewing);
  const notes = useMemo(() => pageNotes(entry), [entry]);
  if (reviewing) {
    // Reviewing hides every part name on the page: the question is which part is lit up.
    // The session waits for the specimen: its part cards ask about parts present in it.
    return (
      <div className="ledger reviewing">
        <EntryHeader store={store} />
        {molecule && <ReviewSession store={store} molecule={molecule} />}
      </div>
    );
  }
  return (
    <div className="ledger">
      <EntryHeader store={store} />
      <ReviewDue store={store} molecule={molecule} />
      <Lesson store={store} />
      <EntryAbout store={store} notes={notes} />
      <StatsLedger entry={entry} molecule={molecule} notes={notes} />
      <PartsList store={store} molecule={molecule} />
      <FieldJournal store={store} molecule={molecule} />
      <References entry={entry} molecule={molecule} notes={notes} />
      <Sources entry={entry} molecule={molecule} />
    </div>
  );
}

/** Numbered notes after a cited line: each jumps to its item in the source list. */
function Notes({ ns, site, title }: { ns: number[]; site: string; title?: string }) {
  if (!ns.length) return null;
  return (
    <sup className="notes">
      {ns.map((n, i) => (
        <span key={n}>
          {i > 0 && ","}
          <a
            id={`note-${site}-${n}`}
            className="note"
            href={`#ref-${n}`}
            data-cite
            aria-label={t("cite.note", { n })}
            title={title}
            onClick={(e) => {
              e.preventDefault();
              jumpTo(`ref-${n}`);
            }}
          >
            {n}
          </a>
        </span>
      ))}
    </sup>
  );
}

function statementsOf(entry: Entry, facts: readonly string[]): string {
  return facts.map((f) => entry.facts[f]?.statement).filter(Boolean).join(" ");
}

function EntryHeader({ store }: { store: CodexStore }) {
  const entry = store((s) => s.entry);
  return (
    <header className="entry-header">
      <div className="entry-number">{entryNumber(entry.number)}</div>
      {entry.i18n.status !== "source" && entry.i18n.status !== "reviewed" && (
        <p className="review-badge" title={t("entry.reviewNote")}>
          {t("entry.reviewBadge")}
        </p>
      )}
      <h1 tabIndex={-1}>{entry.title}</h1>
      {entry.subtitle && <p className="subtitle">{entry.subtitle}</p>}
      <ul className="types" aria-label={t("entry.types")}>
        {entry.types.map((t) => (
          <li key={t.id}>{t.label}</li>
        ))}
      </ul>
    </header>
  );
}

/** What the molecule does for a living thing (the cited why block), its wonder and where it lives. */
function EntryAbout({ store, notes }: { store: CodexStore; notes: PageNotes }) {
  const entry = store((s) => s.entry);
  const { why, wonder, habitat } = entry;
  if (!why && !wonder && !habitat) return null;
  return (
    <div className="about">
      {why && (
        <div className="why">
          <p className="why-lead">
            <LiveText store={store} text={why.lead.text} />
            <Notes ns={notes.numbers(why.lead.facts)} site="why-lead" title={statementsOf(entry, why.lead.facts)} />
          </p>
          {why.points.length > 0 && (
            <>
              <h3>{t("why.label")}</h3>
              <ul className="why-points">
                {why.points.map((p) => (
                  <li key={p.id}>
                    <LiveText store={store} text={p.text} />
                    <Notes ns={notes.numbers(p.facts)} site={`why-${p.id}`} title={statementsOf(entry, p.facts)} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      {wonder && (
        <p className="wonder">
          {wonder.text}
          <Notes ns={notes.numbers([wonder.fact])} site="wonder" title={statementsOf(entry, [wonder.fact])} />
        </p>
      )}
      {habitat && (
        <p className="habitat">
          <span>{t("entry.habitat")}</span> {habitat}
        </p>
      )}
    </div>
  );
}

/** A measured or cited value. Measures are in Å; unit "nm" shows them in nanometres. */
function formatValue(v: number, unit?: string): string {
  if (unit === "nm") return quantity(v / 10, "nm", 1);
  return formatNumber(v, Number.isInteger(v) ? 0 : 1);
}

/** A single cited value with no measure beside it: as published, then its display unit. */
function citedValue(v: number, unit?: string, unitLabel?: string): string {
  if (unit === "nm") return formatValue(v, unit);
  return unitLabel ? quantity(v, unitLabel) : formatNumber(v);
}

function StatsLedger({ entry, molecule, notes }: { entry: Entry; molecule: Molecule | null; notes: PageNotes }) {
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
                  {m
                    ? formatValue(m.value, s.unit)
                    : f?.range
                      ? formatRange(f.range[0], f.range[1], s.unit_label)
                      : lit !== undefined
                        ? citedValue(lit, s.unit, s.unit_label)
                        : "—"}
                </td>
                <td className="lit">
                  {f && (
                    <>
                      {lit !== undefined && m && t("stats.literature", { value: formatValue(lit, s.unit) })}
                      {ok === true && <span className="ok" aria-label={t("stats.matches")}> ✓</span>}
                      <Notes ns={notes.numbers([s.fact!])} site={`stat-${s.id}`} title={f.statement} />
                    </>
                  )}
                  {!f && m && (
                    <>
                      {t("stats.model")}
                      <Notes ns={[STRUCTURE_NOTE]} site={`stat-${s.id}`} title={m.method} />
                    </>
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
  const found = store((s) => s.progress.discovered[s.entry.id]);
  const { hover, toggle } = store.getState();
  const present = new Set(molecule?.meta.parts.filter((p) => p.atoms > 0).map((p) => p.id) ?? []);
  const parts = entry.parts.filter((p) => present.has(p.id));
  // Counted like Contents: labelled parts across every variant (ions don't count; a part
  // only one variant has still waits to be found).
  const labelled = entry.parts.filter((p) => p.label);
  const discovered = labelled.filter((p) => found?.includes(p.id)).length;
  const [confirming, setConfirming] = useState(false);
  const resetProgress = store((s) => s.resetProgress);
  const alt = store((s) => s.alt);
  return (
    <section className="parts" aria-label={t("parts.label")}>
      <h3>
        {t("parts.label")} <span className="found">{t("parts.found", { found: discovered, total: labelled.length })}</span>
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
              {alt && (
                <span className="alt" lang={alt.lang}>
                  {alt.parts.find((a) => a.id === p.id)?.name}
                </span>
              )}
              {p.note && <span className="note">{p.note}</span>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Another entry by number and title: a link when it can be opened, greyed while it is only planned. */
function RegistryLink({ entry }: { entry: Entry["related"][number] }) {
  return entry.status === "available" ? (
    <a href={entryHref(entry.id)} data-entry={entry.id}>
      {entryNumber(entry.number)} {entry.title}
    </a>
  ) : (
    <span className="locked" title={t("sources.locked")}>
      {entryNumber(entry.number)} {entry.title}
    </span>
  );
}

function Sources({ entry, molecule }: { entry: Entry; molecule: Molecule | null }) {
  if (!molecule) return null;
  return (
    <footer className="sources">
      <Provenance entry={entry} molecule={molecule} />
      {entry.gene?.page && (
        <div className="related gene-links">
          <span>{t("sources.gene")}</span>
          <RegistryLink entry={entry.gene.page} />
        </div>
      )}
      {(entry.gene?.products?.length ?? 0) > 0 && (
        <div className="related gene-links">
          <span>{t("sources.builds")}</span>
          {entry.gene!.products!.map((r) => (
            <RegistryLink key={r.id} entry={r} />
          ))}
        </div>
      )}
      {entry.related.length > 0 && (
        <div className="related">
          <span>{t("sources.related")}</span>
          {entry.related.map((r) => (
            <RegistryLink key={r.id} entry={r} />
          ))}
        </div>
      )}
    </footer>
  );
}

/** "How do we know?": where the structure and every number on the page come from. */
function Provenance({ entry, molecule }: { entry: Entry; molecule: Molecule }) {
  const s = molecule.meta.source;
  const measured = entry.stats.filter((st) => st.measure && molecule.meta.measures[st.measure]);
  // What a prediction from sequence alone makes of the same protein (atlas_pipeline.predicted).
  // Absent for a nucleic acid, an engineered chain or an assembly too large to compare.
  const predicted = entry.variants.find((v) => v.id === molecule.meta.variant)?.predicted;
  return (
    <details className="provenance">
      <summary>{t("sources.how")}</summary>
      <p>{t("sources.howModel")}</p>
      <h4>{t("sources.howStructure")}</h4>
      <p>
        <a href={s.url} target="_blank" rel="noreferrer">
          {t("sources.pdb", { id: s.pdb_id })}
        </a>{" "}
        <span lang="en" translate="no">
          · {s.method}
          {s.resolution ? `, ${quantity(s.resolution, "Å")}` : ""} · {s.citation_title} ({s.journal}, {s.year})
        </span>
        {s.assembly && <> · {t("sources.howAssembly", { n: s.assembly.oligomeric_count })}</>}
      </p>
      {measured.length > 0 && (
        <>
          <h4>{t("sources.howMeasured")}</h4>
          <ul>
            {measured.map((st) => {
              const m = molecule.meta.measures[st.measure!];
              return (
                <li key={st.id}>
                  {st.label}: {formatValue(m.value, st.unit)}{" "}
                  <span lang="en" translate="no">
                    ({m.method})
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {predicted && (
        <>
          <h4>{t("sources.howPredicted")}</h4>
          <p>
            {predicted.chains === 1
              ? t("sources.howPredictedOne", { d: quantity(predicted.rmsd_worst, "Å", 2) })
              : t("sources.howPredictedMany", {
                  n: formatNumber(predicted.chains),
                  d: quantity(predicted.rmsd_worst, "Å", 2),
                })}{" "}
            <a href={legalHref("predicted")}>{t("sources.howPredictedLink")}</a>
          </p>
        </>
      )}
    </details>
  );
}

/** Where everything on the page comes from, numbered as the notes in the text. */
function References({ entry, molecule, notes }: { entry: Entry; molecule: Molecule | null; notes: PageNotes }) {
  const s = molecule?.meta.source;
  const pdb = s?.pdb_id ?? entry.variants.find((v) => v.id === entry.default_variant)?.pdb ?? "";
  return (
    <section className="references" aria-label={t("sources.list")}>
      <h3>{t("sources.list")}</h3>
      <ol>
        <li id={`ref-${STRUCTURE_NOTE}`} tabIndex={-1}>
          <span className="ref-n">{STRUCTURE_NOTE}</span>
          <span className="ref-body">
            {s ? (
              <a href={s.url} target="_blank" rel="noreferrer">
                {t("sources.pdb", { id: pdb })}
              </a>
            ) : (
              t("sources.pdb", { id: pdb })
            )}
            {/* Provenance is quoted as published, in English. */}
            {s && (
              <span lang="en" translate="no">
                {" "}
                · {s.method}
                {s.resolution ? `, ${quantity(s.resolution, "Å")}` : ""}. <span className="ref-title">{s.citation_title}</span>{" "}
                <i>{s.journal}</i> ({s.year}).{" "}
                <span className="ref-links">
                  {s.doi && /^10\.\S+\/\S+$/.test(s.doi) && (
                    <a href={`https://doi.org/${s.doi}`} target="_blank" rel="noreferrer">
                      {doiLabel(s.doi)}
                    </a>
                  )}
                  {s.doi && /^10\.\S+\/\S+$/.test(s.doi) && s.pmid && " · "}
                  {s.pmid && (
                    <a href={`https://pubmed.ncbi.nlm.nih.gov/${s.pmid}/`} target="_blank" rel="noreferrer">
                      {pmidLabel(s.pmid)}
                    </a>
                  )}{" "}
                  · {s.license}
                </span>
              </span>
            )}
          </span>
          <BackLink n={STRUCTURE_NOTE} notes={notes} />
        </li>
        {notes.papers.map((p) => {
          const c = splitCitation(p.source.citation);
          return (
            <li key={p.n} id={`ref-${p.n}`} tabIndex={-1} title={p.statements.join(" ")}>
              <span className="ref-n">{p.n}</span>
              <span className="ref-body" lang="en" translate="no">
                {c ? (
                  <>
                    <span className="ref-authors">{c.authors}</span> ({c.year}). <span className="ref-title">{c.rest}</span>
                  </>
                ) : (
                  p.source.citation
                )}{" "}
                <span className="ref-links">
                  {p.source.doi && (
                    <a href={`https://doi.org/${p.source.doi}`} target="_blank" rel="noreferrer">
                      {doiLabel(p.source.doi)}
                    </a>
                  )}
                  {p.source.doi && p.source.pmid && " · "}
                  {p.source.pmid && (
                    <a href={`https://pubmed.ncbi.nlm.nih.gov/${p.source.pmid}/`} target="_blank" rel="noreferrer">
                      {pmidLabel(p.source.pmid)}
                    </a>
                  )}
                  {!p.source.doi && !p.source.pmid && p.source.url && (
                    <a href={sourceHref(p.source)} target="_blank" rel="noreferrer">
                      {hostOf(p.source.url)}
                    </a>
                  )}
                </span>
              </span>
              <BackLink n={p.n} notes={notes} />
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// Identifiers, not words: shown as published in every language.
const doiLabel = (doi: string) => `doi.org/${doi}`;
const pmidLabel = (pmid: number) => `PubMed ${pmid}`;

function hostOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Back to the first place in the text that cites this source. */
function BackLink({ n, notes }: { n: number; notes: PageNotes }) {
  const site = notes.sites.get(n)?.[0];
  if (!site) return null;
  const id = `note-${site}-${n}`;
  return (
    <a
      className="ref-back"
      translate="no"
      href={`#${id}`}
      aria-label={t("cite.back")}
      title={t("cite.back")}
      onClick={(e) => {
        e.preventDefault();
        jumpTo(id);
      }}
    >
      ↩
    </a>
  );
}
