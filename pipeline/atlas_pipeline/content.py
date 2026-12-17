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
    ids = [k["id"] for k in p["keys"]]
    if len(ids) != len(set(ids)):
        raise ContentError(f"palette.yaml: duplicate key ids {sorted({i for i in ids if ids.count(i) > 1})}")
    for k in p["keys"]:
        if k["family"] not in p["families"]:
            raise ContentError(f"palette key {k['id']}: unknown family {k['family']}")
        if "source" in k:  # a key whose grouping comes from the literature cites it
            _check_sourced(f"palette key {k['id']}", k, CONTENT / "palette.yaml")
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
    # The gene that codes for some of its chains (gene.py): {id, chains, allele?, differences?,
    # construct?, tags?}. The build then writes seq.json, tying each codon to its residue.
    gene: dict | None = None
    # The two strands of a duplex whose base pairs the page reads (bases.py): {strands: [A, B]}.
    bases: dict | None = None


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
        if "bases" in v:
            from .bases import check_binding as check_bases
            check_bases(f"{r['entry']}/recipe.yaml variant {v.get('id')}", v["bases"])
        if "gene" in v:
            from .gene import check_binding  # gene.py reads facts from this module
            check_binding(f"{r['entry']}/recipe.yaml variant {v.get('id')}", v["gene"])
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
        _check_stop(entry_id, stop, rec)
        if stop["view"] not in view_ids:
            raise ContentError(f"{entry_id}/entry.yaml: tour stop {stop['id']} uses unknown view {stop['view']}")
        for where, text in _stop_texts(stop):
            for pid in live.findall(text):
                if pid not in parts:
                    raise ContentError(f"{entry_id}/entry.yaml: tour stop {stop['id']} {where} links unknown part {{{pid}}}")
    _check_lesson(entry_id, e, parts, live)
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
    for s in e.get("stats", []):
        # Without a measure, the stat shows its fact: that needs a number to show.
        f = known_facts[s["fact"]] if "fact" in s else {}
        if "measure" not in s and not ("value" in f or "range" in f or "by_organism" in f):
            raise ContentError(f"{entry_id}/entry.yaml: stat {stat_id(s)} has no measure, and its fact "
                               f"{s['fact']} has no value or range to show")
    measures = set(rec.measures) | GENERIC_MEASURES
    for v in rec.variants:
        if v.gene:
            from .gene import measure_names  # gene.py reads facts from this module
            measures |= measure_names(v.gene["id"])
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
# `review: false`: no "which part is lit up?" card for it (two parts that only differ by an
# arbitrary number, such as the strands of a palindromic duplex, make a pointless question).
PART_KEYS = {"name", "note", "label", "short", "term", "review"}
# What a tour stop and its question may hold. A key outside these (a typo, or a field the app
# doesn't know yet) stops the build instead of reaching the app's strict schema.
STOP_KEYS = {"id", "view", "lod", "title", "text", "predict", "explain", "codon"}
PREDICT_KEYS = {"kind", "question", "options", "answer", "reveal", "feedback", "observe"}
# The kinds of check a predict may be (only one choice so far; compile.py hashes each kind's key).
PREDICT_KINDS = {"choice"}
OBSERVE_KEYS = {"view", "lod", "variant", "part", "codon"}
EXPLAIN_KEYS = {"prompt", "model", "points"}
HOOK_KEYS = {"question", "text", "invite"}
EXPLAIN_POINTS = (2, 3)
RECAP_LINES = (2, 4)


def _stop_texts(stop: dict):
    """(where, text) for every piece of a stop's text that may hold live words."""
    yield "text", stop["text"]
    pr = stop.get("predict") or {}
    if isinstance(pr.get("reveal"), str):
        yield "predict reveal", pr["reveal"]
    for i, f in enumerate(pr.get("feedback") or []):
        if isinstance(f, str):
            yield f"predict feedback {i}", f
    ex = stop.get("explain") or {}
    if isinstance(ex.get("model"), str):
        yield "explain model", ex["model"]
    for i, p in enumerate(ex.get("points") or []):
        if isinstance(p, str):
            yield f"explain point {i}", p


def _is_text(x) -> bool:
    return isinstance(x, str) and x.strip() != ""


def _check_lesson(entry_id: str, e: dict, parts: set[str], live: re.Pattern) -> None:
    """The lesson around the tour: a hook to open it, its minutes, and recap lines to close it."""
    where = f"{entry_id}/entry.yaml"
    hook = e.get("hook")
    if hook is not None:
        if not isinstance(hook, dict) or set(hook) - HOOK_KEYS or not _is_text(hook.get("question")):
            raise ContentError(f"{where}: hook needs a question (and may have a text line and an invite)")
        if "text" in hook and not _is_text(hook["text"]):
            raise ContentError(f"{where}: hook text must be a line of text")
        if "invite" in hook and (not _is_text(hook["invite"]) or "\n" in hook["invite"].strip()):
            raise ContentError(f"{where}: hook invite must be a line of text")
        if live.search(hook["question"]):
            raise ContentError(f"{where}: the hook question is also shown on other pages, so it may not link parts")
        if live.search(hook.get("invite", "")):
            raise ContentError(f"{where}: the hook invite is shown on the home page, so it may not link parts")
        for pid in live.findall(hook.get("text", "")):
            if pid not in parts:
                raise ContentError(f"{where}: hook text links unknown part {{{pid}}}")
    minutes = e.get("minutes")
    if minutes is not None and (not isinstance(minutes, int) or isinstance(minutes, bool) or not 1 <= minutes <= 30):
        raise ContentError(f"{where}: minutes is a whole number of minutes, 1 to 30 (got {minutes!r})")
    recap = e.get("recap")
    if recap is not None:
        lo, hi = RECAP_LINES
        if not isinstance(recap, list) or not lo <= len(recap) <= hi or not all(_is_text(x) for x in recap):
            n = len(recap) if isinstance(recap, list) else recap
            raise ContentError(f"{where}: recap is a list of {lo} to {hi} lines of text (got {n!r})")
        for line in recap:
            for pid in live.findall(line):
                if pid not in parts:
                    raise ContentError(f"{where}: recap links unknown part {{{pid}}}")


def _check_observe(where: str, observe, rec: Recipe) -> None:
    """Where the model goes after the answer: a real view, and a real variant and part if named."""
    if not isinstance(observe, dict) or "view" not in observe or set(observe) - OBSERVE_KEYS:
        raise ContentError(f"{where}: predict observe needs a view, and may have {sorted(OBSERVE_KEYS - {'view'})}")
    if observe["view"] not in {v["id"] for v in rec.views}:
        raise ContentError(f"{where}: predict observe uses unknown view {observe['view']!r}")
    if "variant" in observe and observe["variant"] not in {v.id for v in rec.variants}:
        raise ContentError(f"{where}: predict observe uses unknown variant {observe['variant']!r}")
    if "part" in observe and observe["part"] not in rec.part_ids():
        raise ContentError(f"{where}: predict observe lights unknown part {observe['part']!r}")
    if "codon" in observe:
        _check_codon(where, observe["codon"], rec)
    lod = observe.get("lod")
    if lod is not None and (not isinstance(lod, int) or isinstance(lod, bool) or lod not in (0, 1)):
        raise ContentError(f"{where}: predict observe lod is 0 (atoms) or 1 (residues), not {lod!r}")


def _check_codon(where: str, codon, rec: Recipe) -> None:
    """A stop or an observe may light one codon of the gene the entry's variants are bound to."""
    from .gene import gene  # gene.py reads facts from this module
    bound = {v.gene["id"] for v in rec.variants if v.gene}
    if not bound and not any(v.bases for v in rec.variants):
        raise ContentError(f"{where}: codon needs a variant bound to a gene (or to its bases) in recipe.yaml")
    # For a duplex the number is a base pair's; how many there are is only known once it is built.
    limit = min(gene(g).codons for g in bound) if bound else 100000
    if not isinstance(codon, int) or isinstance(codon, bool) or not 1 <= codon <= limit:
        raise ContentError(f"{where}: codon is a codon number, 1 to {limit} (got {codon!r})")


def _check_explain(where: str, ex) -> None:
    lo, hi = EXPLAIN_POINTS
    if not isinstance(ex, dict) or set(ex) != EXPLAIN_KEYS:
        got = sorted(ex) if isinstance(ex, dict) else ex
        raise ContentError(f"{where}: explain needs exactly {sorted(EXPLAIN_KEYS)} (got {got!r})")
    if not _is_text(ex["prompt"]) or not _is_text(ex["model"]):
        raise ContentError(f"{where}: explain prompt and model are lines of text")
    points = ex["points"]
    if not isinstance(points, list) or not lo <= len(points) <= hi or not all(_is_text(p) for p in points):
        n = len(points) if isinstance(points, list) else points
        raise ContentError(f"{where}: explain points are a list of {lo} to {hi} lines of text (got {n!r})")


def _check_stop(entry_id: str, stop: dict, rec: Recipe | None = None) -> None:
    where = f"{entry_id}/entry.yaml: tour stop {stop.get('id', '?')}"
    extra = set(stop) - STOP_KEYS
    if extra:
        raise ContentError(f"{where} has unknown keys {sorted(extra)} (a stop may have {sorted(STOP_KEYS)})")
    if stop.get("explain") is not None:
        _check_explain(where, stop["explain"])
    if "codon" in stop:
        if rec is None:
            raise ContentError(f"{where}: codon cannot be checked without the recipe")
        _check_codon(where, stop["codon"], rec)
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
    if pr.get("kind", "choice") not in PREDICT_KINDS:
        raise ContentError(f"{where}: predict kind {pr['kind']!r} is not one of {sorted(PREDICT_KINDS)}")
    feedback = pr.get("feedback")
    if feedback is not None and (not isinstance(feedback, list) or len(feedback) != len(options)
                                 or not all(_is_text(f) for f in feedback)):
        n = len(feedback) if isinstance(feedback, list) else feedback
        raise ContentError(f"{where}: predict feedback needs one line per option, {len(options)} (got {n!r})")
    if pr.get("observe") is not None and rec is not None:
        _check_observe(where, pr["observe"], rec)
# Formatting codes the app understands for a stat's value (measures are in Å; "nm" divides by 10).
UNIT_CODES = {"nm"}


def stat_id(stat: dict) -> str | None:
    """A stat's stable id (it keys translations): explicit, else its measure, else its fact."""
    return stat.get("id") or stat.get("measure") or stat.get("fact")
