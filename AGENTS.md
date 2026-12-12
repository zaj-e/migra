# AGENTS.md — rules for AI agents working in this repository

## Purpose

This tool compares **living in Lima (Peru)** with **living in Ireland (Cork city, Kinsale or Dublin)**, criterion by criterion, with verifiable data and ranges, so that **the user decides**.

**The tool never gives a single verdict, a total score, a ranking or a "winner".** Every result shows its source, its date and its uncertainty.

The comparison is only "live in Lima" versus "live in one Irish location". Do not model remote work for a foreign employer while living in Lima, or any other mixed scenario.

## The seven rules

1. **No number without a source.** Every value carries its source, the period it refers to, and the date it was retrieved.
2. **The code calculates, never the AI in prose.** Derived figures (net pay, mortgage payment, maximum loan, time to save a deposit) come from tested functions whose rules cite their source. Do not compute figures by hand in answers, docs or data notes.
3. **Rules apply to a specific person type.** Encode who a rule applies to (`applies_to`, ids in `data/person-types.json`) and never apply it to another. If a rule is unknown for a person type, the function returns `unknown` with a reason. It never guesses.
4. **Conflicting sources are shown, not hidden.** Record them in `conflicts` and show them in the UI.
5. **Ranges, not single points**, wherever the data is uncertain (low / central / high).
6. **Data is stored at the level it is published.** If a Kinsale figure does not exist, the UI says it uses the County Cork or Cork city figure. Never derive a value for a place from another level.
7. **Peruvian rates:** distinguish TEA (effective annual rate) from TCEA (total cost including insurance and fees). Convert TEA to a monthly rate as `(1+TEA)^(1/12)-1`, never `TEA/12`.

## Working rules

- **Research current primary sources** before adding or changing data. Check that a source is current. Label secondary sources (`kind: secondary`). Save every source (publisher, title, URL, reuse terms).
- **Republished figures:** store the figure with citation and link. Do not copy report text or PDFs into the repository. Note each source's reuse terms in its entry.
- **Data updates only on request.** An update runs the fetchers, writes new values, and produces a change table (metric, place, old → new value, source, period, retrieved date). The user approves before anything is committed. Never push to the default branch or merge without approval.
- **Scope:** Lima versus Ireland (Cork city, Kinsale, Dublin). No remote-work scenario. **No new criteria or features without the user's explicit yes.**
- **Phases:** Phase 1 = Money, Housing, Work. Phase 2 = Healthcare, Education. Phase 3 = Climate, Safety, People and society. Implement one milestone at a time and stop to show it. Do not start Phase 2 without asking.
- Ask the user at most one or two questions at a time, only when the answer changes what you build.
- The UI is in English.

## The repository is public — privacy rules

Anything committed is public forever, even after deletion (history, forks, caches).

- **Never commit** personal inputs, snapshots, exports, other people's messages or screenshots, personal backstory, or API keys. Do not put the user's name, email or situation in data, notes, tests, commit messages or docs.
- Personal inputs (salary, savings, expenses, age, household, health plan, ratings, notes) live only in the browser (`localStorage`, keys namespaced `placecompare:`) and in exported files named `*.placecompare.json`, which are git-ignored. CI fails if such a file, or any file outside the expected data schema, is committed (`checks/`).
- Secrets go only in repository secrets, never in code or logs. Workflows must not echo secrets, and workflows triggered by pull requests from forks must not receive secrets.
- The page loads **no third-party scripts**: no analytics, trackers, CDN fonts or libraries. Bundle every dependency. Keep the strict Content-Security-Policy meta tag (own origin only).
- Render all data and notes as **text** (`textContent`), never as HTML.
- **Never put personal inputs in the URL** (no query strings or hashes with salaries).
- `localStorage` is shared by all GitHub Pages projects of the same account. Keep every key under the `placecompare:` prefix.
- Keep the "Delete my data on this device" button and the notice that data is stored unencrypted in this browser only.

## Layout

```
data/     public data points and rules (JSON) + schema/
fetch/    Python fetchers, one per source (stdlib-first)
checks/   validation scripts (schema, plausibility, geography, rule dates, privacy)
engine/   TypeScript pure calculation functions + tests
app/      static web app (English UI)
```

Before finishing any change run `npm run check && npm test && npm run typecheck && npm run build`.
