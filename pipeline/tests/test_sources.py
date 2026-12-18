"""The source checker flags retractions and mismatches without touching the network."""

from __future__ import annotations

from atlas_pipeline import sources

CITATION = "Smith AB, Jones C (2001) A study of folded proteins. J Biol 1:1–2."


def _fake_get(crossref: dict, pubmed: dict):
    def get(url: str):
        if "crossref" in url:
            return {"message": crossref}
        return {"result": {"123": pubmed}}
    return get


def _crossref(**extra):
    return {"issued": {"date-parts": [[2001]]}, "author": [{"family": "Smith", "sequence": "first"}],
            "title": ["A study of folded proteins"], **extra}


def _check(monkeypatch, crossref, pubmed):
    monkeypatch.setattr(sources, "_get", _fake_get(crossref, pubmed))
    monkeypatch.setattr(sources.time, "sleep", lambda s: None)
    return sources.check_source({"citation": CITATION, "doi": "10.1/x", "pmid": 123})


PUBMED_OK = {"articleids": [{"idtype": "doi", "value": "10.1/x"}], "pubtype": ["Journal Article"]}


def test_clean_source_has_no_problems(monkeypatch):
    assert _check(monkeypatch, _crossref(), PUBMED_OK) == []


def test_pubmed_retraction_is_flagged(monkeypatch):
    doc = {**PUBMED_OK, "pubtype": ["Journal Article", "Retracted Publication"]}
    assert any("retracted" in p for p in _check(monkeypatch, _crossref(), doc))


def test_crossref_retraction_notice_is_flagged(monkeypatch):
    msg = _crossref(**{"updated-by": [{"type": "retraction", "DOI": "10.1/notice"}]})
    assert any("retracted" in p for p in _check(monkeypatch, msg, PUBMED_OK))


def test_wrong_year_and_author_are_flagged(monkeypatch):
    msg = {**_crossref(), "issued": {"date-parts": [[1995]]}, "author": [{"family": "Other", "sequence": "first"}]}
    problems = _check(monkeypatch, msg, PUBMED_OK)
    assert any("year" in p for p in problems) and any("first author" in p for p in problems)
