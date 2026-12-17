#!/usr/bin/env bash
# One-shot Termux entry point: gh auth, fast-forward Core audit-completion branch, reuse the
# existing Debian Rust/Java toolchain, run all checks, and publish every result.
set -euo pipefail
export GIT_TERMINAL_PROMPT=0
ROOT="$HOME/Meridian-Code"
BRANCH="engineering/core-audit-completion"
H="$HOME"
P="${PREFIX:?Termux PREFIX is not set}"
command -v gh >/dev/null 2>&1 || { echo "ERROR: GitHub CLI (gh) is missing in Termux."; exit 64; }
command -v proot-distro >/dev/null 2>&1 || { echo "ERROR: proot-distro is unavailable in Termux."; exit 64; }
[[ -d "$ROOT/.git" ]] || { echo "ERROR: Meridian-Code repository not found at $ROOT."; exit 64; }

echo "=== Termux GitHub authentication ==="
gh auth status
gh auth setup-git

cd "$ROOT"
git fetch origin
CURRENT=$(git branch --show-current)
if [[ "$CURRENT" != "$BRANCH" ]]; then
  TRACKED_CHANGES=$(git status --porcelain --untracked-files=no)
  OTHER_UNTRACKED=$(git ls-files --others --exclude-standard | grep -v '^reports/' || true)
  if [[ -n "$TRACKED_CHANGES" || -n "$OTHER_UNTRACKED" ]]; then
    echo "ERROR: refusing branch switch because tracked edits or non-report untracked files exist."
    git status --short
    exit 65
  fi
  # Local test reports are evidence; preserve them while moving to the audit branch.
  git switch "$BRANCH"
fi
git pull --ff-only origin "$BRANCH"

# Reuse the user's existing installations. No Rust, Cargo, Java or Gradle reinstall.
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
  echo "FATAL: Java is unavailable in the configured Debian environment."
  exit 127
fi
JAVA_REAL=$(readlink -f "$JAVA_BIN" 2>/dev/null || printf '%s' "$JAVA_BIN")
export JAVA_HOME="${JAVA_REAL%/bin/java}"

export GIT_CONFIG_GLOBAL=/termux-home/.gitconfig
export GH_CONFIG_DIR=/termux-home/.config/gh
export PATH="$CARGO_HOME/bin:$JAVA_HOME/bin:/usr/bin:/bin:/termux-prefix/bin"
cd /termux-home/Meridian-Code || exit 64

echo "=== Meridian audit master preflight ==="
echo "GitHub CLI: $(gh --version 2>&1 | head -n 1)"
gh auth status || exit 65
gh auth setup-git || exit 65
echo "Branch: $(git branch --show-current)"
echo "Commit: $(git rev-parse HEAD)"
echo "Rust: $("$RUSTC" --version 2>&1 || echo MISSING)"
echo "Cargo: $("$CARGO" --version 2>&1 || echo MISSING)"
echo "cargo-ndk: $("$CARGO" ndk --version 2>&1 || echo MISSING)"
echo "Java: $(java -version 2>&1 | head -n 1)"
echo "Gradle: $(gradle --version 2>&1 | grep -m1 '^Gradle ' || echo MISSING)"
if [[ ! -x "$CARGO" ]]; then
  echo "FATAL: existing Cargo executable is missing at $CARGO."
  exit 125
fi
if ! command -v gradle >/dev/null 2>&1; then
  echo "FATAL: Gradle is unavailable in the configured Debian environment."
  exit 126
fi
# Do not let a daemon started under an older Termux PATH hide the Rust toolchain.
gradle --stop >/dev/null 2>&1 || true
bash tools/check/run-audit-suite.sh
'
