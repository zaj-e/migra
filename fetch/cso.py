"""CSO PxStat: house prices (HPM04 by Eircode area, HPM05 by RPPI region) and RTB average monthly rents (RIQ02)."""
from __future__ import annotations

from common import datapoint, get_json, month_end, quarter_end, round_range, window_range

API = "https://ws.cso.ie/public/api.restful/PxStat.Data.Cube_API"
REUSE = "CSO and RTB statistics: reuse permitted with attribution per the CSO copyright notice (terms not separately reviewed)."


def dataset(table: str) -> dict:
    return get_json(f"{API}.ReadDataset/{table}/JSON-stat/2.0/en", timeout=120)


class Cube:
    def __init__(self, d: dict):
        self.d = d
        self.labels = {k: list(v["category"]["label"].values()) for k, v in d["dimension"].items()}

    def get(self, **sel):
        i = 0
        for dim, size in zip(self.d["id"], self.d["size"]):
            i = i * size + self.labels[dim].index(sel[dim])
        return self.d["value"][i]


def _src(table: str, title: str, publisher: str = "Central Statistics Office (CSO)") -> dict:
    return {"publisher": publisher, "title": f"{title} (PxStat table {table})",
            "url": f"https://data.cso.ie/table/{table}", "kind": "official", "reuse_terms": REUSE}


# --- house prices -----------------------------------------------------------------------------
def prices() -> list[dict]:
    pts = []
    hpm05, hpm04 = Cube(dataset("HPM05")), Cube(dataset("HPM04"))
    months = hpm05.labels["TLIST(M1)"][-12:]
    y, m = int(months[-1].split()[0]), ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"].index(months[-1].split()[1]) + 1
    period = f"{months[0]} to {months[-1]} (12 months; central = median of monthly medians)"
    end = month_end(y, m)
    note_common = ("Median price in each month (sales filed with Revenue's stamp duty system, market-based household purchases, all dwelling types and statuses). "
                   "Range = lowest and highest monthly median; central = median of the 12 monthly medians. Neither is a 12-month median of all sales.")
    for region, pid, lvl in [("Cork City", "ie-cork-city", "city"), ("Dublin City", "ie-dublin-city", "city"), ("Cork County", "ie-cork", "region")]:
        sel = dict(**{"TLIST(M1)": None}, C03347V04034="All Dwelling Types", C03346V04033="All Dwelling Statuses", C03341V04028="Filings", C03348V04035=region)
        med = [hpm05.get(STATISTIC="Median Price", **{**sel, "TLIST(M1)": mo}) for mo in months]
        vol = [hpm05.get(STATISTIC="Volume of Sales", **{**sel, "TLIST(M1)": mo}) for mo in months]
        pts.append(datapoint(
            id=f"median-price-{pid}", criterion="housing", metric="median-home-price", place_id=pid, level=lvl,
            range_=round_range(window_range(med), 0), unit="EUR", currency="EUR", period=period, period_end=end,
            source=_src("HPM05", "Market-based Household Purchases of Residential Dwellings, by RPPI region"),
            notes=f"{region}. {note_common} Sales in the window: {int(sum(v for v in vol if v))}."))
    # Kinsale = Eircode routing area P17 (Kinsale and surrounding area). Small samples: expect wide ranges.
    for buyer, metric, suffix in [("All Buyer Types", "median-home-price", ""), ("Household Buyer - First-Time Buyer Owner-Occupier", "median-home-price-ftb", "-ftb")]:
        sel = dict(C03346V04033="All Dwelling Statuses", C03349V04063="P17: Kinsale", C03341V04028="Filings", C03344V04031=buyer)
        med = [hpm04.get(STATISTIC="Median Price", **{**sel, "TLIST(M1)": mo}) for mo in months]
        vol = [hpm04.get(STATISTIC="Volume of Sales", **{**sel, "TLIST(M1)": mo}) for mo in months]
        pts.append(datapoint(
            id=f"median-price-ie-kinsale{suffix}", criterion="housing", metric=metric, place_id="ie-kinsale", level="town",
            range_=round_range(window_range(med), 0), unit="EUR", currency="EUR", period=period, period_end=end,
            source=_src("HPM04", "Market-based Household Purchases of Residential Dwellings, by Eircode area"),
            notes=(f"Eircode routing area P17 (Kinsale and the surrounding area, not only the town). {note_common} "
                   f"Sales in the window: {int(sum(v for v in vol if v))} (monthly counts {int(min(vol))} to {int(max(vol))}); with so few sales a single sale moves the monthly median, hence the wide range."
                   + (" First-time buyer owner-occupier purchases only." if suffix else ""))))
    return pts


# --- rents ------------------------------------------------------------------------------------
RENT_PLACES = [("Cork City", "ie-cork-city", "city"), ("Kinsale, Cork", "ie-kinsale", "town"), ("Cork", "ie-cork", "region"), ("Dublin", "ie-dublin", "region")]


def rents() -> list[dict]:
    pts = []
    c = Cube(dataset("RIQ02"))
    quarters = c.labels["TLIST(Q1)"][-4:]
    period = f"{quarters[0]} to {quarters[-1]} (4 quarters; central = median)"
    for loc, pid, lvl in RENT_PLACES:
        for bed, metric, tag in [("One bed", "rent-1bed-monthly", "1bed"), ("Two bed", "rent-2bed-monthly", "2bed")]:
            vals = [c.get(STATISTIC="RTB Average Monthly Rent Report", **{"TLIST(Q1)": q, "C02970V03592": bed, "C02969V03591": "All property types", "C03004V03625": loc}) for q in quarters]
            if all(v is None for v in vals):
                continue  # not published for this place: do NOT fill from another level here; the UI falls back and says so
            n_missing = sum(v is None for v in vals)
            pts.append(datapoint(
                id=f"rent-{tag}-{pid}", criterion="housing", metric=metric, place_id=pid, level=lvl,
                range_=round_range(window_range(vals), 0), unit="EUR/month", currency="EUR", period=period, period_end=quarter_end(quarters[-1]),
                source=_src("RIQ02", "RTB Average Monthly Rent Report", "Residential Tenancies Board (RTB), via CSO PxStat"),
                notes=(f"{loc}. Average monthly rent of tenancies registered with the RTB in each quarter, all property types. These are rents on registered tenancies "
                       "(including existing tenancies at registration), usually lower than asking rents on listing sites. Range = lowest and highest quarterly value; central = median."
                       + (f" {n_missing} of 4 quarters not published for this location." if n_missing else "")
                       + (" County Dublin level: RTB does not publish a Dublin City total in this table." if pid == "ie-dublin" else ""))))
    return pts


# --- information and communication sector: employment and earnings (EHQ03) ----------------------
def ict_sector() -> list[dict]:
    c = Cube(dataset("EHQ03"))
    quarters = c.labels["TLIST(Q1)"]
    latest, prior = quarters[-1], quarters[-5]
    sec, emp = "Information and communication (J)", "All employees"
    src = _src("EHQ03", "Average Earnings, Hours Worked, Employment and Labour Costs, by NACE sector")
    base = ("Sector J covers software publishing and development, IT services, telecoms, media and publishing: all employees and all occupations (managers, professionals and others). "
            "It is a national figure, not a Cork or Dublin figure, and it is NOT a DevOps or Platform Engineer pay or headcount. ")
    def get(stat, q):
        return c.get(STATISTIC=stat, **{"TLIST(Q1)": q, "C02665V03225": sec, "C02397V02888": emp})
    earn = [get("Average Weekly Earnings", q) for q in quarters[-4:]]
    out = [
        datapoint(id="ict-sector-employment-ie-latest", criterion="work", metric="ict-sector-employment", place_id="ie", level="country", value=get("Employment", latest),
                  unit="persons", period=latest, period_end=quarter_end(latest), source=src, notes=base + "Employees in the quarter."),
        datapoint(id="ict-sector-employment-ie-prior-year", criterion="work", metric="ict-sector-employment-prior-year", place_id="ie", level="country", value=get("Employment", prior),
                  unit="persons", period=prior, period_end=quarter_end(prior), source=src, notes=base + "The same quarter a year earlier, so the year-on-year change can be calculated by code. The series is volatile quarter to quarter."),
        datapoint(id="ict-sector-weekly-earnings-ie", criterion="work", metric="ict-sector-weekly-earnings", place_id="ie", level="country", range_=round_range(window_range(earn), 0),
                  unit="EUR/week", currency="EUR", period=f"{quarters[-4]} to {latest} (4 quarters; central = median)", period_end=quarter_end(latest), source=src,
                  notes=base + "Average weekly earnings including irregular pay and bonuses. Range = lowest and highest quarter; central = median. Multiply by 52 for a yearly figure: that is an average over everyone in the sector."),
    ]
    return out


def fetch() -> list[dict]:
    return prices() + rents()


if __name__ == "__main__":
    import json
    print(json.dumps(fetch(), indent=2, ensure_ascii=False))
