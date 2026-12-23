#!/bin/sh
# Termux: every test Meridian has, on this phone, by itself (the kit: sh tools/build/phone-kit.sh, once).
#   sh tools/check/phone-test.sh            all four parts below
#   sh tools/check/phone-test.sh gradle     one part: checks, pages, gradle or kit
# 1. checks  python3 tools/check/check.py --check: every station's rules, generated files, 16 KB configs ("stations ok"),
#            then the checker's own tests (tools/check/test_check.py) and the page/bridge tests (tools/check/test_pages.js)
# 2. pages   node tools/check/test_stations.js: every page test, each running the real page code
# 3. gradle  gradle test --no-daemon --continue: every station's JVM tests (JUnit), each station's even after another
#            fails; the
#            Rust core's host library is built first by build.gradle's rustHost (Termux's cargo). The first run
#            downloads JUnit from Maven Central, later runs need no internet.
# 4. kit     tools/build/test/phone-kit-licence.sh: the build kit's Google licence gate; release-gate.sh: a red commit is
#            never released
# Each part shows its lines as they come, then ok or FAIL; its log is ~/.meridian/tests/<part>.log; the end lists what
# failed. The page tests take the longest; several run at once. Nothing is
# installed, built into an APK, committed or sent anywhere. (It replaces the old Debian audit scripts,
# run-audit-master.sh and its report branches: one branch, one test command.)
set -u
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
LOGS="$HOME/.meridian/tests"
mkdir -p "$LOGS"
[ -s "$HOME/meridian-kit/env.sh" ] && . "$HOME/meridian-kit/env.sh"
ONLY=${1:-}
# the commit under test; empty when the tree has changes of its own (then nothing is remembered)
HEAD=""; [ -n "$(git -C "$ROOT" status --porcelain 2>/dev/null)" ] || HEAD=$(git -C "$ROOT" rev-parse HEAD 2>/dev/null || true)
case "$ONLY" in ""|checks|pages|gradle|kit) ;; *) echo "phone-test.sh: unknown part $ONLY (checks, pages, gradle or kit)" >&2; exit 2 ;; esac
FAILED=""

part() {
  # $1 name  $2... the command; its last line is shown, the whole output goes to the log
  name=$1; shift
  [ -z "$ONLY" ] || [ "$ONLY" = "$name" ] || return 0
  # a part that passed on this very commit is not run again (a part asked for by name always runs)
  if [ -z "$ONLY" ] && [ -n "$HEAD" ] && [ "$(cat "$LOGS/$name.passed" 2>/dev/null)" = "$HEAD" ]; then printf '%-7s ok    (passed on this commit before)\n' "$name"; return 0; fi
  echo "== $name (live below; the whole log: $LOGS/$name.log)"
  t0=$(date +%s)
  # every line shows as it comes and goes to the log; the part's own exit status decides ok or FAIL. No test reads this
  # terminal (/dev/null): one that asked a question would wait for ever, its question in no one's sight
  if { (cd "$ROOT" && "$@") 2>&1 < /dev/null; echo $? > "$LOGS/$name.rc"; } | tee "$LOGS/$name.log" && [ "$(cat "$LOGS/$name.rc")" = 0 ]; then
    printf '%-7s ' "$name"
    echo "ok    ($(( $(date +%s) - t0 )) s) $(tail -n 1 "$LOGS/$name.log")"
    if [ -n "$HEAD" ]; then echo "$HEAD" > "$LOGS/$name.passed"; fi
  else
    printf '%-7s ' "$name"
    echo "FAIL  ($(( $(date +%s) - t0 )) s) see $LOGS/$name.log"
    # what failed, by name; the last lines when nothing says so
    { grep -E '^FAIL |^MISSED| FAILED$|^error:|^[0-9/ ]*MISSED' "$LOGS/$name.log" || tail -n 8 "$LOGS/$name.log"; } | head -n 40 | sed 's/^/        /'
    FAILED="$FAILED $name"
  fi
}

for tool in python3 node gradle java cargo; do
  command -v "$tool" >/dev/null 2>&1 || { echo "Missing $tool: run sh tools/build/phone-kit.sh first." >&2; exit 1; }
done
checks() { python3 tools/check/check.py --check && python3 tools/check/test/publicdocstest.py && python3 tools/check/test_check.py && node tools/check/test_pages.js && echo "checks ok"; }
# the page checks' tools (tools/package-lock.json); the kit installs them, a new clone or a changed lock needs them again
if [ ! -d "$ROOT/tools/node_modules/acorn" ] || [ "$ROOT/tools/package-lock.json" -nt "$ROOT/tools/node_modules/.package-lock.json" ]; then
  echo "installing the page checks' tools (npm ci --prefix tools)"
  npm ci --prefix "$ROOT/tools" --no-audit --no-fund >/dev/null 2>&1 || { echo "npm could not install them: check the internet, then run this again." >&2; exit 1; }
fi
part checks checks
part pages node tools/check/test_stations.js
part gradle gradle test --no-daemon --console=plain --continue
kit() { sh tools/build/test/phone-kit-licence.sh && sh tools/build/test/release-gate.sh; }
part kit kit

echo
if [ -n "$FAILED" ]; then echo "FAILED:$FAILED"; exit 1; fi
# what was tested, for tools/release-all.sh: only a full run on a committed tree counts
if [ -z "$ONLY" ] && [ -n "$HEAD" ]; then echo "$HEAD" > "$LOGS/passed"; fi
echo "ALL PASSED"
