#!/bin/sh
# the hidden judge of js08-json: run from inside the project copy; exit 0 = resolved
T=$(mktemp -d) && trap 'rm -rf "$T"' EXIT
printf 'one two\nthree\n' > "$T/in.txt"
node stats.js --json "$T/in.txt" | node -e "let d = ''; process.stdin.on('data', (c) => d += c).on('end', () => { const o = JSON.parse(d); process.exit(o.lines === 2 && o.words === 3 ? 0 : 1); })" || exit 1
[ "$(node stats.js "$T/in.txt")" = "$(printf 'lines: 2\nwords: 3')" ] || exit 1
