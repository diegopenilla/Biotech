"""Fixtures shared by the test modules: every variant of every available entry, built once."""

from __future__ import annotations

from pathlib import Path

import pytest

from atlas_pipeline.build_molecule import build_variant
from atlas_pipeline.content import available_entries, recipe


@pytest.fixture(scope="session")
def built(tmp_path_factory) -> dict[tuple[str, str], tuple[dict, Path]]:
    out = tmp_path_factory.mktemp("packs")
    return {(e, v.id): (build_variant(e, v.id, out), out / e / v.id)
            for e in available_entries() for v in recipe(e).variants}


@pytest.fixture(scope="session")
def packs_root(built) -> Path:
    return next(iter(built.values()))[1].parent.parent
