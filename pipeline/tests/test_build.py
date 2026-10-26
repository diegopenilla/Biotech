"""Fidelity tests for the molecule pipeline.

Each assertion compares pipeline output against an independent source:
the gemmi parser, the cited fact sheet, or geometric invariants.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

import gemmi
import numpy as np
import pytest
import yaml
from scipy.spatial import cKDTree

from atlas_pipeline.build_molecule import ROOT, SOURCES, build, load_palette_keys
from atlas_pipeline.spk import FLAG_BURIED, SpherePack

FACTS = yaml.safe_load((ROOT / "content" / "facts" / "atp_synthase.yaml").read_text())["facts"]
ENTRIES = {"6ZQM": "bos_taurus", "6OQR": "escherichia_coli", "6FKF": "spinacia_oleracea"}


@pytest.fixture(scope="session")
def built(tmp_path_factory) -> dict[str, tuple[dict, Path]]:
    out = tmp_path_factory.mktemp("packs")
    result = {}
    for pdb_id in ENTRIES:
        meta = build(pdb_id, "atp_synthase", out)
        result[pdb_id] = (meta, out / meta["id"])
    return result


def load_pack(path: Path) -> SpherePack:
    return SpherePack.from_bytes(path.read_bytes())


@pytest.mark.parametrize("pdb_id", ENTRIES)
def test_heavy_atom_count_matches_independent_parser(built, pdb_id):
    meta, out = built[pdb_id]
    st = gemmi.read_structure(str(SOURCES / "pdb" / f"{pdb_id}.cif.gz"))
    st.remove_hydrogens()
    st.remove_waters()
    st.remove_alternative_conformations()
    expected = sum(1 for ch in st[0] for res in ch for _ in res)
    assert meta["counts"]["heavy_atoms"] == expected
    assert len(load_pack(out / "l0.spk")) == expected


@pytest.mark.parametrize("pdb_id", ENTRIES)
def test_every_chain_has_a_palette_role(built, pdb_id):
    meta, _ = built[pdb_id]
    keys = set(load_palette_keys())
    assert meta["chains"], "no chains"
    for ch in meta["chains"]:
        assert ch["role"] in keys, ch


@pytest.mark.parametrize("pdb_id,organism", ENTRIES.items())
def test_c_ring_stoichiometry_matches_literature(built, pdb_id, organism):
    meta, _ = built[pdb_id]
    expected = FACTS["c_ring_subunits"]["by_organism"][organism]["value"]
    assert meta["measures"]["c_ring_subunits"] == expected


@pytest.mark.parametrize("pdb_id", ENTRIES)
def test_f1_diameter_matches_literature(built, pdb_id):
    # Abrahams et al. 1993 measured bovine F1; the α3β3 head is conserved, so the
    # same range is applied to the homologs as a cross-species sanity check.
    fact = FACTS["f1_diameter"]
    got = built[pdb_id][0]["measures"]["f1_diameter"]
    assert abs(got - fact["value"]) <= fact["value"] * fact["tolerance"], got


def test_c_ring_diameter_grows_with_stoichiometry(built):
    d = [built[p][0]["measures"]["c_ring_outer_diameter"] for p in ("6ZQM", "6OQR", "6FKF")]
    assert d[0] < d[1] < d[2], d


@pytest.mark.parametrize("pdb_id", ENTRIES)
def test_canonical_frame(built, pdb_id):
    meta, out = built[pdb_id]
    pack = load_pack(out / "l0.spk")
    keys = meta["palette_keys"]
    role = np.array([keys[i] for i in pack.palette])
    xyz = pack.xyzr[:, :3].astype(np.float64)
    ring = role == "rotor_c_ring"
    centroids = np.array([xyz[ring & (pack.chain == c)].mean(axis=0) for c in np.unique(pack.chain[ring])])
    assert np.linalg.norm(centroids.mean(axis=0)) < 0.5, "c-ring centroid not at origin"
    assert np.abs(centroids[:, 1]).max() < 3.0, "c-ring subunits not in the y=0 plane"
    head = np.isin(role, ["f1_alpha", "f1_beta"])
    assert xyz[head, 1].mean() > 80.0, "F1 head is not on +Y"
    a = xyz[role == "proton_channel"].mean(axis=0)
    assert a[0] > 0 and abs(a[2]) < 1.0, "subunit a is not on +X"


def test_spk_roundtrip(built):
    _, out = built["6ZQM"]
    data = (out / "l0.spk").read_bytes()
    assert len(data) % 4 == 0
    assert SpherePack.from_bytes(data).to_bytes() == data


def test_residue_beads_envelope_atoms(built):
    """L1 must stand in for L0 at distance: exposed atom surfaces stay close to the bead union."""
    _, out = built["6ZQM"]
    l0, l1 = load_pack(out / "l0.spk"), load_pack(out / "l1.spk")
    exposed = (l0.flags & FLAG_BURIED) == 0
    atoms = l0.xyzr[exposed]
    tree = cKDTree(l1.xyzr[:, :3])
    dist, idx = tree.query(atoms[:, :3], k=8)
    # How far each atom's surface protrudes beyond the nearest bead surfaces.
    protrusion = np.min(dist - l1.xyzr[idx, 3], axis=1) + atoms[:, 3]
    assert np.percentile(protrusion, 95) < 2.5, np.percentile(protrusion, 95)


def test_build_is_deterministic(built, tmp_path):
    meta1, _ = built["6ZQM"]
    meta2 = build("6ZQM", "atp_synthase", tmp_path)
    assert meta1["output_sha256"] == meta2["output_sha256"]


def test_committed_packs_are_current(built):
    """The packs served by the app must match a fresh build (catches stale assets)."""
    meta, _ = built["6ZQM"]
    served = ROOT / "app" / "public" / "packs" / meta["id"]
    for fname, digest in meta["output_sha256"].items():
        assert hashlib.sha256((served / fname).read_bytes()).hexdigest() == digest, fname
    assert json.loads((served / "meta.json").read_text())["output_sha256"] == meta["output_sha256"]
