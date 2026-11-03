"""Stats: every row of every page has a number to show, in every variant.

A stat shows its model measure when the variant's pack has one, else its fact's cited value or
range. A stat that could show neither would render a bare dash, so the build refuses it.
"""

from __future__ import annotations

import json
import shutil

import pytest
import yaml

import atlas_pipeline.content as content
from atlas_pipeline import i18n
from atlas_pipeline.compile import compile_entry
from atlas_pipeline.content import APP_PUBLIC, ContentError, available_entries, compiled_locales

CACHES = (content.palette, content.facts, content.codex, content.recipe, content.entry_text, content.types_vocab,
          content.locales, content.curricula, i18n.source_units, i18n.translations)


def shown(stat: dict, fact: dict | None, measures: dict, organism: str | None) -> bool:
    """What the app's StatsLedger shows: the measure, else the fact's range, else its value."""
    if stat.get("measure") in measures:
        return True
    if not fact:
        return False
    if "range" in fact or "value" in fact:
        return True
    return organism in fact.get("by_organism", {})


@pytest.mark.parametrize("eid", available_entries())
def test_every_stat_shows_a_number_in_every_variant(eid):
    for lang in compiled_locales():
        doc = json.loads((APP_PUBLIC / "codex" / lang / f"{eid}.json").read_text())
        for v in doc["variants"]:
            meta = json.loads((APP_PUBLIC / v["pack"] / "meta.json").read_text())
            for s in doc["stats"]:
                fact = doc["facts"].get(s["fact"]) if "fact" in s else None
                assert shown(s, fact, meta["measures"], meta["source"].get("organism")), \
                    f"{lang}/{eid} {v['id']}: stat {s['id']} would show a dash"


# --- the build's check, in a copy of content/ ------------------------------------------------


@pytest.fixture
def sandbox(tmp_path, monkeypatch):
    root = tmp_path / "content"
    shutil.copytree(content.CONTENT, root)
    for c in CACHES:
        c.cache_clear()
    monkeypatch.setattr(content, "CONTENT", root)
    yield root
    for c in CACHES:
        c.cache_clear()


def add_fact_stat(root, fact: dict) -> None:
    """Give DNA a fact-only stat (no measure) backed by `fact`."""
    (root / "facts" / "zz_test.yaml").write_text(yaml.safe_dump({"facts": {"zz_test_fact": fact}}))
    path = root / "entries" / "dna" / "entry.yaml"
    data = yaml.safe_load(path.read_text())
    data["stats"].append({"label": "Test value", "fact": "zz_test_fact", "unit_label": "bp"})
    path.write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False))
    for c in CACHES:
        c.cache_clear()


SOURCE = {"citation": "Test citation (2000).", "url": "https://example.org/"}


def test_a_single_value_fact_backs_a_stat(sandbox):
    add_fact_stat(sandbox, {"statement": "Ten.", "value": 10.5, "unit": "base pairs", "source": SOURCE})
    doc = compile_entry("dna")
    stat = next(s for s in doc["stats"] if s["id"] == "zz_test_fact")
    assert stat == {"id": "zz_test_fact", "label": "Test value", "unit_label": "bp", "fact": "zz_test_fact"}
    assert doc["facts"]["zz_test_fact"]["value"] == 10.5


def test_a_fact_only_stat_needs_a_number(sandbox):
    add_fact_stat(sandbox, {"statement": "No number here.", "source": SOURCE})
    with pytest.raises(ContentError, match=r"dna/entry\.yaml: stat zz_test_fact has no measure, and its fact "
                                           r"zz_test_fact has no value or range to show"):
        content.entry_text("dna")
