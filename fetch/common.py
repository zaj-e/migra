"""Shared helpers for the fetchers. Standard library only.

A fetcher returns *proposed* data points (dicts in the data/schema/datapoint.schema.json shape).
Nothing here commits anything; `update.py` prints a change table and only writes files when asked.
"""
from __future__ import annotations

import datetime as dt
import json
import statistics
import urllib.request

USER_AGENT = "placecompare-fetch/0.1 (public research tool; stdlib urllib)"
TODAY = dt.date.today().isoformat()


def http_get(url: str, timeout: int = 60) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310 (https URLs only, set by us)
        return resp.read()


def get_json(url: str, timeout: int = 60):
    return json.loads(http_get(url, timeout))


def window_range(values: list[float | None]) -> dict:
    """low = minimum, central = median, high = maximum of the observed window.

    This describes how much the figure moved over the window. It is not a statistical confidence interval.
    """
    xs = [v for v in values if v is not None]
    if not xs:
        raise ValueError("no observations in window")
    return {"low": min(xs), "central": statistics.median(xs), "high": max(xs)}


def round_range(r: dict, nd: int = 2) -> dict:
    return {k: round(v, nd) for k, v in r.items()}


def datapoint(*, id, criterion, metric, place_id, level, unit, period, period_end, source, notes,
              value=None, range_=None, currency=None, conflicts=None) -> dict:
    d = {
        "id": id, "criterion": criterion, "metric": metric,
        "place": {"id": place_id, "level": level},
    }
    if range_ is not None:
        d["range"] = range_
    else:
        d["value"] = value
    d["unit"] = unit
    if currency:
        d["currency"] = currency
    d.update({"period": period, "period_end": period_end, "source": source, "retrieved_on": TODAY, "notes": notes})
    if conflicts:
        d["conflicts"] = conflicts
    return d


def quarter_end(label: str) -> str:
    """'2025Q4' -> '2025-12-31'"""
    y, q = int(label[:4]), int(label[-1])
    return {1: f"{y}-03-31", 2: f"{y}-06-30", 3: f"{y}-09-30", 4: f"{y}-12-31"}[q]


def month_end(y: int, m: int) -> str:
    nxt = dt.date(y + (m == 12), m % 12 + 1, 1)
    return (nxt - dt.timedelta(days=1)).isoformat()
