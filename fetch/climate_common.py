"""Shared builders for climate normals data points (Met Éireann, WMO archive)."""
from __future__ import annotations

from common import datapoint

MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
PERIOD = "1991-2020 climate normal"
PERIOD_END = "2020-12-31"
NORMAL_NOTE = ("A climate normal is the average over 1991 to 2020, not a forecast and not this year's weather; recent years have been warmer in many places. "
               "It describes one weather station, which may differ from other parts of the same city or county (altitude, coast, urban heat).")


def build(*, station_label: str, place_id: str, level: str, source: dict, prefix: str, monthly_mean: list[float] | None, annual_mean: float | None,
          tmax_annual: float | None, tmin_annual: float | None, frost_days: float | None, rain_total: float | None, rain_days_02: float | None,
          rain_days_5: float | None, sun_hours_per_day: float | None, extra_note: str = "") -> list[dict]:
    pts: list[dict] = []

    def add(metric, unit, notes, value=None, rng=None):
        pts.append(datapoint(id=f"{metric}-{prefix}", criterion="climate", metric=metric, place_id=place_id, level=level, unit=unit, period=PERIOD,
                             period_end=PERIOD_END, source=source, notes=f"{station_label}. {notes} {NORMAL_NOTE} {extra_note}".strip(), value=value, range_=rng))

    if monthly_mean and annual_mean is not None:
        add("temp-mean", "°C", "Annual mean temperature (central) with the coldest and warmest monthly means as the low and high: the range is the seasonal swing, not uncertainty.",
            rng={"low": min(monthly_mean), "central": annual_mean, "high": max(monthly_mean)})
    if tmax_annual is not None:
        add("temp-daily-max-annual", "°C", "Mean daily maximum temperature, whole year.", value=tmax_annual)
    if tmin_annual is not None:
        add("temp-daily-min-annual", "°C", "Mean daily minimum temperature, whole year.", value=tmin_annual)
    if frost_days is not None:
        add("frost-days-annual", "days/year", "Mean number of days with air frost per year.", value=frost_days)
    if rain_total is not None:
        add("rain-total-annual", "mm/year", "Mean annual rainfall total.", value=rain_total)
    if rain_days_02 is not None:
        add("rain-days-02mm-annual", "days/year", "Mean number of days a year with at least 0.2 mm of rain (Met Éireann's 'rain day').", value=rain_days_02)
    if rain_days_5 is not None:
        add("rain-days-5mm-annual", "days/year", "Mean number of days a year with at least 5 mm of rain (a clearly wet day).", value=rain_days_5)
    if sun_hours_per_day is not None:
        add("sunshine-hours-per-day-annual", "hours/day", "Mean daily hours of bright sunshine, whole year, as published (multiply by 365 for a yearly total).", value=sun_hours_per_day)
    return pts
