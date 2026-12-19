import unittest
from report import counts


class T(unittest.TestCase):
    def test_counts(self):
        self.assertEqual(counts(['a', 'b', 'a']), {'a': 2, 'b': 1})


if __name__ == '__main__':
    unittest.main()
