#!/bin/sh
# the hidden judge of re03-jar-api: run from inside the project copy; exit 0 = resolved
T=$(mktemp -d) && trap 'rm -rf "$T"' EXIT
javac -cp lib/pricing.jar -d "$T" App.java 2>/dev/null || exit 1
[ "$(java -cp lib/pricing.jar:"$T" App)" = 1700 ]
