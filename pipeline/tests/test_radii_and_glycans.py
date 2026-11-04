"""Atom radii for heavy metals, and the scaffolder's sugar chains (branched entities)."""

from __future__ import annotations

import biotite.structure as struc
import numpy as np

from atlas_pipeline.build_molecule import FALLBACK_VDW_RADIUS, atom_radii, read_cif
from atlas_pipeline.new import draft_recipe, read_entities


def atoms(rows: list[tuple[str, str, str]]) -> struc.AtomArray:
    arr = struc.AtomArray(len(rows))
    arr.res_name = np.array([r[0] for r in rows])
    arr.atom_name = np.array([r[1] for r in rows])
    arr.element = np.array([r[2] for r in rows])
    return arr


def test_a_mercury_atom_named_hg_gets_a_radius():
    """ProtOr reads the name "HG" as a hydrogen and raises; biotite has no single radius for Hg or Cd."""
    radii = atom_radii(atoms([("HG", "HG", "HG"), ("MMC", "HG", "HG"), ("CD", "CD", "CD"), ("CYS", "SG", "S"),
                              ("ZN", "ZN", "ZN")]))
    assert np.all(np.isfinite(radii))
    assert radii[0] == radii[1] == radii[2] == FALLBACK_VDW_RADIUS
    assert 1.5 < radii[3] < 2.2 and radii[4] == np.float32(2.1)  # ProtOr sulfur; biotite's zinc


def test_glycans_become_one_sugars_part():
    """1IGT's two branched oligosaccharides have no single comp id: the draft lists their sugars."""
    cif, _ = read_cif("1IGT")
    glycans = [e for e in read_entities(cif.block) if e.kind == "glycan"]
    assert len(glycans) == 2 and all(e.comps for e in glycans)
    draft = draft_recipe("x", "1IGT", cif.block, None)
    assert "None" not in draft
    assert "  - { ligand: [BMA, FUC, FUL, GAL, MAN, NAG], role: glycan }" in draft
    assert "  - { id: sugars, ligand: [BMA, FUC, FUL, GAL, MAN, NAG] }" in draft


def test_a_lone_sugar_ligand_joins_the_sugars():
    """2A73 has branched NAG chains; no separate small-molecule part repeats NAG."""
    cif, _ = read_cif("2A73")
    lines = [line for line in draft_recipe("x", "2A73", cif.block, None).splitlines() if "NAG" in line]
    assert lines == ["  - { ligand: [BMA, MAN, NAG], role: glycan }", "  - { id: sugars, ligand: [BMA, MAN, NAG] }"]
