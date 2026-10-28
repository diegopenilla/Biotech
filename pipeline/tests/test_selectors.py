"""Recipe selectors (parts) and variant chain selection."""

from __future__ import annotations

import dataclasses

import numpy as np
import pytest

from atlas_pipeline import build_molecule
from atlas_pipeline.build_molecule import assign_parts, part_mask, recolour
from atlas_pipeline.content import ContentError, _check_part, palette_colors, recipe

INFO = {
    "role": np.array(["f1_beta", "f1_beta", "f1_beta", "nucleotide", "ion", "rotor_stalk"]),
    "chain": np.array(["D", "D", "E", "D", "D", "G"]),
    "entity": np.array(["atp synthase subunit beta"] * 3 + ["adenosine-5'-triphosphate", "magnesium ion", "gamma"]),
    "comp": np.array(["ALA", "GLY", "ALA", "ATP", "MG", "LEU"]),
    "polymer": np.array([True, True, True, False, False, True]),
    "resnum": np.array([10, 200, 10, 601, 602, 5]),
}


def test_selector_keys_combine_with_and():
    assert part_mask({"id": "x", "roles": ["f1_beta"], "chains": ["D"]}, INFO).tolist() == [1, 1, 0, 0, 0, 0]
    assert part_mask({"id": "x", "chains": ["D"], "residues": [1, 100]}, INFO).tolist() == [1, 0, 0, 0, 0, 0]
    assert part_mask({"id": "x", "entity": "beta"}, INFO).tolist() == [1, 1, 1, 0, 0, 0]
    assert part_mask({"id": "x", "ligand": ["ATP"]}, INFO).tolist() == [0, 0, 0, 1, 0, 0]


def test_any_combines_selectors_with_or():
    m = part_mask({"id": "x", "any": [{"ligand": ["ATP"]}, {"ligand": ["MG"]}]}, INFO)
    assert m.tolist() == [0, 0, 0, 1, 1, 0]


def test_every_atom_needs_exactly_one_part():
    rec = dataclasses.replace(recipe("atp-synthase"), parts=[
        {"id": "beta-d-n", "chains": ["D"], "roles": ["f1_beta"], "residues": [1, 100]},
        {"id": "beta-rest", "any": [{"chains": ["D"], "residues": [101, 999], "roles": ["f1_beta"]}, {"chains": ["E"]}]},
        {"id": "small", "ligand": ["ATP", "MG"]},
        {"id": "stalk", "roles": ["rotor_stalk"]},
    ])
    assert assign_parts(rec, INFO).tolist() == [0, 1, 1, 2, 2, 3]
    gap = dataclasses.replace(rec, parts=rec.parts[:3])
    with pytest.raises(ContentError, match="belong to no part"):
        assign_parts(gap, INFO)
    overlap = dataclasses.replace(rec, parts=rec.parts + [{"id": "all-beta", "roles": ["f1_beta"]}])
    with pytest.raises(ContentError, match="more than one part"):
        assign_parts(overlap, INFO)


def test_a_part_can_recolour_its_atoms():
    """One entity, two colours: e.g. the two strands of a self-complementary DNA duplex."""
    rec = dataclasses.replace(recipe("atp-synthase"), parts=[
        {"id": "beta-d", "chains": ["D"], "roles": ["f1_beta"], "role": "f1_alpha"},
        {"id": "beta-e", "chains": ["E"]},
        {"id": "small", "any": [{"ligand": ["ATP"]}, {"ligand": ["MG"]}], "role": "small_molecule"},
        {"id": "stalk", "roles": ["rotor_stalk"]},
    ])
    part = assign_parts(rec, INFO)
    assert part.tolist() == [0, 0, 1, 2, 2, 3]
    assert recolour(rec, part, INFO["role"]).tolist() == [
        "f1_alpha", "f1_alpha", "f1_beta", "small_molecule", "small_molecule", "rotor_stalk"]
    plain = dataclasses.replace(rec, parts=[{k: v for k, v in p.items() if k != "role"} for p in rec.parts])
    assert recolour(plain, part, INFO["role"]) is INFO["role"]
    for p in rec.parts:
        _check_part("recipe.yaml", p, set(palette_colors()))


@pytest.mark.parametrize("part", [
    {"id": "x"},
    {"id": "x", "colour": "red"},
    {"id": "x", "roles": ["not_a_role"]},
    {"id": "x", "entity": "("},
    {"id": "x", "residues": [10, 1]},
    {"id": "x", "any": [{"roles": ["f1_beta"]}], "chains": ["A"]},
    {"id": "x", "chains": ["A"], "role": "not_a_role"},
    {"id": "x", "role": "f1_beta"},
])
def test_bad_selectors_are_rejected(part):
    with pytest.raises(ContentError):
        _check_part("recipe.yaml", part, set(palette_colors()))


def test_variant_chain_selection_keeps_only_those_chains(tmp_path, monkeypatch):
    """A variant restricted to some chains (e.g. one copy of a multi-copy deposition)."""
    base = recipe("atp-synthase")
    bovine = dataclasses.replace(base.variant("bovine"), chains=list("ABCDEFGHI") + list("KLMNOPQR") + ["a"])
    rec = dataclasses.replace(base, variants=[bovine])
    monkeypatch.setattr(build_molecule, "recipe", lambda _entry: rec)
    meta = build_molecule.build_variant("atp-synthase", "bovine", tmp_path)
    kept = {c["id"] for c in meta["chains"]}
    assert kept <= set(bovine.chains)
    assert meta["measures"]["c_ring_subunits"]["value"] == 8
    assert meta["source"]["chain_selection"] == bovine.chains
    assert 0 < meta["counts"]["heavy_atoms"] < 39985
    assert next(p for p in meta["parts"] if p["id"] == "membrane-subunits")["atoms"] == 0
