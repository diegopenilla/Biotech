"""Compile content/ into the JSON the app reads, building packs as needed.

    python -m atlas_pipeline.compile                 # compile all entries (reuse existing packs)
    python -m atlas_pipeline.compile --build         # rebuild every variant's packs first
    python -m atlas_pipeline.compile --build --entry ribosome [--variant ecoli]
    python -m atlas_pipeline.compile --build --entry hemoglobin --draft   # preview a scaffolded draft

Writes app/public/codex/index.json (registry + palette) and
app/public/codex/<entry>.json (page text, parts, stats with resolved facts, tour).
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from .build_molecule import OUT, build_variant
import yaml

from . import content
from .content import (
    APP_PUBLIC, CONTENT, available_entries, codex, entry_text, facts, palette, palette_colors, recipe,
)

CODEX_OUT = APP_PUBLIC / "codex"


def _registry_ref(eid: str) -> dict:
    for e in codex()["entries"]:
        if e["id"] == eid:
            return {"id": eid, "number": e["number"], "title": e["title"], "status": e["status"]}
    raise ValueError(f"unknown codex entry {eid}")


def compile_entry(entry_id: str, packs_root: Path = OUT) -> dict:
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
            "note": t.get("note"),
            "label": t.get("label", True),
            "color": colors[roles[0]] if roles else None,
        })

    used_facts = {s["fact"] for s in text.get("stats", []) if "fact" in s}
    if text.get("wonder"):
        used_facts.add(text["wonder"]["fact"])
    all_facts = facts()

    return {
        "schema": "atlas.entry/1",
        "id": entry_id,
        "number": reg["number"],
        "title": text["title"],
        "subtitle": text.get("subtitle"),
        "types": text.get("types", []),
        "wonder": text.get("wonder"),
        "habitat": text.get("habitat"),
        "zoom_trail": [_registry_ref(e) for e in text.get("zoom_trail", [])],
        "related": [_registry_ref(e) for e in text.get("related", [])],
        "default_variant": default,
        "variants": [
            {"id": v.id, "label": text["variants"][v.id]["label"], "organism": v.organism, "pdb": v.pdb,
             "pack": f"packs/{entry_id}/{v.id}/"}
            for v in rec.variants
        ],
        "parts": parts,
        "groups": rec.groups,
        "stats": text.get("stats", []),
        "facts": {fid: all_facts[fid] for fid in sorted(used_facts)},
        "default_view": text["default_view"],
        "views": [{"id": v["id"], "label": v["label"]} for v in rec.views],
        "tour": text.get("tour", []),
    }


def compile_index(packs_root: Path = OUT) -> dict:
    p = palette()
    entries = []
    for e in codex()["entries"]:
        item = {"id": e["id"], "number": e["number"], "title": e["title"], "status": e["status"]}
        if e["status"] == "available":
            default = entry_text(e["id"])["default_variant"]
            item["thumbnail"] = f"packs/{e['id']}/{default}/ink/side.svg"
        entries.append(item)
    return {
        "schema": "atlas.codex/1",
        "palette": {
            "background": p["background"],
            "outline": p["outline"],
            "accent": p["accent"],
            "colors": palette_colors(),
            "labels": {k["id"]: k["label"] for k in p["keys"]},
        },
        "entries": entries,
        "chapters": codex().get("chapters", []),
        # Landmarks for the log-scale ruler (molecules are measured from their own models).
        "scale": {fid: facts()[fid] for fid in yaml.safe_load((CONTENT / "facts" / "scale.yaml").read_text())["facts"]},
    }


def expected_outputs() -> tuple[set[str], set[str]]:
    """What app/public must hold: codex JSON file names, and pack dirs as "<entry>/<variant>"."""
    entries = available_entries()
    return ({f"{e}.json" for e in entries} | {"index.json"},
            {f"{e}/{v.id}" for e in entries for v in recipe(e).variants})


def write_all(out: Path = CODEX_OUT, packs_root: Path = OUT, also: list[str] = ()) -> list[Path]:
    out.mkdir(parents=True, exist_ok=True)
    written = []
    for eid in [*available_entries(), *[e for e in also if e not in available_entries()]]:
        path = out / f"{eid}.json"
        path.write_text(json.dumps(compile_entry(eid, packs_root), indent=1, ensure_ascii=False) + "\n")
        written.append(path)
    path = out / "index.json"
    path.write_text(json.dumps(compile_index(packs_root), indent=1, ensure_ascii=False) + "\n")
    written.append(path)
    # An entry taken out of the codex must not linger in what the app serves.
    for stale in out.glob("*.json"):
        if stale not in written:
            stale.unlink()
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
