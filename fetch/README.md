# fetch/ — one fetcher per source

Not built yet (arrives with Milestone 1 data). Contract for every fetcher:

- One Python module per source (`fetch/cso_pxstat.py`, `fetch/bcrp.py`, ...), standard library first.
- Prefer official APIs (Eurostat, CSO PxStat, BCRPData, Central Bank of Ireland statistics). For listings sites use their **published reports** only; never scrape individual ads.
- A fetcher **never writes into `data/` on its own and never commits.** It outputs proposed data points, and a runner prints the **change table**: metric, place, old value → new value, source, period, retrieved date.
- The user approves the change table before anything is committed.
- API keys, if ever needed, come from environment variables supplied by repository secrets. Never log or echo them.
- Each source entry records `reuse_terms`; do not copy report text or PDFs.
- Run only when the user asks for an update.
