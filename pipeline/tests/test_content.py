"""Page text: what a tour stop may hold, question keys that never drift, and the index's counts.

Negative cases run in a copy of content/ (never the real one), with one thing broken.
"""

from __future__ import annotations

import json
import shutil

import pytest
import yaml

import atlas_pipeline.content as content
from atlas_pipeline import i18n
from atlas_pipeline.compile import compile_entry, compile_index
from atlas_pipeline.content import APP_PUBLIC, ContentError, available_entries, compiled_locales

CACHES = (content.palette, content.facts, content.codex, content.recipe, content.entry_text, content.types_vocab,
          content.locales, content.curricula, i18n.source_units, i18n.translations)

# A learner's answer is stored under its question's key (compile._stop: a hash of the English
# question, options and answer). These are the keys of the questions published so far: if one
# changes, every answer saved to it is orphaned. Only change a pin on purpose, when the English
# question itself was rewritten; a changed hash formula must never move them.
PINNED_KEYS = {
    ("atp-synthase", "count-the-ring"): "55708b915c6c",
    ("dna", "inside-the-helix"): "ae3031c4be9f",
    ("hemoglobin", "how-much-oxygen"): "0a461bacc85b",
    ("myoglobin", "store-not-carrier"): "08d690a9834a",
    ("nucleosome", "what-holds-it"): "4577dac9c90f",
    ("rna-polymerase-ii", "reading-the-template"): "8748848161b2",
    ("trna", "not-a-cloverleaf"): "c0856ae224d1",
}


def compiled(eid: str, lang: str = "en") -> dict:
    return json.loads((APP_PUBLIC / "codex" / lang / f"{eid}.json").read_text())


def questions(doc: dict) -> dict[str, dict]:
    return {stop["id"]: stop["predict"] for stop in doc["tour"] if stop.get("predict")}


# --- question keys -----------------------------------------------------------------------------


def test_published_question_keys_are_pinned():
    for (eid, stop), key in PINNED_KEYS.items():
        assert questions(compiled(eid))[stop]["key"] == key, f"{eid} {stop}: saved answers would be orphaned"


@pytest.mark.parametrize("eid", available_entries())
def test_question_keys_hash_the_english_question_options_and_answer(eid):
    for stop, pr in questions(compiled(eid)).items():
        want = i18n.h("\x1f".join([pr["question"], *pr["options"], str(pr["answer"])]))
        assert pr["key"] == want, f"{eid} {stop}"
        # The same question has the same key in every language, so answers follow the learner.
        for lang in compiled_locales():
            assert questions(compiled(eid, lang))[stop]["key"] == want, f"{eid} {stop} in {lang}"


# --- what a tour stop may hold -----------------------------------------------------------------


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


def edit_tour(root, eid, change):
    path = root / "entries" / eid / "entry.yaml"
    data = yaml.safe_load(path.read_text())
    change({stop["id"]: stop for stop in data["tour"]})
    path.write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False))
    content.entry_text.cache_clear()


def test_the_committed_tours_pass():
    for eid in available_entries():
        content.entry_text(eid)


def test_an_unknown_stop_key_is_an_error(sandbox):
    edit_tour(sandbox, "dna", lambda tour: tour["one-turn"].update(hint="look closer"))
    with pytest.raises(ContentError, match=r"dna/entry\.yaml: tour stop one-turn has unknown keys \['hint'\]"):
        content.entry_text("dna")


def test_an_unknown_predict_key_is_an_error(sandbox):
    edit_tour(sandbox, "dna", lambda tour: tour["inside-the-helix"]["predict"].update(answers=[1]))
    with pytest.raises(ContentError, match=r"dna/entry\.yaml: tour stop inside-the-helix: predict has unknown keys \['answers'\]"):
        content.entry_text("dna")


@pytest.mark.parametrize("answer", [4, -1, True, "1", None])
def test_the_answer_must_be_an_option(sandbox, answer):
    """The DNA question has four options: its answer is 0 to 3."""
    edit_tour(sandbox, "dna", lambda tour: tour["inside-the-helix"]["predict"].update(answer=answer))
    with pytest.raises(ContentError, match=r"tour stop inside-the-helix: predict answer must be the index of an option, 0 to 3"):
        content.entry_text("dna")


# --- the index's counts --------------------------------------------------------------------------


def test_index_counts_each_ready_entry():
    index = {e["id"]: e for e in compile_index()["entries"]}
    for eid, item in index.items():
        if item["status"] != "available":
            assert "counts" not in item, eid
            continue
        page = compile_entry(eid)
        assert item["counts"] == {
            "parts": sum(p["label"] for p in page["parts"]),
            "stops": len(page["tour"]),
            "checks": len(questions(page)),
        }, eid


def test_index_counts_known_values():
    counts = {e["id"]: e.get("counts") for e in compile_index()["entries"]}
    # ATP synthase: 11 parts, of which nucleotides, lipids and ions carry no label.
    assert counts["atp-synthase"] == {"parts": 8, "stops": 3, "checks": 1}
    assert counts["ribosome"] == {"parts": 6, "stops": 1, "checks": 0}
