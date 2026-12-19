#!/bin/sh
# the hidden judge of py02-pages: run from inside the project copy; exit 0 = resolved
python3 -c "from pages import page_count as p; r = range; assert p(list(r(10)), 5) == 2; assert p(list(r(11)), 5) == 3; assert p(list(r(5)), 2) == 3; assert p([1], 5) == 1"
