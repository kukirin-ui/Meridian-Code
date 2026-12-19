#!/bin/sh
# the hidden judge of re02-export: run from inside the project copy; exit 0 = resolved
T=$(mktemp -d) && trap 'rm -rf "$T"' EXIT
cc -o "$T/avg" main.c -Llib -lstats 2>/dev/null || exit 1
[ "$(LD_LIBRARY_PATH=lib "$T/avg")" = 2.50 ]
