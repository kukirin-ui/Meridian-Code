#!/bin/sh
# the hidden judge of py03-longest: run from inside the project copy; exit 0 = resolved
out=$(printf '' | python3 words.py) || exit 1
[ -z "$out" ] || exit 1
[ "$(echo 'a bbb cc' | python3 words.py)" = bbb ] || exit 1
