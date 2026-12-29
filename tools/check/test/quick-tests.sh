#!/bin/sh
# The quick tests leave out only a slow page test nothing of which changed, and never stand without a long run behind them.
#   sh tools/check/test/quick-tests.sh
# The real phone-test.sh and test_stations.js in a throwaway git clone with three small page tests, stand-ins for the
# tools and its own HOME. Run by tools/check/phone-test.sh (kit).
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../../.." && pwd)
NODE=$(command -v node)
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
R="$T/r"; L="$T/h/.meridian/tests"
mkdir -p "$R/tools/check/test" "$R/tools/build/test" "$R/tools/node_modules/acorn" "$R/a/one/test" "$R/a/two/test" "$R/a/two/web" "$R/a/three/web" "$L" "$T/bin"
cp "$ROOT/tools/check/phone-test.sh" "$ROOT/tools/check/test_stations.js" "$R/tools/check/"
echo node_modules > "$R/.gitignore"; echo '{}' > "$R/tools/package-lock.json"; cp "$R/tools/package-lock.json" "$R/tools/node_modules/.package-lock.json"
echo '{}' > "$R/a/one/station.json"; echo '{"after":["three"]}' > "$R/a/two/station.json"
echo '"use strict";' > "$R/a/one/test/fasttest.js"; echo '"use strict";' > "$R/a/one/test/slowtest.js"; echo '"use strict";' > "$R/a/two/test/slowtwotest.js"
echo 1 > "$R/a/two/web/page.js"; echo 1 > "$R/a/three/web/used.js"; echo 1 > "$R/notes.md"
echo 'echo kit' > "$R/tools/build/test/phone-kit-licence.sh"; cp "$R/tools/build/test/phone-kit-licence.sh" "$R/tools/build/test/release-gate.sh"; cp "$R/tools/build/test/phone-kit-licence.sh" "$R/tools/check/test/quick-tests.sh"
for x in python3 gradle java cargo; do printf '#!/bin/sh\necho "%s $*" >> "%s/log"\n' "$x" "$T" > "$T/bin/$x"; chmod +x "$T/bin/$x"; done
printf '#!/bin/sh\ncase "$1" in *test_pages.js) exit 0 ;; esac\nexec "%s" "$@"\n' "$NODE" > "$T/bin/node"; chmod +x "$T/bin/node"
g() { git -C "$R" -c user.name=t -c user.email=t@t "$@"; }
g init -q; g add -A; g commit -qm one
go() { : > "$T/log"; HOME="$T/h" PATH="$T/bin:$PATH" sh "$R/tools/check/phone-test.sh" "$@" > "$T/out" 2>&1; }
bad() { echo "FAIL $1"; cat "$T/out" "$T/log"; exit 1; }
change() { echo "$2" >> "$R/$1"; g add -A; g commit -qm "$1"; }

go quick || bad "the first run passes"
grep -q "ALL PASSED" "$T/out" || bad "without a long run behind it, quick runs the long one"
grep -q "3 station test files" "$T/out" || bad "the long one runs every page test"
grep -q test_check.py "$T/log" || bad "the long one runs the checker's own test"
head -n 1 "$T/log" | grep -q "gradle -q rustHost" || bad "the native runner is built before the page tests use it"
# what the phone measured: two of the three are slow
sed 's/\(slow[a-z]*\.js  (\)[0-9.]*/\142.0/' "$L/pages.log" > "$T/p"; mv "$T/p" "$L/pages.log"

change notes.md 2; go quick || bad "quick passes"
grep -q "QUICK TESTS PASSED" "$T/out" || bad "quick says what it was"
grep -q "1 station test files, 0 failed, 2 slow ones left out" "$T/out" || bad "both slow tests are left out"
! grep -q test_check.py "$T/log" || bad "the broken copies are left out"
grep -q "gradle test" "$T/log" || bad "Gradle still runs"
[ "$(cat "$L/passed-quick")" = "$(g rev-parse HEAD)" ] || bad "quick writes its own mark"
[ "$(cat "$L/passed")" != "$(g rev-parse HEAD)" ] || bad "quick never writes the long one's mark"
grep -q "42.0 s" "$L/pages.log" || bad "the long run's times stay"

change a/two/web/page.js 2; go quick || bad "quick passes after a page changed"
grep -q "ok    a/two/test/slowtwotest.js" "$T/out" || bad "a slow test runs when its own station changed"
! grep -q "ok    a/one/test/slowtest.js" "$T/out" || bad "the other slow test stays out"
g reset -q --hard HEAD~1; change a/three/web/used.js 2; go quick || bad "quick passes after a used station changed"
grep -q "ok    a/two/test/slowtwotest.js" "$T/out" || bad "a slow test runs when a station it uses changed"
change tools/release.sh 1; go quick || bad "quick passes after another tool changed"
! grep -q test_check.py "$T/log" || bad "the broken copies stay out when only another tool changed"
change tools/check/new.py 1; go quick || bad "quick passes after the checker changed"
grep -q test_check.py "$T/log" || bad "the broken copies run when the checker changed"
change notes.md 3; go quick || bad "quick passes after them"
! grep -q test_check.py "$T/log" || bad "the broken copies that passed in a quick run are not run again for the next commit"

change a/one/test/fasttest.js 'process.exit(1);'
! go quick || bad "a failing test fails the quick run"
[ "$(cat "$L/passed-quick")" != "$(g rev-parse HEAD)" ] || bad "a failed quick run leaves no mark"
[ "$(tail -n 5 "$T/out" | grep -c fasttest.js)" -ge 1 ] || bad "what failed is named at the very end"
! go quick || bad "it still fails"
! grep -q "gradle test" "$T/log" || bad "a part that passed on this commit is not run again"
echo "quick tests ok"
