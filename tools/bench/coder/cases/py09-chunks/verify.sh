#!/bin/sh
# the hidden judge of py09-chunks: run from inside the project copy; exit 0 = resolved
python3 -c "from chunk import chunks as c; assert c([1, 2, 3], 2) == [[1, 2], [3]]; assert c([1, 2, 3, 4], 2) == [[1, 2], [3, 4]]; assert c([1], 3) == [[1]]; assert c([], 2) == []"
