import unittest
from main import order_total


class T(unittest.TestCase):
    def test_quantity(self):
        self.assertEqual(order_total({"items": [{"price": 3, "qty": 2}]}), 6)


if __name__ == '__main__':
    unittest.main()
