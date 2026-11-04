"""Reference values computed with gemmi, a parser independent of the pipeline's biotite."""

from __future__ import annotations

import gemmi

from atlas_pipeline.content import SOURCES


def independent_heavy_atoms(pdb_id: str, assembly: str | None = None, chains: list[str] | None = None) -> int:
    """Heavy atoms (first altloc, no water) of model 1 as deposited, or of a biological assembly."""
    st = gemmi.read_structure(str(SOURCES / "pdb" / f"{pdb_id}.cif.gz"))
    st.remove_hydrogens()
    st.remove_alternative_conformations()
    model = st[0]
    if assembly:  # before dropping waters: the assembly's chain list still names them
        gen = next(a for a in st.assemblies if a.name == assembly)
        model = gemmi.make_assembly(gen, model, gemmi.HowToNameCopiedChain.AddNumber)
    return sum(1 for ch in model if chains is None or ch.name in chains
               for res in ch if not res.is_water() for _ in res)


def independent_trace_kinds(pdb_id: str, label_asym: str) -> list[int]:
    """Secondary-structure kind per polymer residue of one chain (by label_asym_id), from gemmi's
    reading of the mmCIF: 0 coil, 1 helix (right-handed struct_conf rows), 2 strand
    (struct_sheet_range; wins over a helix), 3 nucleotide."""
    path = str(SOURCES / "pdb" / f"{pdb_id}.cif.gz")
    block = gemmi.cif.read(path).sole_block()

    def spans(prefix: str, typed: bool) -> set[tuple[str, int]]:
        cols = (["conf_type_id", "?pdbx_PDB_helix_class"] if typed else []) + [
            "beg_label_asym_id", "beg_label_seq_id", "end_label_asym_id", "end_label_seq_id"]
        out = set()
        for row in block.find(prefix, cols):
            vals = [row[i] if row.has(i) else "?" for i in range(len(cols))]
            if typed:  # right-handed helices: classes 1-5 (or no class given)
                kind, cls, vals = vals[0], vals[1], vals[2:]
                if not (kind == "HELX_P" or kind.startswith("HELX_RH")) or cls not in {"1", "2", "3", "4", "5", "?", "."}:
                    continue
            a, b, a2, e = vals
            if a == a2 and b.lstrip("-").isdigit() and e.lstrip("-").isdigit():
                out |= {(a, s) for s in range(int(b), int(e) + 1)}
        return out

    helix, strand = spans("_struct_conf.", True), spans("_struct_sheet_range.", False)
    st = gemmi.read_structure(path)
    kinds, seen = [], set()
    for ch in st[0]:
        for res in ch:
            if res.subchain != label_asym or res.label_seq is None or res.label_seq in seen:
                continue
            names = {a.name for a in res}
            tab = gemmi.find_tabulated_residue(res.name)
            if "CA" in names and not (tab and tab.is_nucleic_acid()):
                key = (label_asym, res.label_seq)
                kinds.append(2 if key in strand else 1 if key in helix else 0)
            elif "C1'" in names or "P" in names:
                kinds.append(3)
            else:
                continue
            seen.add(res.label_seq)
    return kinds
