import unittest
from pages import page_count


class T(unittest.TestCase):
    def test_partial_last_page(self):
        self.assertEqual(page_count(list(range(5)), 2), 3)


if __name__ == '__main__':
    unittest.main()
