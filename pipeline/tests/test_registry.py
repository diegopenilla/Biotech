"""The codex registry's shape: units → chapters → entries, each placed exactly once.

Broken registries are written to a copy of content/ (never the real one).
"""

from __future__ import annotations

import json
import shutil

import pytest
import yaml

import atlas_pipeline.content as content
from atlas_pipeline import i18n
from atlas_pipeline.content import APP_PUBLIC, ContentError, compiled_locales


@pytest.fixture
def registry(tmp_path, monkeypatch):
    """Returns a writer: registry(mutate) applies mutate(dict) to a copy of codex.yaml and loads it."""
    root = tmp_path / "content"
    shutil.copytree(content.CONTENT, root, ignore=shutil.ignore_patterns("entries", "i18n"))
    monkeypatch.setattr(content, "CONTENT", root)

    def write(mutate):
        doc = yaml.safe_load((root / "codex.yaml").read_text())
        mutate(doc)
        (root / "codex.yaml").write_text(yaml.safe_dump(doc, allow_unicode=True, sort_keys=False))
        content.codex.cache_clear()
        content.curricula.cache_clear()
        return content.codex()

    yield write
    content.codex.cache_clear()
    content.curricula.cache_clear()


def _chapter(doc, cid):
    return next(c for c in doc["chapters"] if c["id"] == cid)


def _unit_of(doc, cid):
    return next(u for u in doc["units"] if cid in u["chapters"])


def test_every_entry_and_chapter_is_placed_exactly_once():
    reg = content.codex()
    in_chapters = [e for c in reg["chapters"] for e in c["entries"]]
    assert sorted(in_chapters) == sorted(e["id"] for e in reg["entries"])
    in_units = [c for u in reg["units"] for c in u["chapters"]]
    assert sorted(in_units) == sorted(c["id"] for c in reg["chapters"])


def test_the_index_lists_chapters_in_unit_order(lang="en"):
    index = json.loads((APP_PUBLIC / "codex" / lang / "index.json").read_text())
    assert [c["id"] for c in index["chapters"]] == [c for u in index["units"] for c in u["chapters"]]


def test_a_copy_of_the_real_registry_loads(registry):
    registry(lambda doc: None)


@pytest.mark.parametrize("mutate, message", [
    (lambda d: _chapter(d, "breath")["entries"].remove("hemoglobin"), "hemoglobin must be listed"),
    (lambda d: _chapter(d, "powerhouse")["entries"].append("hemoglobin"), "keep it in one"),
    (lambda d: _unit_of(d, "powerhouse")["chapters"].remove("powerhouse"), "powerhouse must be listed"),
    (lambda d: _unit_of(d, "powerhouse")["chapters"].append("breath"), "keep it in one"),
    (lambda d: d["units"].append({"id": "empty", "title": "Empty", "chapters": []}), "lists no chapters"),
    (lambda d: d["units"][0]["chapters"].append("nowhere"), "unknown chapters"),
    (lambda d: d["units"][0].update(id="breath"), "already used by chapters"),
    (lambda d: d["units"][0].update(id="more"), "ids are lower-case"),
    (lambda d: d["units"][0].update(id="2"), "ids are lower-case"),
    (lambda d: _chapter(d, "breath").update(colour="red"), "may have"),
    (lambda d: _chapter(d, "breath").update(summary="Two lines,\nnot one."), "one plain line"),
    (lambda d: _chapter(d, "breath").update(summary="A {live} word."), "one plain line"),
    (lambda d: d["entries"][0].update(pdb=1234), "not a PDB ID"),
    (lambda d: d["entries"][0].update(pdb="ABCD"), "not a PDB ID"),
])
def test_a_broken_registry_is_refused(registry, mutate, message):
    with pytest.raises(ContentError, match=message):
        registry(mutate)


def test_chapter_summaries_and_unit_titles_are_their_own_translation_units():
    assert i18n.source_key("index", None, "chapters.breath.summary") == "codex:summaries.breath"
    assert i18n.source_key("index", None, "chapters.breath.title") == "codex:chapters.breath"
    assert i18n.source_key("index", None, "units.living-cell.title") == "codex:units.living-cell"
    units = i18n.source_units()
    reg = content.codex()
    assert all(f"codex:units.{u['id']}" in units for u in reg["units"])
    assert all(f"codex:summaries.{c['id']}" in units for c in reg["chapters"] if c.get("summary"))


@pytest.mark.parametrize("lang", [x for x in compiled_locales() if x not in ("en", "xx")])
def test_a_translated_summary_is_not_the_chapter_title(lang):
    index = json.loads((APP_PUBLIC / "codex" / lang / "index.json").read_text())
    for c in index["chapters"]:
        if "summary" in c:
            assert c["summary"] != c["title"], c["id"]
