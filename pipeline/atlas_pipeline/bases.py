"""Base pairs of a nucleic-acid duplex, tied to the packs: bases.json.

A recipe variant names the two strands (`bases: {strands: [A, B]}`, author chain ids). The
build finds which bases pair (a purine's N1 within hydrogen-bonding reach of a pyrimidine's
N3), and writes each strand's letters with where every nucleotide, and the base within it,
sits in the packs. The app's base reader shows the two strands letter against letter, and
lights and colours the bases in the model.

Distances are exact integers (milli-Ångström, as in annotate.py), so the file is the same on
every platform.
"""

from __future__ import annotations

import json

import numpy as np

from .content import ContentError

SCHEMA = "atlas.bases/1"
# N1(purine)–N3(pyrimidine) is 2.8–3.0 Å in a Watson–Crick pair; older, looser models reach 3.3.
PAIR_MA = 3400
PURINES = {"A", "G"}
BACKBONE = {"P", "OP1", "OP2", "OP3", "O1P", "O2P", "O3P"}
BINDING_KEYS = {"strands"}


def check_binding(where: str, binding) -> None:
    s = binding.get("strands") if isinstance(binding, dict) else None
    if not isinstance(binding, dict) or set(binding) != BINDING_KEYS or not (
            isinstance(s, list) and len(s) == 2 and all(isinstance(c, str) for c in s) and s[0] != s[1]):
        raise ContentError(f"{where}: bases needs strands: [first, second], two author chain ids")


def _is_base_atom(name: str) -> bool:
    return "'" not in name and "*" not in name and name not in BACKBONE


def bases_doc(where: str, binding: dict, atoms, starts, ends, chain_idx, instances, chains, one_letter) -> dict:
    """bases.json for a variant. `one_letter` is the CCD letter of each residue (pack order)."""
    bead_chain = chain_idx[starts]
    milli = np.rint(atoms.coord.astype(np.float64) * 1000.0).astype(np.int64)
    strands, anchors = [], []
    for auth in binding["strands"]:
        found = [i for i, (c, _) in enumerate(instances) if chains[c].polymer and chains[c].auth_id == auth]
        if len(found) != 1:
            raise ContentError(f"{where}: bases strand {auth!r} must be one polymer chain of this variant")
        beads = np.flatnonzero(bead_chain == found[0])
        if beads[-1] - beads[0] + 1 != len(beads):
            raise ContentError(f"{where}: strand {auth} is not one run of residues in the pack")
        letters, base, anchor = [], [], []
        for b in beads.tolist():
            s, e = int(starts[b]), int(ends[b])
            letter = one_letter[b]
            if letter not in ("A", "C", "G", "T", "U"):
                raise ContentError(f"{where}: strand {auth} residue {atoms.res_name[s]} is not a standard nucleotide")
            names = atoms.atom_name[s:e].tolist()
            first = next((k for k, n in enumerate(names) if _is_base_atom(n)), None)
            if first is None or not all(_is_base_atom(n) for n in names[first:]):
                raise ContentError(f"{where}: strand {auth} residue {atoms.res_name[s]}: its base atoms are not "
                                   "listed together after the backbone")
            key = "N1" if letter in PURINES else "N3"
            anchor.append(s + names.index(key) if key in names else -1)
            letters.append(letter)
            base.append(s + first)
        strands.append({
            "chain": found[0], "bead0": int(beads[0]), "letters": "".join(letters),
            "auth": [int(a) if a.lstrip("-").isdigit() else 0 for a in atoms.auth_seq_id[starts[beads]].tolist()],
            "atoms": starts[beads].tolist() + [int(ends[beads[-1]])], "base": base,
        })
        anchors.append(anchor)
    pairs = []
    taken: set[int] = set()
    for i, a in enumerate(anchors[0]):
        best = None
        for j, b in enumerate(anchors[1]):
            if a < 0 or b < 0 or j in taken:
                continue
            if (strands[0]["letters"][i] in PURINES) == (strands[1]["letters"][j] in PURINES):
                continue  # a purine pairs with a pyrimidine
            d = milli[a] - milli[b]
            d2 = int(d[0] * d[0] + d[1] * d[1] + d[2] * d[2])
            if d2 <= PAIR_MA * PAIR_MA and (best is None or d2 < best[0]):
                best = (d2, j)
        if best:
            taken.add(best[1])
            pairs.append([i, best[1]])
    if not pairs:
        raise ContentError(f"{where}: no base pairs found between strands {binding['strands']}")
    return {"schema": SCHEMA, "strands": strands, "pairs": pairs}


def to_bytes(doc: dict) -> bytes:
    return (json.dumps(doc, separators=(",", ":"), ensure_ascii=True) + "\n").encode()
