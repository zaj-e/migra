# placecompare — Lima vs Ireland, criterion by criterion

A small static web tool that compares **living in Lima (Peru)** with **living in Ireland** (Cork city, Kinsale or Dublin), one criterion at a time, using public data with sources, dates and ranges.

**It never gives a total score, ranking, verdict or "winner".** You decide.

Status: **Milestones 0-3 done** (scaffold, Money, Housing, Work) plus **Healthcare** (Phase 2) and **Climate** and **Safety** (Phase 3). and **People and society** (your own ratings and notes, subjective). Education was skipped: it is only shown when you have children.

## Principles

Every number carries its source, period and retrieval date; derived figures come from tested code, not prose; rules apply only to the person type they name; conflicting sources are shown; figures are ranges where uncertain; data is kept at the geography level at which it is published (Kinsale never inherits a Cork city value). Full rules: [AGENTS.md](AGENTS.md).

## Run locally

Requires Node 22+.

```bash
npm install
npm run dev        # local dev server
npm run build      # static site into dist/
npm run preview    # serve dist/
```

## Check and test

```bash
npm run check      # schema, plausibility, geography, rule dates, privacy guard, app safety
npm test           # unit tests (engine, app state, checks)
python3 -m unittest discover -s fetch   # fetcher helper tests (no network)
npm run typecheck
```

CI runs all of these on every change. GitHub Pages is deployed by `.github/workflows/deploy.yml` only from `main`, after checks and tests pass. In the repository settings, set Pages → Source to "GitHub Actions".

## Data

`data/` holds public data only, as JSON, validated by `data/schema/`:

- `places.json` — country → region → city/town → zone
- `criteria.json`, `person-types.json`, `metrics.json` — registries (metrics carry the freshness policy and plausible range)
- `points/*.json` — sourced data points; `rules/*.json` — tax, lending and permit rules with `applies_to` and effective dates

## Updating data

Data changes only when you ask. Fetchers in `fetch/` propose new values and print a change table (metric, place, old → new, source, period, retrieved date). Nothing is committed until you approve it:

```bash
python3 fetch/update.py            # dry run
python3 fetch/update.py --write    # write, then review and approve before committing
```

See `fetch/README.md`.

## Privacy

- This repository is public. Personal inputs are never committed.
- Your inputs live **only in your browser** (`localStorage`, keys prefixed `placecompare:`), **unencrypted**. Use "Delete my data on this device" to remove them.
- `localStorage` is shared by every GitHub Pages project under the same `<user>.github.io` origin. All keys here are namespaced, but any other project on that origin can read them. Do not use a shared computer or browser profile for sensitive inputs.
- Export/import uses files named `*.placecompare.json`, which are git-ignored; CI fails if one is committed.
- Personal inputs are never put in the URL.
- The page loads no third-party scripts, fonts or analytics, and has a strict Content-Security-Policy. All data is rendered as text.
