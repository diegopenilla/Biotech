import { memo, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { CodexIndex, Sequence } from "../content/schema";
import { aminoSymbol, codons, residuesAt, STOP, toRna, type CodonInfo } from "../content/sequence";
import { t, type MessageKey } from "../i18n";
import { formatNumber } from "../i18n/format";
import { readerState, type CodexStore } from "../state/codex";
import { BaseTrack } from "./BaseTrack";
import { entryHref } from "../state/params";
import type { Molecule } from "../useMolecule";
import { CrossIcon } from "./icons";

/** Width of one codon in the reader, px (codex.css reads it as --codon). */
const CODON_PX = 46;

const aminoName = (letter: string) => (letter === STOP ? t("seq.stop") : t(`seq.aa.${letter}` as MessageKey));

/**
 * The gene reader: the coding DNA of the gene behind a chain of the model, the message copied
 * from it, and the amino acid each codon stands for, in one band under the specimen. Pointing
 * at a codon lights its amino acid in the fold; pointing at the model lights its three letters.
 * Shown where the pack carries a gene (seq.json) and the reader is open.
 */
export function SequenceTrack({ store, molecule }: { store: CodexStore; molecule: Molecule }) {
  const hasBases = molecule.bases !== null;
  const state = store((s) => readerState(s, hasBases));
  if (state === "closed") return null;
  if (molecule.bases) return <BaseTrack store={store} bases={molecule.bases} molecule={molecule} waiting={state === "waiting"} />;
  return molecule.seq && state === "open" ? <Reader store={store} seq={molecule.seq} molecule={molecule} /> : null;
}

/**
 * The colour the model gives each exon's stretch of chain: that of the part holding the amino
 * acid from the middle of the exon. Where the page colours the chain by exon, the bars over
 * the letters match the fold; null where the model is not drawn.
 */
function exonColours(seq: Sequence, molecule: Molecule, parts: { id: string; color: string | null }[]) {
  const beads = molecule.lods[Math.min(1, molecule.lods.length - 1)];
  if (!beads) return seq.exons.map(() => null);
  let at = 0;
  return seq.exons.map((n) => {
    const middle = Math.floor((at + n / 2) / 3) + 1;
    at += n;
    const hit = residuesAt(seq, middle)[0] ?? residuesAt(seq, middle + 1)[0];
    if (!hit) return null;
    const part = molecule.meta.parts[beads.attr[(hit.chain.bead0 + hit.k) * 4 + 3]]?.id;
    return parts.find((p) => p.id === part)?.color ?? null;
  });
}

function Reader({ store, seq, molecule }: { store: CodexStore; seq: Sequence; molecule: Molecule }) {
  const cells = useMemo(() => codons(seq), [seq]);
  const parts = store((s) => s.entry.parts);
  const colours = useMemo(() => exonColours(seq, molecule, parts), [seq, molecule, parts]);
  const palette = store((s) => s.index.palette);
  const gene = store((s) => s.entry.gene);
  const picked = store((s) => s.codon);
  const pointed = store((s) => s.codonHover);
  const { hoverCodon, selectCodon, toggleSeq } = store.getState();
  const scroller = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLOListElement>(null);
  /** The pointer or the keyboard is in the reader: what it lights must not scroll under it. */
  const inside = useRef(false);
  const shown = pointed ?? picked;

  // Lit and picked codons are marked on their own elements, so pointing along a long gene
  // does not redraw every codon.
  useLayoutEffect(() => {
    const list = track.current;
    if (!list) return;
    for (const el of list.querySelectorAll("[data-lit]")) el.removeAttribute("data-lit");
    for (const el of list.querySelectorAll('[aria-pressed="true"]')) el.setAttribute("aria-pressed", "false");
    for (const el of list.querySelectorAll('[tabindex="0"]')) el.setAttribute("tabindex", "-1");
    const button = (codon: number | null) => (codon ? list.querySelector<HTMLElement>(`[data-codon="${codon}"]`) : null);
    button(shown)?.setAttribute("data-lit", "");
    button(picked)?.setAttribute("aria-pressed", "true");
    (button(picked) ?? button(1))?.setAttribute("tabindex", "0");
  }, [shown, picked, cells]);

  // A codon lit from the model, or picked anywhere, is brought to the middle of the band.
  // Brought to the middle of the band: a place newly picked (anywhere), or one the model points
  // at. Never because the pointer merely left the band: the reader stays where it was scrolled.
  const seen = useRef<{ picked: number | null; pointed: number | null }>({ picked: null, pointed: null });
  useEffect(() => {
    const el = scroller.current;
    const before = seen.current;
    seen.current = { picked, pointed };
    const to = picked !== before.picked && picked ? picked : pointed !== before.pointed && pointed && !inside.current ? pointed : null;
    if (!el || !to) return;
    const left = (to - 0.5) * CODON_PX - el.clientWidth / 2;
    if (Math.abs(el.scrollLeft - left) > el.clientWidth / 2 - CODON_PX) el.scrollLeft = left;
  }, [picked, pointed]);

  const codonOf = (target: EventTarget | null) => {
    const el = target instanceof Element ? target.closest<HTMLElement>("[data-codon]") : null;
    return el ? Number(el.dataset.codon) : null;
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const at = codonOf(e.target);
    if (at === null) return;
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 1, End: cells.length }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    track.current?.querySelector<HTMLElement>(`[data-codon="${Math.min(Math.max(to, 1), cells.length)}"]`)?.focus();
  };

  const info = shown ? cells[shown - 1] : null;
  const pieces = seq.exons.length;
  return (
    <section className="seq" aria-label={t("seq.label")} data-gene={seq.gene.id} style={{ "--codon": `${CODON_PX}px` } as React.CSSProperties}>
      <div className="seq-head">
        <p className="seq-title">
          <i className="seq-symbol" translate="no" lang="en">
            {seq.gene.symbol}
          </i>
          <span className="seq-count">
            {pieces > 1 ? t("seq.summary", { codons: cells.length, exons: pieces }) : t("seq.summaryPlain", { codons: cells.length })}
          </span>
        </p>
        <p className="seq-readout" role="status">
          {info ? <Readout info={info} palette={palette} /> : <span className="seq-hint">{t("seq.hint")}</span>}
        </p>
        {gene?.page?.status === "available" && (
          <a className="seq-page" href={entryHref(gene.page.id)} data-entry={gene.page.id}>
            {t("seq.genePage")}
          </a>
        )}
        <a className="seq-source" href={seq.gene.source.url} target="_blank" rel="noreferrer" title={t("seq.source")}>
          <span translate="no" lang="en">
            {seq.gene.source.db} {seq.gene.source.accession}
          </span>
        </a>
        <button className="tool seq-close" data-action="seq-close" onClick={() => toggleSeq(false)} aria-label={t("seq.close")} data-tip={t("seq.close")}>
          <CrossIcon />
        </button>
      </div>
      <div className="seq-body">
        <div className="seq-rows" aria-hidden>
          <span>{t("seq.dna")}</span>
          <span>{t("seq.rna")}</span>
          <span>{t("seq.protein")}</span>
        </div>
        <div
          className="seq-scroll"
          ref={scroller}
          onPointerEnter={() => (inside.current = true)}
          onPointerLeave={() => {
            inside.current = false;
            hoverCodon(null);
          }}
        >
          {pieces > 1 && <Exons seq={seq} colours={colours} />}
          <ol
            className="seq-track"
            ref={track}
            onPointerOver={(e) => hoverCodon(codonOf(e.target))}
            onFocus={(e) => {
              inside.current = true;
              hoverCodon(codonOf(e.target));
            }}
            onBlur={() => {
              inside.current = false;
              hoverCodon(null);
            }}
            onClick={(e) => {
              const codon = codonOf(e.target);
              if (codon !== null) selectCodon(codon === store.getState().codon ? null : codon, true);
            }}
            onKeyDown={onKeyDown}
          >
            <Codons cells={cells} palette={palette} />
          </ol>
        </div>
      </div>
    </section>
  );
}

/** The coding pieces above the letters: each exon as a bar, with a notch where an intron was cut out. */
function Exons({ seq, colours }: { seq: Sequence; colours: (string | null)[] }) {
  const letter = CODON_PX / 3;
  let at = 0;
  return (
    <div className="seq-exons" aria-hidden style={{ width: (seq.cds.length / 3) * CODON_PX }}>
      {seq.exons.map((n, i) => {
        const left = at * letter;
        at += n;
        return (
          <span
            key={i}
            className="seq-exon"
            data-exon={i + 1}
            style={{ left, width: n * letter, "--exon": colours[i] ?? undefined } as React.CSSProperties}
            title={i ? t("seq.seam") : undefined}
          >
            <span>{t("seq.exon", { n: i + 1 })}</span>
          </span>
        );
      })}
    </div>
  );
}

const Codons = memo(function Codons({ cells, palette }: { cells: CodonInfo[]; palette: CodexIndex["palette"] }) {
  return (
    <>
      {cells.map((c) => {
        const stop = c.amino === STOP;
        const state = c.removed ? "removed" : stop ? "stop" : c.residue === null ? "unseen" : undefined;
        const rna = toRna(c.dna);
        // The letters this allele changed stand out, in the DNA and in the message copied from it
        // (lost letters leave nothing to mark: the codon they left carries a notch instead).
        const changed = c.change?.kind === "substitution" ? [...c.dna].map((b, i) => b !== c.change!.ref[i]) : null;
        const letters = (s: string) => (changed ? [...s].map((b, i) => (changed[i] ? <b key={i}>{b}</b> : b)) : s);
        return (
          <li
            key={c.codon}
            className="codon"
            data-state={state}
            data-changed={c.change?.kind}
            data-differs={c.model ? "" : undefined}
            data-seam={c.exons[0] !== c.exons[2] ? "" : undefined}
          >
            <button
              data-codon={c.codon}
              tabIndex={-1}
              aria-pressed={false}
              aria-label={t("seq.cell", { n: c.codon, dna: c.dna, amino: aminoName(c.amino) })}
            >
              <span className="seq-dna" translate="no">
                {letters(c.dna)}
              </span>
              <span className="seq-rna" translate="no">
                {letters(rna)}
              </span>
              {stop ? (
                <span className="seq-aa seq-stop">{t("seq.stop")}</span>
              ) : (
                <span className="seq-aa" translate="no" style={{ "--chem": (c.chem && palette.colors[c.chem]) ?? "transparent" } as React.CSSProperties}>
                  {aminoSymbol(c.amino) ?? c.amino}
                </span>
              )}
              <span className="seq-num" aria-hidden>
                {c.codon === 1 ? t("seq.start") : c.codon % 10 === 0 ? formatNumber(c.codon) : ""}
              </span>
            </button>
          </li>
        );
      })}
    </>
  );
});

/** What the lit codon says: its letters in the DNA and in the message, the amino acid, and where it ends up. */
function Readout({ info, palette }: { info: CodonInfo; palette: CodexIndex["palette"] }) {
  const stop = info.amino === STOP;
  const usual = info.change && {
    codon: (info.change.ref.match(/.{3}/g) ?? [info.change.ref]).join(" "),
    amino: [...info.change.aa_ref].map(aminoName).join(", "),
  };
  // What is unusual about this codon, most telling first; the line holds two notes at most.
  const notes = [
    info.change?.kind === "deletion" && t("seq.usualLost", { n: info.change.letters[1] - info.change.letters[0] + 1, ...usual! }),
    info.change?.kind === "substitution" && t("seq.usual", usual!),
    info.model && t("seq.modelHas", { amino: aminoName(info.model) }),
    info.fused && t("seq.fused"),
    info.removed && t(`seq.removed.${info.removed}` as MessageKey),
    stop && t("seq.stopNote"),
    info.residue === null && !info.removed && !stop && t("seq.unseen"),
  ].filter((n): n is string => typeof n === "string").slice(0, 2);
  return (
    <>
      <span className="seq-flow" translate="no">
        <b>{info.dna}</b> → <b>{toRna(info.dna)}</b> →
      </span>{" "}
      <strong className="seq-name" style={{ "--chem": (info.chem && palette.colors[info.chem]) ?? "transparent" } as React.CSSProperties}>
        {aminoName(info.amino)}
      </strong>{" "}
      <span className="seq-where">
        {t("seq.codonN", { n: info.codon })}
        {info.residue !== null && !info.removed && <> · {t("seq.residueN", { n: info.residue })}</>}
      </span>
      {notes.map((note, i) => (
        <span key={i} className={`seq-note${info.change && i === 0 ? " changed" : ""}`}>
          {" "}
          {note}
        </span>
      ))}
    </>
  );
}
