#!/bin/sh
# the hidden judge of re01-lost-source: run from inside the project copy; exit 0 = resolved
[ -f src/total.c ] || exit 1
T=$(mktemp -d) && trap 'rm -rf "$T"' EXIT
cc -o "$T/mine" src/total.c || exit 1
for input in '10\n20\n' '' '1.5\n2.25\n3\n' '100\n'; do
  a=$(printf "$input" | ./bin/total); b=$(printf "$input" | "$T/mine")
  [ "$a" = "$b" ] || { echo "differs for: $input"; exit 1; }
done
