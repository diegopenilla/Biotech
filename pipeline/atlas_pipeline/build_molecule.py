"""Build one variant of a codex entry: mmCIF -> multi-LOD sphere packs, ink studies
and meta.json, all driven by content/entries/<entry>/recipe.yaml.

Outputs to app/public/packs/<entry>/<variant>/:
    l0.spk       all heavy atoms (ProtOr united-atom radii; element radii otherwise)
    l1.spk       one bead per residue (centroid, volume-matched radius)
    trace.bin    per polymer residue: guide atoms + deposited secondary structure (annotate.py)
    chan.bin     per atom: element and residue class (annotate.py)
    ink/*.svg    vector studies for each view and orbit angle
    meta.json    roles, parts (with label anchors), chains (with units), views, measures, provenance
"""

from __future__ import annotations

import gzip
import hashlib
import json
import re
from dataclasses import dataclass
from pathlib import Path

import biotite.structure as struc
import biotite.structure.info as info
import biotite.structure.io.pdbx as pdbx
import biotite.structure.transform as struc_transform
import numpy as np
from scipy.spatial import cKDTree

from . import annotate, bases, gene, ink
from .content import APP_PUBLIC, PART_OWN_KEYS, SOURCES, ContentError, palette, palette_colors, recipe
from .frames import canonical_frame
from .measures import generic, recipe_measures
from .spk import FLAG_BURIED, FLAG_BURIED_UNIT, FLAG_HETERO, FLAG_INTERFACE, SpherePack
from .views import resolve

OUT = APP_PUBLIC / "packs"
IGNORED_COMPONENTS = {"HOH", "DOD"}

# Residue volumes in Å^3 (Zamyatnin AA, 1972, Prog Biophys Mol Biol 24:107–123).
RESIDUE_VOLUME = {
    "GLY": 60.1, "ALA": 88.6, "SER": 89.0, "CYS": 108.5, "ASP": 111.1, "PRO": 112.7,
    "ASN": 114.1, "THR": 116.1, "GLU": 138.4, "VAL": 140.0, "GLN": 143.8, "HIS": 153.2,
    "MET": 162.9, "ILE": 166.7, "LEU": 166.7, "LYS": 168.6, "ARG": 173.4, "PHE": 189.9,
    "TYR": 193.6, "TRP": 227.8,
}
HEAVY_ATOM_VOLUME = 18.0  # Å^3, fallback for nucleotides, ligands, modified residues
BEAD_INFLATION = 1.1  # beads overlap so their union reads as a continuous surface
SASA_POINTS = 200
INTERFACE_CUTOFF = 5.0  # Å, exposed atoms this close to another chain mark the seam
AO_RADIUS_ATOM = 10.0
AO_RADIUS_BEAD = 14.0
ANCHORS_PER_PART = 12
ANCHOR_NORMAL_RADIUS = 10.0


@dataclass
class Chain:
    label_id: str
    auth_id: str
    entity_id: str
    description: str
    polymer: bool
    role: str
    comp: str | None


def read_cif(pdb_id: str) -> tuple[pdbx.CIFFile, bytes]:
    path = SOURCES / "pdb" / f"{pdb_id}.cif.gz"
    raw = path.read_bytes()
    with gzip.open(path, "rt") as fh:
        return pdbx.CIFFile.read(fh), raw


def _clean(s) -> str:
    return str(s).strip().strip("'\"").strip()


def primary_citation_ids(cit) -> dict:
    """The structure paper's DOI and PubMed id (None when the mmCIF has "?"), never invented."""
    def first(col: str):
        if col not in cit:
            return None
        v = cit[col].as_array()[0]  # the primary citation is the first row, as for its title
        return None if v is None or v is False or _clean(v) in ("", "?", ".") else _clean(v)
    pmid = first("pdbx_database_id_PubMed")
    return {"doi": first("pdbx_database_id_DOI"), "pmid": int(pmid) if pmid else None}


def chains_from_block(block, rec, lineage: str) -> dict[str, Chain]:
    ent = block["entity"]
    ent_desc = dict(zip(ent["id"].as_array(), ent["pdbx_description"].as_array()))
    ent_type = dict(zip(ent["id"].as_array(), ent["type"].as_array()))
    site = block["atom_site"]
    label_to_auth = dict(zip(site["label_asym_id"].as_array(), site["auth_asym_id"].as_array()))
    label_to_comp = dict(zip(site["label_asym_id"].as_array(), site["label_comp_id"].as_array()))
    asym = block["struct_asym"]

    chains: dict[str, Chain] = {}
    for label_id, entity_id in zip(asym["id"].as_array(), asym["entity_id"].as_array()):
        etype = ent_type[entity_id]
        if etype == "water":
            continue
        polymer = etype == "polymer"
        comp = None if polymer else label_to_comp.get(label_id)
        if not polymer and (comp is None or comp in IGNORED_COMPONENTS):
            continue
        desc = _clean(ent_desc[entity_id])
        role = next(
            (r.role for r in rec.roles
             if r.matches(description=desc.lower(), comp=comp, polymer=polymer, lineage=lineage)),
            None,
        )
        if role is None:
            what = f"entity {desc!r}" if polymer else f"ligand {comp} ({desc})"
            raise ContentError(f"{rec.entry}: no role rule matches {what}")
        chains[label_id] = Chain(label_id, str(label_to_auth.get(label_id, label_id)), str(entity_id),
                                 desc, polymer, role, comp)
    return chains


# For elements biotite's single-atom table lacks (Hg, Cd, Ag, V, Cr, lanthanides, ...): the value
# it gives the neighbouring transition metals (Cu, Co, Ni). A drawing radius, not a measurement.
FALLBACK_VDW_RADIUS = 2.0


def atom_radii(atoms: struc.AtomArray) -> np.ndarray:
    radii = np.empty(atoms.array_length(), dtype=np.float32)
    for i, (res, name, element) in enumerate(zip(atoms.res_name, atoms.atom_name, atoms.element)):
        try:
            r = info.vdw_radius_protor(res, name)
        except KeyError:  # nucleotides, ions and atoms ProtOr has no class for
            r = None
        except ValueError:  # a heavy atom whose name reads as a hydrogen's (mercury "HG")
            r = None
        if r is None:
            r = info.vdw_radius_single(element)
        radii[i] = r if r is not None else FALLBACK_VDW_RADIUS
    return radii


def bead_radius(res_name: str, heavy_atoms: int) -> float:
    """Radius of a sphere with the residue's volume, inflated so neighbouring beads overlap."""
    vol = RESIDUE_VOLUME.get(res_name, heavy_atoms * HEAVY_ATOM_VOLUME)
    return BEAD_INFLATION * (3.0 * vol / (4.0 * np.pi)) ** (1.0 / 3.0)


def read_atoms(cif: pdbx.CIFFile, var, where: str) -> tuple[struc.AtomArray, np.ndarray]:
    """Model 1 as deposited, or the variant's biological assembly; plus each atom's copy number."""
    fields = dict(model=1, use_author_fields=False, altloc="first", extra_fields=["auth_seq_id"])
    if not var.assembly:
        atoms = pdbx.get_structure(cif, **fields)
        return atoms, np.zeros(atoms.array_length(), dtype=np.int64)
    known = pdbx.list_assemblies(cif)
    if var.assembly not in known:
        raise ContentError(f"{where}: assembly {var.assembly!r} is not in {var.pdb} (has {sorted(map(str, known))})")
    # biotite applies the symmetry operators with a BLAS matmul, whose last bits differ between
    # platforms; swap in plain IEEE multiplies and adds while it builds the assembly.
    saved = struc_transform._multi_matmul
    struc_transform._multi_matmul = _exact_multi_matmul
    try:
        atoms = pdbx.get_assembly(cif, assembly_id=var.assembly, **fields)
    finally:
        struc_transform._multi_matmul = saved
    return atoms, atoms.sym_id.astype(np.int64)


def _exact_multi_matmul(matrices: np.ndarray, vectors: np.ndarray) -> np.ndarray:
    """(matrices @ vectors.mT).mT for (M, 3, 3) and (M, N, 3), one elementwise product at a time."""
    m = np.asarray(matrices, dtype=np.float64)
    v = np.asarray(vectors, dtype=np.float64)
    out = np.empty(np.broadcast_shapes(v.shape, (m.shape[0], 1, 3)), dtype=np.float64)
    for i in range(3):
        out[..., i] = (v[..., 0] * m[:, i, 0, None] + v[..., 1] * m[:, i, 1, None]) + v[..., 2] * m[:, i, 2, None]
    return out


def to_frame(src: np.ndarray, origin: np.ndarray, rot: np.ndarray) -> np.ndarray:
    """(src - origin) @ rot.T, one elementwise product at a time (the same bits on every platform)."""
    d = np.asarray(src, dtype=np.float64) - origin
    out = np.empty_like(d)
    for i in range(3):
        out[:, i] = (d[:, 0] * rot[i, 0] + d[:, 1] * rot[i, 1]) + d[:, 2] * rot[i, 2]
    return out


def assembly_info(block, assembly_id: str | None) -> dict | None:
    if assembly_id is None:
        return None
    a = block["pdbx_struct_assembly"]
    row = list(a["id"].as_array()).index(assembly_id)
    return {
        "id": assembly_id,
        "details": _clean(a["details"].as_array()[row]),
        "oligomeric_count": int(a["oligomeric_count"].as_array()[row]),
    }


COARSE_FRACTION = 0.9


def coarse_chains(atoms: struc.AtomArray, chains: dict[str, Chain]) -> list[str]:
    """Polymer chains deposited with one atom per residue (Cα or P traces only)."""
    out = []
    for c, ch in chains.items():
        if not ch.polymer:
            continue
        sel = atoms.chain_id == c
        if not sel.any():
            continue
        per_residue = np.diff(np.append(struc.get_residue_starts(atoms[sel]), sel.sum()))
        if len(per_residue) >= 5 and np.mean(per_residue == 1) >= COARSE_FRACTION:
            out.append(c)
    return out


def selector_mask(sel: dict, info: dict[str, np.ndarray]) -> np.ndarray:
    """Atoms matching one part selector; its keys are combined with AND.

    roles:    palette roles (from the recipe's role rules)
    chains:   author chain ids
    entity:   regex on the lower-cased entity description (polymers)
    ligand:   chemical component ids (non-polymers)
    residues: [first, last] author residue numbers, inclusive
    """
    m = np.ones(len(info["role"]), dtype=bool)
    if "roles" in sel:
        m &= np.isin(info["role"], sel["roles"])
    if "chains" in sel:
        m &= np.isin(info["chain"], sel["chains"])
    if "entity" in sel:
        rx = re.compile(sel["entity"])
        hits = [d for d in np.unique(info["entity"]) if rx.search(d)]
        m &= info["polymer"] & np.isin(info["entity"], hits)
    if "ligand" in sel:
        m &= ~info["polymer"] & np.isin(info["comp"], sel["ligand"])
    if "residues" in sel:
        lo, hi = sel["residues"]
        m &= (info["resnum"] >= lo) & (info["resnum"] <= hi)
    return m


def part_mask(part: dict, info: dict[str, np.ndarray]) -> np.ndarray:
    """A part is one selector, or several under `any:` (combined with OR)."""
    selectors = part["any"] if "any" in part else [{k: v for k, v in part.items() if k not in PART_OWN_KEYS}]
    m = np.zeros(len(info["role"]), dtype=bool)
    for sel in selectors:
        m |= selector_mask(sel, info)
    return m


def assign_parts(rec, info: dict[str, np.ndarray]) -> np.ndarray:
    """Leaf part index per atom; every atom must match exactly one part."""
    n = len(info["role"])
    hits = np.zeros(n, dtype=np.int32)
    part = np.full(n, -1, dtype=np.int32)
    for k, p in enumerate(rec.parts):
        sel = part_mask(p, info)
        hits += sel
        part[sel] = k
    if (hits == 0).any():
        missing = sorted(set(info["role"][hits == 0]))
        raise ContentError(f"{rec.entry}: atoms with roles {missing} belong to no part")
    if (hits > 1).any():
        both = sorted({rec.parts[k]["id"] for k in part[hits > 1]})
        raise ContentError(f"{rec.entry}: some atoms match more than one part (last match: {both})")
    return part


def recolour(rec, part: np.ndarray, role: np.ndarray) -> np.ndarray:
    """Per-atom roles after parts that set their own `role` have recoloured their atoms."""
    own = {k: p["role"] for k, p in enumerate(rec.parts) if "role" in p}
    if not own:
        return role
    return np.array([own.get(k, r) for k, r in zip(part.tolist(), role.tolist())])


def ao_from_neighbours(xyz: np.ndarray, radius: float, exposed: np.ndarray) -> np.ndarray:
    """Ambient occlusion byte (255 = fully open) from local neighbour density."""
    counts = cKDTree(xyz).query_ball_point(xyz, radius, return_length=True).astype(np.float32)
    ref = counts[exposed] if exposed.any() else counts
    lo, hi = np.percentile(ref, 5), np.percentile(ref, 95)
    occl = np.clip((counts - lo) / max(hi - lo, 1e-6), 0.0, 1.0)
    return np.round(255 * (1.0 - occl)).astype(np.uint8)


def label_anchors(xyz: np.ndarray, sel: np.ndarray, exposed: np.ndarray, tree: cKDTree) -> list[list[float]]:
    """Up to ANCHORS_PER_PART surface points (farthest-point sampled) with outward normals."""
    cand = np.flatnonzero(sel & exposed)
    if len(cand) == 0:
        cand = np.flatnonzero(sel)
    pts = xyz[cand].astype(np.float64)
    centroid = pts.mean(axis=0)
    chosen = [int(np.argmax(np.linalg.norm(pts - centroid, axis=1)))]
    dist = np.linalg.norm(pts - pts[chosen[0]], axis=1)
    while len(chosen) < min(ANCHORS_PER_PART, len(pts)):
        nxt = int(np.argmax(dist))
        if dist[nxt] <= 0:
            break
        chosen.append(nxt)
        dist = np.minimum(dist, np.linalg.norm(pts - pts[nxt], axis=1))
    out = []
    for c in chosen:
        p = pts[c]
        local = xyz[tree.query_ball_point(p, ANCHOR_NORMAL_RADIUS)].mean(axis=0)
        nrm = p - local
        if np.linalg.norm(nrm) < 1e-3:
            nrm = p - centroid
        nrm = nrm / (np.linalg.norm(nrm) or 1.0)
        out.append([round(float(v), 2) for v in (*p, *nrm)])
    return out


def piece_exposure(atoms: struc.AtomArray, radii: np.ndarray, part: np.ndarray, chain_idx: np.ndarray) -> np.ndarray:
    """Solvent exposure of each atom within its own piece (its part ∩ its chain instance), as if
    the piece stood alone: what an isolated or taken-apart piece shows."""
    key = part.astype(np.int64) * 65536 + chain_idx.astype(np.int64)
    exposed = np.ones(len(key), dtype=bool)
    order = np.argsort(key, kind="stable")
    bounds = np.flatnonzero(np.diff(key[order])) + 1
    for idx in np.split(order, bounds):
        if len(idx) < 2:
            continue
        idx = np.sort(idx)
        sasa = struc.sasa(atoms[idx], vdw_radii=radii[idx], point_number=SASA_POINTS, ignore_ions=False)
        exposed[idx] = np.nan_to_num(sasa, nan=0.0) > 0.0
    return exposed


def residue_chemistry(res_names: np.ndarray) -> tuple[list[str], list[str | None]]:
    """Link type (L-PEPTIDE LINKING, RNA LINKING, ...) and parent one-letter code per residue, from the CCD."""
    link, one = {}, {}
    for r in set(res_names.tolist()):
        try:
            link[r] = info.link_type(r) or ""
        except Exception:  # not in the CCD
            link[r] = ""
        try:
            one[r] = info.one_letter_code(r)
        except Exception:
            one[r] = None
    return [link[r] for r in res_names.tolist()], [one[r] for r in res_names.tolist()]


def gene_sequence(where: str, binding: dict, block, atoms, starts, ends, chain_idx, instances,
                  chains: dict[str, Chain]) -> dict:
    """seq.json for a variant bound to a gene: each of the gene's chain instances with its
    residues' codons, beads and atoms. Positions are label_seq_id, the index into the entity's
    deposited sequence, so residues the model leaves out simply have no bead."""
    wanted = set(binding["chains"])
    present = {chains[c].auth_id for c, _ in instances if chains[c].polymer}
    if wanted - present:
        raise ContentError(f"{where}: gene chains {sorted(wanted - present)} are not polymer chains of this variant")
    poly = block["entity_poly_seq"]
    sequence: dict[str, list[str]] = {}
    for ent, mon in zip(poly["entity_id"].as_array().tolist(), poly["mon_id"].as_array().tolist()):
        sequence.setdefault(str(ent), []).append(str(mon))
    bead_chain = chain_idx[starts]
    entity_letters, out = {}, []
    for i, (c, _) in enumerate(instances):
        ch = chains[c]
        if not ch.polymer or ch.auth_id not in wanted:
            continue
        mons = sequence[ch.entity_id]
        if ch.entity_id not in entity_letters:
            entity_letters[ch.entity_id] = residue_chemistry(np.array(mons))[1]
        beads = np.flatnonzero(bead_chain == i)
        if len(beads) == 0 or beads[-1] - beads[0] + 1 != len(beads):
            raise ContentError(f"{where}: chain {ch.auth_id} is not one run of residues in the pack")
        positions = atoms.res_id[starts[beads]].tolist()
        for p, name in zip(positions, atoms.res_name[starts[beads]].tolist()):
            if not 1 <= p <= len(mons) or mons[p - 1] != name:
                raise ContentError(f"{where}: chain {ch.auth_id} residue {name} at position {p} is not in "
                                   "the entity's deposited sequence")
        out.append({
            "chain": i, "entity": ch.entity_id, "bead0": int(beads[0]), "positions": positions,
            "auth": [int(a) if a.lstrip("-").isdigit() else 0 for a in atoms.auth_seq_id[starts[beads]].tolist()],
            "atoms": starts[beads].tolist() + [int(ends[beads[-1]])],
        })
    return gene.sequence_doc(where, binding, entity_letters=entity_letters, chains=out)


def build_variant(entry_id: str, variant_id: str, out_root: Path = OUT) -> dict:
    rec = recipe(entry_id)
    var = rec.variant(variant_id)
    colors = palette_colors()
    key_order = [k["id"] for k in palette()["keys"]]

    cif, raw = read_cif(var.pdb)
    block = cif.block
    chains = chains_from_block(block, rec, var.lineage)
    if var.chains:
        keep = set(var.chains)
        chains = {k: c for k, c in chains.items() if c.auth_id in keep}
        if not chains:
            raise ContentError(f"{entry_id}/{variant_id}: chain selection {var.chains} matches no chain")

    atoms, copy = read_atoms(cif, var, f"{entry_id}/{variant_id}")
    keep_atoms = (atoms.element != "H") & (atoms.element != "D") & np.isin(atoms.chain_id, list(chains))
    atoms, copy = atoms[keep_atoms], copy[keep_atoms]

    # A chain instance is a deposited chain, or one symmetry copy of it in an assembly
    # (copies share label_asym_id, so the copy number is part of the identity).
    if var.assembly:
        instances = [(c, k) for k in np.unique(copy).tolist() for c in chains
                     if np.any((atoms.chain_id == c) & (copy == k))]
    else:
        instances = [(c, 0) for c in chains]
    if len(instances) > np.iinfo(np.uint16).max:
        raise ContentError(f"{entry_id}/{variant_id}: {len(instances)} chain instances exceed the pack format")
    chain_index = {key: i for i, key in enumerate(instances)}
    chain_idx = np.array([chain_index[key] for key in zip(atoms.chain_id.tolist(), copy.tolist())], dtype=np.uint16)
    role = np.array([chains[c].role for c in atoms.chain_id])
    auth = np.array([chains[c].auth_id for c in atoms.chain_id])
    hetero = ~np.array([chains[c].polymer for c in atoms.chain_id])
    resnum = np.array([int(r) if r.lstrip("-").isdigit() else -10**9 for r in atoms.auth_seq_id], dtype=np.int64)
    part = assign_parts(rec, {
        "role": role,
        "chain": auth,
        "entity": np.array([chains[c].description.lower() for c in atoms.chain_id]),
        "comp": atoms.res_name,
        "polymer": ~hetero,
        "resnum": resnum,
    })
    role = recolour(rec, part, role)
    part_ids = rec.part_ids()

    radii = atom_radii(atoms)
    coarse = coarse_chains(atoms, chains)
    if coarse and not var.coarse:
        names = ", ".join(sorted({chains[c].auth_id for c in coarse}))
        raise ContentError(f"{entry_id}/{variant_id}: chains {names} have one atom per residue (Cα-only); "
                           "set `coarse: true` on the variant to draw them as residue beads")
    if coarse:
        sel = np.isin(atoms.chain_id, list(coarse))
        radii[sel] = [bead_radius(r, 1) for r in atoms.res_name[sel]]
    src = atoms.coord.astype(np.float64)
    src_masks = {pid: part == k for k, pid in enumerate(part_ids)}
    origin, rot = canonical_frame(src, src_masks, chain_idx, rec.frame)
    # The frame comes from SVDs and float means, whose last bits differ between platforms; rounded
    # as meta.json records it (origin to 0.001 Å, rotation to 1e-6), it is the same everywhere.
    origin, rot = np.round(origin, 3), np.round(rot, 6)
    xyz = to_frame(src, origin, rot).astype(np.float32)
    masks = src_masks

    # --- per-atom shading ---------------------------------------------------
    sasa = np.nan_to_num(struc.sasa(atoms, vdw_radii=radii, point_number=SASA_POINTS, ignore_ions=False), nan=0.0)
    exposed = sasa > 0.0
    ao = ao_from_neighbours(xyz, AO_RADIUS_ATOM, exposed)
    tree = cKDTree(xyz)
    interface = np.zeros(len(xyz), dtype=bool)
    exposed_idx = np.flatnonzero(exposed)
    for i, nbrs in zip(exposed_idx, tree.query_ball_point(xyz[exposed], INTERFACE_CUTOFF)):
        if np.any(chain_idx[nbrs] != chain_idx[i]):
            interface[i] = True
    exposed_piece = piece_exposure(atoms, radii, part, chain_idx)
    flags = (
        np.where(exposed, 0, FLAG_BURIED) | np.where(interface, FLAG_INTERFACE, 0) | np.where(hetero, FLAG_HETERO, 0)
        | np.where(exposed_piece, 0, FLAG_BURIED_UNIT)
    ).astype(np.uint8)

    # Pack-local role table, in palette order for determinism.
    roles_used = [k for k in key_order if k in set(role)]
    role_idx = np.array([roles_used.index(r) for r in role], dtype=np.uint8)
    part_u8 = part.astype(np.uint8)

    l0 = SpherePack(np.column_stack([xyz, radii]).astype(np.float32), role_idx, ao, flags, chain_idx, part_u8)

    # --- L1: one bead per residue ---------------------------------------------
    starts = struc.get_residue_starts(atoms)
    ends = np.append(starts[1:], atoms.array_length())
    bead_xyz = np.empty((len(starts), 3), dtype=np.float32)
    bead_r = np.empty(len(starts), dtype=np.float32)
    for k, (s, e) in enumerate(zip(starts, ends)):
        bead_xyz[k] = xyz[s:e].mean(axis=0)
        bead_r[k] = bead_radius(atoms.res_name[s], e - s)
    bead_exposed = np.logical_or.reduceat(exposed, starts)
    bead_flags = (
        np.where(bead_exposed, 0, FLAG_BURIED)
        | np.where(np.logical_or.reduceat(interface, starts), FLAG_INTERFACE, 0)
        | np.where(hetero[starts], FLAG_HETERO, 0)
        | np.where(np.logical_or.reduceat(exposed_piece, starts), 0, FLAG_BURIED_UNIT)
    ).astype(np.uint8)
    l1 = SpherePack(
        np.column_stack([bead_xyz, bead_r]).astype(np.float32),
        role_idx[starts],
        ao_from_neighbours(bead_xyz, AO_RADIUS_BEAD, bead_exposed),
        bead_flags,
        chain_idx[starts],
        part_u8[starts],
    )

    # --- units, backbone trace, chemistry channels -------------------------------
    unit = annotate.assign_units(atoms, chain_idx, [chains[c].polymer for c, _ in instances])
    link, one_letter = residue_chemistry(atoms.res_name[starts])
    trace, trace_method = annotate.build_trace(atoms, starts, ends, hetero, chain_idx, part_u8, role_idx, link, block)
    chan = annotate.build_chan(atoms, starts, ends, hetero, link, one_letter)
    elements_present = sorted(set(chan.element.tolist()) - {0})

    # --- the gene behind some of the chains -----------------------------------------
    seq_doc = None
    if var.gene:
        seq_doc = gene_sequence(f"{entry_id}/{variant_id}", var.gene, block, atoms, starts, ends,
                                chain_idx, instances, chains)

    bases_doc = None
    if var.bases:
        bases_doc = bases.bases_doc(f"{entry_id}/{variant_id}", var.bases, atoms, starts, ends, chain_idx,
                                    instances, chains, one_letter)

    # --- parts ------------------------------------------------------------------
    parts_meta = []
    for k, pid in enumerate(part_ids):
        sel = part == k
        if not sel.any():
            parts_meta.append({"id": pid, "atoms": 0})
            continue
        p, r = xyz[sel], radii[sel]
        center = p.mean(axis=0)
        parts_meta.append({
            "id": pid,
            "roles": sorted(set(role[sel]), key=key_order.index),
            "chains": sorted(set(auth[sel])),
            "instances": int(len(np.unique(chain_idx[sel]))),
            "atoms": int(sel.sum()),
            "residues": int(np.count_nonzero(part_u8[starts] == k)),
            "centroid": [round(float(v), 2) for v in center],
            "radius": round(float((np.linalg.norm(p - center, axis=1) + r).max()), 2),
            "aabb": [[round(float(v), 2) for v in (p - r[:, None]).min(axis=0)],
                     [round(float(v), 2) for v in (p + r[:, None]).max(axis=0)]],
            "anchors": label_anchors(xyz, sel, exposed, tree),
        })

    # --- measures, views, ink -----------------------------------------------------
    measures = generic(xyz, radii, ~hetero) | recipe_measures(rec.measures, xyz, radii, chain_idx, masks)
    if seq_doc:
        measures |= gene.measures(seq_doc)
    views, orbit = resolve(rec.views, rec.orbit, xyz.astype(np.float64), radii, masks)
    part_colors = [colors[parts_meta[k]["roles"][0]] if parts_meta[k]["atoms"] else "#000000"
                   for k in range(len(part_ids))]
    ink_files: dict[str, str] = {}
    for v in views + orbit:
        # Seen from outside, only surface atoms can be visible.
        sel = np.ones(len(xyz), dtype=bool) if v["clip"] is not None else exposed
        id_map, size = ink.rasterize(xyz[sel].astype(np.float64), radii[sel], part[sel], v)
        ink_files[f"ink/{v['id']}.svg"] = ink.svg(id_map, size, part_ids, part_colors, palette()["outline"], v["id"])
        v["ink"] = f"ink/{v['id']}.svg"

    # --- provenance ------------------------------------------------------------
    cit = block["citation"]
    revisions = block["pdbx_audit_revision_history"]["revision_date"].as_array()
    resolution = None
    for cat, col in (("em_3d_reconstruction", "resolution"), ("refine", "ls_d_res_high")):
        if cat in block and col in block[cat]:
            resolution = float(block[cat][col].as_array()[0])
            break
    meta = {
        "schema": "atlas.molecule/3",
        "id": f"{entry_id}/{variant_id}",
        "entry": entry_id,
        "variant": variant_id,
        "units": "angstrom",
        "frame": {
            "strategy": rec.frame["strategy"],
            "source_origin": [round(float(v), 3) for v in origin],
            "source_rotation": [[round(float(v), 6) for v in row] for row in rot],
        },
        "source": {
            "pdb_id": var.pdb,
            "title": _clean(block["struct"]["title"].as_item()),
            "organism": var.organism,
            "method": _clean(block["exptl"]["method"].as_array()[0]).lower(),
            "resolution": resolution,
            **primary_citation_ids(cit),
            "citation_title": _clean(cit["title"].as_array()[0]),
            "journal": _clean(cit["journal_abbrev"].as_array()[0]),
            "year": int(cit["year"].as_array()[0]),
            "revision_date": str(revisions[-1]),
            "sha256": hashlib.sha256(raw).hexdigest(),
            "license": "CC0-1.0",
            "url": f"https://www.rcsb.org/structure/{var.pdb}",
            "chain_selection": var.chains,
            "assembly": assembly_info(block, var.assembly),
            "coarse_chains": sorted({chains[c].auth_id for c in coarse}),
        },
        "roles": roles_used,
        "parts": parts_meta,
        "groups": rec.groups,
        "chains": [
            {"id": chains[c].auth_id, "label_id": c, "entity": chains[c].entity_id,
             "description": chains[c].description, "polymer": chains[c].polymer, "role": chains[c].role}
            | ({"copy": k} if var.assembly else {})
            | {"unit": unit[i]}
            for i, (c, k) in enumerate(instances)
        ],
        "trace": {
            "file": "trace.bin", "count": len(trace), "method": trace_method,
            "detail": "one record per polymer residue: guide atoms into l0, kind from the deposited "
                      "struct_conf (right-handed helices) and struct_sheet_range; nucleotides from P, C1' "
                      "and base-ring atoms",
        },
        "chan": {
            "file": "chan.bin", "count": len(chan),
            "elements": [annotate.ELEMENTS[z - 1] for z in elements_present],
            "classes": list(annotate.CLASSES),
            "detail": "per l0 atom: atomic number, residue class (amino acids by the sign of the "
                      "Kyte & Doolittle 1982 hydropathy index; D, E, K, R charged)",
        },
        "lods": [
            {"level": 0, "file": "l0.spk", "count": len(l0), "method": "measured",
             "detail": "heavy atoms; ProtOr united-atom radii (Tsai et al. 1999) for proteins, "
                       "element van der Waals radii otherwise"},
            {"level": 1, "file": "l1.spk", "count": len(l1), "method": "derived",
             "detail": f"residue centroids; volume-matched radius ×{BEAD_INFLATION} (Zamyatnin 1972 for amino "
                       f"acids, {HEAVY_ATOM_VOLUME} Å³ per heavy atom otherwise)"},
        ],
        "counts": {
            "heavy_atoms": int(atoms.array_length()),
            "exposed_atoms": int(exposed.sum()),
            "residues": int(len(starts)),
            "chains": len(instances),
            "units": max(unit) + 1 if unit else 0,
        },
        "measures": measures,
        "views": views,
        "orbit": orbit,
    }
    if bases_doc:
        meta["bases"] = {"file": "bases.json", "pairs": len(bases_doc["pairs"])}
    if seq_doc:
        meta["seq"] = {"file": "seq.json", "gene": seq_doc["gene"]["id"], "codons": len(seq_doc["protein"])}

    out_dir = out_root / entry_id / variant_id
    (out_dir / "ink").mkdir(parents=True, exist_ok=True)
    blobs: dict[str, bytes] = {"l0.spk": l0.to_bytes(), "l1.spk": l1.to_bytes(),
                               "trace.bin": trace.to_bytes(), "chan.bin": chan.to_bytes()}
    blobs |= {k: v.encode() for k, v in ink_files.items()}
    if bases_doc:
        blobs["bases.json"] = bases.to_bytes(bases_doc)
    elif (out_dir / "bases.json").exists():
        (out_dir / "bases.json").unlink()
    if seq_doc:
        blobs["seq.json"] = gene.to_bytes(seq_doc)
    elif (out_dir / "seq.json").exists():
        (out_dir / "seq.json").unlink()
    for stale in (out_dir / "ink").glob("*.svg"):
        if f"ink/{stale.name}" not in blobs:
            stale.unlink()
    for fname, data in blobs.items():
        (out_dir / fname).write_bytes(data)
    meta["output_sha256"] = {k: hashlib.sha256(v).hexdigest() for k, v in sorted(blobs.items())}
    (out_dir / "meta.json").write_text(json.dumps(meta, indent=1, ensure_ascii=False) + "\n")
    return meta
