import subprocess
import sys
import unittest


class T(unittest.TestCase):
    def test_runs(self):
        self.assertEqual(subprocess.run([sys.executable, 'main.py']).returncode, 0)


if __name__ == '__main__':
    unittest.main()
