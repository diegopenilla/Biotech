"""Entry-specific science checks for ATP synthase (beyond the generic fact checks)."""

from __future__ import annotations

from atlas_pipeline.build_molecule import build_variant


def test_c_ring_diameter_grows_with_stoichiometry(tmp_path):
    d = {v: build_variant("atp-synthase", v, tmp_path)["measures"] for v in ("bovine", "ecoli", "chloroplast")}
    counts = [d[v]["c_ring_subunits"]["value"] for v in ("bovine", "ecoli", "chloroplast")]
    widths = [d[v]["c_ring_outer_diameter"]["value"] for v in ("bovine", "ecoli", "chloroplast")]
    assert counts == [8, 10, 14]
    assert widths[0] < widths[1] < widths[2], widths
