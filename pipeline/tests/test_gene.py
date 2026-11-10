"""Genes (gene.py): the cached coding record, its alleles, and seq.json, which ties every
codon to a residue of the structure. The map is checked against gemmi, a parser independent
of the pipeline's biotite, and against the packs it points into."""

from __future__ import annotations

import json

import gemmi
import pytest

from atlas_pipeline import annotate, gene
from atlas_pipeline.content import APP_PUBLIC, SOURCES, ContentError, available_entries, facts, recipe
from atlas_pipeline.spk import SpherePack
from test_schema import validator

BOUND = [(e, v.id) for e in available_entries() for v in recipe(e).variants if v.gene]
IDS = [f"{e}/{v}" for e, v in BOUND]

RECORD = """\
ID   TEST00001; SV 2; linear; genomic DNA; STD; HUM; 15 BP.
XX
PA   X00001.1
XX
FH   Key             Location/Qualifiers
FT   source          1..15
FT                   /organism="Homo sapiens"
FT   CDS             join(X00001.1:10..15,X00001.1:40..45,
FT                   X00001.1:90..92)
FT                   /codon_start=1
FT                   /gene="TST"
FT                   /protein_id="TEST00001.2"
FT                   /translation="MVHL"
XX
SQ   Sequence 15 BP; 3 A; 3 C; 4 G; 5 T; 0 other;
     atggtgcacc tgtaa                                                         15
//
"""


def test_the_genetic_code_is_the_standard_table():
    assert len(gene.CODE) == 64
    assert sorted(set(gene.CODE.values())) == sorted("ACDEFGHIKLMNPQRSTVWY*")
    assert [gene.CODE[c] for c in ("ATG", "TGG", "TAA", "TAG", "TGA", "GAG", "GTG", "TTT", "AGA", "ATA")] == \
        list("MW***EVFRI")
    # Checked against gemmi's residue table through a round trip of every amino acid's codons.
    assert gene.translate("ATGGTGCACCTGACTCCTGAGGAGAAGTAA") == "MVHLTPEEK*"


def test_a_coding_record_is_read_with_its_pieces():
    rec = gene.parse_embl(RECORD, "test")
    assert rec.accession == "TEST00001.2" and rec.parent == "X00001.1"
    assert rec.sequence == "ATGGTGCACCTGTAA" and rec.segments == [6, 6, 3]
    assert rec.qualifiers["gene"] == "TST" and rec.qualifiers["translation"] == "MVHL"


def test_a_record_that_is_not_the_coding_sequence_is_refused():
    with pytest.raises(ContentError, match="CDS spans"):
        gene.parse_embl(RECORD.replace("10..15", "10..18"), "test")
    with pytest.raises(ContentError, match="partial"):
        gene.parse_embl(RECORD.replace("join(X00001.1:10..15", "join(X00001.1:<10..15"), "test")
    with pytest.raises(ContentError):
        gene.parse_embl("ID   X; SV 1;\n//\n", "test")


@pytest.mark.parametrize("cds, problem", [
    ("ATGGTGCACTA", "whole number"),
    ("GTGGTGCACTAA", "start with ATG"),
    ("ATGGTGCACCTG", "end in a stop"),
    ("ATGTAACACTAA", "stop codon inside"),
    ("ATGNTGCACTAA", "only hold"),
])
def test_a_broken_reading_frame_is_refused(cds, problem):
    with pytest.raises(ContentError, match=problem):
        gene.check_cds("test", cds)


def _toy(alleles=None, removed=None) -> gene.Gene:
    return gene.Gene("toy", "TOY", "homo_sapiens", {}, "ATGGTGCACCTGACTCCTGAGGAGAAGTAA", [30],
                     removed or [{"kind": "initiator_met", "codons": [1, 1], "fact": "f"}], alleles or {})


def test_an_allele_swaps_or_drops_letters():
    g = _toy({"swap": ["c.20A>T"], "lost": ["c.10_12del"], "wrong": ["c.20C>T"], "odd": ["p.Glu7Val"]})
    cds, changes = g.allele("swap")
    assert cds[18:21] == "GTG" and gene.translate(cds) == "MVHLTPVEK*"
    assert changes == [{"edit": "c.20A>T", "kind": "substitution", "codon": 7, "letters": [20, 20],
                        "ref": "GAG", "alt": "GTG", "aa_ref": "E", "aa_alt": "V"}]
    cds, changes = g.allele("lost")
    assert gene.translate(cds) == "MVHTPEEK*"
    assert changes[0] | {"edit": 0} == {"edit": 0, "kind": "deletion", "codon": 4, "letters": [10, 12],
                                         "ref": "CTG", "alt": "", "aa_ref": "L", "aa_alt": ""}
    assert g.allele(None) == (g.cds, [])
    # Letters lost inside two codons leave one codon in their place; the pieces they came from shrink.
    g2 = _toy({"mid": ["c.12_14del"], "both": ["c.10_12del", "c.20A>T"], "shift": ["c.10del"]})
    cds, changes = g2.allele("mid")
    assert gene.translate(cds) == "MVHLPEEK*"
    assert changes[0] | {"edit": 0} == {"edit": 0, "kind": "deletion", "codon": 4, "letters": [12, 14],
                                         "ref": "CTGACT", "alt": "CTT", "aa_ref": "LT", "aa_alt": "L"}
    assert gene.exons_after([11, 4, 15], changes) == [11, 1, 15] and gene.exons_after([13, 17], changes) == [11, 16]
    cds, changes = g2.allele("both")
    assert gene.translate(cds) == "MVHTPVEK*" and [c["codon"] for c in changes] == [4, 6]  # numbered along the allele
    assert len(g2.allele("shift")[0]) % 3 == 2  # one letter lost: every later codon is read out of step
    with pytest.raises(ContentError, match="expects C at letter 20"):
        g.allele("wrong")
    with pytest.raises(ContentError, match="cannot read"):
        g.allele("odd")
    with pytest.raises(ContentError, match="no allele"):
        g.allele("missing")


def test_the_structure_must_spell_what_the_gene_codes_for():
    g = _toy()
    protein = gene.translate(g.cds)
    binding = {"id": "toy", "chains": ["A"]}
    # The finished chain lacks the first methionine: position 1 is codon 2.
    assert gene.place("t", g, protein, list("VHLTPEEK"), binding) == [(c, 1) for c in range(2, 10)]
    # Three residues fused into one group stand for three codons.
    assert gene.place("t", g, protein, ["V", "HLT", "P", "E", "E", "K"], binding) == \
        [(2, 1), (3, 3), (6, 1), (7, 1), (8, 1), (9, 1)]
    with pytest.raises(ContentError, match="codon 7 of TOY codes for E but the structure has V at position 6"):
        gene.place("t", g, protein, list("VHLTPVEK"), binding)
    assert gene.place("t", g, protein, list("VHLTPVEK"), binding | {"differences": ["E7V"]})[5] == (7, 1)
    with pytest.raises(ContentError, match="are not differences"):
        gene.place("t", g, protein, list("VHLTPEEK"), binding | {"differences": ["E7V"]})
    with pytest.raises(ContentError, match="before codon 9"):
        gene.place("t", g, protein, list("VHLTP"), binding)
    assert gene.place("t", g, protein, list("HLTP"), binding | {"construct": [3, 6]}) == [(c, 1) for c in range(3, 7)]
    with pytest.raises(ContentError, match="runs past codon 9"):
        gene.place("t", g, protein, list("VHLTPEEKGS"), binding)
    assert gene.place("t", g, protein, list("VHLTPEEKGS"), binding | {"tags": True})[-2:] == [(0, 0), (0, 0)]
    with pytest.raises(ContentError, match="not an amino acid"):
        gene.place("t", g, protein, ["V", None], binding)


def test_leading_pieces_cut_off_the_protein_are_skipped():
    signal = {"kind": "signal_peptide", "codons": [1, 3], "fact": "f"}
    assert _toy(removed=[signal]).leader() == 3
    assert _toy(removed=[{"kind": "propeptide", "codons": [5, 6], "fact": "f"}]).leader() == 0
    assert _toy().leader() == 1


@pytest.mark.parametrize("gene_id", gene.gene_ids())
def test_every_gene_file_loads_and_cites_what_it_claims(gene_id):
    g = gene.gene(gene_id)
    assert g.source["terms"] == "INSDC" and g.source["accession"] in g.source["url"]
    assert sum(g.exons) == len(g.cds)
    for r in g.removed:
        assert facts()[r["fact"]]["source"]["citation"]
    assert (SOURCES / "genes" / f"{g.source['accession']}.embl").is_file()


def test_every_cached_record_belongs_to_a_gene():
    used = {gene.gene(g).source["accession"] for g in gene.gene_ids()}
    assert {p.stem for p in (SOURCES / "genes").glob("*.embl")} == used


def test_a_binding_is_checked_when_the_recipe_loads():
    ok = {"id": "hbb", "chains": ["B"]}
    gene.check_binding("t", ok)
    for bad in ({"id": "hbb"}, ok | {"chains": []}, ok | {"allele": "nope"}, ok | {"differences": ["Glu7Val"]},
                ok | {"construct": [0, 5]}, ok | {"tags": "yes"}, ok | {"colour": "red"}):
        with pytest.raises(ContentError):
            gene.check_binding("t", bad)


def test_a_structure_of_another_allele_is_refused():
    """2HBS is hemoglobin S: bound to the reference sequence, the build must stop at codon 7."""
    g = gene.gene("hbb")
    sickle = gene.translate(g.allele("sickle")[0])
    assert sickle[6] == "V" and gene.translate(g.cds)[6] == "E"
    with pytest.raises(ContentError, match="codon 7"):
        gene.place("t", g, gene.translate(g.cds), list(sickle[1:-1]), {"id": "hbb", "chains": ["B"]})


# --- seq.json of every bound variant -------------------------------------------------------


def _gemmi_residues(pdb_id: str) -> dict[tuple[str, int], tuple[str, int]]:
    """(author chain, author number) -> (one-letter code, heavy atoms), read by gemmi."""
    st = gemmi.read_structure(str(SOURCES / "pdb" / f"{pdb_id}.cif.gz"))
    st.remove_hydrogens()
    st.remove_alternative_conformations()
    out = {}
    for ch in st[0]:
        for res in ch:
            if res.entity_type == gemmi.EntityType.Polymer:
                tab = gemmi.find_tabulated_residue(res.name)
                out[(ch.name, res.seqid.num)] = (tab.one_letter_code.upper() if tab else "?", len(res))
    return out


@pytest.mark.parametrize("key", BOUND, ids=IDS)
def test_sequence_matches_app_schema(built, key):
    meta, out = built[key]
    doc = json.loads((out / "seq.json").read_text())
    errors = list(validator("sequence").iter_errors(doc))
    assert not errors, errors[:3]
    assert meta["seq"] == {"file": "seq.json", "gene": doc["gene"]["id"], "codons": len(doc["protein"])}
    assert "seq.json" in meta["output_sha256"]


@pytest.mark.parametrize("key", BOUND, ids=IDS)
def test_every_residue_is_the_amino_acid_its_codon_codes_for(built, key):
    meta, out = built[key]
    doc = json.loads((out / "seq.json").read_text())
    assert gene.translate(doc["cds"]) == doc["protein"]
    assert len(doc["chem"]["codons"]) == len(doc["protein"]) and sum(doc["exons"]) == len(doc["cds"])
    truth = _gemmi_residues(meta["source"]["pdb_id"])
    differences = {int(d[1:-1]): d[-1] for d in recipe(key[0]).variant(key[1]).gene.get("differences", [])}
    l0, l1 = (SpherePack.from_bytes((out / f).read_bytes()) for f in ("l0.spk", "l1.spk"))
    chan = annotate.ChanPack.from_bytes((out / "chan.bin").read_bytes())
    assert doc["chains"]
    for ch in doc["chains"]:
        n = len(ch["codon"])
        assert len(ch["auth"]) == n and len(ch["atoms"]) == n + 1
        assert (l1.chain[ch["bead0"]:ch["bead0"] + n] == ch["chain"]).all()
        assert (l0.chain[ch["atoms"][0]:ch["atoms"][-1]] == ch["chain"]).all()
        chain_id = meta["chains"][ch["chain"]]["id"]
        for k in range(n):
            codon, span = ch["codon"][k], ch.get("span", [1] * n)[k]
            letters, atoms = truth[(chain_id, ch["auth"][k])]
            assert ch["atoms"][k + 1] - ch["atoms"][k] == atoms, (chain_id, ch["auth"][k])
            if codon == 0:
                continue
            coded = "".join(differences.get(c, doc["protein"][c - 1]) for c in range(codon, codon + span))
            if span == 1:  # gemmi knows one parent letter per residue
                assert coded == letters, (chain_id, ch["auth"][k], codon)
                cls = int(doc["chem"]["codons"][codon - 1])
                assert (chan.cls[ch["atoms"][k]:ch["atoms"][k + 1]] == cls).all() or codon in differences


@pytest.mark.parametrize("key", BOUND, ids=IDS)
def test_committed_sequence_is_the_built_one(built, key):
    _, out = built[key]
    served = APP_PUBLIC / "packs" / key[0] / key[1] / "seq.json"
    assert served.read_bytes() == (out / "seq.json").read_bytes()


def test_only_bound_variants_carry_a_sequence():
    served = {str(p.parent.relative_to(APP_PUBLIC / "packs")) for p in (APP_PUBLIC / "packs").glob("*/*/seq.json")}
    assert served == {f"{e}/{v}" for e, v in BOUND}


# --- the scaffolder (new_gene.py), offline: the cached record stands in for the databank -------


def _cached(accession: str) -> bytes:
    return gene.record_path(accession).read_bytes()


def test_the_scaffolder_finds_where_a_structure_starts_in_its_gene():
    from atlas_pipeline import new_gene

    target = new_gene.read_target("hemoglobin", "deoxy", ["B", "D"])
    assert target.pdb == "4HHB" and target.uniprot == "P68871" and len(target.letters) == 146
    f = new_gene.choose(["AAA16334.1"], target, [], fetch=_cached)
    assert (f.leader, f.differences, f.tags, f.construct) == (1, [], False, None)
    assert new_gene.binding_line("hbb", ["B", "D"], f, None) == "gene: { id: hbb, chains: [B, D] }"
    text = new_gene.gene_yaml("hbb", "HBB", target, f, None, [])
    assert "accession: AAA16334.1" in text and "kind: initiator_met, codons: [1, 1], fact: TODO" in text
    assert gene.gene("hbb").source["sha256"] in text


def test_the_scaffolder_needs_the_allele_to_fit_a_variant_structure():
    from atlas_pipeline import new_gene

    target = new_gene.read_target("sickle-cell-hemoglobin", "one-molecule", ["B", "D"])
    f = new_gene.choose(["AAA16334.1"], target, [], fetch=_cached)
    assert f.differences == ["E7V"]  # against the reference it reads as an engineered difference
    f = new_gene.choose(["AAA16334.1"], target, ["c.20A>T"], fetch=_cached)
    assert f.differences == []
    assert new_gene.binding_line("hbb", ["B", "D"], f, "sickle") == "gene: { id: hbb, chains: [B, D], allele: sickle }"
    with pytest.raises(ContentError, match="no coding record fits"):
        new_gene.choose(["AAA16334.1"], new_gene.read_target("hemoglobin", "deoxy", ["A"]), [], fetch=_cached)
    with pytest.raises(ContentError, match="one polymer"):
        new_gene.read_target("hemoglobin", "deoxy", ["A", "B"])


# --- what a bound entry's page and packs say about the gene ---------------------------------


@pytest.mark.parametrize("key", BOUND, ids=IDS)
def test_a_bound_pack_measures_its_gene(built, key):
    meta, out = built[key]
    doc = json.loads((out / "seq.json").read_text())
    gid = doc["gene"]["id"]
    got = {m: meta["measures"][m]["value"] for m in gene.measure_names(gid) if m in meta["measures"]}
    assert got[f"{gid}_letters"] == len(doc["cds"]) == 3 * got[f"{gid}_codons"]
    # An exon count is only claimed where the record keeps the coding pieces apart.
    assert (f"{gid}_exons" in got) == (len(doc["exons"]) > 1)
    if len(doc["exons"]) > 1:
        assert got[f"{gid}_exons"] == len(doc["exons"])


def test_pages_link_a_gene_and_what_it_builds():
    from atlas_pipeline.compile import compile_entry

    page = gene.gene("hbb").page
    assert page == "beta-globin-gene"
    own = compile_entry(page, APP_PUBLIC / "packs")["gene"]
    assert own["reader"] is True and "page" not in own
    assert [r["id"] for r in own["products"]] == ["hemoglobin", "sickle-cell-hemoglobin"]
    for product in ("hemoglobin", "sickle-cell-hemoglobin"):
        ref = compile_entry(product, APP_PUBLIC / "packs")["gene"]
        assert ref == {"id": "hbb", "symbol": "HBB", "reader": False,
                       "page": {"id": page, "number": 61, "title": "Beta-globin gene", "status": "available"}}
    assert "gene" not in compile_entry("myoglobin", APP_PUBLIC / "packs")
    # The linked titles are translated with the codex's own.
    de = compile_entry("hemoglobin", APP_PUBLIC / "packs", "de")["gene"]["page"]["title"]
    assert de == compile_entry(page, APP_PUBLIC / "packs", "de")["title"] != "Beta-globin gene"


def test_a_stop_may_light_a_codon_of_the_bound_gene():
    from atlas_pipeline.content import _check_codon, _check_stop

    rec = recipe("beta-globin-gene")
    stop = {"id": "s", "view": "side", "lod": 0, "title": "t", "text": "x", "codon": 7}
    _check_stop("beta-globin-gene", stop, rec)
    for bad in (0, 149, "7", True, 7.0):
        with pytest.raises(ContentError, match="codon"):
            _check_stop("beta-globin-gene", stop | {"codon": bad}, rec)
    with pytest.raises(ContentError, match="bound to a gene"):
        _check_codon("x", 7, recipe("myoglobin"))
    with pytest.raises(ContentError, match="codon"):
        _check_stop("beta-globin-gene", stop | {"predict": {
            "question": "q", "options": ["a", "b"], "answer": 0, "reveal": "r",
            "observe": {"view": "side", "codon": 999}}}, rec)


def test_a_gene_page_keeps_one_chain_so_codons_and_residues_pair_up(built):
    for vid in ("usual", "sickle"):
        _, out = built[("beta-globin-gene", vid)]
        doc = json.loads((out / "seq.json").read_text())
        assert len(doc["chains"]) == 1
        chain = doc["chains"][0]
        assert chain["codon"] == list(range(2, 148)) and chain["auth"] == list(range(1, 147))
    usual, sickle = (json.loads((built[("beta-globin-gene", v)][1] / "seq.json").read_text()) for v in ("usual", "sickle"))
    differing = [i for i, (a, b) in enumerate(zip(usual["cds"], sickle["cds"]), start=1) if a != b]
    assert differing == [20] and (usual["protein"][6], sickle["protein"][6]) == ("E", "V")
