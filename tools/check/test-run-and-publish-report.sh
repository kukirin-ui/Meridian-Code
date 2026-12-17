#!/usr/bin/env bash
set -euo pipefail
HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
RUNNER="$HERE/run-and-publish-report.sh"
bash -n "$RUNNER"
TMP=$(mktemp -d "${TMPDIR:-/tmp}/meridian-report-selftest.XXXXXX")
cleanup() { rm -rf "$TMP"; }
trap cleanup EXIT
REPO="$TMP/repo"
REMOTE="$TMP/origin.git"
mkdir -p "$REPO/tools/check"
git init --bare "$REMOTE" >/dev/null
git -C "$REPO" init >/dev/null
git -C "$REPO" checkout -b main >/dev/null
git -C "$REPO" config user.name "Meridian Report Self Test"
git -C "$REPO" config user.email "meridian-report-selftest@example.invalid"
cp "$RUNNER" "$REPO/tools/check/run-and-publish-report.sh"
printf 'baseline\n' > "$REPO/README.md"
git -C "$REPO" add README.md tools/check/run-and-publish-report.sh
git -C "$REPO" commit -m "self-test baseline" >/dev/null
git -C "$REPO" remote add origin "$REMOTE"
git -C "$REPO" push -u origin main >/dev/null
TESTED_SHA=$(git -C "$REPO" rev-parse HEAD)
printf 'unrelated local edit\n' > "$REPO/user-local-edit.txt"
set +e
OUTPUT=$(cd "$REPO" && bash tools/check/run-and-publish-report.sh \
  'printf "first command output\n"' \
  'printf "intentional failure\n"; exit 7' \
  'printf "command after failure still ran\n"' 2>&1)
RC=$?
set -e
[[ "$RC" -eq 1 ]] || { echo "FAIL: expected test-failure exit 1, got $RC"; printf '%s\n' "$OUTPUT"; exit 1; }
REPORT_BRANCH=$(printf '%s\n' "$OUTPUT" | sed -n 's/^REPORT_BRANCH=//p' | tail -n 1)
REPORT_PATH=$(printf '%s\n' "$OUTPUT" | sed -n 's/^REPORT_PATH=//p' | tail -n 1)
REPORTED_SHA=$(printf '%s\n' "$OUTPUT" | sed -n 's/^TESTED_SHA=//p' | tail -n 1)
grep -q '^REPORT_PUBLISH=PASS$' <<< "$OUTPUT" || { echo "FAIL: expected first report publication"; printf '%s\\n' "$OUTPUT"; exit 1; }
[[ -n "$REPORT_BRANCH" && -n "$REPORT_PATH" ]] || { echo "FAIL: missing report branch/path"; echo "$OUTPUT"; exit 1; }
[[ "$REPORTED_SHA" == "$TESTED_SHA" ]] || { echo "FAIL: tested SHA changed: $REPORTED_SHA != $TESTED_SHA"; exit 1; }
PARENT=$(git --git-dir="$REMOTE" rev-parse "${REPORT_BRANCH}^")
[[ "$PARENT" == "$TESTED_SHA" ]] || { echo "FAIL: report branch parent is not tested SHA"; exit 1; }
CHANGED=$(git --git-dir="$REMOTE" diff-tree --no-commit-id --name-only -r "$REPORT_BRANCH")
[[ "$CHANGED" == "$REPORT_PATH" ]] || { echo "FAIL: report commit contains non-report files: $CHANGED"; exit 1; }
REPORT=$(git --git-dir="$REMOTE" show "${REPORT_BRANCH}:${REPORT_PATH}")
grep -q 'first command output' <<< "$REPORT"
grep -q 'intentional failure' <<< "$REPORT"
grep -q 'command after failure still ran' <<< "$REPORT"
grep -q 'Exit code: 7' <<< "$REPORT"
grep -q 'Working tree at start: dirty' <<< "$REPORT"
grep -q 'user-local-edit.txt' <<< "$REPORT"
[[ "$(git -C "$REPO" branch --show-current)" == "main" ]] || { echo "FAIL: source branch changed"; exit 1; }
[[ "$(git -C "$REPO" rev-parse HEAD)" == "$TESTED_SHA" ]] || { echo "FAIL: source HEAD changed"; exit 1; }
[[ -f "$REPO/user-local-edit.txt" ]] || { echo "FAIL: unrelated dirty file was lost"; exit 1; }
git -C "$REPO" status --short | grep -q 'user-local-edit.txt'
git -C "$REPO" status --short | grep -q "$REPORT_PATH"
set +e
OUTPUT2=$(cd "$REPO" && bash tools/check/run-and-publish-report.sh 'printf "all-success-output\n"' 2>&1)
RC2=$?
set -e
[[ "$RC2" -eq 0 ]] || { echo "FAIL: expected successful test/publish exit 0, got $RC2"; printf '%s\n' "$OUTPUT2"; exit 1; }
BRANCH2=$(printf '%s\n' "$OUTPUT2" | sed -n 's/^REPORT_BRANCH=//p' | tail -n 1)
PATH2=$(printf '%s\n' "$OUTPUT2" | sed -n 's/^REPORT_PATH=//p' | tail -n 1)
grep -q '^REPORT_PUBLISH=PASS$' <<< "$OUTPUT2"
[[ -n "$BRANCH2" && -n "$PATH2" && "$BRANCH2" != "$REPORT_BRANCH" ]]
[[ "$(git --git-dir="$REMOTE" rev-parse "${BRANCH2}^")" == "$TESTED_SHA" ]]
[[ "$(git --git-dir="$REMOTE" diff-tree --no-commit-id --name-only -r "$BRANCH2")" == "$PATH2" ]]
REPORT2=$(git --git-dir="$REMOTE" show "${BRANCH2}:${PATH2}")
grep -q 'all-success-output' <<< "$REPORT2"
grep -q 'Exit code: 0' <<< "$REPORT2"
[[ "$(git -C "$REPO" branch --show-current)" == "main" ]]
[[ "$(git -C "$REPO" rev-parse HEAD)" == "$TESTED_SHA" ]]
echo "PASS: both successful and failing runs publish report-only branches from the exact tested SHA; later tests run after failures; source branch and unrelated edits remain untouched."
 <<< "$OUTPUT" || { echo "FAIL: expected first report publication"; printf '%s\n' "$OUTPUT"; exit 1; }
[[ -n "$REPORT_BRANCH" && -n "$REPORT_PATH" ]] || { echo "FAIL: missing report branch/path"; echo "$OUTPUT"; exit 1; }
[[ "$REPORTED_SHA" == "$TESTED_SHA" ]] || { echo "FAIL: tested SHA changed"; exit 1; }
PARENT=$(git --git-dir="$REMOTE" rev-parse "${REPORT_BRANCH}^")
[[ "$PARENT" == "$TESTED_SHA" ]] || { echo "FAIL: report branch parent is not tested SHA"; exit 1; }
CHANGED=$(git --git-dir="$REMOTE" diff-tree --no-commit-id --name-only -r "$REPORT_BRANCH")
[[ "$CHANGED" == "$REPORT_PATH" ]] || { echo "FAIL: report commit contains non-report files: $CHANGED"; exit 1; }
REPORT=$(git --git-dir="$REMOTE" show "${REPORT_BRANCH}:${REPORT_PATH}")
grep -q 'first command output' <<< "$REPORT"
grep -q 'intentional failure' <<< "$REPORT"
grep -q 'command after failure still ran' <<< "$REPORT"
grep -q 'Exit code: 7' <<< "$REPORT"
grep -q 'Working tree at start: dirty' <<< "$REPORT"
grep -q 'user-local-edit.txt' <<< "$REPORT"
[[ "$(git -C "$REPO" branch --show-current)" == "main" ]] || { echo "FAIL: source branch changed"; exit 1; }
[[ "$(git -C "$REPO" rev-parse HEAD)" == "$TESTED_SHA" ]] || { echo "FAIL: source HEAD changed"; exit 1; }
[[ -f "$REPO/user-local-edit.txt" ]] || { echo "FAIL: unrelated dirty file was lost"; exit 1; }
git -C "$REPO" status --short | grep -q 'user-local-edit.txt'
git -C "$REPO" status --short | grep -q "$REPORT_PATH"
set +e
OUTPUT2=$(cd "$REPO" && bash tools/check/run-and-publish-report.sh 'printf "all-success-output\n"' 2>&1)
RC2=$?
set -e
[[ "$RC2" -eq 0 ]] || { echo "FAIL: expected successful test/publish exit 0, got $RC2"; echo "$OUTPUT2"; exit 1; }
BRANCH2=$(printf '%s\n' "$OUTPUT2" | sed -n 's/^REPORT_BRANCH=//p' | tail -n 1)
PATH2=$(printf '%s\n' "$OUTPUT2" | sed -n 's/^REPORT_PATH=//p' | tail -n 1)
grep -q '^REPORT_PUBLISH=PASS$' <<< "$OUTPUT2"
[[ -n "$BRANCH2" && -n "$PATH2" && "$BRANCH2" != "$REPORT_BRANCH" ]]
[[ "$(git --git-dir="$REMOTE" rev-parse "${BRANCH2}^")" == "$TESTED_SHA" ]]
[[ "$(git --git-dir="$REMOTE" diff-tree --no-commit-id --name-only -r "$BRANCH2")" == "$PATH2" ]]
REPORT2=$(git --git-dir="$REMOTE" show "${BRANCH2}:${PATH2}")
grep -q 'all-success-output' <<< "$REPORT2"
grep -q 'Exit code: 0' <<< "$REPORT2"
[[ "$(git -C "$REPO" branch --show-current)" == "main" ]]
[[ "$(git -C "$REPO" rev-parse HEAD)" == "$TESTED_SHA" ]]
echo "PASS: both successful and failing runs publish report-only branches from the exact tested SHA; later tests run after failures; source branch and unrelated edits remain untouched."
