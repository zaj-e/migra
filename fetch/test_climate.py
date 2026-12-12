import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import climate_common  # noqa: E402
import metoireann  # noqa: E402
import worldbank_homicide as wb  # noqa: E402

ROW = "<tr><td>{}</td>{}</tr>"


def cells(vals):
    return "".join(f"<td>{v}</td>" for v in vals)


HTML = "<table>" + "".join([
    ROW.format("TEMPERATURE (degrees Celsius)", cells(["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Year"])),
    ROW.format("mean temperature", cells([5.7, 5.8, 6.8, 8.6, 11.1, 13.6, 15.2, 15, 13.4, 10.6, 7.8, 6.2, 10])),
    ROW.format("mean num. of days with >= 0.2mm", cells([19, 17, 18, 16, 16, 14, 15, 16, 16, 19, 19, 20, 218.2])),
    ROW.format("short row", cells([1, 2, 3])),
]) + "</table>"


class MetEireannParse(unittest.TestCase):
    def test_numeric_rows_by_label_ignoring_headers_and_short_rows(self):
        t = metoireann.parse(HTML)
        self.assertEqual(set(t), {"mean temperature", "mean num. of days with >= 0.2mm"})
        self.assertEqual(t["mean temperature"][12], 10)
        self.assertEqual(len(t["mean temperature"]), 13)

    def test_first_occurrence_wins(self):
        dup = HTML.replace("</table>", ROW.format("mean temperature", cells([99] * 13)) + "</table>")
        self.assertEqual(metoireann.parse(dup)["mean temperature"][12], 10)


class Build(unittest.TestCase):
    def test_temperature_range_is_the_seasonal_swing_with_the_annual_mean_in_the_middle(self):
        monthly = [5.7, 5.8, 6.8, 8.6, 11.1, 13.6, 15.2, 15, 13.4, 10.6, 7.8, 6.2]
        pts = climate_common.build(station_label="S", place_id="ie-cork", level="region", source={}, prefix="x", monthly_mean=monthly, annual_mean=10.0,
                                   tmax_annual=13.0, tmin_annual=7.0, frost_days=None, rain_total=None, rain_days_02=None, rain_days_5=None, sun_hours_per_day=None)
        mean = next(p for p in pts if p["metric"] == "temp-mean")
        self.assertEqual(mean["range"], {"low": 5.7, "central": 10.0, "high": 15.2})
        self.assertEqual({p["metric"] for p in pts}, {"temp-mean", "temp-daily-max-annual", "temp-daily-min-annual"})  # missing measures are not invented
        self.assertTrue(all(p["period_end"] == "2020-12-31" for p in pts))


class CommonWindow(unittest.TestCase):
    def test_uses_only_years_where_every_country_has_a_value(self):
        s = {"IRL": {y: 1.0 for y in range(2015, 2024)}, "PER": {y: 5.0 for y in range(2015, 2022)}}
        s["IRL"][2024] = None
        self.assertEqual(wb.common_window(s), [2017, 2018, 2019, 2020, 2021])

    def test_a_year_missing_in_one_country_is_skipped(self):
        s = {"A": {2018: 1.0, 2019: None, 2020: 1.0}, "B": {2018: 1.0, 2019: 1.0, 2020: 1.0}}
        self.assertEqual(wb.common_window(s, n=5), [2018, 2020])


if __name__ == "__main__":
    unittest.main()
