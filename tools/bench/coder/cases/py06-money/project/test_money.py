import unittest
from money import fmt


class T(unittest.TestCase):
    def test_fmt(self):
        self.assertEqual(fmt(1234), '$12.34')


if __name__ == '__main__':
    unittest.main()
