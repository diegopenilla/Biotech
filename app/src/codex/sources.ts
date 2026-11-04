import type { Entry, Fact } from "../content/schema";

export type Source = NonNullable<Fact["source"]>;

/** One numbered item of a page's source list: a published paper (or page) its text cites. */
export interface PaperRef {
  n: number;
  source: Source;
  /** What the page takes from it: the statements of the facts that cite it. */
  statements: string[];
}

/**
 * The numbered notes of one page. Note 1 is always the structure the specimen is built from;
 * papers follow in the order the page first cites them (the why block, the wonder line, the
 * measurements), each paper once however many facts rest on it.
 */
export interface PageNotes {
  papers: PaperRef[];
  /** The note numbers behind some facts, ascending and without repeats. */
  numbers(facts: readonly string[]): number[];
  /** Every place on the page that cites note n, in page order: the targets of its back link. */
  sites: Map<number, string[]>;
}

export const STRUCTURE_NOTE = 1;

function sourcesOf(f: Fact): Source[] {
  if (f.source) return [f.source];
  return Object.values(f.by_organism ?? {}).map((o) => o.source);
}

const keyOf = (s: Source) => s.doi?.toLowerCase() ?? (s.pmid ? `pmid:${s.pmid}` : (s.url ?? s.citation));

/** Each place a page cites from, with its facts, in reading order. */
export function citingSites(entry: Entry): { site: string; facts: string[] }[] {
  const out: { site: string; facts: string[] }[] = [];
  if (entry.why) {
    out.push({ site: "why-lead", facts: entry.why.lead.facts });
    for (const p of entry.why.points) out.push({ site: `why-${p.id}`, facts: p.facts });
  }
  if (entry.wonder) out.push({ site: "wonder", facts: [entry.wonder.fact] });
  for (const s of entry.stats) if (s.fact) out.push({ site: `stat-${s.id}`, facts: [s.fact] });
  return out;
}

export function pageNotes(entry: Entry): PageNotes {
  const papers: PaperRef[] = [];
  const byKey = new Map<string, PaperRef>();
  const byFact = new Map<string, number[]>();
  const sites = new Map<number, string[]>();
  const cite = (n: number, site: string) => {
    const list = sites.get(n) ?? [];
    if (!list.includes(site)) list.push(site);
    sites.set(n, list);
  };
  for (const { site, facts } of citingSites(entry)) {
    for (const fid of facts) {
      const f = entry.facts[fid];
      if (!f) continue;
      if (!byFact.has(fid)) {
        byFact.set(
          fid,
          sourcesOf(f).map((src) => {
            let ref = byKey.get(keyOf(src));
            if (!ref) {
              ref = { n: papers.length + 2, source: src, statements: [] };
              byKey.set(keyOf(src), ref);
              papers.push(ref);
            }
            if (!ref.statements.includes(f.statement)) ref.statements.push(f.statement);
            return ref.n;
          }),
        );
      }
      for (const n of byFact.get(fid)!) cite(n, site);
    }
  }
  // Measurements taken on the model itself cite the structure.
  for (const s of entry.stats) if (!s.fact && s.measure) cite(STRUCTURE_NOTE, `stat-${s.id}`);
  return {
    papers,
    numbers: (facts) => [...new Set(facts.flatMap((f) => byFact.get(f) ?? []))].sort((a, b) => a - b),
    sites,
  };
}

/** The link a source opens: its DOI, else PubMed, else its URL. */
export function sourceHref(s: Source): string | undefined {
  if (s.doi) return `https://doi.org/${s.doi}`;
  if (s.pmid) return `https://pubmed.ncbi.nlm.nih.gov/${s.pmid}/`;
  return s.url;
}

/** "Authors (Year) Rest." split for setting; a citation in another shape stays whole. */
export function splitCitation(c: string): { authors: string; year: string; rest: string } | null {
  const m = /^(.+?) \((\d{4}[a-z]?)\) (.+)$/.exec(c);
  return m ? { authors: m[1], year: m[2], rest: m[3] } : null;
}

/** Scroll the ledger to an element, flash it and move focus there (no change to the URL). */
export function jumpTo(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
  el.focus({ preventScroll: true });
  el.classList.remove("flash");
  void el.offsetWidth; // restart the animation when jumping to the same place twice
  el.classList.add("flash");
}
