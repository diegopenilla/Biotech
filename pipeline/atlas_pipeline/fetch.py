"""Download mmCIF files from RCSB into assets-src/pdb/ (cached; CC0).

    python -m atlas_pipeline.fetch 6ZQM 6OQR
"""

from __future__ import annotations

import argparse
import urllib.request
from pathlib import Path

from .build_molecule import SOURCES

URL = "https://files.rcsb.org/download/{id}.cif.gz"


def fetch(pdb_id: str, force: bool = False) -> Path:
    dest = SOURCES / "pdb" / f"{pdb_id.upper()}.cif.gz"
    if dest.exists() and not force:
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    with urllib.request.urlopen(URL.format(id=pdb_id.upper()), timeout=60) as resp:
        dest.write_bytes(resp.read())
    return dest


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("ids", nargs="+")
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()
    for pdb_id in args.ids:
        print(fetch(pdb_id, args.force))


if __name__ == "__main__":
    main()
