"""The variant scores: their committed numbers, checked without torch or a network.

Scoring needs .venv-ml (torch + transformers). These tests read only what it wrote, so the
ordinary venv and CI can run them.
"""

from __future__ import annotations

import hashlib
import json

import pytest

from atlas_pipeline import variants

RESULTS = sorted(variants.OUT.glob("*.json"))


def test_there_are_scores() -> None:
    assert RESULTS, "run: ../.venv-ml/bin/python -m atlas_pipeline.variants --all"


@pytest.mark.parametrize("path", RESULTS, ids=[p.stem for p in RESULTS])
def test_each_file_is_whole(path) -> None:
    d = json.loads(path.read_text())
    assert path.stem == d["gene"]
    assert d["alphabet"] == variants.ALPHABET
    assert d["length"] == len(d["sequence"]) == len(d["scores"]) == len(d["tolerance"])
    assert hashlib.sha256(d["sequence"].encode()).hexdigest() == d["sequence_sha256"]
    for position, row in enumerate(d["scores"]):
        assert len(row) == len(variants.ALPHABET)
        # The wild-type letter is scored against itself, so it must be exactly zero.
        assert row[variants.ALPHABET.index(d["sequence"][position])] == 0, position


@pytest.mark.parametrize("path", RESULTS, ids=[p.stem for p in RESULTS])
def test_the_sequence_is_the_one_the_atlas_already_holds(path) -> None:
    """A score is only about this protein if the sequence is the model's own, cached beside it."""
    d = json.loads(path.read_text())
    assert variants.sequence(d["accession"]) == d["sequence"]


def test_the_model_finds_what_a_textbook_would_mark() -> None:
    """Lysozyme: its four disulfide bridges and its two catalytic residues.

    A guard against a silent change of numbering or alphabet, written as biology rather than as
    a hash: the exact scores move a little between machines, their order does not.
    """
    d = json.loads((variants.OUT / "lyz.json").read_text())
    sequence, tolerance = d["sequence"], d["tolerance"]
    ranked = sorted(range(len(tolerance)), key=lambda i: tolerance[i])
    hardest = [sequence[i] for i in ranked[:8]]
    assert hardest.count("C") >= 6, hardest
    # Glu35 and Asp52 of the mature protein; UniProt counts the 18-residue signal peptide too.
    for position in (35 + 18, 52 + 18):
        assert sequence[position - 1] in "ED"
        assert ranked.index(position - 1) < len(sequence) // 4


def test_haemoglobin_holds_its_haem_but_says_nothing_about_sickle_cell() -> None:
    """The finding the page is built on, kept honest by a test.

    The two histidines that hold the haem are among the least replaceable residues; the sickle
    change is not, because haemoglobin S is not broken, it is sticky, and a model of what a
    sequence usually looks like cannot see that.
    """
    d = json.loads((variants.OUT / "hbb.json").read_text())
    sequence, tolerance, scores = d["sequence"], d["tolerance"], d["scores"]
    ranked = sorted(range(len(tolerance)), key=lambda i: tolerance[i])
    # UniProt numbering keeps the initiator methionine the mature protein loses: E7 is Glu6.
    distal, proximal, sickle = 64, 93, 7
    assert sequence[distal - 1] == sequence[proximal - 1] == "H"
    assert ranked.index(distal - 1) < 5 and ranked.index(proximal - 1) < 5
    assert sequence[sickle - 1] == "E"
    median = sorted(x for row in scores for x in row)[len(sequence) * len(variants.ALPHABET) // 2]
    assert scores[sickle - 1][variants.ALPHABET.index("V")] > median
    assert ranked.index(sickle - 1) > len(sequence) // 3
