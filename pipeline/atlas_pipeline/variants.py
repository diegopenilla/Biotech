"""What a protein language model makes of every possible single-letter change.

    ../.venv-ml/bin/python -m atlas_pipeline.variants --all        # every gene the atlas reads
    ../.venv-ml/bin/python -m atlas_pipeline.variants hbb

For each position of a protein, ESM-2 is asked what belongs there, and every one of the 20 amino
acids is scored against the one that is really there (masked marginals, Meier et al. 2021): a
negative score means the model finds the change less likely than the original, which is the usual
stand-in for "this change is more likely to break something".

This needs torch and transformers, which the build does not: run it in .venv-ml (see README), and
commit what it writes. The app reads only the committed numbers, and no page contacts a model.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import yaml

import biotite.structure as struc

from .content import ROOT
from . import predicted

OUT = ROOT / "docs" / "variant-effects"
GENES = ROOT / "content" / "genes"
MODEL = "facebook/esm2_t33_650M_UR50D"
ALPHABET = "ACDEFGHIKLMNPQRSTVWY"
# Scores are written rounded: a forward pass is not bit-identical between a GPU and a CPU, and
# the second decimal is far below anything the page says about a change.
SCORE_DP = 2


def genes() -> list[dict]:
    """Every gene the atlas reads, with the entry it belongs to and the protein it codes for."""
    out = []
    for path in sorted(GENES.glob("*.yaml")):
        gene = yaml.safe_load(path.read_text())
        entry = gene["page"]
        accession = None
        for result_path in sorted(predicted.OUT.glob(f"{entry}--*.json")):
            chains = json.loads(result_path.read_text())["chains"]
            if chains:
                accession = chains[0]["accession"]
                break
        if accession:
            out.append({"gene": gene["gene"], "symbol": gene["symbol"], "entry": entry,
                        "accession": accession, "removed": gene.get("removed", [])})
    return out


def sequence(accession: str) -> str:
    """The protein as UniProt numbers it, read from the model already cached for it."""
    atoms = predicted._read_cif(predicted.CACHE / predicted._index()[accession]["file"],
                               author_fields=False)
    return str(struc.to_sequence(atoms)[0][0])


def score(seq: str, model_name: str = MODEL, batch: int = 8) -> list[list[float]]:
    """Log-odds of every amino acid at every position, against the one that is there."""
    import torch  # only when scoring: the build and its tests never import it
    from transformers import AutoModelForMaskedLM, AutoTokenizer

    device = "mps" if torch.backends.mps.is_available() else "cpu"
    tokenizer = AutoTokenizer.from_pretrained(model_name)
    model = AutoModelForMaskedLM.from_pretrained(model_name).eval().to(device)
    ids = tokenizer(seq, return_tensors="pt")["input_ids"].to(device)
    letters = torch.tensor([tokenizer.convert_tokens_to_ids(a) for a in ALPHABET], device=device)

    rows: list[list[float]] = []
    with torch.no_grad():
        for start in range(0, len(seq), batch):
            positions = list(range(start, min(start + batch, len(seq))))
            masked = ids.repeat(len(positions), 1)
            for row, position in enumerate(positions):
                masked[row, position + 1] = tokenizer.mask_token_id  # +1: the start token
            logits = model(masked).logits
            for row, position in enumerate(positions):
                logprobs = torch.log_softmax(logits[row, position + 1].float(), dim=-1)
                wild = logprobs[tokenizer.convert_tokens_to_ids(seq[position])]
                rows.append([round(float(v), SCORE_DP) for v in (logprobs[letters] - wild)])
    return rows


def write(gene: dict, seq: str, rows: list[list[float]], model_name: str) -> Path:
    OUT.mkdir(parents=True, exist_ok=True)
    tolerance = [round(sum(r) / (len(ALPHABET) - 1), SCORE_DP) for r in rows]
    record = {
        "gene": gene["gene"], "symbol": gene["symbol"], "entry": gene["entry"],
        "accession": gene["accession"],
        "model": {"name": model_name, "method": "masked marginals (Meier et al. 2021)"},
        "alphabet": ALPHABET,
        "length": len(seq),
        "sequence": seq,
        "sequence_sha256": hashlib.sha256(seq.encode()).hexdigest(),
        # One row per position of the sequence above, one number per letter of the alphabet:
        # how much less (or more) likely the model finds that letter than the one that is there.
        "scores": rows,
        # The mean over the 19 other letters: how freely a position takes any change at all.
        "tolerance": tolerance,
    }
    path = OUT / f"{gene['gene']}.json"
    path.write_text(json.dumps(record) + "\n")
    return path


def main() -> None:
    ap = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    ap.add_argument("genes", nargs="*", help="gene ids; default is every gene with --all")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--model", default=MODEL)
    ap.add_argument("--batch", type=int, default=8)
    args = ap.parse_args()

    wanted = set(args.genes)
    for gene in genes():
        if not args.all and gene["gene"] not in wanted:
            continue
        seq = sequence(gene["accession"])
        print(f"{gene['symbol']:>6} {gene['accession']} {len(seq):>5} residues", flush=True)
        rows = score(seq, args.model, args.batch)
        path = write(gene, seq, rows, args.model)
        worst = min(range(len(seq)), key=lambda i: sum(rows[i]))
        print(f"       wrote {path.name}; least tolerant position: {seq[worst]}{worst + 1}", flush=True)


if __name__ == "__main__":
    main()
