import subprocess
import time

child = subprocess.Popen(["sleep", "31337"])
n = 0
while True:
    n += 1
    time.sleep(0.02)
