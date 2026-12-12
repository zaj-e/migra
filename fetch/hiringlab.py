"""Indeed Hiring Lab job postings index for Ireland (total postings, seasonally adjusted, 7-day trailing average; 1 Feb 2020 = 100).

Peru is not covered by this dataset, and there is no sector-level file for Ireland.
Data: https://github.com/hiring-lab/job_postings_tracker (licence CC BY 4.0, verified in the repository's LICENSE file).
"""
from __future__ import annotations

import csv
import datetime as dt
import io

from common import datapoint, http_get

URL = "https://raw.githubusercontent.com/hiring-lab/job_postings_tracker/master/IE/aggregate_job_postings_IE.csv"
REPO = "https://github.com/hiring-lab/job_postings_tracker"
REUSE = "Indeed Hiring Lab data, licensed CC BY 4.0 (LICENSE file in the repository): attribute Indeed Hiring Lab."


def fetch() -> list[dict]:
    rows = [r for r in csv.DictReader(io.StringIO(http_get(URL).decode("utf-8"))) if r["variable"] == "total postings"]
    by_date = {r["date"]: float(r["indeed_job_postings_index_SA"]) for r in rows}
    last = rows[-1]["date"]
    d = dt.date.fromisoformat(last)
    prior = (d.replace(year=d.year - 1)).isoformat()
    if prior not in by_date:
        raise ValueError(f"no observation exactly one year before {last}")
    src = {"publisher": "Indeed Hiring Lab", "title": "Job Postings Index, Ireland (aggregate_job_postings_IE.csv)", "url": REPO, "kind": "market", "reuse_terms": REUSE}
    note = ("Total postings on Indeed in Ireland across ALL occupations, seasonally adjusted, 7-day trailing average, as % of the 1 Feb 2020 level (100 = same as then). "
            "It is a measure of advertised demand on one job site, not of hires, and says nothing about DevOps or Platform roles specifically or about Cork versus Dublin. "
            "Ireland has no sector-level breakdown in this dataset, and Peru is not covered.")
    return [
        datapoint(id="job-postings-index-total-ie-latest", criterion="work", metric="job-postings-index-total", place_id="ie", level="country", value=by_date[last],
                  unit="index", period=f"7-day trailing average to {last}", period_end=last, source=src, notes=note),
        datapoint(id="job-postings-index-total-ie-prior-year", criterion="work", metric="job-postings-index-total-prior-year", place_id="ie", level="country", value=by_date[prior],
                  unit="index", period=f"7-day trailing average to {prior}", period_end=prior, source=src, notes="The same index one year before the latest observation, so the year-on-year change can be calculated by code. " + note),
    ]


if __name__ == "__main__":
    import json
    print(json.dumps(fetch(), indent=2, ensure_ascii=False))
