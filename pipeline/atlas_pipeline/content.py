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


# `compile --draft` sets this to preview an entry whose text still has TODOs (never in CI).
ALLOW_TODO = False


def _check_no_todo(where: str, value, path: str = "") -> None:
    """Scaffolded drafts mark unwritten text TODO; none may reach a compiled entry."""
    if isinstance(value, dict):
        for k, v in value.items():
            _check_no_todo(where, v, f"{path}.{k}" if path else str(k))
    elif isinstance(value, list):
        for i, v in enumerate(value):
            _check_no_todo(where, v, f"{path}[{i}]")
    elif isinstance(value, str) and "TODO" in value:
        raise ContentError(f"{where}: {path} still says TODO: {value[:60]!r}")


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
        if "TBD" in str(src) or "TODO" in str(src):
            raise ContentError(f"{path.name}: fact {fid} has an unresolved TBD/TODO source")


# --- vocabularies and languages ---------------------------------------------------


@cache
def types_vocab() -> dict[str, str]:
    """Type-pill ids -> English names (content/types.yaml)."""
    return _load(CONTENT / "types.yaml")["types"]


VISIBILITY = ("live", "beta", "hidden", "pseudo")


@cache
def locales() -> dict:
    """content/i18n/locales.yaml: the source language and every locale's id, name, dir, visibility."""
    loc = _load(CONTENT / "i18n" / "locales.yaml")
    ids = [x["id"] for x in loc["locales"]]
    if len(ids) != len(set(ids)):
        raise ContentError("i18n/locales.yaml: duplicate locale ids")
    if loc["source"] not in ids:
        raise ContentError(f"i18n/locales.yaml: source {loc['source']} is not a listed locale")
    for x in loc["locales"]:
        if x.get("visibility") not in VISIBILITY or x.get("dir") not in ("ltr", "rtl"):
            raise ContentError(f"i18n/locales.yaml: {x['id']} needs dir ltr|rtl and visibility {'|'.join(VISIBILITY)}")
    return loc


def compiled_locales() -> list[str]:
    """Languages the pipeline writes (source first): every one not hidden."""
    loc = locales()
    return [x["id"] for x in loc["locales"] if x["visibility"] != "hidden"]


# --- codex registry ---------------------------------------------------------------


@cache
def curricula() -> dict[str, dict]:
    """Course frameworks an entry can be tagged with (content/curricula/<id>.yaml): name and groups."""
    return {p.stem: _load(p) for p in sorted((CONTENT / "curricula").glob("*.yaml"))}


PDB_ID = re.compile(r"[1-9][a-z0-9]{3}", re.I)
SLUG = re.compile(r"[a-z0-9]+(-[a-z0-9]+)*")
# Ids the app uses for its own groups, and words YAML reads as booleans.
RESERVED_IDS = {"more", "untagged", "y", "yes", "n", "no", "on", "off", "true", "false"}
REGISTRY_KEYS = {
    "entries": ({"id", "number", "title", "status"}, {"curriculum", "pdb"}),
    "chapters": ({"id", "title", "entries"}, {"summary"}),
    "units": ({"id", "title", "chapters"}, set()),
}


@cache
def codex() -> dict:
    """codex.yaml: every entry (available or planned), the story chapters that order them, and
    the units (shaped like a biology course) that order the chapters. Every entry sits in exactly
    one chapter and every chapter in exactly one unit, so the reading order is total."""
    c = _load(CONTENT / "codex.yaml")
    seen: dict[str, str] = {}
    for kind, (required, optional) in REGISTRY_KEYS.items():
        for item in c.get(kind) or []:
            where = f"codex.yaml: {kind} {item.get('id')!r}"
            if not required <= set(item) or set(item) - required - optional:
                raise ContentError(f"{where}: needs {sorted(required)}, may have {sorted(optional)}; has {sorted(item)}")
            if not isinstance(item["id"], str) or not SLUG.fullmatch(item["id"]) or item["id"].isdigit() \
                    or item["id"] in RESERVED_IDS:
                raise ContentError(f"{where}: ids are lower-case words joined by hyphens (not {sorted(RESERVED_IDS)})")
            if item["id"] in seen:
                raise ContentError(f"{where}: the id is already used by {seen[item['id']]}")
            seen[item["id"]] = kind
    numbers = [e["number"] for e in c["entries"]]
    if len(numbers) != len(set(numbers)):
        raise ContentError("codex.yaml: entry numbers must be unique")
    for e in c["entries"]:
        # The structure a planned entry will be built from (an all-digit ID must be quoted).
        if "pdb" in e and not (isinstance(e["pdb"], str) and PDB_ID.fullmatch(e["pdb"])):
            raise ContentError(f"codex.yaml: {e['id']}: pdb {e['pdb']!r} is not a PDB ID")
    frameworks = curricula()
    for e in c["entries"]:
        for fw, groups in (e.get("curriculum") or {}).items():
            if fw not in frameworks:
                raise ContentError(f"codex.yaml: {e['id']} uses unknown curriculum {fw!r}")
            for g in groups:
                if str(g) not in frameworks[fw]["groups"]:
                    raise ContentError(f"codex.yaml: {e['id']}: {fw} has no group {g!r}")
    _check_placed(c, "chapters", "entries", [e["id"] for e in c["entries"]])
    _check_placed(c, "units", "chapters", [ch["id"] for ch in c.get("chapters") or []])
    for ch in c.get("chapters") or []:
        summary = ch.get("summary")
        if summary is not None and (not isinstance(summary, str) or "\n" in summary.strip() or "{" in summary
                                    or (not ALLOW_TODO and "TODO" in summary)):
            raise ContentError(f"codex.yaml: chapter {ch['id']}: a summary is one plain line of text")
    return c


def _check_placed(c: dict, kind: str, field: str, members: list[str]) -> None:
    """Every member (entry or chapter) is listed by exactly one of the `kind` groups, once."""
    home: dict[str, str] = {}
    for group in c.get(kind) or []:
        if not group[field]:
            raise ContentError(f"codex.yaml: {kind} {group['id']} lists no {field}")
        for m in group[field]:
            if m not in members:
                raise ContentError(f"codex.yaml: {kind} {group['id']} lists unknown {field} {m!r}")
            if m in home:
                raise ContentError(f"codex.yaml: {m} is listed by {home[m]} and {group['id']}; keep it in one")
            home[m] = group["id"]
    loose = [m for m in members if m not in home]
    if loose:
        raise ContentError(f"codex.yaml: {', '.join(loose)} must be listed in one of the {kind}")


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
    # Author chain ids to keep (e.g. one copy of a multi-copy deposition); None keeps all.
    chains: list[str] | None = None
    # Biological assembly to build (pdbx_struct_assembly id). Crystal structures often
    # deposit a fragment (1HHO: half a haemoglobin); None uses the deposited coordinates.
    assembly: str | None = None
    # Allow chains deposited as one atom per residue (Cα-only); they are drawn as residue beads.
    coarse: bool = False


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


SELECTOR_KEYS = {"roles", "chains", "entity", "ligand", "residues"}


def _check_selector(where: str, sel: dict, palette_keys: set[str]) -> None:
    unknown = set(sel) - SELECTOR_KEYS
    if unknown or not sel:
        raise ContentError(f"{where}: selector needs some of {sorted(SELECTOR_KEYS)} (got {sorted(sel) or 'nothing'})")
    for role in sel.get("roles", []):
        if role not in palette_keys:
            raise ContentError(f"{where}: unknown role {role}")
    if "entity" in sel:
        try:
            re.compile(sel["entity"])
        except re.error as e:
            raise ContentError(f"{where}: bad entity regex: {e}") from e
    if "residues" in sel:
        r = sel["residues"]
        if not (isinstance(r, list) and len(r) == 2 and all(isinstance(x, int) for x in r) and r[0] <= r[1]):
            raise ContentError(f"{where}: residues must be [first, last] author numbers")


# Keys of a part that are not selectors: its id, and `role`, a palette key that recolours
# the part's atoms (e.g. one strand of a self-complementary duplex, whose two strands are
# one entity and so share the entity's role).
PART_OWN_KEYS = {"id", "role"}


def _check_part(file: str, part: dict, palette_keys: set[str]) -> None:
    where = f"{file} part {part.get('id', '?')}"
    if "id" not in part:
        raise ContentError(f"{file}: every part needs an id")
    if "role" in part and part["role"] not in palette_keys:
        raise ContentError(f"{where}: unknown palette role {part['role']}")
    if "any" in part:
        if set(part) - PART_OWN_KEYS - {"any"} or not part["any"]:
            raise ContentError(f"{where}: use either `any:` or selector keys, not both")
        for sel in part["any"]:
            _check_selector(where, sel, palette_keys)
    else:
        _check_selector(where, {k: v for k, v in part.items() if k not in PART_OWN_KEYS}, palette_keys)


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
    for p in r["parts"]:
        _check_part(path.name, p, keys)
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
    for v in r["variants"]:
        sel = v.get("chains")
        if sel is not None and not (isinstance(sel, list) and sel and all(isinstance(c, str) for c in sel)):
            raise ContentError(f"{path.name} variant {v.get('id')}: chains must be a list of author chain ids")
        if "assembly" in v and not isinstance(v["assembly"], str):
            raise ContentError(f"{path.name} variant {v.get('id')}: assembly must be a quoted id, e.g. \"1\"")
        if "coarse" in v and not isinstance(v["coarse"], bool):
            raise ContentError(f"{path.name} variant {v.get('id')}: coarse must be true or false")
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
    if not ALLOW_TODO:
        _check_no_todo(f"{entry_id}/entry.yaml", e)
    rec = recipe(entry_id)
    parts = set(rec.part_ids())
    for pid in e.get("parts", {}):
        if pid not in parts:
            raise ContentError(f"{entry_id}/entry.yaml: part {pid} is not in recipe.yaml")
    for vid in e.get("variants", {}):
        rec.variant(vid)
    view_ids = {v["id"] for v in rec.views}
    if e.get("default_view") not in view_ids:
        raise ContentError(f"{entry_id}/entry.yaml: default_view {e.get('default_view')!r} is not a view in recipe.yaml")
    live = re.compile(r"\{([a-z0-9-]+)(?:\|[^}]*)?\}")
    for stop in e.get("tour", []):
        _check_stop(entry_id, stop)
        if stop["view"] not in view_ids:
            raise ContentError(f"{entry_id}/entry.yaml: tour stop {stop['id']} uses unknown view {stop['view']}")
        for pid in live.findall(stop["text"]):
            if pid not in parts:
                raise ContentError(f"{entry_id}/entry.yaml: tour stop {stop['id']} links unknown part {{{pid}}}")
    vocab = types_vocab()
    for t in e.get("types", []):
        if t not in vocab:
            raise ContentError(f"{entry_id}/entry.yaml: type {t!r} is not in types.yaml")
    for pid, part in e.get("parts", {}).items():
        extra = set(part) - PART_KEYS
        if extra:
            raise ContentError(f"{entry_id}/entry.yaml: part {pid} has unknown keys {sorted(extra)}")
    seen = set()
    for st in e.get("stats", []):
        sid = stat_id(st)
        if sid is None:
            raise ContentError(f"{entry_id}/entry.yaml: stat {st.get('label')!r} needs a measure or a fact")
        if sid in seen:
            raise ContentError(f"{entry_id}/entry.yaml: two stats share the id {sid!r}; give one an `id:`")
        seen.add(sid)
        if "unit" in st and st["unit"] not in UNIT_CODES:
            raise ContentError(f"{entry_id}/entry.yaml: stat {sid}: unit is a format code ({sorted(UNIT_CODES)}); "
                               "put display text such as 'turns/s' in unit_label")
    known_facts = facts()
    refs = [s["fact"] for s in e.get("stats", []) if "fact" in s]
    if e.get("wonder"):
        refs.append(e["wonder"]["fact"])
    if not ALLOW_TODO and not e.get("why"):
        raise ContentError(f"{entry_id}/entry.yaml: needs a why block (what the molecule is for, cited); "
                           "see .claude/skills/zoom-atlas/reference/writing-why.md")
    for line in why_lines(entry_id, e.get("why")):
        refs.extend(line["facts"])
        for pid in live.findall(line["text"]):
            if pid not in parts:
                raise ContentError(f"{entry_id}/entry.yaml: why line {line.get('id', 'lead')} links unknown part {{{pid}}}")
    for fid in refs:
        if fid not in known_facts:
            raise ContentError(f"{entry_id}/entry.yaml: unknown fact {fid}")
    measures = set(rec.measures) | GENERIC_MEASURES
    for s in e.get("stats", []):
        if "measure" in s and s["measure"] not in measures:
            raise ContentError(f"{entry_id}/entry.yaml: stat {s['label']} uses unknown measure {s['measure']}")
    return e


WHY_KEYS = {"lead", "points"}
WHY_LINE_KEYS = {"text", "facts"}


def why_lines(entry_id: str, why: dict | None) -> list[dict]:
    """The `why` block's lines (lead first, then the points), each checked for shape: every
    line says something a reader may repeat, so every line cites at least one fact."""
    if why is None:
        return []
    where = f"{entry_id}/entry.yaml: why"
    if not isinstance(why, dict) or set(why) - WHY_KEYS or "lead" not in why:
        raise ContentError(f"{where} needs a lead and may have points (keys: {sorted(WHY_KEYS)})")
    lines = [why["lead"]]
    ids = set()
    for pt in why.get("points", []):
        if not isinstance(pt, dict) or not isinstance(pt.get("id"), str):
            raise ContentError(f"{where}: every point needs an id")
        if pt["id"] in ids:
            raise ContentError(f"{where}: two points share the id {pt['id']!r}")
        ids.add(pt["id"])
        lines.append(pt)
    for i, line in enumerate(lines):
        allowed = WHY_LINE_KEYS | ({"id"} if i else set())
        name = "lead" if i == 0 else f"point {line['id']}"
        if not isinstance(line, dict) or set(line) - allowed:
            raise ContentError(f"{where} {name}: allowed keys are {sorted(allowed)}")
        if not isinstance(line.get("text"), str) or not line["text"].strip():
            raise ContentError(f"{where} {name} needs text")
        f = line.get("facts")
        if not isinstance(f, list) or not f or not all(isinstance(x, str) for x in f):
            raise ContentError(f"{where} {name} must cite at least one fact (facts: [fact_id, ...])")
    return lines


GENERIC_MEASURES = {"height", "width", "bounding_radius", "y_min", "y_max"}
PART_KEYS = {"name", "note", "label", "short", "term"}
# What a tour stop and its question may hold. A key outside these (a typo, or a field the app
# doesn't know yet) stops the build instead of reaching the app's strict schema.
STOP_KEYS = {"id", "view", "lod", "title", "text", "predict"}
PREDICT_KEYS = {"question", "options", "answer", "reveal"}


def _check_stop(entry_id: str, stop: dict) -> None:
    where = f"{entry_id}/entry.yaml: tour stop {stop.get('id', '?')}"
    extra = set(stop) - STOP_KEYS
    if extra:
        raise ContentError(f"{where} has unknown keys {sorted(extra)} (a stop may have {sorted(STOP_KEYS)})")
    pr = stop.get("predict")
    if pr is None:
        return
    extra = set(pr) - PREDICT_KEYS
    if extra:
        raise ContentError(f"{where}: predict has unknown keys {sorted(extra)} (it may have {sorted(PREDICT_KEYS)})")
    options = pr.get("options")
    if not isinstance(options, list) or len(options) < 2:
        raise ContentError(f"{where}: predict needs a list of at least two options")
    answer = pr.get("answer")
    # bool is an int in Python; `answer: true` is a mistake, not option 1.
    if not isinstance(answer, int) or isinstance(answer, bool) or not 0 <= answer < len(options):
        raise ContentError(f"{where}: predict answer must be the index of an option, 0 to {len(options) - 1} "
                           f"(got {answer!r})")
# Formatting codes the app understands for a stat's value (measures are in Å; "nm" divides by 10).
UNIT_CODES = {"nm"}


def stat_id(stat: dict) -> str | None:
    """A stat's stable id (it keys translations): explicit, else its measure, else its fact."""
    return stat.get("id") or stat.get("measure") or stat.get("fact")
