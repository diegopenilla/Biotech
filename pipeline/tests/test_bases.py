"""Base pairs (bases.py): bases.json ties a duplex's two strands, letter against letter, to
the packs. Checked against gemmi's independent read of the structure and against the packs."""

from __future__ import annotations

import json

import gemmi
import pytest

from atlas_pipeline import bases
from atlas_pipeline.content import APP_PUBLIC, SOURCES, ContentError, available_entries, recipe
from atlas_pipeline.spk import SpherePack
from test_schema import validator

BOUND = [(e, v.id) for e in available_entries() for v in recipe(e).variants if v.bases]
IDS = [f"{e}/{v}" for e, v in BOUND]
PARTNER = {"A": "T", "T": "A", "G": "C", "C": "G"}


def test_some_duplex_is_read_base_by_base():
    assert ("dna", "b-dna") in BOUND


@pytest.mark.parametrize("bad", [{}, {"strands": ["A"]}, {"strands": ["A", "A"]}, {"strands": ["A", "B"], "x": 1}, ["A", "B"]])
def test_a_binding_names_two_strands(bad):
    bases.check_binding("t", {"strands": ["A", "B"]})
    with pytest.raises(ContentError):
        bases.check_binding("t", bad)


@pytest.mark.parametrize("key", BOUND, ids=IDS)
def test_bases_match_schema_and_the_packs(built, key):
    meta, out = built[key]
    doc = json.loads((out / "bases.json").read_text())
    assert not list(validator("bases").iter_errors(doc))
    assert meta["bases"] == {"file": "bases.json", "pairs": len(doc["pairs"])} and "bases.json" in meta["output_sha256"]
    assert (APP_PUBLIC / "packs" / key[0] / key[1] / "bases.json").read_bytes() == (out / "bases.json").read_bytes()
    l0, l1 = (SpherePack.from_bytes((out / f).read_bytes()) for f in ("l0.spk", "l1.spk"))
    st = gemmi.read_structure(str(SOURCES / "pdb" / f"{meta['source']['pdb_id']}.cif.gz"))
    st.remove_hydrogens()
    truth = {(ch.name, res.seqid.num): res for ch in st[0] for res in ch}
    for s in doc["strands"]:
        n = len(s["letters"])
        assert len(s["auth"]) == n == len(s["base"]) and len(s["atoms"]) == n + 1
        assert (l1.chain[s["bead0"]:s["bead0"] + n] == s["chain"]).all()
        assert (l0.chain[s["atoms"][0]:s["atoms"][-1]] == s["chain"]).all()
        chain_id = meta["chains"][s["chain"]]["id"]
        for k in range(n):
            res = truth[(chain_id, s["auth"][k])]
            assert gemmi.find_tabulated_residue(res.name).one_letter_code.upper() == s["letters"][k]
            assert s["atoms"][k + 1] - s["atoms"][k] == len(res)
            # The base is the residue's atoms that are neither sugar (primed names) nor phosphate.
            base = [a.name for a in res if "'" not in a.name and a.name not in bases.BACKBONE]
            assert s["atoms"][k + 1] - s["base"][k] == len(base) and s["atoms"][k] < s["base"][k]


@pytest.mark.parametrize("key", BOUND, ids=IDS)
def test_pairs_are_watson_crick_and_antiparallel(built, key):
    _, out = built[key]
    doc = json.loads((out / "bases.json").read_text())
    s0, s1 = doc["strands"]
    firsts, seconds = [p[0] for p in doc["pairs"]], [p[1] for p in doc["pairs"]]
    assert firsts == sorted(set(firsts)) and len(set(seconds)) == len(seconds)
    assert seconds == sorted(seconds, reverse=True)  # the strands run in opposite directions
    for i, j in doc["pairs"]:
        assert PARTNER[s0["letters"][i]] == s1["letters"][j]


def test_only_bound_variants_carry_bases():
    served = {str(p.parent.relative_to(APP_PUBLIC / "packs")) for p in (APP_PUBLIC / "packs").glob("*/*/bases.json")}
    assert served == {f"{e}/{v}" for e, v in BOUND}
