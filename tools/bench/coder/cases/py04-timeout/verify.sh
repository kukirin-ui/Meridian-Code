#!/bin/sh
# the hidden judge of py04-timeout: run from inside the project copy; exit 0 = resolved
python3 -c "import settings as s; assert s.timeout({}) == 30; assert s.timeout({'timeout': 5}) == 5; assert s.retries({}) == 3"
