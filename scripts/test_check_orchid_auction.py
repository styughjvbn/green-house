import unittest
from datetime import date
from unittest.mock import patch

from check_orchid_auction import REALTIME_PATH, STATISTICS_PATH, check_auction


class CheckOrchidAuctionTest(unittest.TestCase):
    def setUp(self):
        self.auction_date = date(2026, 12, 2)
        self.statistics_row = {
            "DANCD": "0",
            "SALEDATE": "2026-12-02",
            "CMPCD": "7368200686",
            "FLOWERGUBN": "3",
            "TOTQTY": 24,
        }

    @patch("check_orchid_auction.fetch_rows")
    def test_statistics_require_exact_date_market_and_category(self, fetch_rows):
        row = self.statistics_row
        fetch_rows.return_value = [
            dict(row, DANCD="1", TOTQTY=100),
            dict(row, SALEDATE="2026-12-04", TOTQTY=100),
            dict(row, CMPCD="0000000001", TOTQTY=100),
            dict(row, FLOWERGUBN="2", TOTQTY=100),
            row,
            dict(row, TOTQTY=5),
        ]

        result = check_auction("고양", self.auction_date)

        self.assertEqual(result["status"], "confirmed")
        self.assertEqual(result["source"], STATISTICS_PATH)
        self.assertEqual(result["trade_quantity"], 29)
        self.assertEqual(fetch_rows.call_count, 1)

    @patch("check_orchid_auction.fetch_rows", return_value=[])
    def test_goyang_with_no_statistics_is_unconfirmed(self, fetch_rows):
        self.assertEqual(check_auction("고양", self.auction_date)["status"], "unconfirmed")
        self.assertEqual(fetch_rows.call_count, 1)

    @patch("check_orchid_auction.fetch_rows")
    def test_realtime_requires_a_positive_sale_on_the_requested_date(self, fetch_rows):
        sale = {"SALEDATE": "20261202", "CMPCD": "0000000001", "MEJANG": "3", "QTY": 2, "COST": 500}
        other_rows = [dict(sale, SALEDATE="20261203"), dict(sale, COST=0)]
        fetch_rows.side_effect = [[], other_rows, [], [*other_rows, sale]]

        self.assertEqual(check_auction("양재", self.auction_date)["status"], "unconfirmed")
        result = check_auction("양재", self.auction_date)
        self.assertEqual(result["status"], "confirmed")
        self.assertEqual(result["source"], REALTIME_PATH)
        self.assertIsNone(result["trade_quantity"])


if __name__ == "__main__":
    unittest.main()
