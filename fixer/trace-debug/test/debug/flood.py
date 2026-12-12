import sys

for i in range(100000):
    print("line", i)
sys.stdout.write("no newline at the end")
sys.stdout.flush()
marker = 42
print()
print("after the flood")
