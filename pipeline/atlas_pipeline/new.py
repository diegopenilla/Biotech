"""Scaffold a new codex entry from a PDB ID: a buildable recipe and a draft page.

    python -m atlas_pipeline.new --id sickle-cell-hemoglobin            # a planned entry (its pdb: is in codex.yaml)
    python -m atlas_pipeline.new 4HHB --id hemoglobin --number 23 --title "Haemoglobin" --chapter breath
    python -m atlas_pipeline.new 1HHO --id hemoglobin-oxy --number 24 --title "Oxyhaemoglobin" --chapter breath --assembly 1

Writes content/entries/<id>/{recipe,entry}.yaml. An entry already planned in
content/codex.yaml (a `locked` line, usually with its `pdb:`) keeps its line: number,
title, chapter and curriculum. A new one is registered as `locked` and added to the end
of a chapter. The recipe uses generic roles (protein, nucleic acid,
ligands, ions), one part per entity, a principal-axes frame and a side view, so
`python -m atlas_pipeline.compile --build --entry <id>` works at once.

Every line a person must write or check is marked TODO. The build refuses an entry
whose text still holds TODO, so a draft can be built and looked at, but it can't
be made available until someone has written and cited it.
"""

from __future__ import annotations

import argparse
import datetime as dt
import gzip
import re
from dataclasses import dataclass

import biotite.structure.io.pdbx as pdbx

from . import content
from .content import ContentError
from .fetch import fetch

IONS = {"MG", "ZN", "K", "NA", "CA", "CL", "MN", "FE", "FE2", "CU", "CU1", "CO", "NI", "CD", "IOD", "BR", "LI", "RB",
        "CS", "SR", "BA", "HG"}
NUCLEOTIDES = {"ATP", "ADP", "AMP", "GTP", "GDP", "GMP", "ANP", "ACP", "AGS", "GNP", "GSP", "UTP", "CTP", "TTP"}
IGNORED = {"HOH", "DOD"}


@dataclass
class Entity:
    id: str
    kind: str  # "protein" | "nucleic_acid" | "ligand" | "glycan"
    description: str
    comp: str | None = None
    comps: tuple[str, ...] = ()  # a glycan's sugars (a branched entity has no single comp id)


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:40].strip("-") or "part"


def _clean(s) -> str:
    return str(s).strip().strip("'\"").strip()


def _first(block, cat: str, col: str) -> str | None:
    if cat in block and col in block[cat]:
        for v in block[cat][col].as_array():
            v = _clean(v)
            if v not in ("", "?", "."):
                return v
    return None


def read_entities(block) -> list[Entity]:
    ent = block["entity"]
    poly_type = {}
    if "entity_poly" in block:
        poly_type = dict(zip(block["entity_poly"]["entity_id"].as_array(), block["entity_poly"]["type"].as_array()))
    comp = {}
    if "pdbx_entity_nonpoly" in block:
        np_ = block["pdbx_entity_nonpoly"]
        comp = dict(zip(np_["entity_id"].as_array(), np_["comp_id"].as_array()))
    sugars: dict[str, set[str]] = {}
    if "pdbx_entity_branch_list" in block:
        bl = block["pdbx_entity_branch_list"]
        for eid, cid in zip(bl["entity_id"].as_array(), bl["comp_id"].as_array()):
            sugars.setdefault(str(eid), set()).add(_clean(cid))
    out = []
    for eid, etype, desc in zip(ent["id"].as_array(), ent["type"].as_array(), ent["pdbx_description"].as_array()):
        desc = _clean(desc)
        if etype == "water":
            continue
        if etype == "polymer":
            ptype = str(poly_type.get(eid, ""))
            out.append(Entity(str(eid), "nucleic_acid" if "nucleotide" in ptype else "protein", desc))
        elif etype == "branched":  # oligosaccharides: a list of sugars, not one comp id
            if sugars.get(str(eid)):
                out.append(Entity(str(eid), "glycan", desc, comps=tuple(sorted(sugars[str(eid)]))))
        elif eid in comp and str(comp[eid]) not in IGNORED:
            out.append(Entity(str(eid), "ligand", desc, str(comp.get(eid))))
    return out


def organism(block) -> tuple[str, str]:
    """(scientific-name slug, short variant id), e.g. ("homo_sapiens", "human")."""
    sci = (_first(block, "entity_src_gen", "pdbx_gene_src_scientific_name")
           or _first(block, "entity_src_nat", "pdbx_organism_scientific")
           or _first(block, "pdbx_entity_src_syn", "organism_scientific") or "unknown organism")
    common = (_first(block, "entity_src_gen", "gene_src_common_name")
              or _first(block, "entity_src_nat", "common_name"))
    slug = re.sub(r"[^a-z0-9]+", "_", sci.lower()).strip("_")
    variant = _slug(common) if common else slug.split("_")[0]
    return slug, variant


def _quote(s: str) -> str:
    return "'" + s.replace("'", "''") + "'"


def draft_recipe(entry_id: str, pdb_id: str, block, assembly: str | None) -> str:
    entities = read_entities(block)
    org, variant = organism(block)
    roles, parts, used = [], [], set()

    def part_id(text: str) -> str:
        base = pid = _slug(text)
        n = 2
        while pid in used:
            pid, n = f"{base}-{n}", n + 1
        used.add(pid)
        return pid

    for e in entities:
        if e.kind in ("ligand", "glycan"):
            continue
        rx = "^" + re.escape(e.description.lower()) + "$"
        roles.append(f"  - {{ entity: {_quote(rx)}, role: {e.kind} }}  # TODO: a specific palette role")
        parts.append(f"  - {{ id: {part_id(e.description)}, entity: {_quote(rx)} }}")
    ligands = [e for e in entities if e.kind == "ligand"]
    ions = sorted({e.comp for e in ligands if e.comp in IONS})
    nucleotides = sorted({e.comp for e in ligands if e.comp in NUCLEOTIDES})
    # Sugar chains make one part; a lone sugar deposited as a ligand (a single NAG) joins them.
    sugars = sorted({c for e in entities if e.kind == "glycan" for c in e.comps})
    others = [e for e in ligands if e.comp not in IONS | NUCLEOTIDES | set(sugars)]
    if nucleotides:
        roles.append(f"  - {{ ligand: [{', '.join(nucleotides)}], role: nucleotide }}")
        parts.append(f"  - {{ id: {part_id('nucleotides')}, ligand: [{', '.join(nucleotides)}] }}")
    for e in others:
        roles.append(f"  - {{ ligand: [{e.comp}], role: small_molecule }}  # {e.description}")
        parts.append(f"  - {{ id: {part_id(e.description)}, ligand: [{e.comp}] }}")
    if sugars:
        roles.append(f"  - {{ ligand: [{', '.join(sugars)}], role: glycan }}")
        parts.append(f"  - {{ id: {part_id('sugars')}, ligand: [{', '.join(sugars)}] }}")
    if ions:
        roles.append(f"  - {{ ligand: [{', '.join(ions)}], role: ion }}")
        parts.append(f"  - {{ id: {part_id('ions')}, ligand: [{', '.join(ions)}] }}")

    variant_line = f"  - {{ id: {variant}, pdb: {pdb_id}, organism: {org}, lineage: unknown"
    variant_line += f", assembly: \"{assembly}\" }}" if assembly else " }"
    return "\n".join([
        f"# Draft written by `atlas_pipeline.new {pdb_id}` on {dt.date.today().isoformat()}.",
        "# TODO: replace the generic roles with specific palette roles, merge parts that belong",
        "# together, choose a frame that puts the molecule's natural axis up, and add views.",
        f"entry: {entry_id}",
        "",
        "variants:",
        variant_line + "  # TODO lineage: bacterial | eukaryotic | archaeal | chloroplast | mitochondrial",
        "",
        "roles:",
        *roles,
        "",
        "parts:",
        *parts,
        "",
        "frame: { strategy: principal }",
        "",
        "measures: {}",
        "",
        "views:",
        '  - { id: side, label: "Side", kind: elevation, direction: [0, 0, 1], up: [0, 1, 0] }',
        "",
        "orbit: { steps: 8 }",
        "",
    ])


def draft_entry(entry_id: str, title: str, block, recipe_text: str) -> str:
    _, variant = organism(block)
    part_ids = re.findall(r"^  - \{ id: ([a-z0-9-]+),", recipe_text.split("\nparts:\n")[1], re.M)
    entities = {_slug(e.description): e for e in read_entities(block)}
    struct_title = _first(block, "struct", "title") or ""
    parts = []
    for pid in part_ids:
        e = entities.get(pid)
        name = e.description.lower() if e and e.kind != "ligand" else pid.replace("-", " ")
        label = "" if e and e.kind != "ligand" else ", label: false"
        parts.append(f"  {pid}: {{ name: {_quote(name)}{label} }}  # TODO: the name a student would use")
    polymers = [p for p in part_ids if p in entities and entities[p].kind != "ligand"][:3]
    live = ", ".join(f"{{{p}}}" for p in polymers)
    return "\n".join([
        "# Codex entry: what the page says. Geometry and data come from recipe.yaml.",
        f"# Deposited as: {struct_title}",
        "# Every TODO must be replaced (and every number cited in content/facts/) before the",
        "# entry can be made available in codex.yaml; the build refuses leftover TODOs.",
        f"id: {entry_id}",
        f"title: {_quote(title)}",
        'subtitle: "TODO: one line on what it does"',
        "# TODO: the why block comes first on the page (see reference/writing-why.md): where a reader",
        "# meets this molecule and what problem it solves, then 2-3 points on why it matters, every line",
        "# citing facts from content/facts/. Required before the entry can be made available.",
        "# why:",
        "#   lead: { text: \"...\", facts: [<entry>_...] }",
        "#   points:",
        "#     - { id: ..., text: \"...\", facts: [...] }",
        "types: []  # TODO",
        'habitat: "TODO: where it lives"',
        "related: []",
        "",
        f"default_variant: {variant}",
        "variants:",
        f'  {variant}: {{ label: "TODO: organism or tissue, as a student would say it" }}',
        "",
        "parts:",
        *parts,
        "",
        "stats:",
        '  - { label: "Height", measure: height, unit: nm }',
        "",
        "default_view: side",
        "tour:",
        "  - id: first-look",
        "    view: side",
        "    lod: 0",
        '    title: "TODO: what to notice first"',
        "    text: >-",
        f"      TODO: two or three sentences linking the parts, e.g. {live}.",
        "",
    ])


@dataclass
class Registration:
    """What the registry says (or will say) about the entry being scaffolded."""
    pdb: str
    number: int
    title: str
    chapter: str | None  # set only for a new entry, which register() adds to this chapter
    planned: bool


def plan(pdb_id: str | None, entry_id: str, number: int | None, title: str | None,
         chapter: str | None) -> Registration:
    """Check the registry before anything is written: reuse a planned line, or vet a new one."""
    if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", entry_id):
        raise ContentError(f"entry id {entry_id!r}: use lower-case words joined by hyphens")
    reg = content.codex()
    line = next((e for e in reg["entries"] if e["id"] == entry_id), None)
    if line is not None:
        if line["status"] != "locked":
            raise ContentError(f"codex.yaml: {entry_id} is already {line['status']}")
        if number is not None and number != line["number"]:
            raise ContentError(f"codex.yaml plans {entry_id} as number {line['number']}, not {number}")
        if title is not None and title != line["title"]:
            raise ContentError(f"codex.yaml names {entry_id} {line['title']!r}; change it there first")
        home = next((c["id"] for c in reg.get("chapters", []) if entry_id in c["entries"]), None)
        if chapter is not None and chapter != home:
            raise ContentError(f"codex.yaml puts {entry_id} in chapter {home}, not {chapter}")
        planned_pdb = line.get("pdb")
        if pdb_id and planned_pdb and pdb_id.upper() != planned_pdb.upper():
            raise ContentError(f"codex.yaml plans {entry_id} from {planned_pdb}; change its pdb: there first")
        pdb = pdb_id or planned_pdb
        if not pdb:
            raise ContentError(f"codex.yaml has no pdb: for {entry_id}; give the PDB ID")
        return Registration(pdb.upper(), line["number"], line["title"], None, True)
    missing = [flag for flag, v in (("PDB ID", pdb_id), ("--number", number), ("--title", title),
                                     ("--chapter", chapter)) if v is None]
    if missing:
        raise ContentError(f"{entry_id} is not planned in codex.yaml, so it needs {', '.join(missing)}")
    if any(e["number"] == number for e in reg["entries"]):
        raise ContentError(f"codex.yaml already uses number {number}")
    if not any(c["id"] == chapter for c in reg.get("chapters", [])):
        raise ContentError(f"codex.yaml has no chapter {chapter!r}")
    return Registration(pdb_id.upper(), number, title, chapter, False)


def register(entry_id: str, r: Registration) -> None:
    """Add a new entry to codex.yaml as locked, at the end of its chapter, keeping comments and layout."""
    path = content.CONTENT / "codex.yaml"
    lines = path.read_text().splitlines(keepends=True)
    start = next(i for i, line in enumerate(lines) if line.startswith("entries:"))
    end = next((i for i in range(start + 1, len(lines)) if re.match(r"[A-Za-z_]", lines[i])), len(lines))
    last = max(i for i in range(start, end) if lines[i].lstrip().startswith("- { id:"))
    lines.insert(last + 1, f"  - {{ id: {entry_id}, number: {r.number}, title: {_quote(r.title)}, "
                           f"status: locked, pdb: {_quote(r.pdb) if r.pdb.isdigit() else r.pdb} }}\n")
    # The chapter's one-line `entries: [...]` gains the new id at the end.
    head = next((i for i, line in enumerate(lines) if re.fullmatch(rf"  - id: {re.escape(r.chapter)}\s*", line)), None)
    at = next((i for i in range(head + 1, len(lines)) if lines[i].lstrip().startswith("entries:")), None) if head else None
    listed = re.fullmatch(r"(\s*entries: \[)(.*)\](\s*)", lines[at]) if at else None
    if not listed:
        raise ContentError(f"codex.yaml: keep chapter {r.chapter}'s entries on one line, as [a, b, c]")
    lines[at] = f"{listed[1]}{listed[2]}, {entry_id}]{listed[3]}" if listed[2].strip() else f"{listed[1]}{entry_id}]{listed[3]}"
    path.write_text("".join(lines))
    content.codex.cache_clear()


def scaffold(pdb_id: str | None, entry_id: str, number: int | None = None, title: str | None = None,
             assembly: str | None = None, chapter: str | None = None) -> Registration:
    r = plan(pdb_id, entry_id, number, title, chapter)
    folder = content.CONTENT / "entries" / entry_id
    if folder.exists():
        raise ContentError(f"{folder} already exists")
    pdb_id = r.pdb
    with gzip.open(fetch(pdb_id), "rt") as fh:
        cif = pdbx.CIFFile.read(fh)
    block = cif.block
    if assembly is not None and assembly not in pdbx.list_assemblies(cif):
        raise ContentError(f"{pdb_id}: no assembly {assembly!r} (has {sorted(map(str, pdbx.list_assemblies(cif)))})")
    recipe_text = draft_recipe(entry_id, pdb_id, block, assembly)
    folder.mkdir(parents=True)
    (folder / "recipe.yaml").write_text(recipe_text)
    (folder / "entry.yaml").write_text(draft_entry(entry_id, r.title, block, recipe_text))
    if not r.planned:
        register(entry_id, r)
    return r


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("pdb", nargs="?", help="PDB ID; a planned entry's pdb: in codex.yaml is used when omitted")
    ap.add_argument("--id", required=True, help="entry id, e.g. hemoglobin")
    ap.add_argument("--number", type=int, help="codex number (unique); planned entries keep theirs")
    ap.add_argument("--title", help="the name a student knows, e.g. Haemoglobin; planned entries keep theirs")
    ap.add_argument("--chapter", help="chapter id for an entry that isn't planned yet")
    ap.add_argument("--assembly", help="biological assembly id to build (see the PDB entry's page)")
    args = ap.parse_args()
    r = scaffold(args.pdb, args.id, args.number, args.title, args.assembly, args.chapter)
    if r.planned:
        print(f"wrote content/entries/{args.id}/{{recipe,entry}}.yaml for planned №{r.number} ({r.pdb})")
    else:
        print(f"wrote content/entries/{args.id}/{{recipe,entry}}.yaml and registered №{r.number} as locked "
              f"in chapter {r.chapter}")
    print(f"next: python -m atlas_pipeline.compile --build --entry {args.id}")


if __name__ == "__main__":
    main()
