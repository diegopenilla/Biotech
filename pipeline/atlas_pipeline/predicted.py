"""Compare AlphaFold DB predictions with the measured structures the atlas draws.

    python -m atlas_pipeline.predicted lysozyme hemoglobin     # one or more entries
    python -m atlas_pipeline.predicted --all                   # every mapped variant
    python -m atlas_pipeline.predicted --all --report          # also rewrite docs/predicted-vs-measured.md

For every protein chain of an entry's variant it finds the UniProt accession (RCSB), downloads
that protein's AlphaFold model (cached under assets-src/alphafold/, CC BY 4.0), superposes it on
the deposited coordinates by sequence alignment, and records how far the prediction sits from the
measurement: Ca RMSD, TM-score, coverage and the model's own confidence (pLDDT).

Nothing here runs in the app. The results are data, written to docs/predicted-vs-measured/, so a
student page never contacts another origin.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import statistics
import urllib.error
import urllib.request
from pathlib import Path

import numpy as np

import biotite.structure as struc
import biotite.structure.io.pdbx as pdbx

from .content import APP_PUBLIC, SOURCES, available_entries

CACHE = SOURCES / "alphafold"
OUT = Path(__file__).resolve().parents[2] / "docs" / "predicted-vs-measured"
UA = {"User-Agent": "zoom-atlas-pipeline/1.0"}
ENTITY_URL = "https://data.rcsb.org/rest/v1/core/polymer_entity/{pdb}/{entity}"
PREDICTION_URL = "https://alphafold.ebi.ac.uk/api/prediction/{accession}"

# Numbers are rounded before they are written: an eigen-decomposition is not bit-identical
# across platforms, and a committed figure that moves in its sixth decimal is a false alarm.
RMSD_DP = 2
TM_DP = 3

# A handful of residues is a fragment, not a fold: comparing it says nothing about the prediction.
MIN_RESIDUES = 20
# Below this the alignment found a different protein, not a worse prediction.
MIN_IDENTITY = 0.8


def _get(url: str) -> dict:
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.load(resp)


def _get_list(url: str) -> list:
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.load(resp)


def _map_path() -> Path:
    return CACHE / "uniprot.json"


def _load_map() -> dict:
    path = _map_path()
    return json.loads(path.read_text()) if path.exists() else {}


def _save_map(mapping: dict) -> None:
    CACHE.mkdir(parents=True, exist_ok=True)
    _map_path().write_text(json.dumps(mapping, indent=1, sort_keys=True) + "\n")


def accession(pdb_id: str, entity: str, mapping: dict, offline: bool = False) -> dict:
    """The UniProt accession and polymer type of one deposited entity (cached)."""
    key = f"{pdb_id}/{entity}"
    if key not in mapping:
        if offline:
            raise LookupError(f"{key} is not in {_map_path()} and --offline was given")
        d = _get(ENTITY_URL.format(pdb=pdb_id, entity=entity))
        ids = d.get("rcsb_polymer_entity_container_identifiers", {})
        poly = d.get("entity_poly", {})
        mapping[key] = {
            "type": poly.get("rcsb_entity_polymer_type"),
            "uniprot": (ids.get("uniprot_ids") or [None])[0],
            "name": (d.get("rcsb_polymer_entity") or {}).get("pdbx_description"),
        }
    return mapping[key]


def _absent_path() -> Path:
    return CACHE / "no-model.json"


def _absent() -> set[str]:
    path = _absent_path()
    return set(json.loads(path.read_text())) if path.exists() else set()


def _index_path() -> Path:
    return CACHE / "models.json"


def _index() -> dict:
    path = _index_path()
    return json.loads(path.read_text()) if path.exists() else {}


def model(accession_id: str, offline: bool = False) -> dict | None:
    """Download (once) one AlphaFold DB model; returns its cached file and provenance.

    None where AlphaFold DB has no model for the accession. Those are remembered in
    no-model.json, so an offline run (CI has no network) can tell "there is nothing to fetch"
    from "the cache is incomplete".

    What is cached is recorded in models.json rather than guessed from the file name: AlphaFold DB
    does not always name a file AF-<accession>-F1-model_v<n>.cif. HIV-1 Gag-Pol (P04585) comes
    back as AF-0000000365763112-model_v1.cif, and a glob for the usual pattern silently misses it.
    """
    CACHE.mkdir(parents=True, exist_ok=True)
    if accession_id in _absent():
        return None
    index = _index()
    known = index.get(accession_id)
    if known and (CACHE / known["file"]).exists():
        path, version = CACHE / known["file"], known["version"]
    else:
        if offline:
            raise LookupError(f"no cached model for {accession_id} and --offline was given")
        try:
            meta = _get_list(PREDICTION_URL.format(accession=accession_id))[0]
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                # Not every UniProt entry has a model: AlphaFold DB skips some sequences.
                _absent_path().write_text(json.dumps(sorted(_absent() | {accession_id}), indent=1) + "\n")
                return None
            raise
        req = urllib.request.Request(meta["cifUrl"], headers=UA)
        with urllib.request.urlopen(req, timeout=120) as resp:
            raw = resp.read()
        path = CACHE / Path(meta["cifUrl"]).name.replace(".cif", ".cif.gz")
        # mtime 0 keeps the gzip byte-identical, so a re-download does not churn the cache.
        with gzip.GzipFile(path, "wb", mtime=0) as fh:
            fh.write(raw)
        version = int(meta.get("latestVersion") or 0)
        index[accession_id] = {"file": path.name, "version": version}
        _index_path().write_text(json.dumps(index, indent=1, sort_keys=True) + "\n")
    return {
        "accession": accession_id,
        "file": path.name,
        "version": version,
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
    }


def _protein(atoms):
    return atoms[struc.filter_amino_acids(atoms) & ~atoms.hetero]


def _read_cif(path: Path, b_factor: bool = False, author_fields: bool = True):
    """Read one model.

    Author chain ids for a deposition, because that is what a pack's meta.json records (biotite 2
    returns label ids by default, and the two differ: in 1KX5, label C is histone H3 and author C
    is H2A). An AlphaFold model has one chain and no author fields at all, so it is read as it is.
    """
    opener = gzip.open if path.suffix == ".gz" else open
    with opener(path, "rt") as fh:
        cif = pdbx.CIFFile.read(fh)
    extra = ["b_factor"] if b_factor else None
    return _protein(pdbx.get_structure(cif, model=1, extra_fields=extra,
                                       use_author_fields=author_fields))


def compare_chain(measured, predicted) -> dict:
    """How far one predicted chain sits from the chain that was measured."""
    transform, fixed_i, mobile_i = struc.superimpose_homologs(measured, predicted)
    fitted = transform.apply(predicted)
    anchors_measured, anchors_predicted = measured[fixed_i], fitted[mobile_i]
    deviation = np.linalg.norm(anchors_measured.coord - anchors_predicted.coord, axis=-1)
    plddt = fitted.b_factor[mobile_i]
    # How much of the aligned stretch is the same residue: a guard against comparing a chain
    # with a model of another protein (a mismatched chain id reads as a terrible prediction).
    identity = float((anchors_measured.res_name == anchors_predicted.res_name).mean())
    return {
        "identity": round(identity, 3),
        "residues_measured": int(struc.get_residue_count(measured)),
        "residues_predicted": int(struc.get_residue_count(predicted)),
        "residues_aligned": int(len(fixed_i)),
        "rmsd": round(float(struc.rmsd(anchors_measured, anchors_predicted)), RMSD_DP),
        "tm_score": round(float(struc.tm_score(measured, fitted, fixed_i, mobile_i)), TM_DP),
        "deviation_median": round(float(np.median(deviation)), RMSD_DP),
        "deviation_max": round(float(deviation.max()), RMSD_DP),
        "plddt_mean": round(float(plddt.mean()), 1),
        "plddt_above_90": round(float((plddt > 90).mean()), 2),
    }


def variants() -> list[dict]:
    """Every built variant, with its deposited polymer entities."""
    out = []
    for meta_path in sorted((APP_PUBLIC / "packs").glob("*/*/meta.json")):
        meta = json.loads(meta_path.read_text())
        entities: dict[str, list[str]] = {}
        for chain in meta["chains"]:
            if chain.get("polymer"):
                entities.setdefault(chain["entity"], []).append(chain["id"])
        out.append({
            "entry": meta["entry"],
            "variant": meta["variant"],
            "pdb": meta["source"]["pdb_id"],
            "entities": entities,
        })
    return out


def compare_variant(record: dict, mapping: dict, offline: bool = False) -> dict:
    """Compare every protein chain of one variant with its AlphaFold model."""
    measured_all = _read_cif(SOURCES / "pdb" / f"{record['pdb']}.cif.gz")
    chains: list[dict] = []
    skipped: list[dict] = []
    for entity, chain_ids in sorted(record["entities"].items()):
        info = accession(record["pdb"], entity, mapping, offline)
        if info.get("type") != "Protein":
            continue
        if not info.get("uniprot"):
            skipped.append({"entity": entity, "name": info.get("name"), "why": "no UniProt reference"})
            continue
        # One copy is enough: the others are the same sequence in the same deposition.
        chain_id = sorted(chain_ids)[0]
        measured = measured_all[measured_all.chain_id == chain_id]
        if struc.get_residue_count(measured) < MIN_RESIDUES:
            skipped.append({"entity": entity, "name": info.get("name"),
                            "why": f"fewer than {MIN_RESIDUES} residues were measured"})
            continue
        provenance = model(info["uniprot"], offline)
        if provenance is None:
            skipped.append({"entity": entity, "name": info.get("name"),
                            "why": f"AlphaFold DB has no model for {info['uniprot']}"})
            continue
        predicted = _read_cif(CACHE / provenance["file"], b_factor=True, author_fields=False)
        try:
            measurement = compare_chain(measured, predicted)
            if measurement["residues_aligned"] < MIN_RESIDUES:
                raise ValueError(f"only {measurement['residues_aligned']} residues aligned")
            if measurement["identity"] < MIN_IDENTITY:
                raise ValueError(f"the aligned residues are only "
                                 f"{measurement['identity']:.0%} identical, so the model and the "
                                 f"deposited chain are not the same protein")
        except ValueError as exc:
            # biotite gives up when too few residues align (a fragment, or a sequence the
            # deposition and the model disagree about). That is a result too, not a crash.
            skipped.append({"entity": entity, "name": info.get("name"),
                            "why": f"no reliable alignment: {exc}"})
            continue
        chains.append({"entity": entity, "chain": chain_id, "copies": len(chain_ids),
                       "name": info.get("name"), **provenance, **measurement})
    return {
        "entry": record["entry"],
        "variant": record["variant"],
        "pdb": record["pdb"],
        "chains": chains,
        "skipped": skipped,
    }


def summary(entry: str, variant: str) -> dict | None:
    """What a page says about the prediction of one variant, or None if nothing was compared.

    Read by atlas_pipeline.compile, so an entry's page carries the comparison without the app
    (or a reader) ever contacting AlphaFold DB.
    """
    path = OUT / f"{entry}--{variant}.json"
    if not path.exists():
        return None
    chains = json.loads(path.read_text())["chains"]
    if not chains:
        return None
    rmsds = [c["rmsd"] for c in chains]
    return {
        "chains": len(chains),
        "rmsd_worst": max(rmsds),
        "rmsd_median": round(statistics.median(rmsds), RMSD_DP),
        "plddt_low": min(c["plddt_mean"] for c in chains),
        "accessions": sorted({c["accession"] for c in chains}),
    }


def write(results: list[dict]) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for result in results:
        path = OUT / f"{result['entry']}--{result['variant']}.json"
        path.write_text(json.dumps(result, indent=1) + "\n")


def _stats(results: list[dict]) -> dict:
    chains = [c for r in results for c in r["chains"]]
    rmsds = sorted(c["rmsd"] for c in chains)
    sure = [c["rmsd"] for c in chains if c["plddt_mean"] >= 95]
    unsure = [c["rmsd"] for c in chains if c["plddt_mean"] < 95]
    return {
        "variants": len(results),
        "chains": len(chains),
        "skipped": sum(len(r["skipped"]) for r in results),
        "median": statistics.median(rmsds),
        "best": rmsds[0],
        "worst": rmsds[-1],
        "under_half": sum(1 for v in rmsds if v < 0.5),
        "sure_mean": statistics.mean(sure) if sure else float("nan"),
        "sure_n": len(sure),
        "unsure_mean": statistics.mean(unsure) if unsure else float("nan"),
        "unsure_n": len(unsure),
    }


def report(results: list[dict]) -> str:
    """The measured table, written from the result files. Generated: do not edit by hand."""
    s = _stats(results)
    lines = [
        "# Predicted against measured: the numbers",
        "",
        "Generated by `python -m atlas_pipeline.predicted --all --report`. Do not edit by hand;",
        "the reading of these numbers is in [../predicted-vs-measured.md](../predicted-vs-measured.md).",
        "",
        f"- Chains compared: **{s['chains']}** across **{s['variants']}** built variants "
        f"({s['skipped']} chains set aside, with the reason in each entry's JSON).",
        f"- Cα RMSD after superposition: median **{s['median']:.2f} Å**, best {s['best']:.2f} Å, "
        f"worst {s['worst']:.2f} Å; {s['under_half']} of {s['chains']} under 0.5 Å.",
        f"- Where the model was confident (mean pLDDT ≥ 95, n={s['sure_n']}) the mean RMSD is "
        f"**{s['sure_mean']:.2f} Å**; where it was not (n={s['unsure_n']}), **{s['unsure_mean']:.2f} Å**.",
        "",
        "| Entry | Variant | Chain | UniProt | RMSD (Å) | TM-score | Aligned / measured | pLDDT | Identity |",
        "|---|---|---|---|---|---|---|---|---|",
    ]
    rows = [(r["entry"], r["variant"], c) for r in results for c in r["chains"]]
    for entry, variant, c in sorted(rows, key=lambda t: (-t[2]["rmsd"], t[0])):
        lines.append(
            f"| {entry} | {variant} | {c['chain']} | [{c['accession']}]"
            f"(https://alphafold.ebi.ac.uk/entry/{c['accession']}) | {c['rmsd']:.2f} | "
            f"{c['tm_score']:.3f} | {c['residues_aligned']} / {c['residues_measured']} | "
            f"{c['plddt_mean']:.1f} | {c['identity']:.2f} |"
        )
    aside = [(r["entry"], r["variant"], skip) for r in results for skip in r["skipped"]]
    if aside:
        lines += ["", "## Set aside", ""]
        for entry, variant, skip in sorted(aside, key=lambda t: (t[0], t[1], t[2]["entity"])):
            lines.append(f"- **{entry} / {variant}**, entity {skip['entity']}"
                         f"{' (' + skip['name'] + ')' if skip.get('name') else ''}: {skip['why']}")
    return "\n".join(lines) + "\n"


def write_sources(results: list[dict]) -> None:
    """What was downloaded, so the cache carries its own provenance and licence."""
    models: dict[str, dict] = {}
    for result in results:
        for c in result["chains"]:
            models.setdefault(c["accession"], {"file": c["file"], "version": c["version"],
                                               "sha256": c["sha256"], "used_by": []})
            models[c["accession"]]["used_by"].append(f"{result['entry']}/{result['variant']}")
    lines = [
        "# Cached AlphaFold DB models, downloaded by atlas_pipeline.predicted.",
        "# AlphaFold DB data is CC BY 4.0 (https://alphafold.ebi.ac.uk/about); EMBL-EBI and DeepMind.",
        "# Jumper et al. 2021, Nature 596:583, doi:10.1038/s41586-021-03819-2",
        "# Varadi et al. 2022, Nucleic Acids Res 50:D439, doi:10.1093/nar/gkab1061",
        "license: CC-BY-4.0",
        "models:",
    ]
    for accession, model_info in sorted(models.items()):
        used = ", ".join(sorted(set(model_info["used_by"])))
        lines.append(f"  {accession}:")
        lines.append(f"    file: {model_info['file']}")
        lines.append(f"    version: {model_info['version']}")
        lines.append(f"    sha256: {model_info['sha256']}")
        lines.append(f"    used_by: \"{used}\"")
    (CACHE / "SOURCES.yaml").write_text("\n".join(lines) + "\n")


def main() -> None:
    ap = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    ap.add_argument("entries", nargs="*", help="entry ids; default is every mapped variant")
    ap.add_argument("--all", action="store_true", help="every built variant")
    ap.add_argument("--max-chains", type=int, default=6,
                    help="skip a variant with more protein entities than this (the ribosome has 56)")
    ap.add_argument("--offline", action="store_true", help="use only what is cached (as CI must)")
    ap.add_argument("--report", action="store_true", help="also write docs/predicted-vs-measured/results.md")
    args = ap.parse_args()

    mapping = _load_map()
    records = variants()
    if not args.all:
        wanted = set(args.entries) or set(available_entries())
        records = [r for r in records if r["entry"] in wanted]
    records = [r for r in records if len(r["entities"]) <= args.max_chains]

    results = []
    for record in records:
        result = compare_variant(record, mapping, args.offline)
        results.append(result)
        for chain in result["chains"]:
            print("%-28s %-10s %-6s %-10s RMSD %5.2f A  TM %.3f  aligned %3d/%3d  pLDDT %4.1f"
                  % (result["entry"], result["variant"], chain["chain"], chain["accession"],
                     chain["rmsd"], chain["tm_score"], chain["residues_aligned"],
                     chain["residues_measured"], chain["plddt_mean"]))
        for skip in result["skipped"]:
            print("%-28s %-10s skipped entity %s: %s" % (result["entry"], result["variant"],
                                                         skip["entity"], skip["why"]))
    _save_map(mapping)
    write(results)
    write_sources(results)
    if args.report:
        (OUT / "results.md").write_text(report(results))
    print(f"\nwrote {len(results)} variant files to {OUT}")


if __name__ == "__main__":
    main()
