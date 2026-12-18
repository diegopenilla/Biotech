"""The predicted-vs-measured comparison: its committed results, checked without a network.

CI has no network, so these tests read only what is cached in assets-src/alphafold/ and the
results committed under docs/predicted-vs-measured/.
"""

from __future__ import annotations

import json

import pytest

from atlas_pipeline import predicted

RESULTS = sorted(predicted.OUT.glob("*.json"))
CHAIN_KEYS = {"entity", "chain", "copies", "name", "accession", "file", "version", "sha256",
              "identity", "residues_measured", "residues_predicted", "residues_aligned",
              "rmsd", "tm_score", "deviation_median", "deviation_max", "plddt_mean",
              "plddt_above_90"}


def test_there_are_results() -> None:
    assert len(RESULTS) > 20, "run: python -m atlas_pipeline.predicted --all --report"


@pytest.mark.parametrize("path", RESULTS, ids=[p.stem for p in RESULTS])
def test_each_result_is_whole_and_sane(path) -> None:
    result = json.loads(path.read_text())
    assert path.stem == f"{result['entry']}--{result['variant']}"
    for chain in result["chains"]:
        assert set(chain) == CHAIN_KEYS, chain["chain"]
        # The guard that catches a chain compared against a model of another protein.
        assert chain["identity"] >= predicted.MIN_IDENTITY, (path.stem, chain["chain"])
        assert chain["residues_aligned"] >= predicted.MIN_RESIDUES
        assert chain["residues_aligned"] <= chain["residues_measured"]
        assert 0 <= chain["tm_score"] <= 1
        assert 0 <= chain["rmsd"] <= chain["deviation_max"] + 0.01
        assert 0 <= chain["plddt_mean"] <= 100
    for skip in result["skipped"]:
        assert skip["why"]


@pytest.mark.parametrize("path", RESULTS, ids=[p.stem for p in RESULTS])
def test_every_model_it_used_is_cached_with_its_hash(path) -> None:
    """A result must be reproducible from the repository alone."""
    import hashlib

    result = json.loads(path.read_text())
    for chain in result["chains"]:
        cached = predicted.CACHE / chain["file"]
        assert cached.exists(), cached
        assert hashlib.sha256(cached.read_bytes()).hexdigest() == chain["sha256"], cached


def test_recomputing_one_variant_gives_the_same_answer() -> None:
    """Rebuilt offline, lysozyme lands in the same place.

    Compared with a tolerance, not a hash: superposition goes through an eigen-decomposition,
    which is not bit-identical across platforms (see docs/predicted-vs-measured.md).
    """
    committed = json.loads((predicted.OUT / "lysozyme--hen.json").read_text())
    record = next(r for r in predicted.variants()
                  if r["entry"] == "lysozyme" and r["variant"] == "hen")
    fresh = predicted.compare_variant(record, predicted._load_map(), offline=True)
    assert len(fresh["chains"]) == len(committed["chains"])
    for now, before in zip(fresh["chains"], committed["chains"]):
        assert now["accession"] == before["accession"]
        assert now["residues_aligned"] == before["residues_aligned"]
        assert now["rmsd"] == pytest.approx(before["rmsd"], abs=0.05)
        assert now["tm_score"] == pytest.approx(before["tm_score"], abs=0.01)


def test_the_accession_map_covers_every_compared_chain() -> None:
    mapping = predicted._load_map()
    for path in RESULTS:
        result = json.loads(path.read_text())
        for chain in result["chains"]:
            key = f"{result['pdb']}/{chain['entity']}"
            assert mapping.get(key, {}).get("uniprot") == chain["accession"], key


def test_the_pages_carry_what_was_compared() -> None:
    """Each compiled page repeats its variant's comparison, so the app needs no network."""
    from atlas_pipeline.content import APP_PUBLIC

    for path in RESULTS:
        result = json.loads(path.read_text())
        page = APP_PUBLIC / "codex" / "en" / f"{result['entry']}.json"
        if not page.exists():  # a locked entry is built but not published
            continue
        variant = next((v for v in json.loads(page.read_text())["variants"]
                        if v["id"] == result["variant"]), None)
        if variant is None:
            continue
        if not result["chains"]:
            assert "predicted" not in variant, result["entry"]
            continue
        assert variant["predicted"]["chains"] == len(result["chains"]), result["entry"]
        assert variant["predicted"]["rmsd_worst"] == max(c["rmsd"] for c in result["chains"])
