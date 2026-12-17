#!/usr/bin/env bash
# Physical-device-only Meridian acceptance. No build, install, source edits, or CI.
set -Eeuo pipefail

ROOT="$HOME/Meridian-Code"
EXPECTED_BRANCH="engineering/core-audit-completion"
cd "$ROOT" || { echo "ERROR: repo not found at $ROOT"; exit 64; }

command -v adb >/dev/null 2>&1 || { echo "ERROR: adb is not installed/in PATH."; exit 64; }
command -v gh >/dev/null 2>&1 || { echo "ERROR: GitHub CLI is not installed/in PATH."; exit 64; }
command -v proot-distro >/dev/null 2>&1 || true

BRANCH=$(git branch --show-current)
[[ "$BRANCH" == "$EXPECTED_BRANCH" ]] || {
  echo "ERROR: expected branch $EXPECTED_BRANCH, found $BRANCH. Switch branches first."
  exit 65
}
TRACKED=$(git status --porcelain --untracked-files=no)
[[ -z "$TRACKED" ]] || {
  echo "ERROR: tracked changes exist. Nothing will be staged or overwritten."
  git status --short
  exit 65
}

echo "=== Meridian physical-device acceptance ==="
echo "This script does NOT build or install APKs and does NOT change device settings."
gh auth status
gh auth setup-git

DEVICES=$(adb devices | awk 'NR>1 && $2=="device" {print $1}')
COUNT=$(printf '%s\n' "$DEVICES" | sed '/^$/d' | wc -l | tr -d ' ')
[[ "$COUNT" == "1" ]] || {
  echo "ERROR: expected exactly one authorized ADB device; found $COUNT."
  adb devices -l
  exit 66
}
SERIAL="$DEVICES"
adb -s "$SERIAL" get-state | grep -qx device || exit 66

STAMP=$(date -u +%Y%m%dT%H%M%SZ)
NONCE=$(od -An -N4 -tx1 /dev/urandom 2>/dev/null | tr -d ' \n')
[[ -n "$NONCE" ]] || NONCE="$RANDOM$RANDOM"
RUN_ID="${STAMP}-${NONCE}"
REPORT_REL="reports/device-acceptance/device-${RUN_ID}.txt"
REPORT="$ROOT/$REPORT_REL"
mkdir -p "$(dirname "$REPORT")"
[[ ! -e "$REPORT" ]] || { echo "ERROR: report already exists."; exit 67; }

exec > >(tee "$REPORT") 2>&1
echo "Meridian physical-device acceptance report"
echo "UTC: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo "Repository: $(basename "$ROOT")"
echo "Branch: $BRANCH"
echo "Source commit: $(git rev-parse HEAD)"
echo "ADB serial: $SERIAL"
echo "Test scope: physical Android device only; no build/install."
echo

section() { echo; echo "===== $* ====="; }
prop() { adb -s "$SERIAL" shell getprop "$1" 2>/dev/null | tr -d '\r'; }

section "DEVICE IDENTITY"
for p in ro.product.manufacturer ro.product.model ro.product.device ro.build.version.release ro.build.version.sdk ro.build.version.security_patch ro.product.cpu.abi ro.product.cpu.abilist; do
  printf '%s: %s\n' "$p" "$(prop "$p")"
done
echo "Kernel: $(adb -s "$SERIAL" shell uname -a 2>/dev/null | tr -d '\r')"
echo "Display: $(adb -s "$SERIAL" shell wm size 2>/dev/null | tr -d '\r')"
echo "Density: $(adb -s "$SERIAL" shell wm density 2>/dev/null | tr -d '\r')"

section "ANDROID RUNTIME"
adb -s "$SERIAL" shell dumpsys webviewupdate 2>/dev/null | head -n 35
echo "--- thermal status ---"
adb -s "$SERIAL" shell dumpsys thermalservice 2>/dev/null | head -n 70
echo "--- graphics / SurfaceFlinger ---"
adb -s "$SERIAL" shell dumpsys SurfaceFlinger --list 2>/dev/null | head -n 80
echo "--- sensor inventory ---"
adb -s "$SERIAL" shell dumpsys sensorservice 2>/dev/null | head -n 140

section "INSTALLED MERIDIAN PACKAGES"
PACKAGES=$(adb -s "$SERIAL" shell pm list packages 2>/dev/null | tr -d '\r' | sed 's/^package://' | grep -Ei 'meridian' || true)
if [[ -z "$PACKAGES" ]]; then
  echo "No installed package name containing 'meridian' was discovered."
  echo "Installed packages matching likely Meridian namespace: none"
else
  printf '%s\n' "$PACKAGES"
fi

section "LIVE APP SMOKE TESTS"
if [[ -z "$PACKAGES" ]]; then
  echo "SKIP: no Meridian package discovered; install state cannot be tested here."
else
  while IFS= read -r PKG; do
    [[ -n "$PKG" ]] || continue
    echo
    echo "--- $PKG ---"
    ACTIVITY=$(adb -s "$SERIAL" shell cmd package resolve-activity --brief "$PKG" 2>/dev/null | tr -d '\r' | tail -n 1)
    echo "Resolved launch activity: ${ACTIVITY:-unresolved}"
    if [[ -z "$ACTIVITY" || "$ACTIVITY" == "No activity found" ]]; then
      echo "AUTOMATIC RESULT: FAIL (no launch activity resolved)"
      continue
    fi
    adb -s "$SERIAL" shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1 || {
      echo "AUTOMATIC RESULT: FAIL (launcher command failed)"
      continue
    }
    sleep 4
    echo "Foreground activity:"
    adb -s "$SERIAL" shell dumpsys activity activities 2>/dev/null | grep -E 'mResumedActivity|topResumedActivity' | head -n 3 || true
    echo "Process memory:"
    adb -s "$SERIAL" shell dumpsys meminfo "$PKG" 2>/dev/null | head -n 28 || true
    echo "Check the app on the phone now: does it open and remain responsive?"
    read -r -p "Enter PASS, FAIL, or SKIP for $PKG: " RESULT
    RESULT=$(printf '%s' "$RESULT" | tr '[:lower:]' '[:upper:]')
    case "$RESULT" in PASS|FAIL|SKIP) ;; *) RESULT=SKIP ;; esac
    echo "MANUAL UI RESULT: $RESULT"
    if [[ "$RESULT" != "PASS" ]]; then
      read -r -p "Brief note (or press Enter): " NOTE
      echo "NOTE: $NOTE"
    fi
  done <<< "$PACKAGES"
fi

section "CONNECTIVITY SNAPSHOT"
echo "Network state (read-only):"
adb -s "$SERIAL" shell dumpsys connectivity 2>/dev/null | grep -E 'NetworkAgentInfo|VALIDATED|INTERNET' | head -n 35 || true
echo "Battery:"
adb -s "$SERIAL" shell dumpsys battery 2>/dev/null | grep -E 'level:|status:|temperature:|voltage:' | head -n 10 || true
echo
echo "REPORT_LOCAL_PATH=$REPORT_REL"
echo "SOURCE_COMMIT=$(git rev-parse HEAD)"
echo "END_OF_DEVICE_CAPTURE"

# Publish only this report from a detached worktree whose sole parent is the tested source SHA.
SOURCE_SHA=$(git rev-parse HEAD)
REPORT_BRANCH="device-reports/$RUN_ID"
TMP_WT=$(mktemp -d "${TMPDIR:-/tmp}/meridian-device-report.XXXXXX")
rmdir "$TMP_WT"
cleanup() {
  git worktree remove --force "$TMP_WT" >/dev/null 2>&1 || true
  git branch -D "$REPORT_BRANCH" >/dev/null 2>&1 || true
}
trap cleanup EXIT
if ! git worktree add --detach "$TMP_WT" "$SOURCE_SHA"; then
  echo "REPORT_PUBLISH=FAIL (could not create isolated report worktree)"
  exit 2
fi
git -C "$TMP_WT" switch -c "$REPORT_BRANCH"
mkdir -p "$TMP_WT/$(dirname "$REPORT_REL")"
cp "$REPORT" "$TMP_WT/$REPORT_REL"
git -C "$TMP_WT" add -f -- "$REPORT_REL"
[[ "$(git -C "$TMP_WT" diff --cached --name-only)" == "$REPORT_REL" ]] || {
  echo "REPORT_PUBLISH=FAIL (staging safety check failed)"
  exit 2
}
git -C "$TMP_WT" -c user.name="Meridian Device Reporter" -c user.email="meridian-device-reporter@users.noreply.github.com" commit -m "device acceptance report: $RUN_ID"
[[ "$(git -C "$TMP_WT" rev-parse HEAD^)" == "$SOURCE_SHA" ]] || {
  echo "REPORT_PUBLISH=FAIL (report parent mismatch)"
  exit 2
}
git -C "$TMP_WT" push origin "$REPORT_BRANCH"
echo "REPORT_PUBLISH=PASS"
echo "REPORT_BRANCH=$REPORT_BRANCH"
echo "REPORT_PATH=$REPORT_REL"
echo "REPORT_URL=https://github.com/kukirin-ui/Meridian-Code/blob/$REPORT_BRANCH/$REPORT_REL"
