"""Met Éireann 1991-2020 climate averages for Cork Airport and Dublin Airport (published as HTML tables).

Only seven stations have 1991-2020 averages. There is no station for Kinsale (Roches Point only has older-period averages, which are not mixed in).
Cork Airport is stored at County Cork level and Dublin Airport at County Dublin level: the station is the only one in that county with these normals,
and the UI shows 'County Cork figure' / 'County Dublin figure' for Cork city, Kinsale and Dublin city.
"""
from __future__ import annotations

from html.parser import HTMLParser

from climate_common import MONTHS, build
from common import http_get

BASE = "https://www.met.ie/cms/assets/uploads/2023/09/www_met_ie_{}_9120.htm"
REUSE = "Met Éireann climate averages: public sector information, cite Met Éireann (reuse terms not separately reviewed)."
STATIONS = {
    "cork": ("Cork Airport station", "ie-cork", "region", "Cork Airport 1991-2020 averages"),
    "dublin": ("Dublin Airport station", "ie-dublin", "region", "Dublin Airport 1991-2020 averages"),
}


class _Tables(HTMLParser):
    def __init__(self):
        super().__init__()
        self.rows: list[list[str]] = []
        self._row: list[str] | None = None
        self._cell: list[str] | None = None

    def handle_starttag(self, tag, attrs):
        if tag == "tr":
            self._row = []
        elif tag in ("td", "th") and self._row is not None:
            self._cell = []

    def handle_data(self, data):
        if self._cell is not None:
            self._cell.append(data)

    def handle_endtag(self, tag):
        if tag in ("td", "th") and self._row is not None and self._cell is not None:
            self._row.append(" ".join("".join(self._cell).split()))
            self._cell = None
        elif tag == "tr" and self._row is not None:
            if any(self._row):
                self.rows.append(self._row)
            self._row = None


def parse(html: str) -> dict[str, list[float]]:
    """{row label (lower case): [Jan..Dec, Year]} for the numeric rows of a Met Éireann averages page.

    The labels used here are unique on the page, so section headings (which are not separate rows in the HTML) are not needed.
    The first occurrence of a label wins.
    """
    p = _Tables()
    p.feed(html)
    out: dict[str, list[float]] = {}
    for row in p.rows:
        cells = [c for c in row if c != ""]
        if len(cells) < 14:
            continue
        nums = [_num(c) for c in cells[1:14]]
        if all(n is not None for n in nums):
            out.setdefault(cells[0].strip().lower(), nums)  # type: ignore[arg-type]
    return out


def _num(s: str):
    try:
        return float(s)
    except ValueError:
        return None


def fetch() -> list[dict]:
    pts: list[dict] = []
    for key, (label, place, level, title) in STATIONS.items():
        url = BASE.format(key)
        t = parse(http_get(url).decode("utf-8", "replace"))
        src = {"publisher": "Met Éireann (Irish Meteorological Service)", "title": title, "url": url, "kind": "official", "reuse_terms": REUSE}
        mean = t["mean temperature"]
        pts += build(
            station_label=label, place_id=place, level=level, source=src, prefix=f"ie-{key}", monthly_mean=mean[:12], annual_mean=mean[12],
            tmax_annual=t["mean daily max"][12], tmin_annual=t["mean daily min"][12], frost_days=t["mean num. of days with air frost"][12],
            rain_total=t["mean monthly total"][12], rain_days_02=t["mean num. of days with >= 0.2mm"][12], rain_days_5=t["mean num. of days with >= 5.0mm"][12],
            sun_hours_per_day=t["mean daily duration"][12],
            extra_note="Same figures as the WMO normals archive for this station (cross-checked).")
    return pts


if __name__ == "__main__":
    import json
    print(json.dumps(fetch(), indent=2, ensure_ascii=False)[:3000])
