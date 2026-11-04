"""Generic fidelity tests, run for every variant of every available codex entry.

Each assertion compares pipeline output against an independent source: the gemmi
parser, the cited fact sheet, a CPU rasterisation, or geometric invariants.
"""

from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path

import numpy as np
import pytest
from scipy.spatial import cKDTree
from skimage.draw import polygon as fill_polygon

from atlas_pipeline import annotate, ink
from atlas_pipeline.build_molecule import build_variant
from atlas_pipeline.compile import compile_entry, compile_index, expected_outputs
from atlas_pipeline.content import (
    APP_PUBLIC, ContentError, _check_sourced, available_entries, compiled_locales, entry_text, facts, why_lines,
    palette_colors, recipe,
)
from atlas_pipeline.spk import FLAG_BURIED, FLAG_BURIED_UNIT, SpherePack
from independent import independent_heavy_atoms, independent_trace_kinds

VARIANTS = [(e, v.id) for e in available_entries() for v in recipe(e).variants]
IDS = [f"{e}/{v}" for e, v in VARIANTS]


@pytest.fixture(scope="session")
def built(tmp_path_factory) -> dict[tuple[str, str], tuple[dict, Path]]:
    out = tmp_path_factory.mktemp("packs")
    return {(e, v): (build_variant(e, v, out), out / e / v) for e, v in VARIANTS}


@pytest.fixture(scope="session")
def packs_root(built) -> Path:
    return next(iter(built.values()))[1].parent.parent


def load_pack(path: Path) -> SpherePack:
    return SpherePack.from_bytes(path.read_bytes())


@pytest.mark.parametrize("key", VARIANTS, ids=IDS)
def test_heavy_atom_count_matches_independent_parser(built, key):
    meta, out = built[key]
    src = meta["source"]
    expected = independent_heavy_atoms(src["pdb_id"], (src["assembly"] or {}).get("id"), src["chain_selection"])
    assert meta["counts"]["heavy_atoms"] == expected
    assert len(load_pack(out / "l0.spk")) == expected


@pytest.mark.parametrize("key", VARIANTS, ids=IDS)
def test_every_atom_has_exactly_one_part_and_a_palette_role(built, key):
    meta, out = built[key]
    pack = load_pack(out / "l0.spk")
    assert set(meta["roles"]) <= set(palette_colors())
    assert pack.role.max() < len(meta["roles"])
    assert pack.part.max() < len(meta["parts"])
    counts = np.bincount(pack.part, minlength=len(meta["parts"]))
    assert counts.tolist() == [p["atoms"] for p in meta["parts"]]
    assert counts.sum() == meta["counts"]["heavy_atoms"]


def _expected(fact: dict, organism: str):
    if "by_organism" in fact:
        entry = fact["by_organism"].get(organism)
        return None if entry is None else (entry["value"], 0.0)
    return (fact["value"], fact.get("tolerance", 0.0)) if "value" in fact else None


@pytest.mark.parametrize("key", VARIANTS, ids=IDS)
def test_measures_match_cited_facts(built, key):
    meta, _ = built[key]
    checked = 0
    for fid, fact in facts().items():
        m = fact.get("measure")
        if not m or m not in meta["measures"]:
            continue
        exp = _expected(fact, meta["source"]["organism"])
        if exp is None:
            continue
        value, tol = exp
        got = meta["measures"][m]["value"]
        assert abs(got - value) <= value * tol, f"{fid}: model {got} vs literature {value} (±{tol:.0%})"
        checked += 1
    if key[0] == "atp-synthase":
        assert checked >= 2, "ATP synthase must be checked against c-ring and F1 facts"


@pytest.mark.parametrize("key", VARIANTS, ids=IDS)
def test_canonical_frame(built, key):
    meta, out = built[key]
    pack = load_pack(out / "l0.spk")
    xyz = pack.xyzr[:, :3].astype(np.float64)
    frame = recipe(key[0]).frame
    pid = [p["id"] for p in meta["parts"]]

    def sel(names):
        return np.isin(pack.part, [pid.index(n) for n in names if n in pid])

    if frame["strategy"] == "ring_axis":
        ring = sel([frame["ring"]])
        cents = np.array([xyz[ring & (pack.chain == c)].mean(axis=0) for c in np.unique(pack.chain[ring])])
        assert np.linalg.norm(cents.mean(axis=0)) < 0.5, "ring centre not at origin"
        assert np.abs(cents[:, 1]).max() < 3.0, "ring subunits not in the y=0 plane"
        assert xyz[sel(frame["up_toward"])][:, 1].mean() > 20.0, "up parts not on +Y"
        side = next(n for n in frame["x_toward"] if n in pid and sel([n]).any())
        s = xyz[sel([side])].mean(axis=0)
        assert s[0] > 0 and abs(s[2]) < 1.0, f"{side} not on +X"
    else:
        assert np.linalg.norm(xyz.mean(axis=0)) < 0.5, "centroid not at origin"
        if "up_toward" in frame:
            assert xyz[sel(frame["up_toward"])][:, 1].mean() > xyz[sel(frame["up_from"])][:, 1].mean()


def test_spk_roundtrip_and_v1_compat(built):
    _, out = built[VARIANTS[0]]
    data = (out / "l0.spk").read_bytes()
    assert len(data) % 4 == 0
    assert SpherePack.from_bytes(data).to_bytes() == data
    v1 = bytearray(data)
    v1[4:8] = (1).to_bytes(4, "little")
    assert not SpherePack.from_bytes(bytes(v1)).part.any()


@pytest.mark.parametrize("key", VARIANTS, ids=IDS)
def test_residue_beads_envelope_atoms(built, key):
    """L1 must stand in for L0 at distance: exposed atom surfaces stay close to the bead union."""
    _, out = built[key]
    l0, l1 = load_pack(out / "l0.spk"), load_pack(out / "l1.spk")
    atoms = l0.xyzr[(l0.flags & FLAG_BURIED) == 0]
    dist, idx = cKDTree(l1.xyzr[:, :3]).query(atoms[:, :3], k=8)
    protrusion = np.min(dist - l1.xyzr[idx, 3], axis=1) + atoms[:, 3]
    assert np.percentile(protrusion, 95) < 2.5, np.percentile(protrusion, 95)
    assert l1.part.max() < 255


@pytest.mark.parametrize("key", VARIANTS, ids=IDS)
def test_label_anchors_sit_on_their_part(built, key):
    meta, out = built[key]
    pack = load_pack(out / "l0.spk")
    tree = cKDTree(pack.xyzr[:, :3])
    for k, p in enumerate(meta["parts"]):
        if not p["atoms"]:
            continue
        assert p["anchors"], p["id"]
        for a in p["anchors"]:
            d, i = tree.query(a[:3])
            assert d < 0.01 and pack.part[i] == k, p["id"]
            assert abs(np.linalg.norm(a[3:]) - 1.0) < 0.02


@pytest.mark.parametrize("key", VARIANTS, ids=IDS)
def test_buried_in_piece_implies_buried(built, key):
    """Bit 3 (buried within its part ∩ chain instance) implies bit 0 (buried in the whole):
    a piece on its own can only expose more."""
    meta, out = built[key]
    for lod in ("l0.spk", "l1.spk"):
        flags = load_pack(out / lod).flags
        unit_buried, buried = (flags & FLAG_BURIED_UNIT) != 0, (flags & FLAG_BURIED) != 0
        assert not (unit_buried & ~buried).any(), lod
        assert unit_buried.sum() <= buried.sum()
    if meta["counts"]["chains"] > 1 and meta["counts"]["heavy_atoms"] > 1000:
        flags = load_pack(out / "l0.spk").flags
        assert ((flags & FLAG_BURIED_UNIT) == 0).sum() > ((flags & FLAG_BURIED) == 0).sum(), \
            "separate pieces should show atoms the assembly hides"


@pytest.mark.parametrize("key", VARIANTS, ids=IDS)
def test_units_follow_chains_and_contacts(built, key):
    meta, out = built[key]
    chains = meta["chains"]
    poly = [c for c in chains if c["polymer"]]
    assert [c["unit"] for c in poly] == list(range(len(poly))), "each polymer instance is its own unit"
    assert meta["counts"]["units"] == len(poly)
    pack = load_pack(out / "l0.spk")
    xyz = pack.xyzr[:, :3].astype(np.float64)
    unit_of = np.array([c["unit"] for c in chains])
    poly_idx = [i for i, c in enumerate(chains) if c["polymer"]]
    is_poly = np.isin(pack.chain, poly_idx)
    tree = cKDTree(xyz[is_poly])
    poly_unit = unit_of[pack.chain[is_poly]]
    for i, c in enumerate(chains):
        if c["polymer"]:
            continue
        near = np.unique(np.concatenate([np.asarray(h, dtype=int) for h in
                                         tree.query_ball_point(xyz[pack.chain == i], 4.6)] + [np.empty(0, int)]))
        if len(near):  # a ligand touching polymer joins one of the polymers it touches
            assert c["unit"] in set(poly_unit[near].tolist()), (c["id"], c["label_id"])


@pytest.mark.parametrize("key", VARIANTS, ids=IDS)
def test_trace_spans_equal_gemmi(built, key):
    """Helix and strand spans in trace.bin are the mmCIF's deposited ones, as gemmi reads them."""
    meta, out = built[key]
    trace = annotate.TracePack.from_bytes((out / "trace.bin").read_bytes())
    assert annotate.TracePack(trace.guide, trace.kind, trace.flags, trace.part, trace.role).to_bytes() \
        == (out / "trace.bin").read_bytes()
    pack = load_pack(out / "l0.spk")
    assert len(trace) == meta["trace"]["count"]
    assert (trace.guide < len(pack)).all() and (trace.guide >= -1).all()
    anchor = np.where(trace.guide[:, 0] >= 0, trace.guide[:, 0], trace.guide[:, 1])
    assert (anchor >= 0).all()
    assert (trace.part == pack.part[anchor]).all() and (trace.role == pack.role[anchor]).all()
    for g in range(4):  # every guide atom sits in the residue's own chain instance
        ok = trace.guide[:, g] >= 0
        assert (pack.chain[trace.guide[ok, g]] == pack.chain[anchor[ok]]).all()
    inst = pack.chain[anchor]
    starts = np.flatnonzero(np.diff(np.append(-1, inst)) != 0)
    assert (trace.flags[starts] & annotate.TRACE_BREAK).all(), "every chain starts a segment"
    pdb = meta["source"]["pdb_id"]
    cache: dict[str, list[int]] = {}
    for i, c in enumerate(meta["chains"]):
        if not c["polymer"]:
            continue
        if c["label_id"] not in cache:
            cache[c["label_id"]] = independent_trace_kinds(pdb, c["label_id"])
        got = trace.kind[inst == i].tolist()
        assert got == cache[c["label_id"]], (c["id"], c["label_id"])
    if np.isin(trace.kind, [annotate.KIND_HELIX, annotate.KIND_STRAND]).any():
        assert meta["trace"]["method"] == "deposited"
    if not (trace.kind != annotate.KIND_NUCLEOTIDE).any():
        assert meta["trace"]["method"] == "none"


@pytest.mark.parametrize("key", VARIANTS, ids=IDS)
def test_chan_classes(built, key):
    meta, out = built[key]
    data = (out / "chan.bin").read_bytes()
    assert len(data) % 4 == 0
    chan = annotate.ChanPack.from_bytes(data)
    assert chan.to_bytes() == data
    pack = load_pack(out / "l0.spk")
    assert len(chan) == len(pack) == meta["chan"]["count"]
    assert meta["chan"]["classes"] == list(annotate.CLASSES)
    assert set(meta["chan"]["classes"]) <= set(palette_colors())
    assert (chan.element > 0).all(), "every atom has a known element"
    assert sorted({annotate.ELEMENTS[z - 1] for z in chan.element.tolist()}) == sorted(meta["chan"]["elements"])
    hetero = (pack.flags & 4) != 0
    assert ((chan.cls == annotate.CLASS_LIGAND) == hetero).all()
    trace = annotate.TracePack.from_bytes((out / "trace.bin").read_bytes())
    nuc = trace.kind == annotate.KIND_NUCLEOTIDE
    if len(trace):
        anchor = np.where(trace.guide[:, 0] >= 0, trace.guide[:, 0], trace.guide[:, 1])
        assert (chan.cls[anchor[nuc]] == annotate.CLASS_NUCLEOTIDE).all()
        assert (chan.cls[anchor[~nuc]] <= annotate.CLASS_CHARGED).all()


def test_residue_classes_follow_kyte_doolittle():
    assert [annotate.amino_acid_class(a) for a in "ILVFCMA"] == [annotate.CLASS_HYDROPHOBIC] * 7
    assert [annotate.amino_acid_class(a) for a in "DEKR"] == [annotate.CLASS_CHARGED] * 4
    assert [annotate.amino_acid_class(a) for a in "GTSWYPHNQ"] == [annotate.CLASS_POLAR] * 9


@pytest.mark.parametrize("lang", compiled_locales())
def test_index_carries_pack_scale(packs_root, lang):
    for e in compile_index(packs_root, lang)["entries"]:
        if e["status"] != "available":
            assert "pack" not in e
            continue
        meta = json.loads((packs_root / e["pack"].removeprefix("packs/") / "meta.json").read_text())
        assert e["radius"] == meta["measures"]["bounding_radius"]["value"] > 0
        assert e["parts"] == len(meta["parts"]) >= e["counts"]["parts"]


def _rasterize_svg_path(d: str, size_a, shape, px_per_a=ink.PX_PER_A) -> np.ndarray:
    w_a, h_a = size_a
    mask = np.zeros(shape, dtype=bool)
    for sub in filter(None, d.split("M")):
        pts = np.array([list(map(float, p.split(","))) for p in sub.rstrip("Z").split()])
        cols = (pts[:, 0] + w_a / 2) * px_per_a
        rows = (pts[:, 1] + h_a / 2) * px_per_a
        rr, cc = fill_polygon(rows, cols, shape)
        filled = np.zeros(shape, dtype=bool)
        filled[rr, cc] = True
        mask ^= filled  # even-odd: holes cancel
    return mask


@pytest.mark.parametrize("key", VARIANTS, ids=IDS)
def test_ink_silhouette_traces_the_atoms(built, key):
    meta, out = built[key]
    pack = load_pack(out / "l0.spk")
    view = next(v for v in meta["views"] if v["clip"] is None)
    exposed = (pack.flags & FLAG_BURIED) == 0
    id_map, size = ink.rasterize(pack.xyzr[exposed, :3].astype(np.float64), pack.xyzr[exposed, 3],
                                 pack.part[exposed].astype(np.int32), view)
    svg = (out / view["ink"]).read_text()
    d = re.search(r'class="silhouette"[^>]* d="([^"]*)"', svg).group(1)
    drawn = _rasterize_svg_path(d, size, id_map.shape)
    truth = id_map >= 0
    iou = (drawn & truth).sum() / (drawn | truth).sum()
    assert iou >= 0.97, iou


def test_build_is_deterministic(built, tmp_path):
    meta1, _ = built[VARIANTS[0]]
    meta2 = build_variant(*VARIANTS[0], tmp_path)
    assert meta1["output_sha256"] == meta2["output_sha256"]


@pytest.mark.parametrize("key", VARIANTS, ids=IDS)
def test_committed_packs_are_current(built, key):
    """The packs served by the app must match a fresh build (catches stale assets)."""
    meta, _ = built[key]
    served = APP_PUBLIC / "packs" / key[0] / key[1]
    for fname, digest in meta["output_sha256"].items():
        assert hashlib.sha256((served / fname).read_bytes()).hexdigest() == digest, fname
    assert json.loads((served / "meta.json").read_text()) == json.loads(json.dumps(meta))


@pytest.mark.parametrize("lang", compiled_locales())
def test_committed_codex_json_is_current(packs_root, lang):
    for eid in available_entries():
        committed = json.loads((APP_PUBLIC / "codex" / lang / f"{eid}.json").read_text())
        assert committed == json.loads(json.dumps(compile_entry(eid, packs_root, lang))), eid
    committed = json.loads((APP_PUBLIC / "codex" / lang / "index.json").read_text())
    assert committed == json.loads(json.dumps(compile_index(packs_root, lang)))


@pytest.mark.parametrize("lang", compiled_locales())
def test_contents_thumbnails_exist(lang):
    """Every entry ready to open shows an ink study that is really served; planned ones show none."""
    index = json.loads((APP_PUBLIC / "codex" / lang / "index.json").read_text())
    for e in index["entries"]:
        assert ("thumbnail" in e) == (e["status"] == "available"), e["id"]
        if "thumbnail" in e:
            assert (APP_PUBLIC / e["thumbnail"]).is_file(), e["thumbnail"]


def test_app_serves_exactly_the_compiled_outputs():
    """No leftover JSON or packs from an entry or variant that was removed or renamed."""
    codex_files, pack_dirs = expected_outputs()
    codex = APP_PUBLIC / "codex"
    assert {p.relative_to(codex).as_posix() for p in codex.rglob("*") if p.is_file()} == codex_files
    packs = APP_PUBLIC / "packs"
    assert {f"{e.name}/{v.name}" for e in packs.iterdir() if e.is_dir() for v in e.iterdir() if v.is_dir()} == pack_dirs


def test_every_entry_cross_checks():
    for eid in available_entries():
        entry_text(eid)  # raises ContentError on dangling parts, views, facts or measures


def test_unsourced_fact_is_rejected():
    with pytest.raises(ContentError):
        _check_sourced("x", {"value": 1, "source": {"citation": "TBD"}}, Path("facts.yaml"))
    with pytest.raises(ContentError):
        _check_sourced("x", {"value": 1}, Path("facts.yaml"))


def test_why_lines_must_cite_facts():
    lead = {"text": "What it is for.", "facts": ["f"]}
    assert len(why_lines("x", {"lead": lead, "points": [{"id": "a", "text": "More.", "facts": ["g"]}]})) == 2
    assert why_lines("x", None) == []
    bad = [
        {"points": []},                                                   # no lead
        {"lead": {"text": "Uncited."}},                                    # a line without facts
        {"lead": {"text": "Uncited.", "facts": []}},
        {"lead": lead, "points": [{"text": "No id.", "facts": ["f"]}]},
        {"lead": lead, "points": [{"id": "a", "text": "1", "facts": ["f"]}, {"id": "a", "text": "2", "facts": ["f"]}]},
        {"lead": lead, "story": "an unknown key"},
        {"lead": {**lead, "id": "lead"}},                                  # only points have ids
    ]
    for why in bad:
        with pytest.raises(ContentError):
            why_lines("x", why)
