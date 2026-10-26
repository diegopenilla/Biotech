"""Build multi-LOD sphere packs for a macromolecular assembly from an mmCIF file.

    python -m atlas_pipeline.build_molecule 6ZQM --name atp_synthase

Outputs to app/public/packs/<name>_<pdb>/:
    l0.spk     all heavy atoms, ProtOr united-atom radii
    l1.spk     one bead per residue (centroid, volume-matched radius)
    meta.json  chains, roles, frame, measures, provenance

Coordinates are written in a canonical frame: origin at the c-ring centroid,
+Y along the rotor axis pointing at F1, +X towards subunit a (the stator side).
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
from dataclasses import dataclass
from pathlib import Path

import biotite.structure as struc
import biotite.structure.info as info
import biotite.structure.io.pdbx as pdbx
import numpy as np
import yaml
from scipy.spatial import cKDTree

from .spk import FLAG_BURIED, FLAG_HETERO, FLAG_INTERFACE, SpherePack
from .subunits import IGNORED_COMPONENTS, ligand_role, protein_role

ROOT = Path(__file__).resolve().parents[2]
SOURCES = ROOT / "assets-src"
PALETTE = ROOT / "content" / "palette.yaml"
OUT = ROOT / "app" / "public" / "packs"

# Residue volumes in Å^3 (Zamyatnin AA, 1972, Prog Biophys Mol Biol 24:107–123).
RESIDUE_VOLUME = {
    "GLY": 60.1, "ALA": 88.6, "SER": 89.0, "CYS": 108.5, "ASP": 111.1, "PRO": 112.7,
    "ASN": 114.1, "THR": 116.1, "GLU": 138.4, "VAL": 140.0, "GLN": 143.8, "HIS": 153.2,
    "MET": 162.9, "ILE": 166.7, "LEU": 166.7, "LYS": 168.6, "ARG": 173.4, "PHE": 189.9,
    "TYR": 193.6, "TRP": 227.8,
}
HEAVY_ATOM_VOLUME = 18.0  # Å^3, fallback for ligands / modified residues
BEAD_INFLATION = 1.1  # beads overlap so their union reads as a continuous surface
SASA_POINTS = 200
INTERFACE_CUTOFF = 5.0  # Å, exposed atoms this close to another chain mark the seam
AO_RADIUS_ATOM = 10.0
AO_RADIUS_BEAD = 14.0


@dataclass
class Chain:
    label_id: str
    auth_id: str
    entity_id: str
    description: str
    polymer: bool
    role: str


def load_palette_keys() -> list[str]:
    return [k["id"] for k in yaml.safe_load(PALETTE.read_text())["keys"]]


def load_sources() -> dict:
    return yaml.safe_load((SOURCES / "SOURCES.yaml").read_text())


def read_cif(pdb_id: str) -> tuple[pdbx.CIFFile, bytes]:
    path = SOURCES / "pdb" / f"{pdb_id}.cif.gz"
    raw = path.read_bytes()
    with gzip.open(path, "rt") as fh:
        return pdbx.CIFFile.read(fh), raw


def chains_from_block(block, organism: str) -> dict[str, Chain]:
    ent = block["entity"]
    ent_desc = dict(zip(ent["id"].as_array(), ent["pdbx_description"].as_array()))
    ent_type = dict(zip(ent["id"].as_array(), ent["type"].as_array()))
    asym = block["struct_asym"]
    site = block["atom_site"]
    label_to_auth = dict(zip(site["label_asym_id"].as_array(), site["auth_asym_id"].as_array()))
    label_to_comp = dict(zip(site["label_asym_id"].as_array(), site["label_comp_id"].as_array()))
    chem = block["chem_comp"]
    comp_name = dict(zip(chem["id"].as_array(), chem["name"].as_array()))

    chains: dict[str, Chain] = {}
    for label_id, entity_id in zip(asym["id"].as_array(), asym["entity_id"].as_array()):
        etype = ent_type[entity_id]
        if etype == "water":
            continue
        desc = str(ent_desc[entity_id]).strip()
        if etype == "polymer":
            role = protein_role(desc, organism)
        else:
            comp = label_to_comp.get(label_id)
            if comp is None or comp in IGNORED_COMPONENTS:
                continue
            role = ligand_role(comp, str(comp_name.get(comp, "")))
        chains[label_id] = Chain(
            label_id=label_id,
            auth_id=str(label_to_auth.get(label_id, label_id)),
            entity_id=str(entity_id),
            description=desc,
            polymer=etype == "polymer",
            role=role,
        )
    return chains


def atom_radii(atoms: struc.AtomArray) -> np.ndarray:
    radii = np.empty(atoms.array_length(), dtype=np.float32)
    for i, (res, name, element) in enumerate(zip(atoms.res_name, atoms.atom_name, atoms.element)):
        try:
            r = info.vdw_radius_protor(res, name)
        except KeyError:  # ions and atoms ProtOr has no class for
            r = None
        radii[i] = r if r is not None else info.vdw_radius_single(element)
    return radii


def canonical_frame(xyz: np.ndarray, role: np.ndarray, chain_idx: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Return (origin, rotation) mapping source coords to the canonical frame: (xyz - o) @ R.T."""
    ring = role == "rotor_c_ring"
    if not ring.any():
        raise ValueError("No c-ring chains; cannot derive rotor axis")
    centroids = np.array([xyz[ring & (chain_idx == c)].mean(axis=0) for c in np.unique(chain_idx[ring])])
    origin = centroids.mean(axis=0)
    _, _, vt = np.linalg.svd(centroids - origin)
    y = vt[2]
    head = np.isin(role, ["f1_alpha", "f1_beta"])
    if np.dot(xyz[head].mean(axis=0) - origin, y) < 0:
        y = -y
    side = role == "proton_channel"
    if not side.any():
        side = role == "stator_peripheral"
    d = xyz[side].mean(axis=0) - origin
    x = d - np.dot(d, y) * y
    x /= np.linalg.norm(x)
    z = np.cross(x, y)
    return origin, np.stack([x, y, z])


def ao_from_neighbours(xyz: np.ndarray, radius: float, exposed: np.ndarray) -> np.ndarray:
    """Ambient occlusion byte (255 = fully open) from local neighbour density."""
    counts = cKDTree(xyz).query_ball_point(xyz, radius, return_length=True).astype(np.float32)
    ref = counts[exposed] if exposed.any() else counts
    lo, hi = np.percentile(ref, 5), np.percentile(ref, 95)
    occl = np.clip((counts - lo) / max(hi - lo, 1e-6), 0.0, 1.0)
    return np.round(255 * (1.0 - occl)).astype(np.uint8)


def completeness(atoms: struc.AtomArray, chains: dict[str, Chain]) -> dict[str, float]:
    """Fraction of expected heavy atoms present, per polymer chain (CCD ideal residues, minus OXT)."""
    expected_cache: dict[str, int] = {}
    out: dict[str, float] = {}
    for label_id, ch in chains.items():
        if not ch.polymer:
            continue
        sel = atoms[atoms.chain_id == label_id]
        starts = struc.get_residue_starts(sel)
        have = want = 0
        for s, e in zip(starts, list(starts[1:]) + [sel.array_length()]):
            res = sel.res_name[s]
            if res not in expected_cache:
                ideal = info.residue(res)
                expected_cache[res] = int(np.sum((ideal.element != "H") & (ideal.atom_name != "OXT")))
            have += min(e - s, expected_cache[res])
            want += expected_cache[res]
        out[ch.auth_id] = round(have / want, 4) if want else 0.0
    return out


def build(pdb_id: str, name: str, out_root: Path = OUT) -> dict:
    sources = load_sources()
    entry = sources["entries"][pdb_id]
    organism = entry["organism"]
    palette_keys = load_palette_keys()

    cif, raw = read_cif(pdb_id)
    block = cif.block
    chains = chains_from_block(block, organism)

    atoms = pdbx.get_structure(cif, model=1, use_author_fields=False, altloc="first")
    atoms = atoms[(atoms.element != "H") & (atoms.element != "D") & np.isin(atoms.chain_id, list(chains))]

    chain_ids = list(chains)
    chain_index = {c: i for i, c in enumerate(chain_ids)}
    chain_idx = np.array([chain_index[c] for c in atoms.chain_id], dtype=np.uint16)
    role = np.array([chains[c].role for c in atoms.chain_id])
    hetero = ~np.array([chains[c].polymer for c in atoms.chain_id])

    radii = atom_radii(atoms)
    origin, rot = canonical_frame(atoms.coord.astype(np.float64), role, chain_idx)
    xyz = ((atoms.coord.astype(np.float64) - origin) @ rot.T).astype(np.float32)

    # --- per-atom shading ---------------------------------------------------
    sasa = struc.sasa(atoms, vdw_radii=radii, point_number=SASA_POINTS, ignore_ions=False)
    sasa = np.nan_to_num(sasa, nan=0.0)
    exposed = sasa > 0.0
    ao = ao_from_neighbours(xyz, AO_RADIUS_ATOM, exposed)

    tree = cKDTree(xyz)
    interface = np.zeros(len(xyz), dtype=bool)
    exposed_idx = np.flatnonzero(exposed)
    for i, nbrs in zip(exposed_idx, tree.query_ball_point(xyz[exposed], INTERFACE_CUTOFF)):
        if np.any(chain_idx[nbrs] != chain_idx[i]):
            interface[i] = True

    flags = (
        np.where(exposed, 0, FLAG_BURIED) | np.where(interface, FLAG_INTERFACE, 0) | np.where(hetero, FLAG_HETERO, 0)
    ).astype(np.uint8)
    palette = np.array([palette_keys.index(r) for r in role], dtype=np.uint8)

    l0 = SpherePack(np.column_stack([xyz, radii]).astype(np.float32), palette, ao, flags, chain_idx)

    # --- L1: one bead per residue ---------------------------------------------
    starts = struc.get_residue_starts(atoms)
    ends = np.append(starts[1:], atoms.array_length())
    n_res = len(starts)
    bead_xyz = np.empty((n_res, 3), dtype=np.float32)
    bead_r = np.empty(n_res, dtype=np.float32)
    for k, (s, e) in enumerate(zip(starts, ends)):
        bead_xyz[k] = xyz[s:e].mean(axis=0)
        vol = RESIDUE_VOLUME.get(atoms.res_name[s], (e - s) * HEAVY_ATOM_VOLUME)
        bead_r[k] = BEAD_INFLATION * (3.0 * vol / (4.0 * np.pi)) ** (1.0 / 3.0)
    bead_exposed = np.logical_or.reduceat(exposed, starts)
    bead_interface = np.logical_or.reduceat(interface, starts)
    bead_flags = (
        np.where(bead_exposed, 0, FLAG_BURIED)
        | np.where(bead_interface, FLAG_INTERFACE, 0)
        | np.where(hetero[starts], FLAG_HETERO, 0)
    ).astype(np.uint8)
    l1 = SpherePack(
        np.column_stack([bead_xyz, bead_r]).astype(np.float32),
        palette[starts],
        ao_from_neighbours(bead_xyz, AO_RADIUS_BEAD, bead_exposed),
        bead_flags,
        chain_idx[starts],
    )

    # --- measures (checked against content/facts in tests) ---------------------
    head = np.isin(role, ["f1_alpha", "f1_beta"])
    ring = role == "rotor_c_ring"
    protein = ~hetero
    # F1 has its own pseudo-3-fold axis (normal to the plane of the six α/β centroids),
    # which can be tilted relative to the c-ring axis.
    head_centroids = np.array([xyz[head & (chain_idx == c)].mean(axis=0) for c in np.unique(chain_idx[head])])
    head_center = head_centroids.mean(axis=0)
    f1_axis = np.linalg.svd(head_centroids - head_center)[2][2]
    f1_axis *= np.sign(f1_axis[1]) or 1.0
    rel = xyz[head] - head_center
    head_radial = np.linalg.norm(rel - np.outer(rel @ f1_axis, f1_axis), axis=1) + radii[head]
    ring_radial = np.hypot(xyz[ring, 0], xyz[ring, 2]) + radii[ring]
    measures = {
        "c_ring_subunits": int(len({c for c, r in zip(atoms.chain_id, role) if r == "rotor_c_ring"})),
        "f1_diameter": round(float(2 * np.percentile(head_radial, 99)), 1),
        "f1_axis_tilt_deg": round(float(np.degrees(np.arccos(np.clip(f1_axis[1], -1, 1)))), 1),
        "f1_center_y": round(float(head_center[1]), 1),
        "c_ring_outer_diameter": round(float(2 * np.percentile(ring_radial, 99)), 1),
        "height": round(float((xyz[protein, 1] + radii[protein]).max() - (xyz[protein, 1] - radii[protein]).min()), 1),
        "y_min": round(float((xyz[:, 1] - radii).min()), 1),
        "y_max": round(float((xyz[:, 1] + radii).max()), 1),
        "bounding_radius": round(float(np.linalg.norm(xyz, axis=1).max() + radii.max()), 1),
    }

    # --- provenance ------------------------------------------------------------
    cit = block["citation"]
    revisions = block["pdbx_audit_revision_history"]["revision_date"].as_array()
    meta = {
        "schema": "atlas.molecule/1",
        "id": f"{name}_{pdb_id.lower()}",
        "name": name,
        "units": "angstrom",
        "frame": {
            "description": "origin = c-ring centroid; +Y = rotor axis towards F1; +X = towards subunit a",
            "source_origin": [round(float(v), 3) for v in origin],
            "source_rotation": [[round(float(v), 6) for v in row] for row in rot],
        },
        "source": {
            "pdb_id": pdb_id,
            "title": str(block["struct"]["title"].as_item()).strip(),
            "organism": organism,
            "doi": str(cit["pdbx_database_id_DOI"].as_array()[0]),
            "citation_title": str(cit["title"].as_array()[0]).strip(),
            "year": int(cit["year"].as_array()[0]),
            "revision_date": str(revisions[-1]),
            "sha256": hashlib.sha256(raw).hexdigest(),
            "license": sources["license"],
            "url": f"https://www.rcsb.org/structure/{pdb_id}",
        },
        "palette_keys": palette_keys,
        "chains": [
            {
                "id": ch.auth_id,
                "label_id": ch.label_id,
                "entity": ch.entity_id,
                "description": ch.description,
                "polymer": ch.polymer,
                "role": ch.role,
            }
            for ch in chains.values()
        ],
        "lods": [
            {"level": 0, "file": "l0.spk", "count": len(l0), "method": "measured",
             "detail": "heavy atoms, ProtOr united-atom radii (Tsai et al. 1999)"},
            {"level": 1, "file": "l1.spk", "count": len(l1), "method": "derived",
             "detail": f"residue centroids, volume-matched radius x{BEAD_INFLATION} (Zamyatnin 1972)"},
        ],
        "counts": {
            "heavy_atoms": int(atoms.array_length()),
            "exposed_atoms": int(exposed.sum()),
            "residues": int(n_res),
            "chains": len(chains),
        },
        "measures": measures,
        "completeness": completeness(atoms, chains),
    }

    out_dir = out_root / meta["id"]
    out_dir.mkdir(parents=True, exist_ok=True)
    blobs = {"l0.spk": l0.to_bytes(), "l1.spk": l1.to_bytes()}
    for fname, data in blobs.items():
        (out_dir / fname).write_bytes(data)
    meta["output_sha256"] = {k: hashlib.sha256(v).hexdigest() for k, v in blobs.items()}
    (out_dir / "meta.json").write_text(json.dumps(meta, indent=2) + "\n")
    return meta


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("pdb_id")
    ap.add_argument("--name", required=True)
    ap.add_argument("--out", type=Path, default=OUT)
    args = ap.parse_args()
    meta = build(args.pdb_id.upper(), args.name, args.out)
    print(json.dumps({"id": meta["id"], "counts": meta["counts"], "measures": meta["measures"]}, indent=2))


if __name__ == "__main__":
    main()
