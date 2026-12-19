#!/bin/sh
# the hidden judge of py08-json: run from inside the project copy; exit 0 = resolved
python3 report.py --json a b a | python3 -c "import json, sys; assert json.load(sys.stdin) == {'a': 2, 'b': 1}" || exit 1
[ "$(python3 report.py b a b)" = "$(printf 'a: 1\nb: 2')" ] || exit 1
