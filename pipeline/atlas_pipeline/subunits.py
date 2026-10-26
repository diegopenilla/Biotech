"""Map PDB entity descriptions to functional roles (palette keys).

Subunit names are a nomenclature trap: mitochondrial δ and ε belong to the
central stalk (rotor), while bacterial/chloroplast δ is a stator subunit and
the mitochondrial equivalent of bacterial δ is OSCP ("subunit O"). Rules are
therefore organism-aware, and anything unmatched raises instead of silently
getting a default colour.
"""

from __future__ import annotations

import re

MITO = "mitochondrial"
BACTERIAL = "bacterial"  # also used for chloroplast (same subunit naming)

# (pattern, role) — first match wins. Patterns run on the lower-cased description.
_COMMON_RULES: list[tuple[str, str]] = [
    (r"\binhibitor\b", "regulator"),
    (r"subunit alpha\b", "f1_alpha"),
    (r"subunit beta\b", "f1_beta"),
    (r"\bgamma\b", "rotor_stalk"),
    (r"subunit c\b|subunit c\d|complex subunit c", "rotor_c_ring"),
    (r"subunit a\b(?!')", "proton_channel"),
    (r"subunit b'|subunit b\b|subunit b\d|complex subunit b", "stator_peripheral"),
]

_MITO_RULES: list[tuple[str, str]] = [
    (r"subunit delta\b", "rotor_stalk"),
    (r"subunit epsilon\b", "rotor_stalk"),
    (r"subunit o\b", "stator_peripheral"),  # OSCP
    (r"subunit d\b", "stator_peripheral"),
    (r"coupling factor 6", "stator_peripheral"),
    (r"protein 8\b|subunit e\b|subunit f\b|subunit g\b|atp5mpl|dapit|subunit j\b|subunit k\b",
     "membrane_accessory"),
]

_BACTERIAL_RULES: list[tuple[str, str]] = [
    (r"\bdelta\b", "stator_peripheral"),
    (r"\bepsilon\b", "rotor_stalk"),
]

# Chemical component id -> role, for non-polymer entities.
LIGAND_ROLES: dict[str, str] = {
    "ATP": "nucleotide",
    "ADP": "nucleotide",
    "ANP": "nucleotide",
    "MG": "ion",
    "PO4": "ion",
    "CDL": "lipid",  # cardiolipin
    "PGT": "lipid",
    "PGW": "lipid",
    "LHG": "lipid",
    "PEE": "lipid",
    "PCW": "lipid",
    "POV": "lipid",
    "3PE": "lipid",
}

IGNORED_COMPONENTS = {"HOH", "DOD"}


def lineage(description: str, organism: str) -> str:
    if MITO in description.lower() or organism in {"bos_taurus", "ovis_aries", "homo_sapiens"}:
        return MITO
    return BACTERIAL


def protein_role(description: str, organism: str) -> str:
    d = description.lower().strip().strip("'\"")
    rules = (_MITO_RULES if lineage(d, organism) == MITO else _BACTERIAL_RULES) + _COMMON_RULES
    for pattern, role in rules:
        if re.search(pattern, d):
            return role
    raise ValueError(f"No role rule for protein entity {description!r} ({organism})")


def ligand_role(comp_id: str, name: str = "") -> str:
    if comp_id in LIGAND_ROLES:
        return LIGAND_ROLES[comp_id]
    n = name.lower()
    if "phosphatidyl" in n or "cardiolipin" in n or "glycerol" in n and "acyl" in n:
        return "lipid"
    raise ValueError(f"No role rule for ligand {comp_id!r} ({name})")
