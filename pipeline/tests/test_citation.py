"""The structure paper's ids come from the mmCIF's primary citation; a missing DOI stays missing."""

from __future__ import annotations

import pytest

from atlas_pipeline.build_molecule import primary_citation_ids, read_cif


@pytest.mark.parametrize("pdb,want", [
    ("1HVR", {"doi": None, "pmid": 8278812}),     # no DOI in the mmCIF: PubMed only
    ("5P21", {"doi": None, "pmid": 2196171}),
    ("4HHB", {"doi": "10.1016/0022-2836(84)90472-8", "pmid": 6726807}),
])
def test_primary_citation_ids(pdb, want):
    cif, _ = read_cif(pdb)
    assert primary_citation_ids(cif.block["citation"]) == want
