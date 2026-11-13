import unittest
from decimal import Decimal

from starter import recommend_price, sample_fetch_offers


class RecommendPriceTests(unittest.IsolatedAsyncioTestCase):
    async def test_applies_price_from_eligible_offers(self):
        result = await recommend_price(
            sample_fetch_offers, Decimal("5000.00"), Decimal("4600.00")
        )

        self.assertIsInstance(result["price"], Decimal)
        self.assertEqual(result["price"], Decimal("4728.00"))
        self.assertEqual(result["decision"], "APPLY")
        self.assertTrue(result["reason"])

    async def test_applies_floor_at_exactly_thirty_percent(self):
        result = await recommend_price(
            sample_fetch_offers, Decimal("4000.00"), Decimal("5200.00")
        )

        self.assertEqual(result["price"], Decimal("5200.00"))
        self.assertEqual(result["decision"], "APPLY")
