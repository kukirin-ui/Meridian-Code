#!/bin/sh
# Termux: Meridian's tests, on this phone, by itself (the kit: sh tools/build/phone-kit.sh, once). Two sizes:
#   sh tools/check/phone-test.sh            the long one: every test, all four parts below
#   sh tools/check/phone-test.sh quick      the quick one: the same four parts without the slow tests that cannot have
#                                           changed since the last long one that passed on this phone (without one, the
#                                           long one runs)
#   sh tools/check/phone-test.sh gradle     one part: checks, pages, gradle or kit
# 1. checks  python3 tools/check/check.py --check: every station's rules, generated files, 16 KB configs ("stations ok"),
#            then the checker's own tests (tools/check/test_check.py) and the page/bridge tests (tools/check/test_pages.js)
# 2. pages   node tools/check/test_stations.js: every page test, each running the real page code
# 3. gradle  gradle test --no-daemon --continue: every station's JVM tests (JUnit), each station's even after another
#            fails; the
#            Rust core's host library is built first by build.gradle's rustHost (Termux's cargo). The first run
#            downloads JUnit from Maven Central, later runs need no internet.
# 4. kit     tools/build/test/phone-kit-licence.sh: the build kit's Google licence gate; release-gate.sh: a red commit is
#            never released; tools/check/test/quick-tests.sh: what the quick tests may leave out
# The quick one leaves out: the checker's own test (its broken copies), unless the checker changed; a page test that took 10 s or more
# in the long run, unless something it uses changed. Gradle already runs only what changed, in both.
# Each part shows its lines as they come, then ok or FAIL; its log is ~/.meridian/tests/<part>.log; the end lists what
# failed. The page tests take the longest; several run at once. Nothing is
# installed, built into an APK, committed or sent anywhere. (It replaces the old Debian audit scripts,
# run-audit-master.sh and its report branches: one branch, one test command.)
set -u
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
LOGS="$HOME/.meridian/tests"
mkdir -p "$LOGS"
[ -s "$HOME/meridian-kit/env.sh" ] && . "$HOME/meridian-kit/env.sh"
[ ! -f "$ROOT/tools/build/cores.sh" ] || { . "$ROOT/tools/build/cores.sh"; on_fast_cores; }   # tests are demanding work
ONLY=${1:-}; QUICK=""; [ "$ONLY" != quick ] || { QUICK=yes; ONLY=""; }
# the commit under test; empty when the tree has changes of its own (then nothing is remembered)
HEAD=""; [ -n "$(git -C "$ROOT" status --porcelain 2>/dev/null)" ] || HEAD=$(git -C "$ROOT" rev-parse HEAD 2>/dev/null || true)
case "$ONLY" in ""|checks|pages|gradle|kit) ;; *) echo "phone-test.sh: unknown part $ONLY (quick, checks, pages, gradle or kit)" >&2; exit 2 ;; esac
FAILED=""; : > "$LOGS/failed.txt"
# the quick one stands on the last long one that passed here: its commit must be behind this one, and its page times known
BASE=""
if [ -n "$QUICK" ]; then
  BASE=$(cat "$LOGS/passed" 2>/dev/null || true)
  if [ -n "$BASE" ] && [ -s "$LOGS/pages.log" ] && git -C "$ROOT" merge-base --is-ancestor "$BASE" HEAD 2>/dev/null; then
    echo "The quick tests (the long ones passed on this phone at $(git -C "$ROOT" log -1 --format='%h, %cs' "$BASE"))."
  else
    echo "The long tests have not passed on this phone yet, so all of them run now. After that the quick ones are enough."; QUICK=""
  fi
fi

part() {
  # $1 name  $2... the command; its last line is shown, the whole output goes to the log
  name=$1; shift
  [ -z "$ONLY" ] || [ "$ONLY" = "$name" ] || return 0
  # a part that passed on this very commit is not run again (a part asked for by name always runs)
  if [ -z "$ONLY" ] && [ -n "$HEAD" ] && cat "$LOGS/$name.passed" ${QUICK:+"$LOGS/$name-quick.passed"} 2>/dev/null | grep -qx "$HEAD"; then printf '%-7s ok    (passed on this commit before)\n' "$name"; return 0; fi
  # the quick run keeps its own logs: the long run's page times stay
  part=$name; [ -z "$QUICK" ] || name="$name-quick"
  echo "== $part (live below; the whole log: $LOGS/$name.log)"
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
    { grep -E '^FAIL |^MISSED| FAILED$|^error:|^[0-9/ ]*MISSED' "$LOGS/$name.log" || tail -n 8 "$LOGS/$name.log"; } | cut -c 1-300 | head -n 40 | sed 's/^/        /' | tee -a "$LOGS/failed.txt"
    FAILED="$FAILED $name"
  fi
}

for tool in python3 node gradle java cargo; do
  command -v "$tool" >/dev/null 2>&1 || { echo "Missing $tool: run sh tools/build/phone-kit.sh first." >&2; exit 1; }
done
checker() { python3 tools/check/test_check.py || return 1; [ -z "$HEAD" ] || echo "$HEAD" > "$LOGS/checker.passed"; }
quick_checks() {
  python3 tools/check/check.py --check && python3 tools/check/test/publicdocstest.py && python3 tools/check/test_elf16k.py && python3 tools/check/test_apksign.py && python3 tools/check/test_apkid.py && node tools/check/test_pages.js || return 1
  CHECKER="tools/gen tools/check/*.py tools/check/jsgraph.js tools/check/functions.js"
  # since the last commit its broken copies passed on, in a quick run or a long one: they take minutes
  SINCE=$(cat "$LOGS/checker.passed" 2>/dev/null || true)
  [ -n "$SINCE" ] && git merge-base --is-ancestor "$SINCE" HEAD 2>/dev/null || SINCE=$BASE
  set -f; NEW=$(git diff --name-only "$SINCE" -- $CHECKER; git ls-files --others --exclude-standard -- $CHECKER); set +f
  if [ -n "$NEW" ]; then checker || return 1; fi
  echo "checks ok"
}
checks() { python3 tools/check/check.py --check && python3 tools/check/test/publicdocstest.py && python3 tools/check/test_elf16k.py && python3 tools/check/test_apksign.py && python3 tools/check/test_apkid.py && checker && node tools/check/test_pages.js && echo "checks ok"; }
# the page checks' tools (tools/package-lock.json); the kit installs them, a new clone or a changed lock needs them again
if [ ! -d "$ROOT/tools/node_modules/acorn" ] || [ "$ROOT/tools/package-lock.json" -nt "$ROOT/tools/node_modules/.package-lock.json" ]; then
  echo "installing the page checks' tools (npm ci --prefix tools)"
  npm ci --prefix "$ROOT/tools" --no-audit --no-fund >/dev/null 2>&1 || { echo "npm could not install them: check the internet, then run this again." >&2; exit 1; }
fi
# the page tests run programs through the native runner: this commit's, not the one the last run left behind
host() { [ -z "$ONLY" ] || [ "$ONLY" = pages ] || return 0; (cd "$ROOT" && gradle -q rustHost) > "$LOGS/host.log" 2>&1 < /dev/null || { echo "The native runner did not build: see $LOGS/host.log"; tail -n 8 "$LOGS/host.log"; exit 1; }; }
host
if [ -n "$QUICK" ]; then
  part checks quick_checks
  part pages node tools/check/test_stations.js --quick "$LOGS/pages.log" "$BASE"
else
  part checks checks
  part pages node tools/check/test_stations.js
fi
part gradle gradle test --no-daemon --console=plain --continue
kit() { sh tools/build/test/phone-kit-licence.sh && sh tools/build/test/release-gate.sh && sh tools/check/test/quick-tests.sh; }
part kit kit

echo
# by name once more: the parts after it have long moved it off the phone's screen
if [ -n "$FAILED" ]; then echo "FAILED:$FAILED"; cat "$LOGS/failed.txt"; exit 1; fi
# what was tested, for tools/release-all.sh: only a run of all four parts on a committed tree counts
if [ -n "$QUICK" ]; then [ -z "$HEAD" ] || echo "$HEAD" > "$LOGS/passed-quick"; echo "QUICK TESTS PASSED"; exit 0; fi
if [ -z "$ONLY" ] && [ -n "$HEAD" ]; then echo "$HEAD" > "$LOGS/passed"; fi
echo "ALL PASSED"
