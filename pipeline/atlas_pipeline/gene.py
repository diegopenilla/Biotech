"""Genes: the coding DNA behind a structure, tied to it codon by codon.

A gene is data: content/genes/<id>.yaml names a coding record cached in assets-src/genes/
(an INSDC record as served by the European Nucleotide Archive; `new_gene` fetches it), the
pieces cut off the finished protein, and its named alleles. A recipe variant binds a gene to
the chains it makes (`gene: {id, chains, allele?, differences?, construct?}`); the build then
writes seq.json next to the packs, mapping every codon to its residue bead and atoms.

Nothing here is trusted: the record must hash to what the gene file says, translate to the
protein it declares, and that protein must equal the sequence in the structure, residue for
residue. A mismatch stops the build and names the first position that differs.

Only strings and integers, so the bytes are the same on every platform.
"""

from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass, field
from functools import cache

from .annotate import CLASSES, amino_acid_class
from .content import CONTENT, SOURCES, ContentError, _load, facts

SCHEMA = "atlas.sequence/1"
GENES = CONTENT / "genes"
RECORDS = SOURCES / "genes"
RECORD_URL = "https://www.ebi.ac.uk/ena/browser/api/embl/{accession}"
VIEW_URL = "https://www.ebi.ac.uk/ena/browser/view/{accession}"
# The International Nucleotide Sequence Database Collaboration's policy: its records carry no
# use restrictions; credit is given by citing the record.
TERMS = "INSDC"

BASES = "TCAG"
# The standard genetic code (NCBI translation table 1), codons in TCAG order.
_AMINO = "FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG"
CODE = {a + b + c: _AMINO[16 * i + 4 * j + k]
        for i, a in enumerate(BASES) for j, b in enumerate(BASES) for k, c in enumerate(BASES)}
STOP = "*"

REMOVED_KINDS = {"initiator_met", "signal_peptide", "propeptide", "transit_peptide"}
GENE_KEYS = ({"gene", "symbol", "organism", "source"}, {"removed", "alleles", "exons", "page"})
SOURCE_KEYS = {"db", "accession", "sha256"}
BINDING_KEYS = ({"id", "chains"}, {"allele", "differences", "construct", "tags"})
# c.20A>T (one letter swapped) and c.1521_1523del (letters lost), numbered along the coding DNA.
_SUBSTITUTION = re.compile(r"c\.(\d+)([ACGT])>([ACGT])")
_DELETION = re.compile(r"c\.(\d+)(?:_(\d+))?del")
_DIFFERENCE = re.compile(r"([A-Z])(\d+)([A-Z])")


def translate(cds: str) -> str:
    """One letter per codon, `*` for a stop."""
    return "".join(CODE[cds[i:i + 3]] for i in range(0, len(cds) - len(cds) % 3, 3))


# --- the cached record -------------------------------------------------------------------


@dataclass
class Record:
    accession: str  # with its version, e.g. AAA16334.1
    parent: str | None  # the record the coding sequence was taken from
    sequence: str  # the coding strand, 5'→3', upper case
    segments: list[int]  # lengths of the coding pieces, in reading order (one piece: no introns known)
    qualifiers: dict[str, str]


def parse_embl(text: str, where: str) -> Record:
    """The coding record of one protein in EMBL flat-file format (what ENA serves for a protein id)."""
    acc = version = parent = None
    feature_lines: list[str] = []
    seq: list[str] = []
    in_cds = in_seq = False
    for line in text.splitlines():
        tag, body = line[:2], line[5:]
        if in_seq:
            if tag == "//":
                break
            seq.append(re.sub(r"[\s\d]", "", line))
        elif tag == "ID":
            acc = body.split(";")[0].strip()
            m = re.search(r"SV (\d+)", body)
            version = m.group(1) if m else None
        elif tag == "PA":
            parent = body.strip()
        elif tag == "FT":
            key = line[5:20].strip()
            if key:
                in_cds = key == "CDS" and not feature_lines
            if in_cds:
                feature_lines.append(line[21:].strip())
        elif tag == "SQ":
            in_seq = True
    if not acc or not feature_lines or not seq:
        raise ContentError(f"{where}: not a coding record (needs ID, a CDS feature and a sequence)")

    # The location runs until the first qualifier; a quoted value may wrap over lines (words are
    # rejoined with a space, a translation's letters without one).
    location, quals, current, wrapped = "", {}, None, False
    for part in feature_lines:
        if wrapped and current is not None:
            quals[current] += ("" if current == "translation" else " ") + part.rstrip('"')
            wrapped = not part.endswith('"')
        elif part.startswith("/"):
            name, _, value = part[1:].partition("=")
            current = name
            wrapped = value.startswith('"') and not (len(value) > 1 and value.endswith('"'))
            if name in quals:  # repeated qualifiers (db_xref): the first is kept
                current = None if wrapped else name
                continue
            quals[name] = value.strip('"')
        elif current is None and not quals:
            location += part
    if "<" in location or ">" in location:
        raise ContentError(f"{where}: the coding sequence is partial ({location}); pick a complete record")
    spans = [(int(a), int(b)) for a, b in re.findall(r"(\d+)\.\.(\d+)", location)]
    if not spans:
        raise ContentError(f"{where}: cannot read the CDS location {location!r}")
    segments = [b - a + 1 for a, b in spans]
    if location.startswith("complement("):
        segments.reverse()
    sequence = "".join(seq).upper()
    if sum(segments) != len(sequence):
        raise ContentError(f"{where}: the record holds {len(sequence)} letters but its CDS spans {sum(segments)}; "
                           "cache the coding record itself (fetch it by its protein id)")
    return Record(f"{acc}.{version}" if version else acc, parent, sequence, segments, quals)


# --- a gene --------------------------------------------------------------------------------


@dataclass
class Gene:
    id: str
    symbol: str
    organism: str
    source: dict
    cds: str
    exons: list[int]
    removed: list[dict]
    alleles: dict[str, list[str]] = field(default_factory=dict)
    # The entry whose page is about the gene itself (it opens on the reader); pages of what
    # the gene makes link to it.
    page: str | None = None

    @property
    def codons(self) -> int:
        return len(self.cds) // 3

    def leader(self) -> int:
        """Codons cut off the front of the finished protein (initiator Met, signal peptide)."""
        n = 0
        for r in sorted(self.removed, key=lambda r: r["codons"][0]):
            if r["codons"][0] == n + 1:
                n = r["codons"][1]
        return n

    def allele(self, name: str | None) -> tuple[str, list[dict]]:
        """This allele's coding DNA and what changed from the reference, one entry per edit.

        A change's `codon` is numbered along this allele (where the reader shows it); `letters`
        are the reference's. `ref` and `aa_ref` are the usual codons and amino acids there,
        `alt` and `aa_alt` what this allele has instead (for lost letters, the codon they left)."""
        if name is None:
            return self.cds, []
        if name not in self.alleles:
            raise ContentError(f"genes/{self.id}.yaml: no allele {name!r} (has {sorted(self.alleles)})")
        where = f"genes/{self.id}.yaml: allele {name}"
        cds, edits, shift = self.cds, [], 0
        for edit in sorted(self.alleles[name], key=_edit_position):
            if m := _SUBSTITUTION.fullmatch(edit):
                first = last = int(m.group(1))
                at = first - 1 - shift
                if not 0 <= at < len(cds) or cds[at] != m.group(2):
                    got = cds[at] if 0 <= at < len(cds) else "nothing"
                    raise ContentError(f"{where}: {edit} expects {m.group(2)} at letter {first}, the record has {got}")
                cds = cds[:at] + m.group(3) + cds[at + 1:]
                kind, kept = "substitution", 1
            elif m := _DELETION.fullmatch(edit):
                first, last = int(m.group(1)), int(m.group(2) or m.group(1))
                if not 1 <= first <= last <= len(self.cds):
                    raise ContentError(f"{where}: {edit} is outside the coding sequence")
                at = first - 1 - shift
                cds = cds[:at] + cds[at + last - first + 1:]
                kind, kept = "deletion", 0
            else:
                raise ContentError(f"{where}: cannot read {edit!r} (write c.20A>T or c.1521_1523del)")
            edits.append((edit, kind, first, last, at, kept))
            shift += last - first + 1 - kept
        changes = []
        for edit, kind, first, last, at, kept in edits:
            c0, c1 = (first - 1) // 3 + 1, (last - 1) // 3 + 1  # the reference codons it touches
            here = at // 3 + 1  # this allele's codon holding the changed letter, or the first after a gap
            lost = (last - first + 1 - kept) // 3  # whole codons fewer
            alt = cds[3 * here - 3:3 * (here + (c1 - c0) - lost)] if (last - first + 1 - kept) % 3 == 0 else ""
            changes.append({"edit": edit, "kind": kind, "codon": here, "letters": [first, last],
                            "ref": self.cds[3 * c0 - 3:3 * c1], "alt": alt,
                            "aa_ref": translate(self.cds[3 * c0 - 3:3 * c1]), "aa_alt": translate(alt)})
        return cds, changes


def exons_after(exons: list[int], changes: list[dict]) -> list[int]:
    """The coding pieces' lengths in an allele: letters it lost come off the pieces they were in."""
    out = list(exons)
    for ch in changes:
        if ch["kind"] != "deletion":
            continue
        start = 0
        for i, n in enumerate(exons):
            lo, hi = max(ch["letters"][0], start + 1), min(ch["letters"][1], start + n)
            out[i] -= max(0, hi - lo + 1)
            start += n
    return [n for n in out if n > 0]


def _edit_position(edit: str) -> int:
    m = re.match(r"c\.(\d+)", edit)
    return int(m.group(1)) if m else 0


def check_cds(where: str, cds: str) -> None:
    """A complete reading frame: ATG to a stop, in threes, with no stop on the way."""
    if not cds or set(cds) - set(BASES):
        raise ContentError(f"{where}: the coding sequence may only hold A, C, G and T")
    if len(cds) % 3:
        raise ContentError(f"{where}: {len(cds)} letters is not a whole number of codons")
    protein = translate(cds)
    if not cds.startswith("ATG"):
        raise ContentError(f"{where}: the coding sequence does not start with ATG")
    if protein[-1] != STOP:
        raise ContentError(f"{where}: the coding sequence does not end in a stop codon")
    if STOP in protein[:-1]:
        raise ContentError(f"{where}: stop codon inside the coding sequence, at codon {protein.index(STOP) + 1}")


def record_path(accession: str):
    return RECORDS / f"{accession}.embl"


def gene_ids() -> list[str]:
    return sorted(p.stem for p in GENES.glob("*.yaml"))


@cache
def gene(gene_id: str) -> Gene:
    where = f"genes/{gene_id}.yaml"
    g = _load(GENES / f"{gene_id}.yaml")
    required, optional = GENE_KEYS
    if not isinstance(g, dict) or not required <= set(g) or set(g) - required - optional:
        raise ContentError(f"{where}: needs {sorted(required)}, may have {sorted(optional)}")
    if g["gene"] != gene_id:
        raise ContentError(f"{where}: gene must be {gene_id!r}, the file's name")
    src = g["source"]
    if not isinstance(src, dict) or set(src) != SOURCE_KEYS or src["db"] != "ENA":
        raise ContentError(f"{where}: source needs exactly {sorted(SOURCE_KEYS)}, with db: ENA")
    path = record_path(src["accession"])
    try:
        raw = path.read_bytes()
    except FileNotFoundError as e:
        raise ContentError(f"{where}: {path.name} is not cached in assets-src/genes "
                           f"(python -m atlas_pipeline.new_gene --accession {src['accession']})") from e
    digest = hashlib.sha256(raw).hexdigest()
    if digest != src["sha256"]:
        raise ContentError(f"{where}: {path.name} has sha256 {digest}, the gene file says {src['sha256']}")
    rec = parse_embl(raw.decode(), path.name)
    if rec.accession != src["accession"]:
        raise ContentError(f"{where}: {path.name} is record {rec.accession}, not {src['accession']}")
    table = rec.qualifiers.get("transl_table", "1")
    if table != "1" or rec.qualifiers.get("codon_start", "1") != "1":
        raise ContentError(f"{where}: only the standard genetic code read from letter 1 is supported "
                           f"(the record uses table {table})")
    check_cds(where, rec.sequence)
    stated = rec.qualifiers.get("translation")
    if stated and stated != translate(rec.sequence)[:-1]:
        raise ContentError(f"{where}: the record's own translation differs from its coding sequence")
    symbol = rec.qualifiers.get("gene")
    if symbol and symbol != g["symbol"]:
        raise ContentError(f"{where}: symbol {g['symbol']!r} is not the record's gene name {symbol!r}")

    exons = rec.segments
    if "exons" in g:  # only a record of the spliced message leaves the seams to be declared
        if len(rec.segments) > 1 and g["exons"] != rec.segments:
            raise ContentError(f"{where}: exons {g['exons']} differ from the record's coding pieces {rec.segments}")
        if not (isinstance(g["exons"], list) and all(isinstance(n, int) and n > 0 for n in g["exons"])
                and sum(g["exons"]) == len(rec.sequence)):
            raise ContentError(f"{where}: exons are lengths in letters that add up to {len(rec.sequence)}")
        exons = g["exons"]

    codons = len(rec.sequence) // 3
    known = facts()
    removed = []
    for r in g.get("removed") or []:
        span = r.get("codons") if isinstance(r, dict) else None
        if (not isinstance(r, dict) or set(r) != {"kind", "codons", "fact"} or r["kind"] not in REMOVED_KINDS
                or not (isinstance(span, list) and len(span) == 2 and all(isinstance(n, int) for n in span)
                        and 1 <= span[0] <= span[1] < codons)):
            raise ContentError(f"{where}: each removed piece needs kind ({sorted(REMOVED_KINDS)}), "
                               "codons [first, last] and the fact that says so")
        if r["fact"] not in known:
            raise ContentError(f"{where}: removed {r['kind']} cites unknown fact {r['fact']}")
        removed.append({"kind": r["kind"], "codons": list(span), "fact": r["fact"]})
    alleles = g.get("alleles") or {}
    if not isinstance(alleles, dict) or not all(isinstance(v, list) and v and all(isinstance(x, str) for x in v)
                                                for v in alleles.values()):
        raise ContentError(f"{where}: alleles map a name to a list of changes such as c.20A>T")
    out = Gene(gene_id, g["symbol"], g["organism"],
               {"db": "ENA", "accession": rec.accession, "parent": rec.parent,
                "url": VIEW_URL.format(accession=rec.accession), "sha256": digest, "terms": TERMS},
               rec.sequence, list(exons), removed, alleles, g.get("page"))
    for name in alleles:
        out.allele(name)  # every allele must apply to the record
    return out


# --- binding a gene to a structure ---------------------------------------------------------


def check_binding(where: str, binding) -> None:
    required, optional = BINDING_KEYS
    if not isinstance(binding, dict) or not required <= set(binding) or set(binding) - required - optional:
        raise ContentError(f"{where}: gene needs {sorted(required)}, may have {sorted(optional)}")
    chains = binding["chains"]
    if not (isinstance(chains, list) and chains and all(isinstance(c, str) for c in chains)):
        raise ContentError(f"{where}: gene chains must be a list of author chain ids")
    g = gene(binding["id"])
    if binding.get("allele") is not None and binding["allele"] not in g.alleles:
        raise ContentError(f"{where}: gene {g.id} has no allele {binding['allele']!r}")
    for d in binding.get("differences") or []:
        if not isinstance(d, str) or not _DIFFERENCE.fullmatch(d):
            raise ContentError(f"{where}: a difference reads like S65T (gene letter, codon, structure letter)")
    c = binding.get("construct")
    if c is not None and not (isinstance(c, list) and len(c) == 2 and all(isinstance(n, int) for n in c)
                              and 1 <= c[0] <= c[1] < g.codons):
        raise ContentError(f"{where}: construct is [first, last] codons of the piece that was crystallised")
    if "tags" in binding and not isinstance(binding["tags"], bool):
        raise ContentError(f"{where}: tags must be true or false")


def place(where: str, g: Gene, protein: str, letters: list[str | None], binding: dict,
          differences: list[dict] | None = None) -> list[tuple[int, int]]:
    """(first codon, codons) for each position of the structure's sequence; (0, 0) for a residue
    that is not from the gene (an added tag). `letters` holds each position's amino acid: one
    letter, or several where residues fused into one group (a chromophore).

    The structure must spell exactly what the gene codes for, apart from declared differences."""
    first, last = binding.get("construct") or (g.leader() + 1, len(protein) - 1)
    declared = {int(m.group(2)): (m.group(1), m.group(3))
                for m in map(_DIFFERENCE.fullmatch, binding.get("differences") or [])}
    used: set[int] = set()
    out: list[tuple[int, int]] = []
    codon = first
    for pos, residue in enumerate(letters, start=1):
        if codon > last:
            if not binding.get("tags"):
                raise ContentError(f"{where}: the structure's sequence runs past codon {last} at position {pos}; "
                                   "declare `construct` or, for an added tag, `tags: true`")
            out.append((0, 0))
            continue
        if not residue:
            raise ContentError(f"{where}: position {pos} of the structure is not an amino acid")
        for j, letter in enumerate(residue):
            c = codon + j
            coded = protein[c - 1] if c <= last else "nothing"
            if letter == coded:
                continue
            if declared.get(c) == (coded, letter):
                if c not in used and differences is not None:
                    differences.append({"codon": c, "coded": coded, "model": letter})
                used.add(c)
                continue
            raise ContentError(f"{where}: codon {c} of {g.symbol} codes for {coded} but the structure has "
                               f"{letter} at position {pos}; if the structure was engineered, declare "
                               f"`differences: [{coded}{c}{letter}]`, or name the right `allele`")
        out.append((codon, len(residue)))
        codon += len(residue)
    if codon <= last:
        raise ContentError(f"{where}: the structure's sequence ends at codon {codon - 1}, before codon {last}; "
                           "declare the crystallised piece with `construct: [first, last]`")
    if set(declared) - used:
        raise ContentError(f"{where}: declared differences at codons {sorted(set(declared) - used)} are not "
                           "differences: the structure matches the gene there")
    return out


def sequence_doc(where: str, binding: dict, *, entity_letters: dict[str, list[str | None]],
                 chains: list[dict]) -> dict:
    """seq.json for one pack.

    entity_letters: per entity id, the structure's sequence (see `place`).
    chains: one dict per chain instance the gene makes, in pack order: `chain` (index into
    meta.chains), `entity`, `bead0` (its first l1 bead), `positions` (1-based position in the
    entity's sequence, per observed residue), `auth` (author residue numbers) and `atoms`
    (l0 offsets: residue k is atoms[k]..atoms[k+1]).
    """
    g = gene(binding["id"])
    cds, changes = g.allele(binding.get("allele"))
    if len(cds) % 3:
        raise ContentError(f"{where}: allele {binding['allele']} shifts the reading frame, so no structure "
                           "can be bound to it codon for codon")
    protein = translate(cds)
    if not chains:
        raise ContentError(f"{where}: gene chains {binding['chains']} match no polymer chain in this variant")
    differences: list[dict] = []
    placed = {}
    for e, letters in sorted(entity_letters.items()):
        found: list[dict] = []
        placed[e] = place(f"{where} (entity {e})", g, protein, letters, binding, found)
        differences += [d for d in found if d not in differences]
    out_chains = []
    for ch in chains:
        spans = [placed[ch["entity"]][p - 1] for p in ch["positions"]]
        doc = {"chain": ch["chain"], "bead0": ch["bead0"], "codon": [c for c, _ in spans]}
        if any(n != 1 for _, n in spans):
            doc["span"] = [n for _, n in spans]
        out_chains.append(doc | {"auth": ch["auth"], "atoms": ch["atoms"]})
    return {
        "schema": SCHEMA,
        "gene": {"id": g.id, "symbol": g.symbol, "organism": g.organism, "source": g.source},
        "allele": binding.get("allele"),
        "cds": cds,
        "protein": protein,
        "chem": {"classes": list(CLASSES[:3]),
                 "codons": "".join("-" if a == STOP else str(amino_acid_class(a)) for a in protein)},
        "exons": exons_after(g.exons, changes),
        "removed": [{"kind": r["kind"], "codons": r["codons"]} for r in g.removed],
        "changes": changes,
        "differences": sorted(differences, key=lambda d: d["codon"]),
        "chains": out_chains,
    }


MEASURES = ("letters", "codons", "exons")


def measure_names(gene_id: str) -> set[str]:
    """Measures a pack bound to this gene carries (named by gene: measure names are global)."""
    return {f"{gene_id}_{m}" for m in MEASURES}


def measures(doc: dict) -> dict[str, dict]:
    """What can be counted in the coding record, as measures a page's stats may show. The exon
    count is only given where the record keeps the coding pieces apart."""
    gid, acc = doc["gene"]["id"], doc["gene"]["source"]["accession"]
    counted = {"letters": len(doc["cds"]), "codons": len(doc["protein"])}
    if len(doc["exons"]) > 1:
        counted["exons"] = len(doc["exons"])
    return {f"{gid}_{m}": {"value": n, "unit": "count", "method": f"counted in coding record {acc}"}
            for m, n in counted.items()}


def to_bytes(doc: dict) -> bytes:
    return (json.dumps(doc, separators=(",", ":"), ensure_ascii=True) + "\n").encode()
