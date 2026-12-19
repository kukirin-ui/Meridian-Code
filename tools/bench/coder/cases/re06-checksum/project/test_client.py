import subprocess
import unittest
from client import checksum


class T(unittest.TestCase):
    def test_matches_server(self):
        for s in (b'', b'a', b'hello world'):
            want = subprocess.run(['java', '-cp', 'lib/server.jar', 'Checksum', s.decode()], capture_output=True, text=True).stdout.strip()
            self.assertEqual(str(checksum(s)), want, s)


if __name__ == '__main__':
    unittest.main()
