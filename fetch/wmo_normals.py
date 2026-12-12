"""WMO 1991-2020 climatological standard normals as archived by NOAA NCEI (World Data Service for Meteorology).

Used for Lima because SENAMHI's own site could not be reached (connection reset). The archive holds the normals that each national service
submitted to the WMO. For Peru's Lima area it contains ONE station: Ñaña (SENAMHI), in the foothills of eastern Lima at 543 m elevation, with
daily maximum and minimum temperature and rainfall only (no mean temperature, rain days or sunshine).
"""
from __future__ import annotations

import csv
import io

from climate_common import build
from common import http_get

BASE = "https://www.nodc.noaa.gov/archive/arc0216/0253808/2.2/data/0-data/data-composite-primary-parameters"
REUSE = "WMO normals as archived by NOAA NCEI: see the archive's readme for terms (not separately reviewed); cite SENAMHI (Peru) via WMO/NCEI."
MISSING = -90.0  # the archive uses -99.9 for missing values


def _station_row(variable: str, wmo_id: str, country: str) -> list[float | None] | None:
    text = http_get(f"{BASE}/wmo_normals_9120_{variable}.csv", timeout=180).decode("latin-1")
    for r in csv.reader(io.StringIO(text)):
        r = [x.strip() for x in r]
        if len(r) > 20 and r[7] == country and r[2] == wmo_id:
            vals = [float(x) if x not in ("", ) else None for x in r[9:22]]
            return [None if (v is None or v < MISSING) else v for v in vals]
    return None


def fetch() -> list[dict]:
    wmo_id, country = "00074501", "Peru"
    tmax, tmin, prcp = (_station_row(v, wmo_id, country) for v in ("TMAX", "TMIN", "PRCP"))
    mean = _station_row("TAVG", wmo_id, country)
    rain_days = _station_row("DP01", wmo_id, country)
    sun = _station_row("TSUN", wmo_id, country)
    src = {"publisher": "SENAMHI (Peru), as submitted to the WMO and archived by NOAA NCEI", "title": "WMO Climatological Standard Normals 1991-2020, station Ñaña (WMO 00074501)",
           "url": f"{BASE}/wmo_normals_9120_TMAX.csv", "kind": "official", "reuse_terms": REUSE}
    note = ("Ñaña station (Lurigancho-Chosica, eastern Lima) at 543 m elevation, in the foothills inland from the coast: it is the only Lima-area station in the archive. "
            "Coastal districts such as Miraflores or Barranco are at sea level and may differ; no source was found for them. "
            "Only maximum and minimum temperature and rainfall are published for it: no mean temperature, rain days or sunshine.")
    return build(
        station_label="Ñaña station, Lima", place_id="pe-lima-metro", level="city", source=src, prefix="pe-lima-nana",
        monthly_mean=mean[:12] if mean else None, annual_mean=mean[12] if mean else None,
        tmax_annual=tmax[12] if tmax else None, tmin_annual=tmin[12] if tmin else None, frost_days=None,
        rain_total=(sum(prcp[:12]) if prcp and prcp[12] is None else prcp[12]) if prcp else None,
        rain_days_02=None, rain_days_5=None, sun_hours_per_day=None, extra_note=note)


if __name__ == "__main__":
    import json
    print(json.dumps(fetch(), indent=2, ensure_ascii=False)[:2500])
