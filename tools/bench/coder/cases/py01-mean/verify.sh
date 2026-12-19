#!/bin/sh
# the hidden judge of py01-mean: run from inside the project copy; exit 0 = resolved
python3 -c "import stats; assert stats.mean([1, 2]) == 1.5; assert stats.mean([3]) == 3; assert stats.mean([1, 2, 4]) == 7 / 3"
