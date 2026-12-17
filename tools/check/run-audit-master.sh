#!/usr/bin/env bash
# Safe Termux entry point: preserve local work, select the single canonical engineering branch,
# reuse the existing Debian toolchain, run all local checks, and publish an evidence-only report.
set -euo pipefail
export GIT_TERMINAL_PROMPT=0

ROOT="$HOME/Meridian-Code"
BRANCH="engineering/core-audit-completion"
BASE="integration-audited"
H="$HOME"
P="${PREFIX:?Termux PREFIX is not set}"

command -v gh >/dev/null 2>&1 || { echo "ERROR: GitHub CLI (gh) is missing."; exit 64; }
command -v proot-distro >/dev/null 2>&1 || { echo "ERROR: proot-distro is unavailable."; exit 64; }
[[ -d "$ROOT/.git" ]] || { echo "ERROR: repository not found at $ROOT."; exit 64; }

echo "=== GitHub authentication ==="
gh auth status
gh auth setup-git

cd "$ROOT"
git fetch origin

# Never discard work. Refuse tracked edits and unexpected untracked files. Preserve reports/.
TRACKED_CHANGES=$(git status --porcelain --untracked-files=no)
OTHER_UNTRACKED=$(git ls-files --others --exclude-standard | grep -v '^reports/' || true)
if [[ -n "$TRACKED_CHANGES" || -n "$OTHER_UNTRACKED" ]]; then
  echo "ERROR: working tree has local changes outside reports/. Nothing was switched or overwritten."
  git status --short
  echo "Commit or safely stash the listed files, then rerun this command."
  exit 65
fi

# Switch away from stale/deleted historical branches only after the clean-tree check.
if [[ "$(git branch --show-current)" != "$BRANCH" ]]; then
  git switch "$BRANCH"
fi

# Fetching should create the remote-tracking ref. Fail clearly if it is absent.
git show-ref --verify --quiet "refs/remotes/origin/$BRANCH" || {
  echo "ERROR: origin/$BRANCH is missing. Refusing to guess another source branch."
  exit 66
}

# A simple ff-only pull is valid only when local history is an ancestor of origin.
LOCAL_SHA=$(git rev-parse HEAD)
REMOTE_SHA=$(git rev-parse "origin/$BRANCH")
if [[ "$LOCAL_SHA" != "$REMOTE_SHA" ]]; then
  if git merge-base --is-ancestor "$LOCAL_SHA" "$REMOTE_SHA"; then
    git merge --ff-only "origin/$BRANCH"
  elif git merge-base --is-ancestor "$REMOTE_SHA" "$LOCAL_SHA"; then
    echo "Local branch is ahead of origin; retaining local commits."
  else
    echo "ERROR: local branch and origin/$BRANCH have diverged."
    echo "Local:  $LOCAL_SHA"
    echo "Remote: $REMOTE_SHA"
    echo "No reset, rebase, merge, or data loss was attempted."
    echo "Resolve the divergence explicitly before running the suite."
    exit 67
  fi
fi

echo "=== Canonical worktree ==="
echo "Branch: $(git branch --show-current)"
echo "Commit: $(git rev-parse HEAD)"
echo "Working tree:"
git status --short --branch
echo "Integration baseline: origin/$BASE"
git show-ref --verify --quiet "refs/remotes/origin/$BASE" || {
  echo "ERROR: origin/$BASE is missing."
  exit 68
}

# Reuse existing installations. No toolchain reinstall and no APK build.
H="$H" P="$P" proot-distro login debian --shared-tmp \
  --bind "$H:/termux-home" --bind "$P:/termux-prefix" -- bash -lc '
set -uo pipefail
export GIT_TERMINAL_PROMPT=0
export CARGO_HOME=/termux-home/meridian-kit/cargo
export RUSTUP_HOME=/termux-home/meridian-kit/rustup
export CARGO="$CARGO_HOME/bin/cargo"
export RUSTC="$CARGO_HOME/bin/rustc"

JAVA_BIN=$(command -v java || true)
if [[ -z "$JAVA_BIN" ]]; then
  echo "FATAL: Java is unavailable in Debian."
  exit 127
fi
JAVA_REAL=$(readlink -f "$JAVA_BIN" 2>/dev/null || printf "%s" "$JAVA_BIN")
export JAVA_HOME="${JAVA_REAL%/bin/java}"
export GIT_CONFIG_GLOBAL=/termux-home/.gitconfig
export GH_CONFIG_DIR=/termux-home/.config/gh
export PATH="$CARGO_HOME/bin:$JAVA_HOME/bin:/usr/bin:/bin:/termux-prefix/bin"

cd /termux-home/Meridian-Code || exit 64
echo "=== Meridian local test preflight ==="
echo "Branch: $(git branch --show-current)"
echo "Commit: $(git rev-parse HEAD)"
echo "Rust: $(" $RUSTC" --version 2>&1 || echo MISSING)"
echo "Cargo: "$("$CARGO" --version 2>&1 || echo MISSING)"
echo "cargo-ndk: "$("$CARGO" ndk --version 2>&1 || echo MISSING)"
echo "Java: $(java -version 2>&1 | head -n 1)"
echo "Gradle: $(gradle --version 2>&1 | grep -m1 "^Gradle " || echo MISSING)"

if [[ ! -x "$CARGO" ]]; then
  echo "FATAL: Cargo missing at $CARGO."
  exit 125
fi
if ! command -v gradle >/dev/null 2>&1; then
  echo "FATAL: Gradle unavailable."
  exit 126
fi

gradle --stop >/dev/null 2>&1 || true
bash tools/check/run-audit-suite.sh
'
