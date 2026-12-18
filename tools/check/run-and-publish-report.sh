#!/usr/bin/env bash
# Run commands, preserve their real exit codes, and publish one report-only branch.
set -uo pipefail
usage() {
cat <<'HELP'
Usage: tools/check/run-and-publish-report.sh "command one" ["command two" ...]
Runs all commands from repository root, captures stdout/stderr, continues after failures,
keeps reports/test-runs/<branch>-<timestamp>.txt and pushes a report-only branch based
on the exact tested HEAD. Never stages unrelated changes, switches the source branch,
force-pushes, or merges report branches.
Exit: 0 pass+published; 1 test fail+published; 2 publish fail; 3 both fail; 64 usage.
HELP
}
if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then usage; exit 0; fi
if [[ "$#" -eq 0 ]]; then usage >&2; exit 64; fi
ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || { echo "ERROR: run inside a Git repository." >&2; exit 64; }
cd "$ROOT" || exit 64
SOURCE_BRANCH=$(git symbolic-ref --quiet --short HEAD 2>/dev/null || printf 'detached')
TESTED_SHA=$(git rev-parse HEAD 2>/dev/null) || exit 64
START_STATUS=$(git status --porcelain 2>/dev/null || true)
if [[ -n "$START_STATUS" ]]; then WORKTREE_STATE=dirty; else WORKTREE_STATE=clean; fi
TRACKED_DIFF_SHA=$({ git diff --binary; git diff --cached --binary; } | sha256sum | awk '{print $1}')
UNTRACKED_PATHS=$(git ls-files --others --exclude-standard | paste -sd ',' -)
REMOTE_URL=$(git remote get-url origin 2>/dev/null || true)
redact_url() { sed -E 's#((https?|ssh)://)[^/@]+@#\1[REDACTED]@#g'; }
REMOTE_DISPLAY=$(printf '%s' "$REMOTE_URL" | redact_url)
SLUG=$(printf '%s' "$SOURCE_BRANCH" | tr '[:upper:]' '[:lower:]' | sed -E 's/[^a-z0-9._-]+/-/g; s/^-+//; s/-+$//')
[[ -n "$SLUG" ]] || SLUG=detached
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
NONCE=$(od -An -N4 -tx1 /dev/urandom 2>/dev/null | tr -d ' \n')
[[ -n "$NONCE" ]] || NONCE="$(date -u +%s)-$RANDOM-$RANDOM"
RUN_ID="${STAMP}-${NONCE}"
REPORT_REL="reports/test-runs/${SLUG}-${RUN_ID}.txt"
mkdir -p "$(dirname "$REPORT_REL")" || exit 2
REPORT="$ROOT/$REPORT_REL"
[[ ! -e "$REPORT" ]] || { echo "ERROR: report already exists: $REPORT_REL" >&2; exit 2; }
TMP_OUTPUT=$(mktemp "${TMPDIR:-/tmp}/meridian-test-output.XXXXXX") || exit 2
WORKTREE=""
REPORT_BRANCH="test-reports/${SLUG}-${RUN_ID}"
PUBLISH_OK=0
TEST_FAILED=0
PUBLISH_REASON=""
BRANCH_CREATED=0
cleanup() {
  if [[ -n "$WORKTREE" && -d "$WORKTREE" ]]; then git worktree remove --force "$WORKTREE" >/dev/null 2>&1 || true; fi
  if [[ "$BRANCH_CREATED" -eq 1 ]]; then git branch -D "$REPORT_BRANCH" >/dev/null 2>&1 || true; fi
  rm -f "$TMP_OUTPUT"
}
trap cleanup EXIT
{
  echo "Meridian automated test report"
  echo "Repository: $(basename "$ROOT")"
  echo "Remote: ${REMOTE_DISPLAY:-unconfigured}"
  echo "Source branch: $SOURCE_BRANCH"
  echo "Tested commit: $TESTED_SHA"
  echo "Working tree at start: $WORKTREE_STATE"
  echo "Tracked diff SHA256 (staged + unstaged): $TRACKED_DIFF_SHA"
  echo "Untracked paths at start: ${UNTRACKED_PATHS:-none}"
  echo "Started UTC: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "Environment:"
  echo "  OS: $(uname -a 2>/dev/null || echo unavailable)"
  echo "  Git: $(git --version 2>&1)"
  echo "  Node: $(node --version 2>&1 || echo unavailable)"
  echo "  Java: $(java -version 2>&1 | head -n 1 || echo unavailable)"
  echo "  Gradle: $(gradle --version 2>&1 | head -n 1 || echo unavailable)"
  echo "  ADB: $(adb version 2>&1 | head -n 1 || echo unavailable)"
  echo "Git status before tests:"
  git status --short 2>&1 || true
  echo
} > "$REPORT"
COMMAND_NO=0
for COMMAND in "$@"; do
  COMMAND_NO=$((COMMAND_NO + 1))
  {
    echo "================================================================"
    echo "COMMAND $COMMAND_NO"
    echo "Started UTC: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    echo "Exact command: $COMMAND"
    echo "----------------------------------------------------------------"
  } >> "$REPORT"
  : > "$TMP_OUTPUT"
  echo ">>> START COMMAND $COMMAND_NO: $COMMAND"
  # Stream output to the terminal while retaining an exact copy in the report.
  if (cd "$ROOT" && bash -c "$COMMAND") 2>&1 | tee "$TMP_OUTPUT"; then
    RC=0
  else
    RC=$?
    TEST_FAILED=1
  fi
  cat "$TMP_OUTPUT" >> "$REPORT"
  echo "<<< END COMMAND $COMMAND_NO (exit $RC)"
  echo "Exit code: $RC" >> "$REPORT"
  echo "Finished UTC: $(date -u +%Y-%m-%dT%H:%M:%SZ)" >> "$REPORT"
  echo >> "$REPORT"
done
{
  echo "================================================================"
  echo "Aggregate test result: $([[ "$TEST_FAILED" -eq 0 ]] && echo PASS || echo FAIL)"
  echo "Finished UTC: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "Git status after tests:"
  git status --short 2>&1 || true
  echo "Report path: $REPORT_REL"
  echo "Tested commit: $TESTED_SHA"
  echo "Report branch: $REPORT_BRANCH"
  echo "Source branch after tests: $(git symbolic-ref --quiet --short HEAD 2>/dev/null || printf 'detached')"
  echo "HEAD after tests: $(git rev-parse HEAD 2>/dev/null || echo unavailable)"
} >> "$REPORT"
if [[ -z "$REMOTE_URL" ]]; then
  PUBLISH_REASON="No Git remote named origin is configured."
else
  WORKTREE=$(mktemp -d "${TMPDIR:-/tmp}/meridian-report-worktree.XXXXXX") || PUBLISH_REASON="Could not allocate temporary worktree."
  if [[ -n "$WORKTREE" ]]; then
    rmdir "$WORKTREE" 2>/dev/null || true
    if ! git worktree add --detach "$WORKTREE" "$TESTED_SHA" > "$TMP_OUTPUT" 2>&1; then
      PUBLISH_REASON="Could not create clean worktree at tested SHA: $(tr '\n' ' ' < "$TMP_OUTPUT")"
    elif ! git -C "$WORKTREE" switch -c "$REPORT_BRANCH" > "$TMP_OUTPUT" 2>&1; then
      PUBLISH_REASON="Could not create report branch: $(tr '\n' ' ' < "$TMP_OUTPUT")"
    else
      BRANCH_CREATED=1
      mkdir -p "$WORKTREE/$(dirname "$REPORT_REL")"
      if ! cp "$REPORT" "$WORKTREE/$REPORT_REL"; then
        PUBLISH_REASON="Could not copy report."
      elif ! git -C "$WORKTREE" add -f -- "$REPORT_REL" > "$TMP_OUTPUT" 2>&1; then
        PUBLISH_REASON="Could not stage report: $(tr '\n' ' ' < "$TMP_OUTPUT")"
      elif [[ "$(git -C "$WORKTREE" diff --cached --name-only)" != "$REPORT_REL" ]]; then
        PUBLISH_REASON="Safety check failed: staged paths are not report-only."
      elif ! git -C "$WORKTREE" -c user.name="${GIT_AUTHOR_NAME:-Meridian Test Reporter}" -c user.email="${GIT_AUTHOR_EMAIL:-meridian-test-reporter@users.noreply.github.com}" commit -m "test report: ${SOURCE_BRANCH} ${RUN_ID}" > "$TMP_OUTPUT" 2>&1; then
        PUBLISH_REASON="Could not commit report: $(tr '\n' ' ' < "$TMP_OUTPUT")"
      elif [[ "$(git -C "$WORKTREE" rev-parse HEAD^)" != "$TESTED_SHA" ]]; then
        PUBLISH_REASON="Safety check failed: report parent is not tested SHA."
      elif [[ "$(git -C "$WORKTREE" diff-tree --no-commit-id --name-only -r HEAD)" != "$REPORT_REL" ]]; then
        PUBLISH_REASON="Safety check failed: report commit contains other paths."
      elif ! git -C "$WORKTREE" push origin "$REPORT_BRANCH" > "$TMP_OUTPUT" 2>&1; then
        PUBLISH_REASON="GitHub report push failed: $(tr '\n' ' ' < "$TMP_OUTPUT")"
      else
        PUBLISH_OK=1
      fi
    fi
  fi
fi
PUBLISH_REASON=$(printf '%s' "$PUBLISH_REASON" | redact_url)
if [[ "$PUBLISH_OK" -eq 1 ]]; then
  printf '\nReport publishing result: PASS\nReport branch: %s\n' "$REPORT_BRANCH" >> "$REPORT"
else
  printf '\nReport publishing result: FAIL\nReason: %s\nLocal report retained: %s\n' "${PUBLISH_REASON:-unknown publishing error}" "$REPORT_REL" >> "$REPORT"
fi
REPO_PATH=""
case "$REMOTE_URL" in
  git@github.com:*) REPO_PATH="${REMOTE_URL#git@github.com:}" ;;
  ssh://git@github.com/*) REPO_PATH="${REMOTE_URL#ssh://git@github.com/}" ;;
  https://github.com/*) REPO_PATH="${REMOTE_URL#https://github.com/}" ;;
esac
REPO_PATH="${REPO_PATH%.git}"
REPORT_URL=""
if [[ "$PUBLISH_OK" -eq 1 && -n "$REPO_PATH" ]]; then REPORT_URL="https://github.com/${REPO_PATH}/blob/${REPORT_BRANCH}/${REPORT_REL}"; fi
echo "TESTED_SHA=$TESTED_SHA"
echo "SOURCE_BRANCH=$SOURCE_BRANCH"
echo "REPORT_PATH=$REPORT_REL"
echo "REPORT_BRANCH=$REPORT_BRANCH"
[[ -z "$REPORT_URL" ]] || echo "REPORT_URL=$REPORT_URL"
if [[ "$PUBLISH_OK" -eq 1 ]]; then echo "REPORT_PUBLISH=PASS"; else echo "REPORT_PUBLISH=FAIL: ${PUBLISH_REASON:-unknown publishing error}" >&2; fi
if [[ "$TEST_FAILED" -eq 1 && "$PUBLISH_OK" -eq 1 ]]; then exit 1; fi
if [[ "$TEST_FAILED" -eq 0 && "$PUBLISH_OK" -eq 0 ]]; then exit 2; fi
if [[ "$TEST_FAILED" -eq 1 && "$PUBLISH_OK" -eq 0 ]]; then exit 3; fi
exit 0
