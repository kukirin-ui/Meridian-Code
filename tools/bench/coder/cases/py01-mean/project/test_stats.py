import unittest
import stats


class T(unittest.TestCase):
    def test_mean(self):
        self.assertEqual(stats.mean([1, 2]), 1.5)

    def test_total(self):
        self.assertEqual(stats.total([1, 2]), 3)


if __name__ == '__main__':
    unittest.main()
