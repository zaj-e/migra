# fetch/ — one fetcher per source

Standard-library Python. Run from the repository root:

```bash
python3 fetch/update.py                  # dry run: prints the change table, writes nothing
python3 fetch/update.py --only cso,ecb   # a subset
python3 fetch/update.py --write          # writes the files; commit ONLY after the change table is approved
```

| Fetcher | Source | Writes | Notes |
|---|---|---|---|
| `cso.py` | CSO PxStat: HPM04, HPM05 (house prices), RIQ02 (RTB rents) | `data/points/housing-cso.json` | Kinsale uses Eircode area P17 for prices and the RTB "Kinsale, Cork" row for rents. A place with no published figure gets **no** data point (the UI falls back to a broader level and says so). |
| `bcrp.py` | BCRPData API: apartment prices by district, price/rent ratio, bank mortgage rates | `data/points/housing-bcrp.json` | Series codes come from the BCRPData metadata catalogue. |
| `hiringlab.py` | Indeed Hiring Lab job postings index, Ireland (CC BY 4.0) | `data/points/work-hiringlab.json` | Total postings only; no sector split for Ireland, and Peru is not covered. |
| `cso.py` (`cso_ict`) | CSO PxStat EHQ03: employment and earnings, information and communication sector | `data/points/work-cso.json` | National figures only. |
| `ecb.py` | ECB Data Portal MIR: Irish mortgage rates (reported by the Central Bank of Ireland) | `data/points/housing-ecb.json` | |

Rules and conventions:

- A fetcher **never commits and never writes without `--write`**. The user approves the change table (metric, place, old → new, source, period, retrieved date) before anything is committed.
- Windowed figures: `low` = minimum, `central` = median, `high` = maximum of the last 4 quarters or 12 months. This shows how much the figure moved; it is not a confidence interval.
- `period_end` is the last day the figure describes. The UI measures staleness from it.
- Use an honest, descriptive User-Agent (see `common.py`). Official APIs only; for listings sites use their published reports, never scrape ads.
- API keys, if ever needed, come from environment variables supplied by repository secrets. Never log or echo them.
- Hand-researched data (rules, fees, FX points) is not touched by fetchers; it lives in other files and cites its source.
- Offline tests: `python3 -m unittest discover -s fetch`.

Not automated (hand-entered, each citing its source): FX (`money.json`), tax, lending and permit rules, recruiter salary ranges (`work-salaries.json`, Morgan McKinley pages are JavaScript-driven), layoff announcements (`work-layoffs.json`), and Irish buying fees. The Daft.ie report, the SBS site, Indeed Peru and some lender PDFs block automated access.
