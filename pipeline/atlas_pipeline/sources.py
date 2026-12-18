"""Check every cited source against Crossref and PubMed: an authoring aid, never run in CI.

    python -m atlas_pipeline.sources check                 # every fact
    python -m atlas_pipeline.sources check --prefix myoglobin_

For each fact source it resolves the DOI on Crossref (and the PMID on PubMed) and compares the
year, the first author's surname and the title words with the citation string. A mismatch is
printed for a person to read: it usually means a citation written from memory. The app itself
never contacts these services; only this script, on an author's machine, does.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request

from . import content

UA = "zoomarium-atlas-source-check/1.0"


def _get(url: str) -> dict | None:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                return json.loads(r.read().decode())
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            time.sleep(1 + attempt)
        except (urllib.error.URLError, TimeoutError):
            time.sleep(1 + attempt)
    return None


def _fold(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9 ]+", " ", s.lower())


def _words(s: str) -> set[str]:
    return {w for w in _fold(s).split() if len(w) > 3}


def _parse(citation: str) -> tuple[str, str, str] | None:
    """(first author's surname, year, title) from "Surname AB, … (Year) Title. Journal …"."""
    m = re.match(r"^(.+?) \((\d{4})[a-z]?\) (.+?)\. ", citation)
    if not m:
        return None
    first = m.group(1).split(",")[0].strip().rsplit(" ", 1)[0]
    return first, m.group(2), m.group(3)


_RETRACTION_TYPES = {"retraction", "withdrawal", "removal"}


def _crossref_retracted(msg: dict) -> bool:
    """True when Crossref links a retraction or withdrawal notice to this work."""
    for upd in msg.get("updated-by") or []:
        if str(upd.get("type", "")).lower() in _RETRACTION_TYPES:
            return True
    return bool((msg.get("relation") or {}).get("is-retracted-by"))


def check_source(src: dict) -> list[str]:
    problems: list[str] = []
    parsed = _parse(src["citation"])
    if not parsed:
        problems.append("citation is not in the shape 'Authors (Year) Title. Journal …'")
    if src.get("doi"):
        msg = (_get(f"https://api.crossref.org/works/{urllib.parse.quote(src['doi'])}") or {}).get("message")
        if not msg:
            problems.append(f"DOI {src['doi']} does not resolve on Crossref")
        elif parsed:
            first, year, title = parsed
            got_year = str((msg.get("issued", {}).get("date-parts") or [[None]])[0][0])
            got_first = next((a.get("family", "") for a in msg.get("author", []) if a.get("sequence") == "first"),
                             (msg.get("author") or [{}])[0].get("family", ""))
            got_title = " ".join(msg.get("title") or [])
            if got_year != year and str(int(year) - 1) != got_year:  # online-first a year early is fine
                problems.append(f"year {year}, Crossref says {got_year}")
            if got_first and _fold(got_first).split()[:1] != _fold(first).split()[:1]:
                problems.append(f"first author {first!r}, Crossref says {got_first!r}")
            ours, theirs = _words(title), _words(got_title)
            if ours and len(ours & theirs) / len(ours) < 0.6:
                problems.append(f"title differs: Crossref has {got_title!r}")
        if msg and _crossref_retracted(msg):
            problems.append(f"DOI {src['doi']} is retracted or withdrawn (Crossref)")
    if src.get("pmid"):
        res = _get("https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id="
                   f"{src['pmid']}")
        doc = (res or {}).get("result", {}).get(str(src["pmid"]))
        if not doc or "error" in doc:
            problems.append(f"PMID {src['pmid']} not found on PubMed")
        else:
            ids = {i["idtype"]: i["value"].lower() for i in doc.get("articleids", [])}
            # A citation naming two papers ("…; Ueno H … (2005) …") may give the DOI of one and the
            # PMID of the other; PubMed sometimes lists a PDB entry's DOI for a structure paper.
            two_papers = len(re.findall(r"\(\d{4}[a-z]?\)", src["citation"])) > 1
            if "Retracted Publication" in (doc.get("pubtype") or []):
                problems.append(f"PMID {src['pmid']} is a retracted publication (PubMed)")
            if (src.get("doi") and ids.get("doi") and ids["doi"] != src["doi"].lower()
                    and not two_papers and not ids["doi"].startswith("10.2210/pdb")):
                problems.append(f"PMID {src['pmid']} belongs to DOI {ids['doi']}, not {src['doi']}")
        time.sleep(0.35)  # NCBI asks for at most three requests a second without a key
    return problems


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="atlas_pipeline.sources")
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("check", help="compare every fact's source with Crossref and PubMed")
    c.add_argument("--prefix", default="", help="only facts whose id starts with this")
    c.add_argument("--json", action="store_true", help="print one JSON object per fact source")
    args = ap.parse_args(argv)
    bad = 0
    seen: dict[str, list[str]] = {}
    for fid, fact in sorted(content.facts().items()):
        if not fid.startswith(args.prefix):
            continue
        sources = [fact["source"]] if "source" in fact else [v["source"] for v in fact["by_organism"].values()]
        for src in sources:
            key = src.get("doi") or str(src.get("pmid") or src.get("url") or src["citation"])
            if key not in seen:
                seen[key] = check_source(src) if (src.get("doi") or src.get("pmid")) else []
            bad += len(seen[key])
            if args.json:
                print(json.dumps({"fact": fid, "doi": src.get("doi"), "pmid": src.get("pmid"),
                                  "url": src.get("url"), "problems": seen[key]}, ensure_ascii=False))
            else:
                for p in seen[key]:
                    print(f"{fid}: {p}")
    print(f"{len(seen)} sources checked, {bad} problem(s)", file=sys.stderr)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
