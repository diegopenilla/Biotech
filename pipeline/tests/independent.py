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
