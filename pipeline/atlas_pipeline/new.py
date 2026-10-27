"""Scaffold a new codex entry from a PDB ID: a buildable recipe and a draft page.

    python -m atlas_pipeline.new 4HHB --id hemoglobin --number 23 --title "Haemoglobin"
    python -m atlas_pipeline.new 1HHO --id hemoglobin-oxy --number 24 --title "Oxyhaemoglobin" --assembly 1

Writes content/entries/<id>/{recipe,entry}.yaml and registers the entry in
content/codex.yaml as `locked`. The recipe uses generic roles (protein, nucleic acid,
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
    kind: str  # "protein" | "nucleic_acid" | "ligand"
    description: str
    comp: str | None = None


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
    out = []
    for eid, etype, desc in zip(ent["id"].as_array(), ent["type"].as_array(), ent["pdbx_description"].as_array()):
        desc = _clean(desc)
        if etype == "water":
            continue
        if etype == "polymer":
            ptype = str(poly_type.get(eid, ""))
            out.append(Entity(str(eid), "nucleic_acid" if "nucleotide" in ptype else "protein", desc))
        elif str(comp.get(eid, "")) not in IGNORED:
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
        if e.kind == "ligand":
            continue
        rx = "^" + re.escape(e.description.lower()) + "$"
        roles.append(f"  - {{ entity: {_quote(rx)}, role: {e.kind} }}  # TODO: a specific palette role")
        parts.append(f"  - {{ id: {part_id(e.description)}, entity: {_quote(rx)} }}")
    ligands = [e for e in entities if e.kind == "ligand"]
    ions = sorted({e.comp for e in ligands if e.comp in IONS})
    nucleotides = sorted({e.comp for e in ligands if e.comp in NUCLEOTIDES})
    others = [e for e in ligands if e.comp not in IONS | NUCLEOTIDES]
    if nucleotides:
        roles.append(f"  - {{ ligand: [{', '.join(nucleotides)}], role: nucleotide }}")
        parts.append(f"  - {{ id: {part_id('nucleotides')}, ligand: [{', '.join(nucleotides)}] }}")
    for e in others:
        roles.append(f"  - {{ ligand: [{e.comp}], role: small_molecule }}  # {e.description}")
        parts.append(f"  - {{ id: {part_id(e.description)}, ligand: [{e.comp}] }}")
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


def register(entry_id: str, number: int, title: str) -> None:
    """Add a locked entry to codex.yaml, keeping the file's comments and layout."""
    path = content.CONTENT / "codex.yaml"
    reg = content.codex()
    if any(e["id"] == entry_id for e in reg["entries"]):
        raise ContentError(f"codex.yaml already has an entry {entry_id}")
    if any(e["number"] == number for e in reg["entries"]):
        raise ContentError(f"codex.yaml already uses number {number}")
    lines = path.read_text().splitlines(keepends=True)
    last = max(i for i, line in enumerate(lines) if line.lstrip().startswith("- { id:") and i < _chapters_at(lines))
    lines.insert(last + 1, f"  - {{ id: {entry_id}, number: {number}, title: {_quote(title)}, status: locked }}\n")
    path.write_text("".join(lines))
    content.codex.cache_clear()


def _chapters_at(lines: list[str]) -> int:
    return next((i for i, line in enumerate(lines) if line.startswith("chapters:")), len(lines))


def scaffold(pdb_id: str, entry_id: str, number: int, title: str, assembly: str | None = None) -> None:
    if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", entry_id):
        raise ContentError(f"entry id {entry_id!r}: use lower-case words joined by hyphens")
    folder = content.CONTENT / "entries" / entry_id
    if folder.exists():
        raise ContentError(f"{folder} already exists")
    with gzip.open(fetch(pdb_id.upper()), "rt") as fh:
        cif = pdbx.CIFFile.read(fh)
    block = cif.block
    if assembly is not None and assembly not in pdbx.list_assemblies(cif):
        raise ContentError(f"{pdb_id}: no assembly {assembly!r} (has {sorted(map(str, pdbx.list_assemblies(cif)))})")
    recipe_text = draft_recipe(entry_id, pdb_id.upper(), block, assembly)
    folder.mkdir(parents=True)
    (folder / "recipe.yaml").write_text(recipe_text)
    (folder / "entry.yaml").write_text(draft_entry(entry_id, title, block, recipe_text))
    register(entry_id, number, title)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("pdb")
    ap.add_argument("--id", required=True, help="entry id, e.g. hemoglobin")
    ap.add_argument("--number", required=True, type=int, help="codex number (unique)")
    ap.add_argument("--title", required=True, help="the name a student knows, e.g. Haemoglobin")
    ap.add_argument("--assembly", help="biological assembly id to build (see the PDB entry's page)")
    args = ap.parse_args()
    scaffold(args.pdb, args.id, args.number, args.title, args.assembly)
    print(f"wrote content/entries/{args.id}/{{recipe,entry}}.yaml and registered №{args.number} as locked")
    print(f"next: python -m atlas_pipeline.compile --build --entry {args.id}")


if __name__ == "__main__":
    main()
