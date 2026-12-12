import sys

sys.setrecursionlimit(5000)
big = list(range(1000000))
text = "y" * 100000
loop = []
loop.append(loop)
table = {i: str(i) for i in range(50000)}

def down(n):
    if n == 0:
        bottom = True
        return bottom
    return down(n - 1)

down(1000)
