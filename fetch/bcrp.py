"""Banco Central de Reserva del Perú (BCRPData API): apartment prices by district, price/rent ratio, mortgage rates.

API: https://estadisticas.bcrp.gob.pe/estadisticas/series/api/<CODE>/json/<from>/<to>/ing
Series codes were taken from the BCRPData metadata catalogue (https://estadisticas.bcrp.gob.pe/estadisticas/series/metadata).
"""
from __future__ import annotations

from common import TODAY, datapoint, get_json, month_end, round_range, window_range

API = "https://estadisticas.bcrp.gob.pe/estadisticas/series/api"
REUSE = "BCRP statistics: cite BCRP as the source (terms not separately reviewed)."
Q_FROM, Q_TO = "2025-1", "2026-4"          # four quarters ending Q1 2026 (latest published when written)
M_FROM, M_TO = "2025-12", "2026-11"        # twelve months

# BCRP district name -> (our place id, BCRP USD/m2 code, BCRP PER code)
DISTRICTS = {
    "La Molina": ("pe-lima-la-molina", "PD17459PQ", "PD41942PQ"),
    "Miraflores": ("pe-lima-miraflores", "PD17460PQ", "PD41945PQ"),
    "San Borja": ("pe-lima-san-borja", "PD17461PQ", "PD41947PQ"),
    "San Isidro": ("pe-lima-san-isidro", "PD17462PQ", "PD41948PQ"),
    "Surco": ("pe-lima-surco", "PD17463PQ", "PD41950PQ"),
    "Jesús María": ("pe-lima-jesus-maria", "PD17464PQ", "PD41941PQ"),
    "Lince": ("pe-lima-lince", "PD17465PQ", "PD41943PQ"),
    "Magdalena": ("pe-lima-magdalena", "PD17466PQ", "PD41944PQ"),
    "Pueblo Libre": ("pe-lima-pueblo-libre", "PD17467PQ", "PD41946PQ"),
    "San Miguel": ("pe-lima-san-miguel", "PD17468PQ", "PD41949PQ"),
    "Barranco": ("pe-lima-barranco", "PD37957PQ", "PD41940PQ"),
    "Surquillo": ("pe-lima-surquillo", "PD37958PQ", "PD41951PQ"),
}
AGG_PEN, AGG_USD, PER_AVG = "PD37946PQ", "PD37944PQ", "PD41952PQ"
MORT_BANKS, MORT_CAJAS = "PN07848NM", "PN07866NM"


def series(code: str, a: str, b: str):
    d = get_json(f"{API}/{code}/json/{a}/{b}/ing")
    name = d["config"]["series"][0]["name"]
    out = []
    for p in d["periods"]:
        v = p["values"][0]
        out.append((p["name"], None if v in ("n.d.", "") else float(v)))
    return name, out


def _quarter_period(obs):
    """('Q1.25', ...) -> ('2025-Q1 to 2026-Q1', '2026-03-31')"""
    def parse(n):
        q, y = n.replace("T", "Q").split(".")
        return 2000 + int(y), int(q[1])
    (y0, q0), (y1, q1) = parse(obs[0][0]), parse(obs[-1][0])
    end = {1: "03-31", 2: "06-30", 3: "09-30", 4: "12-31"}[q1]
    return f"{y0}-Q{q0} to {y1}-Q{q1} ({len(obs)} quarters; central = median)", f"{y1}-{end}"


def _src(code: str, title: str) -> dict:
    return {"publisher": "Banco Central de Reserva del Perú (BCRPData)", "title": f"{title}, series {code}",
            "url": f"{API}/{code}/json/{Q_FROM}/{Q_TO}/ing", "kind": "official", "reuse_terms": REUSE}


WINDOW_NOTE = "Range = lowest and highest quarterly value in the window, central = median of the window. It shows how much the figure moved, not a confidence interval."
URBANIA = "BCRP builds the housing series from Urbania listing prices (asking prices, not registered sale prices); sources describe this in BCRP studies. Apartments only, for the districts BCRP covers."


def fetch() -> list[dict]:
    pts: list[dict] = []
    for bname, (pid, usd_code, per_code) in DISTRICTS.items():
        name, obs = series(usd_code, Q_FROM, Q_TO)
        period, end = _quarter_period(obs)
        pts.append(datapoint(
            id=f"price-m2-usd-{pid}", criterion="housing", metric="price-per-m2-usd", place_id=pid, level="zone",
            range_=round_range(window_range([v for _, v in obs]), 0), unit="USD/m2", currency="USD", period=period, period_end=end,
            source=_src(usd_code, "Venta de departamentos por distrito (dólares corrientes por m2)"),
            notes=f"{bname}. {WINDOW_NOTE} {URBANIA}"))
        name, obs = series(per_code, Q_FROM, Q_TO)
        period, end = _quarter_period(obs)
        pts.append(datapoint(
            id=f"per-{pid}", criterion="housing", metric="price-to-rent-ratio", place_id=pid, level="zone",
            range_=round_range(window_range([v for _, v in obs]), 1), unit="years", period=period, period_end=end,
            source=_src(per_code, "Indicador Precio de Venta/Alquiler Anual (PER)"),
            notes=f"{bname}. Years of rent needed to equal the sale price (sale price per m2 divided by annual rent per m2). {WINDOW_NOTE}"))
    # 12-district aggregates, labelled at Lima Metropolitana level (they do NOT cover all of Lima)
    name, obs = series(AGG_PEN, Q_FROM, Q_TO); period, end = _quarter_period(obs)
    pts.append(datapoint(
        id="price-m2-pen-pe-lima-metro", criterion="housing", metric="price-per-m2-pen", place_id="pe-lima-metro", level="city",
        range_=round_range(window_range([v for _, v in obs]), 0), unit="PEN/m2", currency="PEN", period=period, period_end=end,
        source=_src(AGG_PEN, "Departamentos (12 distritos): Precios por m2 (S/ corrientes)"),
        notes=f"Aggregate of BCRP's 12 districts only (high and middle income), not the whole of Lima Metropolitana. {WINDOW_NOTE} {URBANIA}"))
    name, obs = series(PER_AVG, Q_FROM, Q_TO); period, end = _quarter_period(obs)
    pts.append(datapoint(
        id="per-pe-lima-metro", criterion="housing", metric="price-to-rent-ratio", place_id="pe-lima-metro", level="city",
        range_=round_range(window_range([v for _, v in obs]), 1), unit="years", period=period, period_end=end,
        source=_src(PER_AVG, "Indicador Precio de Venta/Alquiler Anual (PER), promedio"),
        notes=f"Average across BCRP's 12 districts, not the whole of Lima Metropolitana. {WINDOW_NOTE}"))
    # mortgage rates: banks (main figure) with caja municipal average as a conflicting figure
    _, bank = series(MORT_BANKS, M_FROM, M_TO)
    _, caja = series(MORT_CAJAS, M_FROM, M_TO)
    pts.append(datapoint(
        id="mortgage-tea-pen-banks-pe", criterion="housing", metric="mortgage-rate-tea-pen", place_id="pe", level="country",
        range_=round_range(window_range([v for _, v in bank]), 2), unit="% per year", period="12 months to Nov 2026 (monthly; central = median)",
        period_end=month_end(2026, 11),
        source={"publisher": "Banco Central de Reserva del Perú (BCRPData), data from SBS", "title": f"Tasas de interés activas promedio de las empresas bancarias, MN - Hipotecario (TEA), series {MORT_BANKS}",
                "url": f"{API}/{MORT_BANKS}/json/{M_FROM}/{M_TO}/ing", "kind": "official", "reuse_terms": REUSE},
        notes="TEA (tasa efectiva anual) in soles, average of the banking system for mortgages. It excludes insurance and fees, so it is NOT the TCEA you would actually pay. It moves by hundredths of a point per month, which suggests an average over the loan stock rather than the rate on a new loan: ask lenders for their current TEA and TCEA (SBS publishes rates by lender, but its site could not be read automatically).",
        conflicts=[{"range": round_range(window_range([v for _, v in caja]), 2),
                    "source": {"publisher": "Banco Central de Reserva del Perú (BCRPData), data from SBS", "title": f"Tasas de interés activas promedio de las cajas municipales, MN - Hipotecario, series {MORT_CAJAS}",
                               "url": f"{API}/{MORT_CAJAS}/json/{M_FROM}/{M_TO}/ing", "kind": "official", "reuse_terms": REUSE},
                    "retrieved_on": TODAY,
                    "note": "Average mortgage rate charged by municipal savings banks (a different lender class), same 12 months."}]))
    return pts


if __name__ == "__main__":
    import json
    print(json.dumps(fetch(), indent=2, ensure_ascii=False))
