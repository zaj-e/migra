"""ECB Data Portal: bank interest rates on new house-purchase loans in Ireland (MFI interest-rate statistics, reported by the Central Bank of Ireland)."""
from __future__ import annotations

import csv
import io

from common import datapoint, http_get, month_end, round_range, window_range

REUSE = "ECB statistics: reuse with acknowledgement of the source per the ECB copyright notice (not separately reviewed)."
BASE = "https://data-api.ecb.europa.eu/service/data/MIR"
SERIES = {
    "mortgage-rate-new-business": ("M.IE.B.A2C.A.R.A.2250.EUR.N", "Bank interest rates on loans to households for house purchase (new business), Ireland"),
    "mortgage-cost-of-borrowing": ("M.IE.B.A2C.AM.R.A.2250.EUR.N", "Cost of borrowing for households for house purchase, Ireland"),
}


def fetch() -> list[dict]:
    pts = []
    for metric, (key, title) in SERIES.items():
        url = f"{BASE}/{key}?lastNObservations=12&format=csvdata"
        rows = list(csv.DictReader(io.StringIO(http_get(url).decode("utf-8"))))
        vals = [float(r["OBS_VALUE"]) for r in rows if r["OBS_VALUE"]]
        last = rows[-1]["TIME_PERIOD"]
        y, m = int(last[:4]), int(last[5:7])
        pts.append(datapoint(
            id=f"{metric}-ie", criterion="housing", metric=metric, place_id="ie", level="country",
            range_=round_range(window_range(vals), 2), unit="% per year",
            period=f"12 months to {last} (monthly; central = median)", period_end=month_end(y, m),
            source={"publisher": "European Central Bank (MFI interest rate statistics; reporting by the Central Bank of Ireland)", "title": f"{title}, series MIR.{key}", "url": url, "kind": "official", "reuse_terms": REUSE},
            notes=("Annualised agreed rate (AAR), all initial fixation periods, new business, euro. An average across lenders and products, not an offer: fixed and variable rates, and your own LTV, change the rate you would get. "
                   "Range = lowest and highest monthly value in the window; central = median. " +
                   ("'Cost of borrowing' is the ECB's composite indicator." if metric == "mortgage-cost-of-borrowing" else "")).strip()))
    return pts


if __name__ == "__main__":
    import json
    print(json.dumps(fetch(), indent=2, ensure_ascii=False))
