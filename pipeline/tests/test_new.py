"""The scaffolder, biological assemblies, Cα-only chains and ligand-only measures.

These build throwaway entries in a copy of content/ (never the real one), from structures
cached in assets-src/ (CI has no network): 4HHB deoxy-haemoglobin (deposited whole),
1HHO oxy-haemoglobin (deposited as half the tetramer) and 1J4N aquaporin-1 (one of four).
"""

from __future__ import annotations

import shutil

import biotite.structure.io.pdbx as pdbx
import numpy as np
import pytest
import yaml

import atlas_pipeline.content as content
from atlas_pipeline.build_molecule import Chain, build_variant, coarse_chains, read_cif
from atlas_pipeline.content import ContentError
from atlas_pipeline.measures import generic
from atlas_pipeline.new import scaffold
from independent import independent_heavy_atoms

CACHES = (content.palette, content.facts, content.codex, content.recipe, content.entry_text, content.curricula)


@pytest.fixture
def sandbox(tmp_path, monkeypatch):
    """A writable copy of content/ that the pipeline reads instead of the real one."""
    root = tmp_path / "content"
    shutil.copytree(content.CONTENT, root, ignore=shutil.ignore_patterns("entries"))
    (root / "entries").mkdir()
    for c in CACHES:
        c.cache_clear()
    monkeypatch.setattr(content, "CONTENT", root)
    yield root
    for c in CACHES:
        c.cache_clear()


def polymer_instances(meta: dict) -> list[dict]:
    return [c for c in meta["chains"] if c["polymer"]]


def test_scaffold_writes_a_buildable_draft_that_cannot_ship(sandbox, tmp_path):
    scaffold("4HHB", "globin-draft", 901, "Haemoglobin", chapter="breath")

    reg = content.codex()
    assert {"id": "globin-draft", "number": 901, "title": "Haemoglobin", "status": "locked", "pdb": "4HHB"} in reg["entries"]
    assert next(c for c in reg["chapters"] if c["id"] == "breath")["entries"][-1] == "globin-draft"
    assert (sandbox / "codex.yaml").read_text().startswith("# The codex registry"), "comments are kept"

    rec = content.recipe("globin-draft")
    assert [v.id for v in rec.variants] == ["human"]
    assert rec.variants[0].organism == "homo_sapiens"
    meta = build_variant("globin-draft", "human", tmp_path / "packs")
    assert len(polymer_instances(meta)) == 4
    assert meta["counts"]["heavy_atoms"] == independent_heavy_atoms("4HHB", None)
    parts = {p["id"]: p for p in meta["parts"]}
    assert parts["hemoglobin-subunit-alpha"]["instances"] == 2
    assert parts["hemoglobin-subunit-beta"]["instances"] == 2
    assert parts["protoporphyrin-ix-containing-fe"]["instances"] == 4  # one haem per chain

    with pytest.raises(ContentError, match="TODO"):
        content.entry_text("globin-draft")
    with pytest.raises(ContentError, match="already"):
        scaffold("4HHB", "globin-draft-2", 901, "Again", chapter="breath")
    assert not (sandbox / "entries" / "globin-draft-2").exists(), "nothing is written when the registry says no"


def test_assembly_builds_the_whole_molecule_from_a_deposited_fragment(sandbox, tmp_path):
    scaffold("1HHO", "oxy-fragment", 903, "Deposited half", chapter="breath")
    scaffold("1HHO", "oxy", 904, "Oxyhaemoglobin", assembly="1", chapter="breath")

    half = build_variant("oxy-fragment", "human", tmp_path / "packs")
    assert len(polymer_instances(half)) == 2, "1HHO deposits one α and one β"
    assert half["source"]["assembly"] is None

    whole = build_variant("oxy", "human", tmp_path / "packs")
    assert len(polymer_instances(whole)) == 4
    assert sorted(c["copy"] for c in polymer_instances(whole)) == [0, 0, 1, 1]
    assert whole["source"]["assembly"]["oligomeric_count"] == 4
    assert whole["counts"]["heavy_atoms"] == independent_heavy_atoms("1HHO", "1")
    assert whole["counts"]["heavy_atoms"] == 2 * half["counts"]["heavy_atoms"]
    parts = {p["id"]: p for p in whole["parts"]}
    assert parts["hemoglobin-a-oxy-alpha-chain"]["instances"] == 2
    assert parts["hemoglobin-a-oxy-beta-chain"]["instances"] == 2
    assert parts["oxygen-molecule"]["instances"] == 4, "O2 on every haem once the tetramer is whole"
    # Copies are separate chains: the α1β2 interface is marked, not merged away.
    assert whole["counts"]["chains"] == 2 * half["counts"]["chains"]


def test_aquaporin_is_a_tetramer(sandbox, tmp_path):
    # The live aquaporin entry is built from 7UZE; this plans its own line on 1J4N, which
    # deposits one chain and builds the tetramer by symmetry.
    _plan(sandbox, '  - { id: aqp-plan, number: 903, title: "Aquaporin plan", status: locked, pdb: 1J4N }')
    r = scaffold(None, "aqp-plan", assembly="1")
    assert (r.pdb, r.planned) == ("1J4N", True)
    meta = build_variant("aqp-plan", content.recipe("aqp-plan").variants[0].id, tmp_path / "packs")
    assert len(polymer_instances(meta)) == 4
    assert meta["counts"]["heavy_atoms"] == independent_heavy_atoms("1J4N", "1")


def test_unknown_assembly_is_rejected(sandbox):
    with pytest.raises(ContentError, match="no assembly"):
        scaffold("1HHO", "oxy", 905, "Oxyhaemoglobin", assembly="7", chapter="breath")


def _plan(sandbox, line: str, chapter: str = "breath"):
    """Add a planned (locked) line to the sandbox registry and list it in a chapter."""
    path = sandbox / "codex.yaml"
    text = path.read_text().replace("\nchapters:\n", f"\n{line}\nchapters:\n", 1)
    entry_id = yaml.safe_load(line.strip().removeprefix("- "))["id"]
    lines = text.splitlines(keepends=True)
    head = lines.index(f"  - id: {chapter}\n")
    at = next(i for i in range(head, len(lines)) if lines[i].lstrip().startswith("entries:"))
    lines[at] = lines[at].replace("]", f", {entry_id}]", 1)
    path.write_text("".join(lines))
    content.codex.cache_clear()


def test_a_planned_entry_keeps_its_registry_line(sandbox):
    _plan(sandbox, '  - { id: deoxy-plan, number: 902, title: "Deoxyhaemoglobin", status: locked, pdb: 4HHB }')
    before = (sandbox / "codex.yaml").read_text()
    r = scaffold(None, "deoxy-plan")
    assert (r.pdb, r.number, r.title, r.planned) == ("4HHB", 902, "Deoxyhaemoglobin", True)
    assert (sandbox / "codex.yaml").read_text() == before, "the planned line and its chapter are kept as they are"
    assert content.recipe("deoxy-plan").variants[0].pdb == "4HHB"


def test_a_planned_entry_rejects_a_different_number_or_structure(sandbox):
    _plan(sandbox, '  - { id: deoxy-plan, number: 902, title: "Deoxyhaemoglobin", status: locked, pdb: 4HHB }')
    with pytest.raises(ContentError, match="902"):
        scaffold(None, "deoxy-plan", 903)
    with pytest.raises(ContentError, match="4HHB"):
        scaffold("1HHO", "deoxy-plan")
    assert not (sandbox / "entries" / "deoxy-plan").exists()


def test_an_available_entry_or_an_unplaced_new_one_is_refused(sandbox):
    with pytest.raises(ContentError, match="already available"):
        scaffold("4HHB", "hemoglobin")
    with pytest.raises(ContentError, match="--chapter"):
        scaffold("4HHB", "globin-draft", 901, "Haemoglobin")
    with pytest.raises(ContentError, match="no chapter"):
        scaffold("4HHB", "globin-draft", 901, "Haemoglobin", chapter="nowhere")
    assert not (sandbox / "entries" / "globin-draft").exists()


def test_calpha_only_chains_are_detected():
    cif, _ = read_cif("4HHB")
    atoms = pdbx.get_structure(cif, model=1, use_author_fields=False)
    atoms = atoms[(atoms.chain_id != "A") | (atoms.atom_name == "CA")]  # chain A as a Cα trace
    chains = {c: Chain(c, c, "1", "x", c in ("A", "B", "C", "D"), "protein", None) for c in np.unique(atoms.chain_id)}
    assert coarse_chains(atoms, chains) == ["A"]


def test_recipe_rejects_a_bad_assembly_or_coarse_value(sandbox):
    scaffold("4HHB", "globin-draft", 901, "Haemoglobin", chapter="breath")
    path = sandbox / "entries" / "globin-draft" / "recipe.yaml"
    rec = yaml.safe_load(path.read_text())
    rec["variants"][0]["assembly"] = 1
    path.write_text(yaml.safe_dump(rec))
    content.recipe.cache_clear()
    with pytest.raises(ContentError, match="assembly"):
        content.recipe("globin-draft")
    rec["variants"][0]["assembly"] = "1"
    rec["variants"][0]["coarse"] = "yes"
    path.write_text(yaml.safe_dump(rec))
    content.recipe.cache_clear()
    with pytest.raises(ContentError, match="coarse"):
        content.recipe("globin-draft")


def test_a_ligand_on_its_own_is_measured():
    xyz = np.array([[0, 0, 0], [0, 4, 0], [3, 0, 0]], dtype=np.float32)
    radii = np.full(3, 1.5, dtype=np.float32)
    m = generic(xyz, radii, np.zeros(3, dtype=bool))
    assert m["height"]["value"] == 7.0
    assert m["width"]["value"] == 6.0
