"""Load and validate the content tree (content/): palette, codex registry, facts,
and per-entry recipe.yaml (pipeline) + entry.yaml (page text).

Everything molecule-specific lives in these files; the pipeline code is generic.
Validation errors name the file and field so authors can fix content without
reading Python.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from functools import cache
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[2]
CONTENT = ROOT / "content"
SOURCES = ROOT / "assets-src"
APP_PUBLIC = ROOT / "app" / "public"


class ContentError(ValueError):
    pass


def _load(path: Path) -> dict:
    try:
        return yaml.safe_load(path.read_text())
    except FileNotFoundError as e:
        raise ContentError(f"missing content file {path.relative_to(ROOT)}") from e


# --- palette ------------------------------------------------------------------


@cache
def palette() -> dict:
    p = _load(CONTENT / "palette.yaml")
    for k in p["keys"]:
        if k["family"] not in p["families"]:
            raise ContentError(f"palette key {k['id']}: unknown family {k['family']}")
    return p


def palette_colors() -> dict[str, str]:
    return {k["id"]: k["color"] for k in palette()["keys"]}


# --- facts ----------------------------------------------------------------------


@cache
def facts() -> dict[str, dict]:
    out: dict[str, dict] = {}
    for path in sorted((CONTENT / "facts").glob("*.yaml")):
        for fid, fact in (_load(path).get("facts") or {}).items():
            if fid in out:
                raise ContentError(f"fact {fid} defined twice ({path.name})")
            _check_sourced(fid, fact, path)
            out[fid] = fact
    return out


def _check_sourced(fid: str, fact: dict, path: Path) -> None:
    sources = [fact.get("source")] if "by_organism" not in fact else [
        v.get("source") for v in fact["by_organism"].values()
    ]
    for src in sources:
        if not src or not src.get("citation") or not (src.get("doi") or src.get("pmid") or src.get("url")):
            raise ContentError(f"{path.name}: fact {fid} needs source.citation and a doi, pmid or url")
        if "TBD" in str(src):
            raise ContentError(f"{path.name}: fact {fid} has an unresolved TBD source")


# --- codex registry ---------------------------------------------------------------


@cache
def codex() -> dict:
    c = _load(CONTENT / "codex.yaml")
    numbers = [e["number"] for e in c["entries"]]
    if len(numbers) != len(set(numbers)):
        raise ContentError("codex.yaml: entry numbers must be unique")
    ids = {e["id"] for e in c["entries"]}
    for ch in c.get("chapters", []):
        for eid in ch["entries"]:
            if eid not in ids:
                raise ContentError(f"codex.yaml: chapter {ch['id']} lists unknown entry {eid}")
    return c


def available_entries() -> list[str]:
    return [e["id"] for e in codex()["entries"] if e["status"] == "available"]


# --- recipes ------------------------------------------------------------------------


@dataclass
class RoleRule:
    role: str
    entity: re.Pattern | None = None
    ligand: frozenset[str] = frozenset()
    when: str | None = None

    def matches(self, *, description: str, comp: str | None, polymer: bool, lineage: str) -> bool:
        if self.when and self.when != lineage:
            return False
        if self.entity is not None:
            return polymer and bool(self.entity.search(description))
        return (not polymer) and comp in self.ligand


@dataclass
class Variant:
    id: str
    pdb: str
    organism: str
    lineage: str


@dataclass
class Recipe:
    entry: str
    variants: list[Variant]
    roles: list[RoleRule]
    parts: list[dict]
    groups: list[dict]
    frame: dict
    measures: dict[str, dict]
    views: list[dict]
    orbit: dict = field(default_factory=lambda: {"steps": 8})

    def variant(self, vid: str) -> Variant:
        for v in self.variants:
            if v.id == vid:
                return v
        raise ContentError(f"{self.entry}: no variant {vid}")

    def part_ids(self) -> list[str]:
        return [p["id"] for p in self.parts]


@cache
def recipe(entry_id: str) -> Recipe:
    path = CONTENT / "entries" / entry_id / "recipe.yaml"
    r = _load(path)
    keys = set(palette_colors())
    rules = []
    for i, rule in enumerate(r["roles"]):
        if rule["role"] not in keys:
            raise ContentError(f"{path.name} roles[{i}]: unknown palette key {rule['role']}")
        if ("entity" in rule) == ("ligand" in rule):
            raise ContentError(f"{path.name} roles[{i}]: give exactly one of entity / ligand")
        rules.append(
            RoleRule(
                role=rule["role"],
                entity=re.compile(rule["entity"]) if "entity" in rule else None,
                ligand=frozenset(rule.get("ligand", [])),
                when=rule.get("when"),
            )
        )
    part_ids = [p["id"] for p in r["parts"]]
    if len(part_ids) != len(set(part_ids)):
        raise ContentError(f"{path.name}: duplicate part ids")
    if len(part_ids) > 255:
        raise ContentError(f"{path.name}: at most 255 leaf parts")
    for g in r.get("groups", []):
        for pid in g["parts"]:
            if pid not in part_ids:
                raise ContentError(f"{path.name}: group {g['id']} lists unknown part {pid}")
    for v in r["views"]:
        if v["kind"] not in ("elevation", "slice"):
            raise ContentError(f"{path.name}: view {v['id']} has unknown kind {v['kind']}")
    return Recipe(
        entry=r["entry"],
        variants=[Variant(**v) for v in r["variants"]],
        roles=rules,
        parts=r["parts"],
        groups=r.get("groups", []),
        frame=r["frame"],
        measures=r.get("measures", {}),
        views=r["views"],
        orbit=r.get("orbit", {"steps": 8}),
    )


@cache
def entry_text(entry_id: str) -> dict:
    """entry.yaml: the page's words. Cross-checked against the recipe."""
    path = CONTENT / "entries" / entry_id / "entry.yaml"
    e = _load(path)
    rec = recipe(entry_id)
    parts = set(rec.part_ids())
    for pid in e.get("parts", {}):
        if pid not in parts:
            raise ContentError(f"{entry_id}/entry.yaml: part {pid} is not in recipe.yaml")
    for vid in e.get("variants", {}):
        rec.variant(vid)
    view_ids = {v["id"] for v in rec.views}
    live = re.compile(r"\{([a-z0-9-]+)(?:\|[^}]*)?\}")
    for stop in e.get("tour", []):
        if stop["view"] not in view_ids:
            raise ContentError(f"{entry_id}/entry.yaml: tour stop {stop['id']} uses unknown view {stop['view']}")
        for pid in live.findall(stop["text"]):
            if pid not in parts:
                raise ContentError(f"{entry_id}/entry.yaml: tour stop {stop['id']} links unknown part {{{pid}}}")
    known_facts = facts()
    refs = [s["fact"] for s in e.get("stats", []) if "fact" in s]
    if e.get("wonder"):
        refs.append(e["wonder"]["fact"])
    for fid in refs:
        if fid not in known_facts:
            raise ContentError(f"{entry_id}/entry.yaml: unknown fact {fid}")
    measures = set(rec.measures) | GENERIC_MEASURES
    for s in e.get("stats", []):
        if "measure" in s and s["measure"] not in measures:
            raise ContentError(f"{entry_id}/entry.yaml: stat {s['label']} uses unknown measure {s['measure']}")
    return e


GENERIC_MEASURES = {"height", "width", "bounding_radius", "y_min", "y_max"}
