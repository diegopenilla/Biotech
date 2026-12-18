"""Compile content/ into the JSON the app reads, building packs as needed.

    python -m atlas_pipeline.compile                 # compile all entries (reuse existing packs)
    python -m atlas_pipeline.compile --build         # rebuild every variant's packs first
    python -m atlas_pipeline.compile --build --entry ribosome [--variant ecoli]
    python -m atlas_pipeline.compile --build --entry hemoglobin --draft   # preview a scaffolded draft

Writes, for every language that is not hidden (content/i18n/locales.yaml):
    app/public/codex/<lang>/index.json    registry, palette, scale landmarks, languages
    app/public/codex/<lang>/<entry>.json  page text, parts, stats with resolved facts, tour

Each document is complete, so the app loads one file per page. Its `i18n` block says
whether the text is the source, reviewed or a draft translation, and which fields
fell back to English. Packs (app/public/packs/) hold no text and serve every language.
"""

from __future__ import annotations

import argparse
import copy
import json
from collections.abc import Sequence
from pathlib import Path

import yaml

from . import content
from .build_molecule import OUT, build_variant
from . import i18n
from . import predicted
from .gene import gene as gene_of
from .i18n import PSEUDO, entry_units, index_units, pseudo_document
from .content import (
    APP_PUBLIC, CONTENT, available_entries, codex, compiled_locales, entry_text, facts, locales, palette,
    palette_colors, recipe, stat_id, types_vocab, why_lines,
)

CODEX_OUT = APP_PUBLIC / "codex"
SOURCE_I18N = {"status": "source", "fallback": [], "draft": []}


def _registry_ref(eid: str) -> dict:
    for e in codex()["entries"]:
        if e["id"] == eid:
            return {"id": eid, "number": e["number"], "title": e["title"], "status": e["status"]}
    raise ValueError(f"unknown codex entry {eid}")


def _gene(entry_id: str, rec) -> dict | None:
    """The gene an entry's variants are bound to, and the pages on the other side of it: on the
    gene's own page (it opens on the reader), the entries it builds; on those, the gene's page."""
    bound = list(dict.fromkeys(v.gene["id"] for v in rec.variants if v.gene))
    if not bound:
        return None
    if len(bound) > 1:
        raise content.ContentError(f"{entry_id}/recipe.yaml: its variants are bound to several genes {bound}; one per entry")
    g = gene_of(bound[0])
    out = {"id": g.id, "symbol": g.symbol, "reader": g.page == entry_id}
    if g.page is None:
        return out
    if g.page not in {e["id"] for e in codex()["entries"]}:
        raise content.ContentError(f"genes/{g.id}.yaml: page {g.page!r} is not a codex entry")
    if g.page != entry_id:
        return out | {"page": _registry_ref(g.page)}
    others = [e for e in available_entries() if e != entry_id
              and any(v.gene and v.gene["id"] == g.id for v in recipe(e).variants)]
    return out | {"products": [_registry_ref(e) for e in others]}


def _stat(s: dict) -> dict:
    out = {"id": stat_id(s), "label": s["label"]}
    for k in ("measure", "unit", "unit_label", "fact"):
        if k in s:
            out[k] = s[k]
    return out


def _localize(doc: dict, lang: str, kind: str, units) -> dict:
    if lang == locales()["source"]:
        return doc
    if lang == PSEUDO:
        doc = copy.deepcopy(doc)  # the source document shares cached content objects
        return pseudo_document(doc, units(doc))
    return i18n.localize(doc, lang, kind, units)


def predict_key(pr: dict) -> str:
    """The key of a check, per kind. One choice hashes question + options + answer and nothing else
    (pinned in tests/test_content.py): feedback, reveal and observe can change without orphaning
    the answers saved under it. A future kind hashes its own fields, starting with its kind."""
    kind = pr.get("kind", "choice")
    if kind == "choice":
        return i18n.h("\x1f".join([pr["question"], *pr["options"], str(pr["answer"])]))
    raise ValueError(f"no key formula for predict kind {kind!r}")


def explain_key(ex: dict) -> str:
    """The key a self-grade is stored under: the English prompt (the model answer may be improved)."""
    return i18n.h("\x1f".join(["explain", ex["prompt"]]))


def _stop(stop: dict) -> dict:
    """A tour stop; a question gets a key that identifies it in every language (the hash of its
    English), so a learner's answer stays attached to the same question across languages."""
    stop = dict(stop)
    if stop.get("predict"):
        pr = stop["predict"]
        stop["predict"] = {**pr, "key": predict_key(pr)}
    if stop.get("explain"):
        ex = stop["explain"]
        stop["explain"] = {"key": explain_key(ex), **ex}
    return stop


def _why(why: dict | None) -> dict | None:
    if not why:
        return None
    return {"lead": {"text": why["lead"]["text"], "facts": list(why["lead"]["facts"])},
            "points": [{"id": p["id"], "text": p["text"], "facts": list(p["facts"])} for p in why.get("points", [])]}


def compile_entry(entry_id: str, packs_root: Path = OUT, lang: str | None = None) -> dict:
    return _localize(_source_entry(entry_id, packs_root), lang or locales()["source"], "entry", entry_units)


def compile_index(packs_root: Path = OUT, lang: str | None = None) -> dict:
    return _localize(_source_index(packs_root), lang or locales()["source"], "index", index_units)


def _source_entry(entry_id: str, packs_root: Path) -> dict:
    lang = locales()["source"]
    rec = recipe(entry_id)
    text = entry_text(entry_id)
    colors = palette_colors()
    reg = _registry_ref(entry_id)

    # Part colours and presence come from the default variant's built meta.
    default = text["default_variant"]
    meta = json.loads((packs_root / entry_id / default / "meta.json").read_text())
    by_id = {p["id"]: p for p in meta["parts"]}
    parts = []
    for p in rec.parts:
        t = text.get("parts", {}).get(p["id"], {})
        roles = by_id.get(p["id"], {}).get("roles") or p.get("roles", [])
        parts.append({
            "id": p["id"],
            "name": t.get("name", p["id"]),
            "short": t.get("short"),
            "note": t.get("note"),
            "label": t.get("label", True),
            "color": colors[roles[0]] if roles else None,
            **({"review": False} if t.get("review") is False else {}),
        })

    used_facts = {s["fact"] for s in text.get("stats", []) if "fact" in s}
    if text.get("wonder"):
        used_facts.add(text["wonder"]["fact"])
    for line in why_lines(entry_id, text.get("why")):
        used_facts.update(line["facts"])
    all_facts = facts()
    vocab = types_vocab()

    return {
        "schema": "atlas.entry/2",
        "lang": lang,
        "i18n": SOURCE_I18N,
        "id": entry_id,
        "number": reg["number"],
        "title": text["title"],
        "subtitle": text.get("subtitle"),
        "types": [{"id": t, "label": vocab[t]} for t in text.get("types", [])],
        "why": _why(text.get("why")),
        "wonder": text.get("wonder"),
        "habitat": text.get("habitat"),
        # The page's hook is its question and line; the invite is for the home page (the index).
        **({"hook": {k: text["hook"][k] for k in ("question", "text") if k in text["hook"]}} if text.get("hook") else {}),
        **{k: text[k] for k in ("minutes", "recap") if text.get(k) is not None},
        "zoom_trail": [_registry_ref(e) for e in text.get("zoom_trail", [])],
        "related": [_registry_ref(e) for e in text.get("related", [])],
        "default_variant": default,
        "variants": [
            {"id": v.id, "label": text["variants"][v.id]["label"], "organism": v.organism, "pdb": v.pdb,
             **({"predicted": p} if (p := predicted.summary(entry_id, v.id)) else {}),
             "pack": f"packs/{entry_id}/{v.id}/"}
            for v in rec.variants
        ],
        "parts": parts,
        "groups": rec.groups,
        "stats": [_stat(s) for s in text.get("stats", [])],
        "facts": {fid: all_facts[fid] for fid in sorted(used_facts)},
        "default_view": text["default_view"],
        "views": [{"id": v["id"], "label": v["label"]} for v in rec.views],
        "tour": [_stop(t) for t in text.get("tour", [])],
        **({"gene": g} if (g := _gene(entry_id, rec)) else {}),
    }


def _counts(entry_id: str) -> dict:
    """What a ready entry holds, for the contents ("3 of 9 parts found"): its labelled parts
    (as the page marks them), tour stops and checks (predict questions and explain prompts)."""
    text = entry_text(entry_id)
    labels = text.get("parts", {})
    tour = text.get("tour", [])
    return {
        "parts": sum(1 for pid in recipe(entry_id).part_ids() if labels.get(pid, {}).get("label", True)),
        "stops": len(tour),
        "checks": sum(bool(stop.get("predict")) + bool(stop.get("explain")) for stop in tour),
    }


def _source_index(packs_root: Path = OUT) -> dict:
    lang = locales()["source"]
    p = palette()
    entries = []
    for e in codex()["entries"]:
        item = {"id": e["id"], "number": e["number"], "title": e["title"], "status": e["status"]}
        if e.get("curriculum"):
            item["curriculum"] = {fw: [str(g) for g in groups] for fw, groups in e["curriculum"].items()}
        if e["status"] == "available":
            text = entry_text(e["id"])
            # The ink study of the view the page opens on (every recipe view is drawn as ink/<view>.svg).
            item["thumbnail"] = f"packs/{e['id']}/{text['default_variant']}/ink/{text['default_view']}.svg"
            item["counts"] = _counts(e["id"])
            # For a line-up at true scale: the default variant's pack, its bounding radius (Å, from
            # the canonical origin) and how many parts its pack colours.
            default = text["default_variant"]
            meta = json.loads((packs_root / e["id"] / default / "meta.json").read_text())
            item["pack"] = f"packs/{e['id']}/{default}/"
            item["radius"] = meta["measures"]["bounding_radius"]["value"]
            item["parts"] = len(meta["parts"])
            if text.get("hook"):
                item["hook"] = text["hook"]["question"]
                if text["hook"].get("invite"):
                    item["invite"] = text["hook"]["invite"]
            if text.get("minutes") is not None:
                item["minutes"] = text["minutes"]
        entries.append(item)
    reg = codex()
    chapters = {c["id"]: c for c in reg["chapters"]}
    return {
        "schema": "atlas.codex/3",
        "lang": lang,
        "i18n": SOURCE_I18N,
        # The language picker's choices.
        "locales": [{k: x[k] for k in ("id", "name", "dir", "visibility")}
                    for x in locales()["locales"] if x["visibility"] in ("live", "beta")],
        "palette": {
            "background": p["background"],
            "outline": p["outline"],
            "accent": p["accent"],
            "colors": palette_colors(),
            "labels": {k["id"]: k["label"] for k in p["keys"]},
        },
        "entries": entries,
        # Units in course order, each listing its chapters; chapters in that same reading order.
        "units": [{"id": u["id"], "title": u["title"], "chapters": list(u["chapters"])} for u in reg["units"]],
        "chapters": [{"id": c["id"], "title": c["title"], **({"summary": c["summary"]} if c.get("summary") else {}),
                      "entries": list(c["entries"])}
                     for u in reg["units"] for c in (chapters[cid] for cid in u["chapters"])],
        # Course frameworks to browse the codex by (AP Biology units, NGSS, textbook chapters).
        "curricula": [{"id": fw, "name": c["name"], "groups": [{"id": str(g), "title": t} for g, t in c["groups"].items()]}
                      for fw, c in content.curricula().items()],
        # Landmarks for the log-scale ruler (molecules are measured from their own models).
        "scale": {fid: facts()[fid] for fid in yaml.safe_load((CONTENT / "facts" / "scale.yaml").read_text())["facts"]},
    }


def expected_outputs() -> tuple[set[str], set[str]]:
    """What app/public must hold: codex JSON paths under codex/, and pack dirs as "<entry>/<variant>"."""
    entries = available_entries()
    docs = {f"{lang}/{name}" for lang in compiled_locales() for name in [*(f"{e}.json" for e in entries), "index.json"]}
    return docs, {f"{e}/{v.id}" for e in entries for v in recipe(e).variants}


def _write(path: Path, doc: dict) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n")
    return path


def write_all(out: Path = CODEX_OUT, packs_root: Path = OUT, also: Sequence[str] = ()) -> list[Path]:
    i18n.check_all()  # no broken or unaccounted-for translation reaches the app
    written = []
    ids = [*available_entries(), *[e for e in also if e not in available_entries()]]
    for lang in compiled_locales():
        for eid in ids:
            written.append(_write(out / lang / f"{eid}.json", compile_entry(eid, packs_root, lang)))
        written.append(_write(out / lang / "index.json", compile_index(packs_root, lang)))
    # An entry or language taken out must not linger in what the app serves.
    for stale in out.rglob("*.json"):
        if stale not in written:
            stale.unlink()
    for d in sorted((p for p in out.rglob("*") if p.is_dir()), reverse=True):
        if not any(d.iterdir()):
            d.rmdir()
    return written


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--build", action="store_true", help="rebuild packs before compiling")
    ap.add_argument("--entry")
    ap.add_argument("--variant")
    ap.add_argument("--draft", action="store_true",
                    help="also compile --entry while it is locked and its text has TODOs, to preview it "
                         "with ?entry=<id>&draft=1 (local only: tests fail while draft output is present)")
    args = ap.parse_args()
    if args.draft:
        if not args.entry:
            ap.error("--draft needs --entry")
        content.ALLOW_TODO = True
    if args.build:
        for eid in [args.entry] if args.entry else available_entries():
            for v in recipe(eid).variants:
                if args.variant and v.id != args.variant:
                    continue
                meta = build_variant(eid, v.id)
                print(f"built {meta['id']}: {meta['counts']['heavy_atoms']} atoms, "
                      f"{len(meta['views']) + len(meta['orbit'])} ink studies")
    for path in write_all(also=[args.entry] if args.draft else []):
        print(f"wrote {path.relative_to(APP_PUBLIC.parent.parent)}")


if __name__ == "__main__":
    main()
