"""Translatable text in compiled documents, and the pseudo-locale used to test layout.

Every string a reader sees has a path inside its document, keyed by stable ids, never
by position: "title", "parts.c-ring.note", "tour.count-the-ring.predict.options.1",
"facts.atp_turnover_per_day.statement". The compiled `i18n` block lists such paths, and
translations (content/i18n/, entries/<id>/i18n/) are keyed the same way.

The pseudo-locale `xx` (visibility: pseudo) wraps every unit as ⦃ácçéñţéd téxţ~~~~⦄:
- 40% longer, so layouts are tested against German- and French-length text;
- accented, so missing glyphs show;
- bracketed, so a test can find any text that skipped translation.
Live-word ids ({part-id|words}) stay intact.
"""

from __future__ import annotations

import math
from collections.abc import Iterator
from typing import Any

# A unit: (path, container, key) with container[key] the string.
Unit = tuple[str, Any, Any]

PSEUDO = "xx"


def _str(container, key) -> bool:
    try:
        return isinstance(container[key], str)
    except (KeyError, IndexError, TypeError):
        return False


def entry_units(doc: dict) -> Iterator[Unit]:
    """Every translatable string of a compiled entry page."""
    for k in ("title", "subtitle", "habitat"):
        if _str(doc, k):
            yield k, doc, k
    if doc.get("wonder"):
        yield "wonder.text", doc["wonder"], "text"
    for group, keys in (("types", ("label",)), ("variants", ("label",)), ("views", ("label",)),
                        ("parts", ("name", "short", "note")), ("stats", ("label", "unit_label"))):
        for item in doc[group]:
            for k in keys:
                if _str(item, k):
                    yield f"{group}.{item['id']}.{k}", item, k
    for stop in doc["tour"]:
        for k in ("title", "text"):
            yield f"tour.{stop['id']}.{k}", stop, k
        pr = stop.get("predict")
        if pr:
            yield f"tour.{stop['id']}.predict.question", pr, "question"
            for i in range(len(pr["options"])):
                yield f"tour.{stop['id']}.predict.options.{i}", pr["options"], i
            yield f"tour.{stop['id']}.predict.reveal", pr, "reveal"
    for fid, fact in doc["facts"].items():
        yield from _fact_units(f"facts.{fid}", fact)
    for group in ("zoom_trail", "related"):
        for ref in doc[group]:
            yield f"{group}.{ref['id']}.title", ref, "title"


def index_units(doc: dict) -> Iterator[Unit]:
    """Every translatable string of a compiled codex index."""
    for e in doc["entries"]:
        yield f"entries.{e['id']}.title", e, "title"
    for c in doc["chapters"]:
        yield f"chapters.{c['id']}.title", c, "title"
    for key in doc["palette"]["labels"]:
        yield f"palette.labels.{key}", doc["palette"]["labels"], key
    for fid, fact in doc["scale"].items():
        yield from _fact_units(f"scale.{fid}", fact)


def _fact_units(prefix: str, fact: dict) -> Iterator[Unit]:
    yield f"{prefix}.statement", fact, "statement"
    if _str(fact, "label"):
        yield f"{prefix}.label", fact, "label"


_ACCENT = str.maketrans("aceinorstuyACEINORSTUY", "áçéíñóŕšţúýÁÇÉÍÑÓŔŠŢÚÝ")


def pseudo(text: str) -> str:
    """⦃Áççéñţéd téxţ~~~⦄, keeping {part-id} and the id half of {part-id|words}."""
    out, i = [], 0
    while i < len(text):
        c = text[i]
        if c == "{":
            end = text.find("}", i)
            bar = text.find("|", i, end)
            if bar == -1:
                out.append(text[i:end + 1])
            else:
                out.append(text[i:bar + 1] + text[bar + 1:end].translate(_ACCENT) + "}")
            i = end + 1
            continue
        out.append(c.translate(_ACCENT))
        i += 1
    body = "".join(out)
    return f"⦃{body}{'~' * math.ceil(len(text) * 0.4)}⦄"


def pseudo_document(doc: dict, units: Iterator[Unit]) -> dict:
    """The document with every unit pseudo-translated and marked as a draft."""
    paths = []
    for path, container, key in units:
        container[key] = pseudo(container[key])
        paths.append(path)
    doc["lang"] = PSEUDO
    doc["i18n"] = {"status": "draft", "fallback": [], "draft": paths}
    return doc
