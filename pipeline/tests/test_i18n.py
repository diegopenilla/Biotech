"""Translations: the committed ones pass every check, and each check catches what it should.

Negative cases run in a copy of content/ (never the real one), with one thing broken.
"""

from __future__ import annotations

import argparse
import shutil
import unicodedata

import pytest
import yaml

import atlas_pipeline.content as content
from atlas_pipeline import i18n
from atlas_pipeline.compile import compile_entry, compile_index
from atlas_pipeline.content import ContentError

CACHES = (content.palette, content.facts, content.codex, content.recipe, content.entry_text, content.types_vocab,
          content.locales, content.curricula, i18n.source_units, i18n.translations)
LANGS = i18n.translated_locales()


def clear():
    for c in CACHES:
        c.cache_clear()


@pytest.fixture
def sandbox(tmp_path, monkeypatch):
    root = tmp_path / "content"
    shutil.copytree(content.CONTENT, root)
    clear()
    monkeypatch.setattr(content, "CONTENT", root)
    yield root
    clear()


def overlay(root, lang="es", eid="atp-synthase"):
    path = root / "entries" / eid / "i18n" / f"{lang}.yaml"
    return path, yaml.safe_load(path.read_text())


def save(path, data):
    path.write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False))
    clear()


# --- the committed translations ---------------------------------------------------------------


@pytest.mark.parametrize("lang", LANGS)
def test_committed_translations_pass_every_check(lang):
    assert i18n.check(lang).errors == []


@pytest.mark.parametrize("lang", LANGS)
def test_every_translated_unit_records_its_english(lang):
    tr = i18n.translations(lang)
    assert set(tr.lock) == {k for k in tr.units if k in i18n.source_units()}


@pytest.mark.parametrize("lang", [x["id"] for x in content.locales()["locales"] if x["visibility"] in ("live", "beta")])
def test_offered_languages_translate_everything(lang):
    """A language in the picker has no unit left in English (stale or missing)."""
    if lang == content.locales()["source"]:
        return
    states = {i18n.unit_state(lang, k) for k in i18n.source_units()}
    assert states <= {"draft", "reviewed"}, states


# --- each check catches its error ----------------------------------------------------------------


def test_unknown_id_is_an_error(sandbox):
    path, data = overlay(sandbox)
    data["parts"]["no-such-part"] = {"name": "x"}
    save(path, data)
    assert any("no-such-part" in e for e in i18n.check("es").errors)


def test_live_words_must_match_the_english(sandbox):
    path, data = overlay(sandbox)
    data["tour"]["meet-the-motor"]["text"] = data["tour"]["meet-the-motor"]["text"].replace("{c-ring}", "el anillo")
    save(path, data)
    assert any("links parts" in e for e in i18n.check("es").errors)


def test_every_option_of_a_question_is_translated(sandbox):
    path, data = overlay(sandbox)
    data["tour"]["count-the-ring"]["predict"]["options"] = ["1", "2,7", "3"]
    save(path, data)
    assert any("options" in e for e in i18n.check("es").errors)


def test_list_units_are_matched_by_the_end_of_their_path(monkeypatch):
    """Every item of a LIST_UNITS list is translated together; lists are found by path suffix."""
    assert i18n._list_item().match("entry/dna:tour.one-turn.predict.options.2").groups() == (
        "entry/dna:tour.one-turn.predict.options", "2")
    monkeypatch.setattr(i18n, "LIST_UNITS", {"predict.options", "recap"})
    item = i18n._list_item()
    assert item.match("entry/dna:recap.0").groups() == ("entry/dna:recap", "0")
    assert item.match("entry/dna:tour.one-turn.predict.options.1") is not None
    assert item.match("entry/dna:tour.one-turn.text") is None
    assert item.match("entry/dna:notrecap.0") is None  # whole path segments only


def test_the_lesson_lists_are_list_units():
    item = i18n._list_item()
    for key in ("entry/dna:recap.2", "entry/dna:tour.one-turn.predict.feedback.3",
                "entry/dna:tour.one-turn.explain.points.1"):
        assert item.match(key) is not None, key
    assert item.match("entry/dna:tour.one-turn.explain.prompt") is None


@pytest.mark.parametrize("cut", [
    lambda d: d["tour"]["count-the-ring"]["predict"]["feedback"].pop(),
    lambda d: d["tour"]["count-the-ring"]["explain"]["points"].pop(),
    lambda d: d["recap"].pop(),
])
def test_every_item_of_a_lesson_list_is_translated(sandbox, cut):
    """Feedback lines go with options by position, so a list is translated whole or not at all."""
    path, data = overlay(sandbox)
    cut(data)
    save(path, data)
    assert any("translates" in e for e in i18n.check("es").errors)


def test_the_index_hook_is_the_entrys_translated_hook():
    page = compile_entry("atp-synthase", lang="de")
    item = next(e for e in compile_index(lang="de")["entries"] if e["id"] == "atp-synthase")
    assert item["hook"] == page["hook"]["question"]
    assert item["hook"] != compile_entry("atp-synthase")["hook"]["question"]


def test_the_index_invite_is_the_entrys_translated_invite():
    """The home page's invite is translated with its entry (entry/<id>:hook.invite), not on the page."""
    page = compile_entry("atp-synthase", lang="de")
    item = next(e for e in compile_index(lang="de")["entries"] if e["id"] == "atp-synthase")
    english = next(e for e in compile_index()["entries"] if e["id"] == "atp-synthase")
    assert "invite" not in page["hook"]
    assert item["invite"] == i18n.translations("de").units["entry/atp-synthase:hook.invite"]
    assert item["invite"] != english["invite"]
    assert item["minutes"] == english["minutes"]
    assert i18n.source_key("index", None, "entries.atp-synthase.invite") == "entry/atp-synthase:hook.invite"


def test_text_must_be_nfc_and_finished(sandbox):
    path, data = overlay(sandbox)
    data["subtitle"] = unicodedata.normalize("NFD", "El motor rotatorio más pequeño")
    data["habitat"] = "TODO"
    save(path, data)
    errors = i18n.check("es").errors
    assert any("NFC" in e for e in errors) and any("TODO" in e for e in errors)


def test_a_translation_without_a_lock_line_stops_the_build(sandbox):
    key = "entry/atp-synthase:parts.lipids.name"
    lock = yaml.safe_load(i18n.lock_path("es").read_text())
    del lock["units"][key]
    i18n.lock_path("es").write_text(yaml.safe_dump(lock, allow_unicode=True))
    clear()
    with pytest.raises(ContentError, match="sync"):
        i18n.unit_state("es", key)
    assert any("not in lock.yaml" in e for e in i18n.check("es").errors)
    i18n.cmd_sync(argparse.Namespace(lang="es"))
    assert i18n.unit_state("es", key) == "draft"


def test_changed_english_falls_back_until_retranslated(sandbox):
    path = sandbox / "entries" / "atp-synthase" / "entry.yaml"
    path.write_text(path.read_text().replace("The rotary motor that makes most of your ATP",
                                             "The rotary motor that makes almost all of your ATP"))
    clear()
    assert i18n.unit_state("es", "entry/atp-synthase:subtitle") == "stale"
    doc = compile_entry("atp-synthase", lang="es")
    assert doc["subtitle"] == "The rotary motor that makes almost all of your ATP"
    assert "subtitle" in doc["i18n"]["fallback"] and doc["i18n"]["status"] == "partial"


def test_review_then_edit(sandbox):
    i18n.cmd_review(argparse.Namespace(lang="es", by="tester", doc="entry/ribosome", path=None))
    doc = compile_entry("ribosome", lang="es")
    assert not any(p in doc["i18n"]["draft"] for p in ("title", "tour.two-subunits.text"))
    assert doc["title"] == "Ribosoma"
    # Editing a reviewed translation makes it a draft again until someone reviews the edit.
    path, data = overlay(sandbox, eid="ribosome")
    data["title"] = "El ribosoma"
    save(path, data)
    assert i18n.unit_state("es", "entry/ribosome:title") == "draft"


def test_reviewed_part_names_follow_the_glossary(sandbox):
    path, data = overlay(sandbox)
    data["parts"]["c-ring"]["name"] = "rueda c"
    save(path, data)
    i18n.cmd_sync(argparse.Namespace(lang="es"))  # the edited name gets a lock line again
    lock = yaml.safe_load(i18n.lock_path("es").read_text())
    lock["units"]["entry/atp-synthase:parts.c-ring.name"]["src"] = i18n.h("c-ring")
    i18n.lock_path("es").write_text(yaml.safe_dump(lock, allow_unicode=True))
    clear()
    rep = i18n.check("es")
    assert any("glossary" in w for w in rep.warnings) and not any("glossary" in e for e in rep.errors)
    i18n.cmd_review(argparse.Namespace(lang="es", by="tester", doc="entry/atp-synthase", path="parts.c-ring.name"))
    assert any("glossary" in e for e in i18n.check("es").errors)


def test_export_and_import_round_trip(sandbox, tmp_path, capsys):
    path, data = overlay(sandbox, eid="ribosome")
    del data["parts"]["polyamines"]
    save(path, data)
    i18n.cmd_sync(argparse.Namespace(lang="es"))
    i18n.cmd_export(argparse.Namespace(lang="es", all=False))
    work = yaml.safe_load(capsys.readouterr().out)
    assert [u["key"] for u in work["units"]] == ["entry/ribosome:parts.polyamines.name"]
    assert work["glossary"]["c-ring"] == {"en": "c-ring", "es": "anillo c"}
    work["units"][0]["tr"] = "poliaminas"
    (tmp_path / "work.yaml").write_text(yaml.safe_dump(work, allow_unicode=True))
    i18n.cmd_import(argparse.Namespace(lang="es", file=str(tmp_path / "work.yaml")))
    assert i18n.unit_state("es", "entry/ribosome:parts.polyamines.name") == "draft"
    assert compile_entry("ribosome", lang="es")["parts"][-2]["name"] == "poliaminas"


def test_index_takes_shared_translations():
    doc = compile_index(lang="de")
    titles = {e["id"]: e["title"] for e in doc["entries"]}
    assert titles["ribosome"] == "Ribosom"
    assert doc["palette"]["labels"]["trna"] == "Transfer-RNAs"
    assert doc["scale"]["hela_cell_diameter"]["label"] == "Zelle"
