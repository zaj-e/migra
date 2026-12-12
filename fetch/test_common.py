import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import common  # noqa: E402
import bcrp  # noqa: E402


class WindowRange(unittest.TestCase):
    def test_min_median_max_ignoring_missing(self):
        self.assertEqual(common.window_range([3, None, 1, 2]), {"low": 1, "central": 2, "high": 3})

    def test_even_count_median_is_the_mean_of_the_middle_two(self):
        self.assertEqual(common.window_range([1, 2, 3, 4])["central"], 2.5)

    def test_empty_window_is_an_error(self):
        with self.assertRaises(ValueError):
            common.window_range([None, None])


class Dates(unittest.TestCase):
    def test_quarter_end(self):
        self.assertEqual(common.quarter_end("2025Q4"), "2025-12-31")
        self.assertEqual(common.quarter_end("2026Q2"), "2026-06-30")

    def test_month_end(self):
        self.assertEqual(common.month_end(2026, 2), "2026-02-28")
        self.assertEqual(common.month_end(2028, 2), "2028-02-29")
        self.assertEqual(common.month_end(2026, 12), "2026-12-31")

    def test_bcrp_quarter_period(self):
        obs = [("Q2.25", 1.0), ("Q3.25", 2.0), ("Q4.25", 3.0), ("Q1.26", 4.0)]
        self.assertEqual(bcrp._quarter_period(obs), ("2025-Q2 to 2026-Q1 (4 quarters; central = median)", "2026-03-31"))


class Datapoint(unittest.TestCase):
    def test_range_point_has_no_value_and_keeps_retrieval_date(self):
        d = common.datapoint(id="x", criterion="housing", metric="m", place_id="ie", level="country", unit="EUR", period="p", period_end="2026-01-31",
                             source={}, notes="n", range_={"low": 1, "central": 2, "high": 3}, currency="EUR")
        self.assertNotIn("value", d)
        self.assertEqual(d["retrieved_on"], common.TODAY)


if __name__ == "__main__":
    unittest.main()
