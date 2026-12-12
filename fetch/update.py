#!/usr/bin/env python3
"""Run fetchers, print a change table, and (only with --write) update the data files.

    python3 fetch/update.py                 # dry run: shows the change table, writes nothing
    python3 fetch/update.py --only cso,ecb  # a subset
    python3 fetch/update.py --write         # write the files; commit ONLY after the user approves the table

Each fetcher owns one file under data/points/ (see FETCHERS). Hand-researched data lives in other files and is never touched.
"""
from __future__ import annotations

import argparse
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import bcrp, cso, ecb, hiringlab, metoireann, worldbank_homicide, wmo_normals  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
# name -> (function, output file stem under data/points/)
FETCHERS = {
    "bcrp": (bcrp.fetch, "housing-bcrp"), "cso": (cso.fetch, "housing-cso"), "ecb": (ecb.fetch, "housing-ecb"),
    "cso_ict": (cso.ict_sector, "work-cso"), "hiringlab": (hiringlab.fetch, "work-hiringlab"),
    "metoireann": (metoireann.fetch, "climate-metoireann"), "wmo": (wmo_normals.fetch, "climate-wmo"), "homicide": (worldbank_homicide.fetch, "safety-worldbank"),
}


def fmt(dp: dict | None) -> str:
    if dp is None:
        return "(none)"
    r = dp.get("range")
    n = lambda x: f"{x:,.2f}".rstrip("0").rstrip(".")
    v = f"{n(r['low'])}–{n(r['high'])} (c {n(r['central'])})" if r and "central" in r else (f"{n(r['low'])}–{n(r['high'])}" if r else n(dp["value"]))
    return f"{v} {dp['unit']}"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--write", action="store_true")
    ap.add_argument("--only", default=",".join(FETCHERS))
    args = ap.parse_args()
    rows = []
    for name in args.only.split(","):
        func, stem = FETCHERS[name]
        path = ROOT / "data" / "points" / f"{stem}.json"
        old = {d["id"]: d for d in json.loads(path.read_text())["datapoints"]} if path.exists() else {}
        new_list = func()
        new = {d["id"]: d for d in new_list}
        for id_ in sorted(set(old) | set(new)):
            o, n = old.get(id_), new.get(id_)
            if o and n and fmt(o) == fmt(n) and o["period"] == n["period"]:
                continue
            d = n or o
            rows.append((d["metric"], d["place"]["id"], fmt(o), fmt(n), d["source"]["publisher"].split(" (")[0], d["period"].split(" (")[0], n["retrieved_on"] if n else "removed"))
        if args.write:
            path.write_text(json.dumps({"datapoints": new_list}, indent=2, ensure_ascii=False) + "\n")
    print("| metric | place | old | new | source | period | retrieved |")
    print("|---|---|---|---|---|---|---|")
    for r in rows:
        print("| " + " | ".join(r) + " |")
    print(f"\n{len(rows)} change(s). {'Files written.' if args.write else 'Dry run: nothing written.'} Review the table; commit only after approval.", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
