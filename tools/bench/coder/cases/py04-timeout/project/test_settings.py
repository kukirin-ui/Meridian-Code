import unittest
import settings


class T(unittest.TestCase):
    def test_timeout_default(self):
        self.assertEqual(settings.timeout({}), 30)

    def test_retries(self):
        self.assertEqual(settings.retries({}), 3)


if __name__ == '__main__':
    unittest.main()
