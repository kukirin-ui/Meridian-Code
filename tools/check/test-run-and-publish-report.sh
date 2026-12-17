#!/usr/bin/env bash
set -euo pipefail

HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
RUNNER="$HERE/run-and-publish-report.sh"
bash -n "$RUNNER"
source <(grep '^redact_url()' "$RUNNER")
REDACTED=$(printf '%s' 'https://user:secret-token@github.com/org/repo.git' | redact_url)
[[ "$REDACTED" == "https://[REDACTED]@github.com/org/repo.git" ]] || fail "remote URL credentials are not redacted"

TMP=$(mktemp -d "${TMPDIR:-/tmp}/meridian-report-selftest.XXXXXX")
cleanup() { rm -rf "$TMP"; }
trap cleanup EXIT
fail() { printf 'SELFTEST FAIL: %s\n' "$*" >&2; exit 1; }
contains() { grep -Fq -- "$2" <<< "$1"; }
require_contains() { contains "$1" "$2" || fail "$3 (missing: $2)"; }
require_equal() { [[ "$1" == "$2" ]] || fail "$3 (actual: $1; expected: $2)"; }
require_nonempty() { [[ -n "$1" ]] || fail "$2"; }

REPO="$TMP/repo"
REMOTE="$TMP/origin.git"
mkdir -p "$REPO/tools/check"
git -c init.defaultBranch=main init --bare "$REMOTE" >/dev/null
git -C "$REPO" -c init.defaultBranch=main init >/dev/null
git -C "$REPO" config user.name "Meridian Report Self Test"
git -C "$REPO" config user.email "meridian-report-selftest@example.invalid"
git -C "$REPO" config core.excludesFile /dev/null
mkdir -p "$REPO/tools/check"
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
  'printf "first command output\\n"' \
  'printf "intentional failure\\n"; exit 7' \
  'printf "command after failure still ran\\n"' 2>&1)
RC=$?
set -e
require_equal "$RC" "1" "failing command sequence must return exit 1"
require_contains "$OUTPUT" "REPORT_PUBLISH=PASS" "first report publication"
REPORT_BRANCH=$(printf '%s\n' "$OUTPUT" | sed -n 's/^REPORT_BRANCH=//p' | tail -n 1)
REPORT_PATH=$(printf '%s\n' "$OUTPUT" | sed -n 's/^REPORT_PATH=//p' | tail -n 1)
REPORTED_SHA=$(printf '%s\n' "$OUTPUT" | sed -n 's/^TESTED_SHA=//p' | tail -n 1)
require_nonempty "$REPORT_BRANCH" "first report branch missing"
require_nonempty "$REPORT_PATH" "first report path missing"
require_equal "$REPORTED_SHA" "$TESTED_SHA" "first report tested SHA"
require_equal "$(git --git-dir="$REMOTE" rev-parse "${REPORT_BRANCH}^")" "$TESTED_SHA" "first report parent SHA"
require_equal "$(git --git-dir="$REMOTE" diff-tree --no-commit-id --name-only -r "$REPORT_BRANCH")" "$REPORT_PATH" "first report-only commit path"
REPORT=$(git --git-dir="$REMOTE" show "${REPORT_BRANCH}:${REPORT_PATH}")
require_contains "$REPORT" "first command output" "first command stdout"
require_contains "$REPORT" "intentional failure" "failing command stderr/stdout"
require_contains "$REPORT" "command after failure still ran" "continuation after failure"
require_contains "$REPORT" "Exit code: 7" "real failing command exit code"
require_contains "$REPORT" "Working tree at start: dirty" "dirty source worktree marker"
require_contains "$REPORT" "user-local-edit.txt" "unrelated dirty path preservation"
require_equal "$(git -C "$REPO" branch --show-current)" "main" "source branch preservation"
require_equal "$(git -C "$REPO" rev-parse HEAD)" "$TESTED_SHA" "source HEAD preservation"
[[ -f "$REPO/user-local-edit.txt" ]] || fail "unrelated dirty file was lost"
git -C "$REPO" status --short | grep -q 'user-local-edit.txt' || fail "unrelated dirty file is not visible in source status"
[[ -f "$REPO/$REPORT_PATH" ]] || fail "local report file was not preserved in source worktree"

set +e
OUTPUT2=$(cd "$REPO" && bash tools/check/run-and-publish-report.sh 'printf "all-success-output\\n"' 2>&1)
RC2=$?
set -e
require_equal "$RC2" "0" "passing command sequence must return exit 0"
require_contains "$OUTPUT2" "REPORT_PUBLISH=PASS" "second report publication"
BRANCH2=$(printf '%s\n' "$OUTPUT2" | sed -n 's/^REPORT_BRANCH=//p' | tail -n 1)
PATH2=$(printf '%s\n' "$OUTPUT2" | sed -n 's/^REPORT_PATH=//p' | tail -n 1)
require_nonempty "$BRANCH2" "second report branch missing"
require_nonempty "$PATH2" "second report path missing"
[[ "$BRANCH2" != "$REPORT_BRANCH" ]] || fail "second report reused the first report branch"
require_equal "$(git --git-dir="$REMOTE" rev-parse "${BRANCH2}^")" "$TESTED_SHA" "second report parent SHA"
require_equal "$(git --git-dir="$REMOTE" diff-tree --no-commit-id --name-only -r "$BRANCH2")" "$PATH2" "second report-only commit path"
REPORT2=$(git --git-dir="$REMOTE" show "${BRANCH2}:${PATH2}")
require_contains "$REPORT2" "all-success-output" "successful command output"
require_contains "$REPORT2" "Exit code: 0" "successful command exit code"
require_equal "$(git -C "$REPO" branch --show-current)" "main" "source branch after second run"
require_equal "$(git -C "$REPO" rev-parse HEAD)" "$TESTED_SHA" "source HEAD after second run"

echo "PASS: failing and passing runs publish report-only branches from the exact tested SHA; later tests run after failures; source branch and unrelated edits remain untouched."
