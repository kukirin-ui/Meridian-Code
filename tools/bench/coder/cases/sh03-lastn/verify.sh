#!/bin/sh
# the hidden judge of sh03-lastn: run from inside the project copy; exit 0 = resolved
T=$(mktemp) && trap 'rm -f "$T"' EXIT
printf '1\n2\n3\n4\n5\n' > "$T"
[ "$(sh lastn.sh 3 "$T")" = "$(printf '3\n4\n5')" ] && [ "$(sh lastn.sh 1 "$T")" = 5 ]
