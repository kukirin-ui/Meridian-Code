import unittest
from net import port


class T(unittest.TestCase):
    def test_number(self):
        self.assertEqual(port('80'), 80)

    def test_word(self):
        self.assertIsNone(port('abc'))


if __name__ == '__main__':
    unittest.main()
