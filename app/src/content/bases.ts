import type { Bases } from "./schema";

/**
 * Reading a pack's base pairs (bases.json). Pairs are numbered from 1 along the first strand,
 * the number the reader's store keeps for the pair lit or picked.
 */

export type Strand = Bases["strands"][number];

/** Hydrogen bonds of a Watson–Crick pair: two between A and T (or U), three between G and C; null for any other pairing. */
export function hydrogenBonds(a: string, b: string): number | null {
  const pair = [a, b].sort().join("");
  return pair === "AT" || pair === "AU" ? 2 : pair === "CG" ? 3 : null;
}

export interface PairInfo {
  /** 1-based, along the first strand. */
  pair: number;
  /** The two letters, first strand's first. */
  letters: [string, string];
  /** Indexes into each strand's arrays. */
  at: [number, number];
  bonds: number | null;
}

export function pairs(bases: Bases): PairInfo[] {
  const [s0, s1] = bases.strands;
  return bases.pairs.map(([i, j], k) => ({
    pair: k + 1,
    letters: [s0.letters[i], s1.letters[j]],
    at: [i, j],
    bonds: hydrogenBonds(s0.letters[i], s1.letters[j]),
  }));
}

/** Sphere ranges [start, end) of a pair's two bases: their residue beads, or the base atoms. */
export function pairMarks(bases: Bases, pair: number, beads: boolean): [number, number][] {
  const p = bases.pairs[pair - 1];
  if (!p) return [];
  return bases.strands.map((s, k): [number, number] =>
    beads ? [s.bead0 + p[k], s.bead0 + p[k] + 1] : [s.base[p[k]], s.atoms[p[k] + 1]],
  );
}

/** The pair (1-based) holding the nucleotide drawn as residue bead `bead`, or null. */
export function pairOfBead(bases: Bases, bead: number): number | null {
  for (let k = 0; k < 2; k++) {
    const i = bead - bases.strands[k].bead0;
    if (i < 0 || i >= bases.strands[k].letters.length) continue;
    const at = bases.pairs.findIndex((p) => p[k] === i);
    return at < 0 ? null : at + 1;
  }
  return null;
}

/** The residue beads of a pair's two nucleotides. */
export const pairBeads = (bases: Bases, pair: number): number[] =>
  bases.pairs[pair - 1] ? bases.strands.map((s, k) => s.bead0 + bases.pairs[pair - 1][k]) : [];

/** Every base's atoms with its letter: [start, end, letter], for colouring the model by base. */
export function baseRanges(bases: Bases): [number, number, string][] {
  return bases.strands.flatMap((s) => [...s.letters].map((l, k): [number, number, string] => [s.base[k], s.atoms[k + 1], l]));
}
