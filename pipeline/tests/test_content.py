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
    ("beta-globin-gene", "three-letters"): "b153afd9289b",
    ("beta-globin-gene", "one-letter"): "65f7919814b1",
    ("dna", "one-turn"): "51c82005513c",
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
            "checks": len(questions(page)) + sum(1 for stop in page["tour"] if stop.get("explain")),
        }, eid


def test_index_counts_known_values():
    counts = {e["id"]: e.get("counts") for e in compile_index()["entries"]}
    # ATP synthase: 11 parts, of which nucleotides, lipids and ions carry no label; one question
    # and one explain.
    assert counts["atp-synthase"] == {"parts": 8, "stops": 3, "checks": 2}
    assert counts["ribosome"] == {"parts": 6, "stops": 2, "checks": 2}


# --- the lesson: feedback, observe, explain, hook, recap -------------------------------------------


@pytest.mark.parametrize("eid", available_entries())
def test_observed_parts_are_in_the_observed_model(eid):
    """The part a question lights after the answer has atoms in the variant it flies to."""
    page = compiled(eid)
    for stop, pr in questions(page).items():
        o = pr.get("observe")
        if not o or "part" not in o:
            continue
        variant = o.get("variant", page["default_variant"])
        meta = json.loads((APP_PUBLIC / "packs" / eid / variant / "meta.json").read_text())
        atoms = {p["id"]: p["atoms"] for p in meta["parts"]}
        assert atoms.get(o["part"], 0) > 0, f"{eid} {stop}: {o['part']} is not in {variant}"


def edit_entry(root, eid, change):
    path = root / "entries" / eid / "entry.yaml"
    data = yaml.safe_load(path.read_text())
    change(data)
    path.write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False))
    content.entry_text.cache_clear()


def test_feedback_has_one_line_per_option(sandbox):
    edit_tour(sandbox, "dna", lambda tour: tour["inside-the-helix"]["predict"].update(feedback=["a", "b", "c"]))
    with pytest.raises(ContentError, match=r"inside-the-helix: predict feedback needs one line per option, 4 \(got 3\)"):
        content.entry_text("dna")


def test_feedback_may_link_only_real_parts(sandbox):
    edit_tour(sandbox, "dna", lambda tour: tour["inside-the-helix"]["predict"].update(
        feedback=["a", "b {strand-3}", "c", "d"]))
    with pytest.raises(ContentError, match=r"inside-the-helix predict feedback 1 links unknown part \{strand-3\}"):
        content.entry_text("dna")


@pytest.mark.parametrize("observe, error", [
    ({"view": "nowhere"}, "unknown view 'nowhere'"),
    ({"view": "side", "variant": "z-dna"}, "unknown variant 'z-dna'"),
    ({"view": "side", "part": "base-3"}, "lights unknown part 'base-3'"),
    ({"view": "side", "lod": 3}, "lod is 0 \\(atoms\\) or 1 \\(residues\\)"),
    ({"part": "strand-1"}, "observe needs a view"),
    ({"view": "side", "zoom": 2}, "observe needs a view"),
])
def test_observe_refers_to_a_real_view_variant_and_part(sandbox, observe, error):
    edit_tour(sandbox, "dna", lambda tour: tour["inside-the-helix"]["predict"].update(observe=observe))
    with pytest.raises(ContentError, match=error):
        content.entry_text("dna")


def test_only_known_check_kinds(sandbox):
    edit_tour(sandbox, "dna", lambda tour: tour["inside-the-helix"]["predict"].update(kind="essay"))
    with pytest.raises(ContentError, match=r"predict kind 'essay' is not one of \['choice'\]"):
        content.entry_text("dna")


@pytest.mark.parametrize("explain, error", [
    ({"prompt": "Why?", "model": "Because.", "points": ["one"]}, "explain points are a list of 2 to 3"),
    ({"prompt": "Why?", "model": "Because.", "points": ["1", "2", "3", "4"]}, "explain points are a list of 2 to 3"),
    ({"prompt": "Why?", "points": ["1", "2"]}, "explain needs exactly"),
    ({"prompt": "", "model": "Because.", "points": ["1", "2"]}, "explain prompt and model are lines of text"),
    ({"prompt": "Why?", "model": "See {strand-9}.", "points": ["1", "2"]}, "explain model links unknown part"),
])
def test_an_explain_is_a_prompt_a_model_answer_and_its_points(sandbox, explain, error):
    edit_tour(sandbox, "dna", lambda tour: tour["one-turn"].update(explain=explain))
    with pytest.raises(ContentError, match=error):
        content.entry_text("dna")


@pytest.mark.parametrize("recap", [["only one"], ["1", "2", "3", "4", "5"], "one line", ["1", ""]])
def test_a_recap_has_two_to_four_lines(sandbox, recap):
    edit_entry(sandbox, "dna", lambda e: e.update(recap=recap))
    with pytest.raises(ContentError, match=r"dna/entry\.yaml: recap is a list of 2 to 4 lines"):
        content.entry_text("dna")


@pytest.mark.parametrize("hook, minutes, error", [
    ({"text": "no question"}, 6, "hook needs a question"),
    ({"question": "Why {strand-1}?"}, 6, "may not link parts"),
    ({"question": "Why?", "subtitle": "x"}, 6, "hook needs a question"),
    ({"question": "Why?"}, 0, "minutes is a whole number"),
    ({"question": "Why?"}, "six", "minutes is a whole number"),
    ({"question": "Why?", "invite": ""}, 6, "hook invite must be a line of text"),
    ({"question": "Why?", "invite": "the {strand-1}"}, 6, "invite is shown on the home page, so it may not link parts"),
])
def test_a_hook_is_a_question_and_minutes_a_whole_number(sandbox, hook, minutes, error):
    edit_entry(sandbox, "dna", lambda e: e.update(hook=hook, minutes=minutes))
    with pytest.raises(ContentError, match=error):
        content.entry_text("dna")


def test_lesson_fields_compile_and_leave_the_question_key_alone(sandbox):
    """Feedback, observe and the reveal are not in the key: changing them keeps saved answers attached."""
    key = PINNED_KEYS[("dna", "inside-the-helix")]

    def lesson(e):
        e.update(hook={"question": "How is a gene stored?"}, minutes=5, recap=["One.", "Two.", "Three."])
        stop = {s["id"]: s for s in e["tour"]}
        stop["inside-the-helix"]["predict"].update(
            feedback=["a", "b", "c", "d"], observe={"view": "base-pair-slice", "part": "strand-1"},
            reveal="Something else entirely.")
        stop["one-turn"]["explain"] = {"prompt": "Why a rod?", "model": "Because.", "points": ["1", "2"]}
    edit_entry(sandbox, "dna", lesson)
    page = compile_entry("dna")
    assert page["hook"] == {"question": "How is a gene stored?"} and page["minutes"] == 5
    assert page["recap"] == ["One.", "Two.", "Three."]
    tour = {s["id"]: s for s in page["tour"]}
    assert tour["inside-the-helix"]["predict"]["key"] == key
    assert tour["inside-the-helix"]["predict"]["observe"] == {"view": "base-pair-slice", "part": "strand-1"}
    assert tour["one-turn"]["explain"]["key"] == i18n.h("explain\x1fWhy a rod?")
    item = next(e for e in compile_index()["entries"] if e["id"] == "dna")
    assert item["hook"] == "How is a gene stored?"
    assert item["counts"]["checks"] == 3  # the two questions and the explain


def test_the_hook_invite_and_minutes_reach_the_index_but_not_the_page(sandbox):
    """The invite follows "Start with" on the home page; the page's hook stays question and text."""
    edit_entry(sandbox, "dna", lambda e: e.update(
        hook={"question": "How is a gene stored?", "text": "In a long twisted ladder.",
              "invite": "the long molecule that stores your genes"}, minutes=5))
    page = compile_entry("dna")
    assert page["hook"] == {"question": "How is a gene stored?", "text": "In a long twisted ladder."}
    item = next(e for e in compile_index()["entries"] if e["id"] == "dna")
    assert item["invite"] == "the long molecule that stores your genes" and item["minutes"] == 5
