"""Translations: where the text is, how it is overlaid, reviewed and checked.

    python -m atlas_pipeline.i18n status [--lang es] [--md]
    python -m atlas_pipeline.i18n sync --lang es            # after editing a translation by hand
    python -m atlas_pipeline.i18n review --lang es --by <you> [--doc entry/<id>] [--path <prefix>]
    python -m atlas_pipeline.i18n export --lang es [--all] > work.yaml
    python -m atlas_pipeline.i18n import --lang es work.yaml

Every string a reader sees has a path inside its compiled document, keyed by stable ids,
never by position: "title", "parts.c-ring.note", "tour.count-the-ring.predict.options.1",
"facts.atp_turnover_per_day.statement". The compiled `i18n` block lists such paths.

Translations overlay the English source, keyed by *source unit*: "<doc>:<path>", where
<doc> is the file the English lives in:
    entry/<id>   content/entries/<id>/i18n/<lang>.yaml   page text (mirrors entry.yaml)
    codex        content/i18n/<lang>/codex.yaml         entries.<id>, chapters.<id>, summaries.<chapter>, units.<id>
    palette      content/i18n/<lang>/palette.yaml       labels.<role>
    facts        content/i18n/<lang>/facts.yaml         <fact>.statement, <fact>.label
    types        content/i18n/<lang>/types.yaml         <type>
    curricula    content/i18n/<lang>/curricula.yaml     <framework>.name, <framework>.groups.<id>

content/i18n/<lang>/lock.yaml records, per translated unit, a hash of the English it was
translated from (src), of the translation (tgt), its status and reviewer. Compiling:
- untranslated                  -> English, listed in i18n.fallback;
- English changed since (stale) -> English, so an outdated science statement is never shown;
- reviewed, translation unchanged -> the translation;
- otherwise                     -> the translation, listed in i18n.draft (badged in the app).
A translated unit with no lock line stops the build: run `sync` (or `import`) so every
translation records which English it came from.

The pseudo-locale `xx` (visibility: pseudo) wraps every unit as ⦃ácçéñţéd téxţ~~~~⦄:
- 40% longer, so layouts are tested against German- and French-length text;
- accented, so missing glyphs show;
- bracketed, so a test can find any text that skipped translation.
Live-word ids ({part-id|words}) stay intact.
"""

from __future__ import annotations

import argparse
import copy
import hashlib
import math
import re
import sys
import unicodedata
from collections.abc import Iterator
from dataclasses import dataclass, field
from functools import cache
from pathlib import Path
from typing import Any

import yaml

from . import content
from .content import ContentError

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
    if doc.get("why"):
        yield "why.lead.text", doc["why"]["lead"], "text"
        for pt in doc["why"]["points"]:
            yield f"why.points.{pt['id']}.text", pt, "text"
    if doc.get("wonder"):
        yield "wonder.text", doc["wonder"], "text"
    if doc.get("hook"):
        for k in ("question", "text"):
            if _str(doc["hook"], k):
                yield f"hook.{k}", doc["hook"], k
    for i in range(len(doc.get("recap") or [])):
        yield f"recap.{i}", doc["recap"], i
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
            for i in range(len(pr.get("feedback") or [])):
                yield f"tour.{stop['id']}.predict.feedback.{i}", pr["feedback"], i
        ex = stop.get("explain")
        if ex:
            yield f"tour.{stop['id']}.explain.prompt", ex, "prompt"
            yield f"tour.{stop['id']}.explain.model", ex, "model"
            for i in range(len(ex["points"])):
                yield f"tour.{stop['id']}.explain.points.{i}", ex["points"], i
    for fid, fact in doc["facts"].items():
        yield from _fact_units(f"facts.{fid}", fact)
    for group in ("zoom_trail", "related"):
        for ref in doc[group]:
            yield f"{group}.{ref['id']}.title", ref, "title"
    gene = doc.get("gene") or {}
    for ref in [*gene.get("products", []), *([gene["page"]] if "page" in gene else [])]:
        yield f"gene.{ref['id']}.title", ref, "title"


def index_units(doc: dict) -> Iterator[Unit]:
    """Every translatable string of a compiled codex index."""
    for e in doc["entries"]:
        yield f"entries.{e['id']}.title", e, "title"
        if _str(e, "hook"):
            yield f"entries.{e['id']}.hook", e, "hook"
        if _str(e, "invite"):
            yield f"entries.{e['id']}.invite", e, "invite"
    for u in doc["units"]:
        yield f"units.{u['id']}.title", u, "title"
    for c in doc["chapters"]:
        yield f"chapters.{c['id']}.title", c, "title"
        if _str(c, "summary"):
            yield f"chapters.{c['id']}.summary", c, "summary"
    for key in doc["palette"]["labels"]:
        yield f"palette.labels.{key}", doc["palette"]["labels"], key
    for fid, fact in doc["scale"].items():
        yield from _fact_units(f"scale.{fid}", fact)
    for fw in doc.get("curricula", []):
        yield f"curricula.{fw['id']}.name", fw, "name"
        for g in fw["groups"]:
            yield f"curricula.{fw['id']}.groups.{g['id']}", g, "title"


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


# --- source units ----------------------------------------------------------------------

LIVE = re.compile(r"\{([a-z0-9-]+)(?:\|[^}]*)?\}")


def h(text: str) -> str:
    """Hash of a text unit, blind to Unicode normalisation and whitespace runs."""
    norm = " ".join(unicodedata.normalize("NFC", text).split())
    return hashlib.sha256(norm.encode()).hexdigest()[:12]


def _flatten(prefix: str, value, out: dict[str, str]) -> None:
    if isinstance(value, dict):
        for k, v in value.items():
            _flatten(f"{prefix}.{k}" if prefix else str(k), v, out)
    elif isinstance(value, list):
        for i, v in enumerate(value):
            _flatten(f"{prefix}.{i}", v, out)
    elif isinstance(value, str):
        out[prefix] = value


def _entry_source(eid: str) -> dict[str, str]:
    """Translatable English of one entry, in the shape of its overlay file."""
    e = content.entry_text(eid)
    rec = content.recipe(eid)
    tree: dict[str, Any] = {k: e[k] for k in ("title", "subtitle", "habitat") if isinstance(e.get(k), str)}
    if e.get("why"):
        tree["why"] = {"lead": {"text": e["why"]["lead"]["text"]},
                       "points": {p["id"]: {"text": p["text"]} for p in e["why"].get("points", [])}}
    if e.get("wonder"):
        tree["wonder"] = {"text": e["wonder"]["text"]}
    if e.get("hook"):
        tree["hook"] = {k: e["hook"][k] for k in ("question", "text", "invite") if isinstance(e["hook"].get(k), str)}
    if e.get("recap"):
        tree["recap"] = list(e["recap"])
    tree["variants"] = {vid: {"label": v["label"]} for vid, v in e.get("variants", {}).items()}
    tree["views"] = {v["id"]: {"label": v["label"]} for v in rec.views}
    tree["parts"] = {pid: {k: p[k] for k in ("name", "short", "note") if isinstance(p.get(k), str)}
                     for pid, p in e.get("parts", {}).items()}
    tree["stats"] = {content.stat_id(st): {k: st[k] for k in ("label", "unit_label") if k in st}
                     for st in e.get("stats", [])}
    tree["tour"] = {}
    for stop in e.get("tour", []):
        t: dict[str, Any] = {"title": stop["title"], "text": stop["text"]}
        if stop.get("predict"):
            pr = stop["predict"]
            t["predict"] = {"question": pr["question"], "options": list(pr["options"]), "reveal": pr["reveal"]}
            if pr.get("feedback"):
                t["predict"]["feedback"] = list(pr["feedback"])
        if stop.get("explain"):
            ex = stop["explain"]
            t["explain"] = {"prompt": ex["prompt"], "model": ex["model"], "points": list(ex["points"])}
        tree["tour"][stop["id"]] = t
    out: dict[str, str] = {}
    _flatten("", tree, out)
    return out


@cache
def source_units() -> dict[str, str]:
    """Every translatable English unit, keyed "<doc>:<path>"."""
    units: dict[str, str] = {}
    for eid in content.available_entries():
        units |= {f"entry/{eid}:{p}": t for p, t in _entry_source(eid).items()}
    reg = content.codex()
    units |= {f"codex:entries.{e['id']}": e["title"] for e in reg["entries"]}
    units |= {f"codex:chapters.{c['id']}": c["title"] for c in reg.get("chapters", [])}
    units |= {f"codex:summaries.{c['id']}": c["summary"] for c in reg.get("chapters", []) if c.get("summary")}
    units |= {f"codex:units.{u['id']}": u["title"] for u in reg.get("units", [])}
    units |= {f"palette:labels.{k['id']}": k["label"] for k in content.palette()["keys"]}
    for fid, f in content.facts().items():
        units[f"facts:{fid}.statement"] = f["statement"]
        if isinstance(f.get("label"), str):
            units[f"facts:{fid}.label"] = f["label"]
    units |= {f"types:{tid}": label for tid, label in content.types_vocab().items()}
    for fw, c in content.curricula().items():
        units[f"curricula:{fw}.name"] = c["name"]
        units |= {f"curricula:{fw}.groups.{g}": title for g, title in c["groups"].items()}
    return units


def source_key(doc_kind: str, doc_id: str | None, path: str) -> str:
    """The source unit behind a path in a compiled document ("entry" or "index")."""
    head, _, rest = path.partition(".")
    if doc_kind == "entry":
        if head == "types":
            return f"types:{rest.rsplit('.', 1)[0]}"
        if head == "facts":
            return f"facts:{rest}"
        if head in ("zoom_trail", "related", "gene"):
            return f"codex:entries.{rest.rsplit('.', 1)[0]}"
        return f"entry/{doc_id}:{path}"
    if head == "entries" and rest.endswith(".hook"):
        return f"entry/{rest.rsplit('.', 1)[0]}:hook.question"  # an entry's hook, translated with its page
    if head == "entries" and rest.endswith(".invite"):
        return f"entry/{rest.rsplit('.', 1)[0]}:hook.invite"  # likewise its home-page invite
    if head == "chapters" and rest.endswith(".summary"):
        return f"codex:summaries.{rest.rsplit('.', 1)[0]}"  # before the generic case, which drops the field
    if head in ("entries", "chapters", "units"):
        return f"codex:{head}.{rest.rsplit('.', 1)[0]}"
    if head == "palette":
        return f"palette:{rest}"
    if head == "scale":
        return f"facts:{rest}"
    if head == "curricula":
        return f"curricula:{rest}"
    raise KeyError(path)


# --- translations and the lock ----------------------------------------------------------------


def _overlay_files(lang: str) -> dict[str, Path]:
    files = {f"entry/{eid}": content.CONTENT / "entries" / eid / "i18n" / f"{lang}.yaml"
             for eid in content.available_entries()}
    for doc in ("codex", "palette", "facts", "types", "curricula"):
        files[doc] = content.CONTENT / "i18n" / lang / f"{doc}.yaml"
    return files


def lock_path(lang: str) -> Path:
    return content.CONTENT / "i18n" / lang / "lock.yaml"


@dataclass
class Translations:
    lang: str
    units: dict[str, str] = field(default_factory=dict)  # source key -> translated text
    lock: dict[str, dict] = field(default_factory=dict)  # source key -> {src, tgt, status, by}


@cache
def translations(lang: str) -> Translations:
    tr = Translations(lang)
    for doc, path in _overlay_files(lang).items():
        if path.exists():
            flat: dict[str, str] = {}
            _flatten("", yaml.safe_load(path.read_text()) or {}, flat)
            tr.units |= {f"{doc}:{p}": t for p, t in flat.items()}
    if lock_path(lang).exists():
        tr.lock = (yaml.safe_load(lock_path(lang).read_text()) or {}).get("units") or {}
    return tr


def unit_state(lang: str, key: str) -> str:
    """missing | stale | draft | reviewed, for one source unit in one language."""
    tr = translations(lang)
    text = tr.units.get(key)
    if text is None:
        return "missing"
    lock = tr.lock.get(key)
    if lock is None:
        raise ContentError(f"{lang}: {key} is translated but not in i18n/{lang}/lock.yaml; "
                           f"run python -m atlas_pipeline.i18n sync --lang {lang}")
    if lock["src"] != h(source_units()[key]):
        return "stale"
    if lock.get("status") == "reviewed" and lock.get("tgt") == h(text):
        return "reviewed"
    return "draft"


# --- checks ---------------------------------------------------------------------------------------

STOP_WORDS = ("TODO", "TBD")

# Lists of text whose items must be translated all together or not at all, by the end of their
# path ("tour.<stop>.predict.options" ends in "predict.options"; a top-level "recap" is itself).
LIST_UNITS = {"predict.options", "predict.feedback", "explain.points", "recap"}


def _list_item() -> re.Pattern:
    """Matches an item of a LIST_UNITS list: (the list's key, the item's index)."""
    ends = "|".join(re.escape(s) for s in sorted(LIST_UNITS))
    return re.compile(rf"(.+[.:](?:{ends}))\.(\d+)$")


@dataclass
class Report:
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)


def glossary(lang: str | None = None) -> dict[str, str]:
    """Concept id -> term: content/glossary.yaml for English, i18n/<lang>/glossary.yaml otherwise."""
    path = content.CONTENT / "glossary.yaml" if lang is None else content.CONTENT / "i18n" / lang / "glossary.yaml"
    return (yaml.safe_load(path.read_text()) or {}).get("terms", {}) if path.exists() else {}


def check(lang: str) -> Report:
    """Structural checks of one language's translations (errors stop the build)."""
    rep = Report()
    src = source_units()
    tr = translations(lang)
    for key, text in tr.units.items():
        if key not in src:
            rep.errors.append(f"{lang}: {key} has no English source (renamed or removed id?)")
            continue
        en = src[key]
        if unicodedata.normalize("NFC", text) != text:
            rep.errors.append(f"{lang}: {key} is not NFC-normalised")
        if any(w in text for w in STOP_WORDS):
            rep.errors.append(f"{lang}: {key} still says TODO/TBD")
        if set(LIVE.findall(text)) != set(LIVE.findall(en)):
            rep.errors.append(f"{lang}: {key} links parts {sorted(set(LIVE.findall(text)))}, "
                              f"English links {sorted(set(LIVE.findall(en)))}")
    # A translated list (LIST_UNITS) translates every item: a question's options are stored by
    # position, so a half-translated list would shift the answer.
    lists: dict[str, set[str]] = {}
    item = _list_item()
    for key in tr.units:
        m = item.match(key)
        if m:
            lists.setdefault(m[1], set()).add(m[2])
    for prefix, got in lists.items():
        want = {k.rsplit(".", 1)[1] for k in src if k.startswith(prefix + ".")}
        if got != want:
            name = re.split(r"[.:]", prefix)[-1]  # "options"
            rep.errors.append(f"{lang}: {prefix} translates {name} {sorted(got)} of {sorted(want)}")
    for key in tr.lock:
        if key not in tr.units:
            rep.errors.append(f"{lang}: lock.yaml lists {key}, which is not translated; run sync")
    for key in tr.units:
        if key in src and key not in tr.lock:
            rep.errors.append(f"{lang}: {key} is translated but not in lock.yaml; run sync")
    # Glossary: a part tied to a concept uses that concept's agreed term.
    terms = glossary(lang)
    for eid in content.available_entries():
        for pid, part in content.entry_text(eid).get("parts", {}).items():
            concept = part.get("term")
            if not concept:
                continue
            if concept not in glossary():
                rep.errors.append(f"entry {eid}: part {pid} uses unknown glossary term {concept!r}")
                continue
            key = f"entry/{eid}:parts.{pid}.name"
            name = tr.units.get(key)
            if name is None or concept not in terms:
                continue
            if name.casefold() != terms[concept].casefold():
                msg = f"{lang}: {key} is {name!r}; the glossary says {terms[concept]!r}"
                state = unit_state(lang, key) if key in tr.lock else "draft"
                (rep.errors if state == "reviewed" else rep.warnings).append(msg)
    # The same English part name should read the same everywhere.
    seen: dict[str, dict[str, str]] = {}
    for key, text in tr.units.items():
        if ":parts." in key and key.endswith(".name") and key in src:
            seen.setdefault(src[key], {})[key] = text
    for en, variants in seen.items():
        if len(set(variants.values())) > 1:
            rep.warnings.append(f"{lang}: {en!r} is translated differently: {sorted(set(variants.values()))}")
    return rep


def check_all() -> None:
    errors = []
    for lang in translated_locales():
        errors += check(lang).errors
    if errors:
        raise ContentError("translations:\n  " + "\n  ".join(errors))


def translated_locales() -> list[str]:
    """Every language with translations, compiled or not (the source and pseudo-locale have none)."""
    loc = content.locales()
    return [x["id"] for x in loc["locales"] if x["id"] != loc["source"] and x["visibility"] != "pseudo"]


# --- compiling a language -----------------------------------------------------------------------


def localize(doc: dict, lang: str, doc_kind: str, units) -> dict:
    """The source document with this language's translations, and its i18n block."""
    doc = copy.deepcopy(doc)  # the source document shares cached content objects
    src = source_units()
    tr = translations(lang)
    fallback, draft = [], []
    for path, container, key in units(doc):
        skey = source_key(doc_kind, doc.get("id"), path)
        if skey not in src:
            fallback.append(path)  # text with no source unit (e.g. a scaffolded draft's)
            continue
        state = unit_state(lang, skey)
        if state in ("missing", "stale"):
            fallback.append(path)
            continue
        container[key] = tr.units[skey]
        if state == "draft":
            draft.append(path)
    doc["lang"] = lang
    doc["i18n"] = {
        "status": "partial" if fallback else "draft" if draft else "reviewed",
        "fallback": fallback,
        "draft": draft,
    }
    return doc


# --- the command line -----------------------------------------------------------------------------


def _doc_of(key: str) -> str:
    return key.split(":", 1)[0]


def status_rows(lang: str) -> list[tuple[str, dict[str, int]]]:
    rows: dict[str, dict[str, int]] = {}
    for key in source_units():
        counts = rows.setdefault(_doc_of(key), {"units": 0, "reviewed": 0, "draft": 0, "stale": 0, "missing": 0})
        counts["units"] += 1
        counts[unit_state(lang, key)] += 1
    return sorted(rows.items())


def cmd_status(args) -> None:
    langs = [args.lang] if args.lang else translated_locales()
    vis = {x["id"]: x["visibility"] for x in content.locales()["locales"]}
    lines = []
    for lang in langs:
        rows = status_rows(lang)
        total = {k: sum(r[k] for _, r in rows) for k in ("units", "reviewed", "draft", "stale", "missing")}
        pct = lambda n: f"{100 * n / total['units']:.0f}%"  # noqa: E731
        if args.md:
            lines += [f"### {lang} ({vis[lang]}): {pct(total['reviewed'])} reviewed, "
                      f"{pct(total['reviewed'] + total['draft'])} translated", "",
                      "| document | units | reviewed | draft | stale | missing |", "|---|---:|---:|---:|---:|---:|"]
            lines += [f"| {doc} | {r['units']} | {r['reviewed']} | {r['draft']} | {r['stale']} | {r['missing']} |"
                      for doc, r in rows] + [""]
        else:
            lines.append(f"{lang} ({vis[lang]}): {pct(total['reviewed'])} reviewed, "
                         f"{pct(total['reviewed'] + total['draft'])} translated")
            lines += [f"  {doc:<24} {r['units']:>4} units  {r['reviewed']:>4} reviewed  {r['draft']:>4} draft  "
                      f"{r['stale']:>3} stale  {r['missing']:>4} missing" for doc, r in rows]
        rep = check(lang)
        lines += [f"  ! {e}" for e in rep.errors] + [f"  ~ {w}" for w in rep.warnings]
    print("\n".join(lines))


def _write_lock(lang: str, lock: dict[str, dict]) -> None:
    path = lock_path(lang)
    path.parent.mkdir(parents=True, exist_ok=True)
    header = ("# Written by python -m atlas_pipeline.i18n (sync / review / import); do not edit by hand.\n"
              "# Per translated unit: src = hash of the English it was translated from, tgt = hash of the\n"
              "# translation as reviewed, status draft | reviewed, by = reviewer.\n")
    body = yaml.safe_dump({"units": dict(sorted(lock.items()))}, allow_unicode=True, sort_keys=False, width=10**9)
    path.write_text(header + body)
    translations.cache_clear()


def cmd_sync(args) -> None:
    src = source_units()
    tr = translations(args.lang)
    lock = {k: v for k, v in tr.lock.items() if k in tr.units and k in src}
    added = 0
    for key, text in tr.units.items():
        if key in src and key not in lock:
            lock[key] = {"src": h(src[key]), "tgt": h(text), "status": "draft"}
            added += 1
    removed = len(tr.lock) - (len(lock) - added)
    _write_lock(args.lang, lock)
    print(f"{args.lang}: {added} new draft units, {removed} lock lines dropped")


def cmd_review(args) -> None:
    src = source_units()
    tr = translations(args.lang)
    lock = dict(tr.lock)
    n = 0
    for key, text in tr.units.items():
        if key not in src or (args.doc and _doc_of(key) != args.doc):
            continue
        if args.path and not key.split(":", 1)[1].startswith(args.path):
            continue
        lock[key] = {"src": h(src[key]), "tgt": h(text), "status": "reviewed", "by": args.by}
        n += 1
    _write_lock(args.lang, lock)
    print(f"{args.lang}: {n} units marked reviewed by {args.by}")


def cmd_export(args) -> None:
    src = source_units()
    tr = translations(args.lang)
    items = []
    for key, en in src.items():
        state = unit_state(args.lang, key)
        if args.all or state in ("missing", "stale"):
            item = {"key": key, "en": en}
            if key in tr.units:
                item["current"] = tr.units[key]
            item["tr"] = ""
            items.append(item)
    terms_en, terms = glossary(), glossary(args.lang)
    gloss = {c: {"en": t, args.lang: terms.get(c, "")} for c, t in terms_en.items()}
    yaml.safe_dump({"lang": args.lang, "glossary": gloss, "units": items}, sys.stdout, allow_unicode=True,
                   sort_keys=False, width=100)


def _set(tree: dict, path: str, value: str) -> None:
    parts = path.split(".")
    node = tree
    for i, p in enumerate(parts[:-1]):
        nxt = parts[i + 1]
        if isinstance(node, list):
            node = node[int(p)]
            continue
        node = node.setdefault(p, [] if nxt.isdigit() else {})
    last = parts[-1]
    if isinstance(node, list):
        while len(node) <= int(last):
            node.append("")
        node[int(last)] = value
    else:
        node[last] = value


def cmd_import(args) -> None:
    work = yaml.safe_load(Path(args.file).read_text())
    if work.get("lang") != args.lang:
        raise SystemExit(f"{args.file} is for {work.get('lang')!r}, not {args.lang!r}")
    src = source_units()
    files = _overlay_files(args.lang)
    trees = {doc: (yaml.safe_load(p.read_text()) or {}) if p.exists() else {} for doc, p in files.items()}
    lock = dict(translations(args.lang).lock)
    done, skipped = 0, []
    for item in work.get("units", []):
        key, text = item["key"], (item.get("tr") or "").strip()
        if not text:
            continue
        if key not in src or src[key] != item["en"]:
            skipped.append(key)  # the English changed since export: translate it again
            continue
        doc, path = key.split(":", 1)
        _set(trees[doc], path, unicodedata.normalize("NFC", text))
        lock[key] = {"src": h(src[key]), "tgt": h(text), "status": "draft"}
        done += 1
    for doc, tree in trees.items():
        if tree:
            files[doc].parent.mkdir(parents=True, exist_ok=True)
            files[doc].write_text(yaml.safe_dump(tree, allow_unicode=True, sort_keys=False, width=10**9))
    _write_lock(args.lang, lock)
    print(f"{args.lang}: imported {done} units as drafts" + (f"; skipped {len(skipped)} whose English changed: "
                                                             + ", ".join(skipped) if skipped else ""))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("status")
    p.add_argument("--lang")
    p.add_argument("--md", action="store_true", help="Markdown (for the CI job summary)")
    p = sub.add_parser("sync")
    p.add_argument("--lang", required=True)
    p = sub.add_parser("review")
    p.add_argument("--lang", required=True)
    p.add_argument("--by", required=True)
    p.add_argument("--doc", help="only this document, e.g. entry/ribosome or codex")
    p.add_argument("--path", help="only paths starting with this, e.g. tour.count-the-ring")
    p = sub.add_parser("export")
    p.add_argument("--lang", required=True)
    p.add_argument("--all", action="store_true", help="every unit, not only missing and stale ones")
    p = sub.add_parser("import")
    p.add_argument("--lang", required=True)
    p.add_argument("file")
    args = ap.parse_args()
    {"status": cmd_status, "sync": cmd_sync, "review": cmd_review, "export": cmd_export, "import": cmd_import}[
        args.cmd](args)


if __name__ == "__main__":
    main()
