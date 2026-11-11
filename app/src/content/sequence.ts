import type { Sequence } from "./schema";

/**
 * Reading a pack's gene (seq.json): which residues a codon became, which codon a residue bead
 * came from, and what sits at a codon. Codons are numbered from 1 along the coding sequence.
 */

/** The standard three-letter symbols (IUPAC-IUB 1983); notation, the same in every language. */
const SYMBOL: Record<string, string> = {
  A: "Ala", R: "Arg", N: "Asn", D: "Asp", C: "Cys", Q: "Gln", E: "Glu", G: "Gly", H: "His", I: "Ile",
  L: "Leu", K: "Lys", M: "Met", F: "Phe", P: "Pro", S: "Ser", T: "Thr", W: "Trp", Y: "Tyr", V: "Val",
};
export const STOP = "*";
export type AminoLetter = keyof typeof SYMBOL;

export const aminoSymbol = (letter: string): string | null => SYMBOL[letter] ?? null;

export type Chain = Sequence["chains"][number];

export interface Residue {
  chain: Chain;
  /** Index into the chain's arrays. */
  k: number;
}

const span = (chain: Chain, k: number) => chain.span?.[k] ?? 1;

/** Every residue the codon became: one per copy of the chain in the model (none where the model lacks it). */
export function residuesAt(seq: Sequence, codon: number): Residue[] {
  const out: Residue[] = [];
  for (const chain of seq.chains) {
    for (let k = 0; k < chain.codon.length; k++) {
      const first = chain.codon[k];
      if (first && first <= codon && codon < first + span(chain, k)) {
        out.push({ chain, k });
        break;
      }
    }
  }
  return out;
}

/** The first codon of the residue drawn as residue bead `bead` (an l1 index), or null. */
export function codonOfBead(seq: Sequence, bead: number): number | null {
  for (const chain of seq.chains) {
    const k = bead - chain.bead0;
    if (k >= 0 && k < chain.codon.length) return chain.codon[k] || null;
  }
  return null;
}

/** Sphere ranges [start, end) to light for a codon: residue beads, or the residue's atoms. */
export function marksAt(seq: Sequence, codon: number, beads: boolean): [number, number][] {
  return residuesAt(seq, codon).map(({ chain, k }) =>
    beads ? [chain.bead0 + k, chain.bead0 + k + 1] : [chain.atoms[k], chain.atoms[k + 1]],
  );
}

export interface CodonInfo {
  /** 1-based. */
  codon: number;
  dna: string;
  /** The letter of the amino acid, or `*`. */
  amino: string;
  /** Palette key of the amino acid's class; null for the stop. */
  chem: string | null;
  /** 0-based exon of each of its three letters (a codon can straddle a seam). */
  exons: [number, number, number];
  /** Cut off the finished protein: which kind of piece. */
  removed: Sequence["removed"][number]["kind"] | null;
  /** What this allele changed here. */
  change: Sequence["changes"][number] | null;
  /** The number the structure's authors gave its residue; null when the model has none. */
  residue: number | null;
  /** The letter of the amino acid the model has here, where that is not what the codon codes for. */
  model: string | null;
  /** Its amino acid is joined with its neighbours' into one group in the model (a residue standing for several codons). */
  fused: boolean;
}

/** Everything the reader shows, codon by codon. */
export function codons(seq: Sequence): CodonInfo[] {
  const ends: number[] = [];
  seq.exons.reduce((at, n) => (ends.push(at + n), at + n), 0);
  const exonOf = (letter: number) => Math.max(0, ends.findIndex((end) => letter < end));
  const first = seq.chains[0];
  const residue = new Map<number, number>();
  const fused = new Set<number>();
  if (first) {
    first.codon.forEach((c, k) => {
      for (let j = 0; c && j < span(first, k); j++) {
        residue.set(c + j, first.auth[k]);
        if (span(first, k) > 1) fused.add(c + j);
      }
    });
  }
  return [...seq.protein].map((amino, i) => {
    const codon = i + 1;
    const cls = seq.chem.codons[i];
    return {
      codon,
      dna: seq.cds.slice(3 * i, 3 * i + 3),
      amino,
      chem: cls === "-" ? null : (seq.chem.classes[Number(cls)] ?? null),
      exons: [exonOf(3 * i), exonOf(3 * i + 1), exonOf(3 * i + 2)],
      removed: seq.removed.find((r) => r.codons[0] <= codon && codon <= r.codons[1])?.kind ?? null,
      change: seq.changes.find((c) => c.codon === codon) ?? null,
      residue: residue.get(codon) ?? null,
      model: seq.differences.find((d) => d.codon === codon)?.model ?? null,
      fused: fused.has(codon),
    };
  });
}

/** The message's letters for a codon: the coding strand with U for T. */
export const toRna = (dna: string) => dna.replaceAll("T", "U");
