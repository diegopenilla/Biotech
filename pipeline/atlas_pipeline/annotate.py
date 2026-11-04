"""Per-atom and per-residue annotations that ride alongside the sphere packs:

    units     which piece of a "take apart" each chain instance belongs to (meta.json chains[i].unit)
    trace.bin per polymer residue: guide atoms into l0 + secondary structure (cartoon / backbone view)
    chan.bin  per l0 atom: element and residue class (the "colour by" lenses)

Everything here is integer arithmetic on coordinates rounded to milli-Ångström (exact for
deposited mmCIF coordinates, which have three decimals), so the bytes are the same on
every platform: no BLAS, no transcendental functions, no float reductions.

trace.bin (little-endian):
    char[4]  magic  b"SPT1"
    uint32   version (=1)
    uint32   count               residues
    uint32   reserved (=0)
    int32    guide[count*4]      l0 atom indices, -1 = absent
                                 protein:    CA, C, O, N
                                 nucleotide: P, C1', far base atom (purine N1, pyrimidine N3),
                                             major-groove base atom (purine N7, pyrimidine C5)
    uint8    attr[count*4]       kind (0 coil, 1 helix, 2 strand, 3 nucleotide),
                                 flags (bit0 = break: a new segment starts here),
                                 leaf part index, role index (as in l0.spk)

chan.bin (little-endian):
    char[4]  magic  b"SPC1"
    uint32   version (=1)
    uint32   count               atoms, in l0 order
    uint32   reserved (=0)
    uint8    chan[count*2]       atomic number (0 = unknown), residue class (index into meta.chan.classes)
    (zero padding to a multiple of 4 bytes)
"""

from __future__ import annotations

import struct
from dataclasses import dataclass

import numpy as np
from scipy.spatial import cKDTree

HEADER = struct.Struct("<4sIII")

# --- trace ---------------------------------------------------------------------------

TRACE_MAGIC = b"SPT1"
TRACE_VERSION = 1
KIND_COIL, KIND_HELIX, KIND_STRAND, KIND_NUCLEOTIDE = 0, 1, 2, 3
TRACE_BREAK = 1
PROTEIN_GUIDES = ("CA", "C", "O", "N")
# Consecutive guide atoms farther apart than this start a new segment (mÅ). A trans peptide
# spans 3.8 Å Cα–Cα (up to 4.3 Å in older, looser models); successive phosphates 5.5–7.5 Å.
MAX_STEP_MA = {"protein": 4600, "nucleotide": 8000}


@dataclass
class TracePack:
    guide: np.ndarray  # (N, 4) int32
    kind: np.ndarray  # (N,) uint8
    flags: np.ndarray  # (N,) uint8
    part: np.ndarray  # (N,) uint8
    role: np.ndarray  # (N,) uint8

    def __len__(self) -> int:
        return len(self.kind)

    def to_bytes(self) -> bytes:
        attr = np.stack([self.kind, self.flags, self.part, self.role], axis=1).astype(np.uint8)
        return (HEADER.pack(TRACE_MAGIC, TRACE_VERSION, len(self), 0)
                + np.ascontiguousarray(self.guide, dtype="<i4").tobytes() + attr.tobytes())

    @classmethod
    def from_bytes(cls, data: bytes) -> "TracePack":
        magic, version, n, _ = HEADER.unpack_from(data, 0)
        if magic != TRACE_MAGIC or version != TRACE_VERSION:
            raise ValueError("Not an SPT1 trace")
        guide = np.frombuffer(data, "<i4", n * 4, HEADER.size).reshape(n, 4)
        attr = np.frombuffer(data, np.uint8, n * 4, HEADER.size + n * 16).reshape(n, 4)
        return cls(guide, attr[:, 0], attr[:, 1], attr[:, 2], attr[:, 3])


def _rows(block, category: str, cols: list[str]) -> list[tuple[str, ...]]:
    """Rows of a category; a column the file lacks reads as "?"."""
    if category not in block:
        return []
    cat = block[category]
    n = cat.row_count
    return list(zip(*(cat[c].as_array().tolist() if c in cat else ["?"] * n for c in cols)))


# pdbx_PDB_helix_class 1–5 are right-handed (α, ω, π, γ, 3₁₀); 6–10 are left-handed, the 2.7
# ribbon and polyproline (collagen's strands), which a helix ribbon would misrepresent.
RIGHT_HANDED_CLASSES = {"1", "2", "3", "4", "5", "?", "."}


def is_ribbon_helix(conf_type: str, helix_class: str) -> bool:
    return (conf_type == "HELX_P" or conf_type.startswith("HELX_RH")) and helix_class in RIGHT_HANDED_CLASSES


def _span_set(rows) -> set[tuple[str, int]]:
    out = set()
    for asym, beg, end_asym, end in rows:
        if asym != end_asym or not beg.lstrip("-").isdigit() or not end.lstrip("-").isdigit():
            continue
        out |= {(asym, s) for s in range(int(beg), int(end) + 1)}
    return out


def deposited_secondary_structure(block) -> tuple[set, set, bool]:
    """(label_asym_id, label_seq_id) of residues in deposited helices and strands, and whether
    the file deposits any. Right-handed helices only (is_ribbon_helix); a strand wins where
    a residue is in both."""
    conf = _rows(block, "struct_conf", ["conf_type_id", "pdbx_PDB_helix_class", "beg_label_asym_id",
                                        "beg_label_seq_id", "end_label_asym_id", "end_label_seq_id"])
    sheet = _rows(block, "struct_sheet_range", ["beg_label_asym_id", "beg_label_seq_id",
                                                "end_label_asym_id", "end_label_seq_id"])
    helix = _span_set(r[2:] for r in conf if is_ribbon_helix(r[0], r[1]))
    return helix, _span_set(sheet), bool(conf or sheet)


def _milli(coord: np.ndarray) -> np.ndarray:
    return np.rint(np.asarray(coord, dtype=np.float64) * 1000.0).astype(np.int64)


def build_trace(atoms, starts: np.ndarray, ends: np.ndarray, hetero: np.ndarray, chain_idx: np.ndarray,
                part: np.ndarray, role_idx: np.ndarray, link: list[str], block) -> tuple[TracePack, str]:
    """One record per polymer residue that has a backbone guide atom. `link` is each residue's
    chemical-component link type (biotite.structure.info.link_type)."""
    helix, strand, deposited = deposited_secondary_structure(block)
    mxyz = _milli(atoms.coord)
    guides, kinds, flags, parts, roles = [], [], [], [], []
    prev = None  # (instance, seq, polymer type, anchor atom)
    any_protein = False
    for k, (s, e) in enumerate(zip(starts.tolist(), ends.tolist())):
        if hetero[s]:
            continue
        names = {n: s + i for i, n in reversed(list(enumerate(atoms.atom_name[s:e].tolist())))}
        lt = link[k].upper()
        if "PEPTIDE" in lt or ("CA" in names and "DNA" not in lt and "RNA" not in lt):
            ptype = "protein"
            g = [names.get(n, -1) for n in PROTEIN_GUIDES]
            if g[0] < 0:
                continue
        elif "C1'" in names or "P" in names:
            ptype = "nucleotide"
            purine = "N9" in names
            g = [names.get("P", -1), names.get("C1'", -1),
                 names.get("N1" if purine else "N3", -1), names.get("N7" if purine else "C5", -1)]
        else:
            continue
        asym, seq = str(atoms.chain_id[s]), int(atoms.res_id[s])
        if ptype == "nucleotide":
            kind = KIND_NUCLEOTIDE
        else:
            any_protein = True
            kind = KIND_STRAND if (asym, seq) in strand else KIND_HELIX if (asym, seq) in helix else KIND_COIL
        anchor = g[0] if g[0] >= 0 else g[1]
        brk = True
        if prev is not None and prev[0] == int(chain_idx[s]) and prev[1] + 1 == seq and prev[2] == ptype:
            if prev[3] >= 0 and anchor >= 0:
                d = mxyz[anchor] - mxyz[prev[3]]
                brk = int(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]) > MAX_STEP_MA[ptype] ** 2
        prev = (int(chain_idx[s]), seq, ptype, anchor)
        guides.append(g)
        kinds.append(kind)
        flags.append(TRACE_BREAK if brk else 0)
        parts.append(int(part[s]))
        roles.append(int(role_idx[s]))
    trace = TracePack(np.array(guides, dtype=np.int32).reshape(-1, 4), np.array(kinds, dtype=np.uint8),
                      np.array(flags, dtype=np.uint8), np.array(parts, dtype=np.uint8),
                      np.array(roles, dtype=np.uint8))
    return trace, ("deposited" if deposited and any_protein else "none")


# --- chan ----------------------------------------------------------------------------

CHAN_MAGIC = b"SPC1"
CHAN_VERSION = 1
# Residue classes, in chan.bin order; each is a palette key (content/palette.yaml).
CLASSES = ("chem_hydrophobic", "chem_polar", "chem_charged", "chem_nucleotide", "chem_ligand")
CLASS_HYDROPHOBIC, CLASS_POLAR, CLASS_CHARGED, CLASS_NUCLEOTIDE, CLASS_LIGAND = range(5)
# Hydropathy index (Kyte & Doolittle 1982, J Mol Biol 157:105, table 2), ×10 to stay integer.
HYDROPATHY = {
    "I": 45, "V": 42, "L": 38, "F": 28, "C": 25, "M": 19, "A": 18, "G": -4, "T": -7, "S": -8,
    "W": -9, "Y": -13, "P": -16, "H": -32, "E": -35, "Q": -35, "D": -35, "N": -35, "K": -39, "R": -45,
}
CHARGED = {"D", "E", "K", "R"}  # side chains ionised at pH 7

ELEMENTS = (
    "H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr "
    "Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm "
    "Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U"
).split()
ATOMIC_NUMBER = {sym.upper(): z for z, sym in enumerate(ELEMENTS, start=1)}


def amino_acid_class(one_letter: str) -> int:
    if one_letter in CHARGED:
        return CLASS_CHARGED
    return CLASS_HYDROPHOBIC if HYDROPATHY.get(one_letter, 0) > 0 else CLASS_POLAR


@dataclass
class ChanPack:
    element: np.ndarray  # (N,) uint8 atomic number
    cls: np.ndarray  # (N,) uint8 residue class

    def __len__(self) -> int:
        return len(self.element)

    def to_bytes(self) -> bytes:
        body = (HEADER.pack(CHAN_MAGIC, CHAN_VERSION, len(self), 0)
                + np.stack([self.element, self.cls], axis=1).astype(np.uint8).tobytes())
        return body + b"\0" * (-len(body) % 4)

    @classmethod
    def from_bytes(cls, data: bytes) -> "ChanPack":
        magic, version, n, _ = HEADER.unpack_from(data, 0)
        if magic != CHAN_MAGIC or version != CHAN_VERSION:
            raise ValueError("Not an SPC1 channel file")
        a = np.frombuffer(data, np.uint8, n * 2, HEADER.size).reshape(n, 2)
        return cls(a[:, 0], a[:, 1])


def build_chan(atoms, starts: np.ndarray, ends: np.ndarray, hetero: np.ndarray, link: list[str],
               one_letter: list[str | None]) -> ChanPack:
    element = np.array([ATOMIC_NUMBER.get(e.upper(), 0) for e in atoms.element.tolist()], dtype=np.uint8)
    cls = np.empty(atoms.array_length(), dtype=np.uint8)
    for k, (s, e) in enumerate(zip(starts.tolist(), ends.tolist())):
        lt = link[k].upper()
        if hetero[s]:
            c = CLASS_LIGAND
        elif "DNA" in lt or "RNA" in lt:
            c = CLASS_NUCLEOTIDE
        else:
            c = amino_acid_class(one_letter[k] or "")
        cls[s:e] = c
    return ChanPack(element, cls)


# --- units ---------------------------------------------------------------------------

CONTACT_MA = 4500  # heavy atoms within 4.5 Å are in contact


def _near(tree: cKDTree, pts: np.ndarray, radius: float) -> np.ndarray:
    hits = tree.query_ball_point(pts, radius)
    return np.unique(np.concatenate([np.asarray(h, dtype=np.int64) for h in hits] + [np.empty(0, np.int64)]))


def assign_units(atoms, chain_idx: np.ndarray, polymer_instance: list[bool]) -> list[int]:
    """Unit per chain instance. Each polymer instance is its own unit (numbered in instance order);
    a hetero instance joins the polymer instance it has the most atom contacts with (ties: the
    lower instance), or, touching none, the one with the nearest atom."""
    n_inst = len(polymer_instance)
    poly_ids = [i for i in range(n_inst) if polymer_instance[i]]
    unit = [-1] * n_inst
    for u, i in enumerate(poly_ids):
        unit[i] = u
    if not poly_ids:
        return list(range(n_inst))
    mxyz = _milli(atoms.coord)
    is_poly = np.array(polymer_instance)[chain_idx]
    poly_atoms = np.flatnonzero(is_poly)
    tree = cKDTree(mxyz[poly_atoms].astype(np.float64))
    for h in range(n_inst):
        if polymer_instance[h]:
            continue
        hat = np.flatnonzero(chain_idx == h)
        pts = mxyz[hat].astype(np.float64)
        # The k-d tree only proposes candidates (with a margin); integer distances decide.
        radius = CONTACT_MA + 10
        cand = _near(tree, pts, radius)
        if len(cand) == 0:  # touching nothing: widen to the nearest polymer atom
            radius = float(tree.query(pts)[0].min()) + 10
            cand = _near(tree, pts, radius)
        cat = poly_atoms[cand]
        diff = mxyz[hat][:, None, :] - mxyz[cat][None, :, :]
        d2 = (diff * diff).sum(axis=2)  # exact int64
        inst = np.broadcast_to(chain_idx[cat].astype(np.int64), d2.shape)
        pair = d2 <= CONTACT_MA * CONTACT_MA  # a contact: a (hetero atom, polymer atom) pair within the cutoff
        if pair.any():
            host = int(np.argmax(np.bincount(inst[pair], minlength=n_inst)))  # first maximum: lower instance
        else:
            host = int(inst[d2 == d2.min()].min())
        unit[h] = unit[host]
    return unit
