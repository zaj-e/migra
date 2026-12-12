"""Intentional homicides per 100,000 people, World Bank WDI (VC.IHR.PSRC.P5, compiled from UNODC), Ireland and Peru.

The two countries are compared over the SAME years: the last five years for which BOTH have a value. Peru's series stops earlier than Ireland's.
"""
from __future__ import annotations

from common import datapoint, get_json, round_range, window_range

URL = "https://api.worldbank.org/v2/country/IRL;PER/indicator/VC.IHR.PSRC.P5?format=json&date=2005:2026&per_page=100"
PAGE = "https://data.worldbank.org/indicator/VC.IHR.PSRC.P5?locations=IE-PE"
REUSE = "World Bank Open Data: CC BY 4.0 (per World Bank terms of use; not separately reviewed). Underlying data: UNODC."


def common_window(series: dict[str, dict[int, float]], n: int = 5) -> list[int]:
    """The last `n` years in which every country has a value."""
    years = set.intersection(*(set(y for y, v in s.items() if v is not None) for s in series.values()))
    return sorted(years)[-n:]


def fetch() -> list[dict]:
    data = get_json(URL)[1]
    series: dict[str, dict[int, float]] = {"IRL": {}, "PER": {}}
    for r in data:
        series[r["countryiso3code"]][int(r["date"])] = r["value"]
    window = common_window(series)
    if len(window) < 3:
        raise ValueError("fewer than 3 common years")
    src = {"publisher": "World Bank (WDI), data compiled from UNODC", "title": "Intentional homicides (per 100,000 people), VC.IHR.PSRC.P5", "url": PAGE, "kind": "official", "reuse_terms": REUSE}
    out = []
    for iso, place, name in (("IRL", "ie", "Ireland"), ("PER", "pe", "Peru")):
        vals = [series[iso][y] for y in window]
        latest = max(y for y, v in series[iso].items() if v is not None)
        out.append(datapoint(
            id=f"homicide-rate-{place}", criterion="safety", metric="homicide-rate", place_id=place, level="country", unit="per 100,000 people",
            range_=round_range(window_range(vals), 2), period=f"{window[0]}-{window[-1]} (same five years for both countries; central = median)", period_end=f"{window[-1]}-12-31", source=src,
            notes=(f"{name}, national. Intentional homicide victims per 100,000 people, UNODC definition, the most comparable crime indicator across countries because homicide is the offence least affected by whether it is reported. "
                   f"Range = lowest and highest year in the window; central = median. Both countries use the same years ({window[0]} to {window[-1]}) because Peru's series ends in {max(y for y, v in series['PER'].items() if v is not None)} "
                   f"while Ireland's runs to {max(y for y, v in series['IRL'].items() if v is not None)}. National figure: it says nothing about Lima versus Cork or Dublin, and each country's recording practices differ."
                   + (f" Latest Irish year available: {latest}." if iso == "IRL" else ""))))
    return out


if __name__ == "__main__":
    import json
    print(json.dumps(fetch(), indent=2, ensure_ascii=False))
