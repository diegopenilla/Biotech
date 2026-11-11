"""Scaffold a gene from the databanks: find the coding record behind a structure's chains,
cache it, and write content/genes/<id>.yaml.

    python -m atlas_pipeline.new_gene --entry hemoglobin --chains B D
    python -m atlas_pipeline.new_gene --entry lysozyme --chains A --accession CAA23711.1 --id lyz

Works from the entry's cached mmCIF: the chains' deposited sequence and the UniProt accession
the structure names for them (_struct_ref). UniProt's JSON lists the INSDC coding records of
that protein; each candidate is fetched from the European Nucleotide Archive, translated, and
laid against the structure's sequence. The first record that spells the structure exactly
wins (one that keeps the gene's coding pieces apart, so the exon seams are known, before a
record of the spliced message). `--accession` names the record yourself (a protein id such as
AAA16334.1); `--allele c.20A>T` tries a structure of a variant against the reference record.

Only the record is kept (assets-src/genes/, INSDC: no use restrictions); UniProt is an index
here, nothing of it is stored. What a person must still do is marked TODO: cite a fact for
each piece cut off the protein (the build refuses the gene until then), and add the printed
`gene:` line to the recipe's variant. This is the only step that goes online.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import urllib.request
from dataclasses import dataclass

import biotite.structure.io.pdbx as pdbx
import numpy as np

from . import gene
from .build_molecule import _clean, residue_chemistry
from .content import SOURCES, ContentError, recipe

UNIPROT_URL = "https://rest.uniprot.org/uniprotkb/{accession}.json?fields=xref_embl"
USER_AGENT = "atlas-gene-scaffold/1.0"
MAX_CANDIDATES = 8
MAX_DIFFERENCES = 4


def _get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=60) as resp:
        return resp.read()


def fetch_record(accession: str) -> bytes:
    return _get(gene.RECORD_URL.format(accession=accession))


def uniprot_coding_records(accession: str) -> list[str]:
    """Protein ids of the INSDC coding records UniProt lists for a protein, in its order."""
    doc = json.loads(_get(UNIPROT_URL.format(accession=accession)))
    out = []
    for x in doc.get("uniProtKBCrossReferences", []):
        props = {p["key"]: p["value"] for p in x.get("properties", [])}
        if x.get("database") == "EMBL" and props.get("ProteinId", "-") != "-":
            out.append(props["ProteinId"])
    return out


@dataclass
class Target:
    """What the structure says about the chains: their sequence and where it claims to come from."""
    pdb: str
    letters: list[str | None]
    uniprot: str | None
    organism: str


def read_target(entry_id: str, variant_id: str | None, chain_ids: list[str]) -> Target:
    rec = recipe(entry_id)
    var = rec.variant(variant_id) if variant_id else rec.variants[0]
    with gzip.open(SOURCES / "pdb" / f"{var.pdb}.cif.gz", "rt") as fh:
        block = pdbx.CIFFile.read(fh).block
    site = block["atom_site"]
    auth_entity = dict(zip(site["auth_asym_id"].as_array().tolist(), site["label_entity_id"].as_array().tolist()))
    poly = block["entity_poly_seq"]
    polymers = set(poly["entity_id"].as_array().tolist())
    # An author chain id also covers the chain's ligands; the polymer entity is the one meant.
    pairs = zip(site["auth_asym_id"].as_array().tolist(), site["label_entity_id"].as_array().tolist())
    entities = {e for a, e in set(pairs) if a in chain_ids and e in polymers}
    if len(entities) != 1:
        raise ContentError(f"{entry_id}: chains {chain_ids} must be copies of one polymer "
                           f"(found entities {sorted(entities) or auth_entity})")
    entity = entities.pop()
    mons = [m for e, m in zip(poly["entity_id"].as_array().tolist(), poly["mon_id"].as_array().tolist()) if e == entity]
    uniprot = None
    if "struct_ref" in block:
        ref = block["struct_ref"]
        for e, db, acc in zip(ref["entity_id"].as_array(), ref["db_name"].as_array(), ref["pdbx_db_accession"].as_array()):
            if str(e) == entity and str(db) == "UNP":
                uniprot = _clean(acc)
    return Target(var.pdb, residue_chemistry(np.array(mons))[1], uniprot, var.organism)


@dataclass
class Fit:
    accession: str
    raw: bytes
    record: gene.Record
    leader: int  # codons before the structure's first residue
    differences: list[str]
    tags: bool
    construct: list[int] | None

    @property
    def score(self) -> tuple:
        return (len(self.differences), self.tags, len(self.record.segments) == 1)


def fit(accession: str, raw: bytes, target: Target, edits: list[str]) -> Fit | None:
    """Lay the structure's sequence against the record's translation; None when it does not fit."""
    record = gene.parse_embl(raw.decode(), accession)
    gene.check_cds(accession, record.sequence)
    g = gene.Gene("x", record.qualifiers.get("gene", "x"), target.organism, {}, record.sequence,
                  record.segments, [], {"allele": edits} if edits else {})
    protein = gene.translate(g.allele("allele" if edits else None)[0])
    flat = "".join(r or "?" for r in target.letters)
    coding = len(protein) - 1
    best = None
    for leader in range(0, coding):
        window = protein[leader:leader + len(flat)]
        overlap = min(len(window), coding - leader)
        if overlap < len(flat) * 0.6:
            break
        diffs = [f"{protein[leader + i]}{leader + i + 1}{flat[i]}" for i in range(overlap)
                 if protein[leader + i] != flat[i]]
        if len(diffs) > MAX_DIFFERENCES or any(d.endswith("?") for d in diffs):
            continue
        tags = len(flat) > coding - leader
        construct = None if leader + len(flat) >= coding else [leader + 1, leader + len(flat)]
        cand = Fit(record.accession, raw, record, leader, diffs, tags, construct)
        if best is None or cand.score < best.score:
            best = cand
    return best


def choose(candidates: list[str], target: Target, edits: list[str], fetch=fetch_record) -> Fit:
    fits, problems = [], []
    for acc in candidates[:MAX_CANDIDATES]:
        try:
            f = fit(acc, fetch(acc), target, edits)
        except (ContentError, OSError) as e:
            problems.append(f"{acc}: {e}")
            continue
        if f is None:
            problems.append(f"{acc}: its translation does not match the structure")
            continue
        fits.append(f)
        if f.score == (0, False, False):  # exact, and the exon seams are known
            break
    if not fits:
        raise ContentError("no coding record fits the structure:\n  " + "\n  ".join(problems or ["no candidates"]))
    return min(fits, key=lambda f: f.score)


def binding_line(gene_id: str, chains: list[str], f: Fit, allele: str | None) -> str:
    parts = [f"id: {gene_id}", f"chains: [{', '.join(chains)}]"]
    if allele:
        parts.append(f"allele: {allele}")
    if f.differences:
        parts.append(f"differences: [{', '.join(f.differences)}]")
    if f.construct:
        parts.append(f"construct: [{f.construct[0]}, {f.construct[1]}]")
    if f.tags:
        parts.append("tags: true")
    return "gene: { " + ", ".join(parts) + " }"


def gene_yaml(gene_id: str, symbol: str, target: Target, f: Fit, allele: str | None, edits: list[str]) -> str:
    rec = f.record
    product = rec.qualifiers.get("product", "TODO what it codes for")
    pieces = " + ".join(map(str, rec.segments))
    lines = [
        f"# {symbol}: {product}. Coding record {rec.accession}"
        + (f", taken from {rec.parent}" if rec.parent else "") + f" ({pieces} letters).",
        "# Scaffolded with `python -m atlas_pipeline.new_gene`; the record is cached in assets-src/genes/.",
        f"gene: {gene_id}",
        f"symbol: {symbol}",
        f"organism: {target.organism}",
        "source:",
        "  db: ENA",
        f"  accession: {rec.accession}",
        f"  sha256: {hashlib.sha256(f.raw).hexdigest()}",
    ]
    if f.leader and not f.construct:
        kind = "initiator_met" if f.leader == 1 else "signal_peptide"
        lines += [
            "removed:",
            f"  # {target.pdb} starts at codon {f.leader + 1}: the {f.leader} codon(s) before it are not in the finished protein.",
            "  # TODO check the kind (initiator_met, signal_peptide, propeptide, transit_peptide) and cite a fact for it.",
            f"  - {{ kind: {kind}, codons: [1, {f.leader}], fact: TODO }}",
        ]
    if allele:
        lines += ["alleles:", f"  {allele}: [{', '.join(json.dumps(e) for e in edits)}]"]
    return "\n".join(lines) + "\n"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--entry", required=True, help="an entry whose recipe names the structure")
    ap.add_argument("--variant", help="the recipe variant to read (default: the first)")
    ap.add_argument("--chains", nargs="+", required=True, help="author chain ids the gene codes for")
    ap.add_argument("--id", help="gene id, the file's name (default: the record's gene symbol, lower-cased)")
    ap.add_argument("--accession", help="protein id of the coding record (default: look it up through UniProt)")
    ap.add_argument("--allele", nargs="+", metavar="EDIT",
                    help="the structure carries these changes from the record, e.g. c.20A>T (named with --allele-name)")
    ap.add_argument("--allele-name", default="variant")
    ap.add_argument("--force", action="store_true", help="overwrite an existing gene file")
    args = ap.parse_args()

    target = read_target(args.entry, args.variant, args.chains)
    if args.accession:
        candidates = [args.accession]
    elif target.uniprot:
        candidates = uniprot_coding_records(target.uniprot)
        print(f"{target.pdb} names UniProt {target.uniprot}: {len(candidates)} coding records listed")
    else:
        raise SystemExit(f"{target.pdb} names no UniProt entry for these chains; give --accession <protein id>")
    edits = args.allele or []
    f = choose(candidates, target, edits)
    symbol = f.record.qualifiers.get("gene")
    gene_id = args.id or (symbol.lower() if symbol else None)
    if not gene_id:
        raise SystemExit(f"record {f.accession} names no gene; give --id")
    path = gene.GENES / f"{gene_id}.yaml"
    if path.exists() and not args.force:
        raise SystemExit(f"{path.name} exists (use --force to overwrite)")
    gene.RECORDS.mkdir(parents=True, exist_ok=True)
    gene.record_path(f.accession).write_bytes(f.raw)
    path.parent.mkdir(parents=True, exist_ok=True)
    allele = args.allele_name if edits else None
    path.write_text(gene_yaml(gene_id, symbol or gene_id.upper(), target, f, allele, edits))
    print(f"wrote content/genes/{path.name} and assets-src/genes/{f.accession}.embl")
    print(f"record {f.accession}: {len(f.record.sequence) // 3} codons in {len(f.record.segments)} coding piece(s); "
          f"the structure starts at codon {f.leader + 1}")
    print("add to the variant in the recipe:\n  " + binding_line(gene_id, args.chains, f, allele))


if __name__ == "__main__":
    main()
