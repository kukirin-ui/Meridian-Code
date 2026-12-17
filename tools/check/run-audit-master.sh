#!/usr/bin/env bash
# One-shot Termux entry point: update this audit branch, enter the existing
# Debian toolchain, verify Rust/Java, then run and publish the complete suite.
set -euo pipefail
ROOT="$HOME/Meridian-Code"
BRANCH="audit/final-audit-gaming-core-recovery-20261217"
H="$HOME"
P="${PREFIX:?Termux PREFIX is not set}"
command -v proot-distro >/dev/null 2>&1 || { echo "ERROR: proot-distro is unavailable in Termux."; exit 64; }
[[ -d "$ROOT/.git" ]] || { echo "ERROR: Meridian-Code repository not found at $ROOT."; exit 64; }
cd "$ROOT"
git fetch origin
CURRENT=$(git branch --show-current)
if [[ "$CURRENT" != "$BRANCH" ]]; then
  git switch "$BRANCH"
fi
git pull --ff-only origin "$BRANCH"
H="$H" P="$P" proot-distro login debian --shared-tmp \
  --bind "$H:/termux-home" --bind "$P:/termux-prefix" -- bash -lc '
set -uo pipefail
export CARGO_HOME=/termux-home/meridian-kit/cargo
export RUSTUP_HOME=/termux-home/meridian-kit/rustup
export JAVA_HOME=/termux-prefix/lib/jvm/java-17-openjdk
export PATH="$CARGO_HOME/bin:$JAVA_HOME/bin:/usr/bin:/bin:/termux-prefix/bin"
cd /termux-home/Meridian-Code || exit 64
echo "=== Meridian audit master preflight ==="
echo "Branch: $(git branch --show-current)"
echo "Commit: $(git rev-parse HEAD)"
echo "Rust: $(rustc --version 2>&1 || echo MISSING)"
echo "Cargo: $(cargo --version 2>&1 || echo MISSING)"
echo "cargo-ndk: $(cargo ndk --version 2>&1 || echo MISSING)"
echo "Java: $(java -version 2>&1 | head -n 1)"
echo "Gradle: $(gradle --version 2>&1 | head -n 1)"
if ! command -v cargo >/dev/null 2>&1; then
  echo "FATAL: expected existing Cargo at $CARGO_HOME/bin/cargo; refusing to misreport Rust tests."
  exit 125
fi
if ! command -v gradle >/dev/null 2>&1; then
  echo "FATAL: Gradle is unavailable in the Debian test environment."
  exit 126
fi
bash tools/check/run-audit-suite.sh
'
