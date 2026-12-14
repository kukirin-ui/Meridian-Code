#!/bin/sh
# The Rust toolchain native/build.sh needs (kernel/rust's libmeridian_jni.so): a pinned stable Rust with the minimal
# profile and clippy, the three Android targets, and cargo-ndk 4.1.2. Used by CI and by a build machine; safe to run
# again (whatever is already there is kept).
#   sh tools/build/rust-toolchain.sh
# rustup itself, when it is not installed yet, comes from the official archive for a pinned rustup version, and the
# download is checked against the SHA-256 the same official archive publishes next to it (rustup book, "Other
# installation methods": https://rust-lang.github.io/rustup/installation/other.html). No "curl | sh", no prompts:
# rustup-init runs with -y.
# Versions: Rust from native/rust-toolchain.toml ([toolchain] channel, the one place it is pinned, the version
# native/ is built and tested with), rustup 1.29.1 (https://blog.rust-lang.org/2026/09/01/Rustup-1.29.1/),
# cargo-ndk 4.1.2 (crates.io). Toolchain file format: https://rust-lang.github.io/rustup/overrides.html
set -eu
ROOT=$(CDPATH='' cd -- "$(dirname -- "$0")/../.." && pwd)
TOML="$ROOT/native/rust-toolchain.toml"
[ -f "$TOML" ] || { echo "rust-toolchain.sh: $TOML is missing: it pins the Rust version" >&2; exit 1; }
RUST_VERSION=$(sed -n 's/^[[:space:]]*channel[[:space:]]*=[[:space:]]*"\([^"]*\)".*$/\1/p' "$TOML" | head -n 1)
[ -n "$RUST_VERSION" ] || { echo "rust-toolchain.sh: no channel = \"...\" in $TOML" >&2; exit 1; }
RUSTUP_VERSION=1.29.1
CARGO_NDK_VERSION=4.1.2
TARGETS="aarch64-linux-android armv7-linux-androideabi x86_64-linux-android"

CARGO_HOME="${CARGO_HOME:-$HOME/.cargo}"
PATH="$CARGO_HOME/bin:$PATH"; export PATH

if ! command -v rustup >/dev/null 2>&1; then
  case "$(uname -m)" in
    x86_64) HOST=x86_64-unknown-linux-gnu ;;
    aarch64) HOST=aarch64-unknown-linux-gnu ;;
    *) echo "rust-toolchain.sh: no rustup-init for $(uname -m) here" >&2; exit 1 ;;
  esac
  URL="https://static.rust-lang.org/rustup/archive/$RUSTUP_VERSION/$HOST/rustup-init"
  T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
  curl --proto '=https' --tlsv1.2 -fsSL -o "$T/rustup-init" "$URL"
  curl --proto '=https' --tlsv1.2 -fsSL -o "$T/rustup-init.sha256" "$URL.sha256"
  WANT=$(cut -d ' ' -f 1 "$T/rustup-init.sha256")
  GOT=$(sha256sum "$T/rustup-init" | cut -d ' ' -f 1)
  if [ -z "$WANT" ] || [ "$WANT" != "$GOT" ]; then
    echo "rust-toolchain.sh: rustup-init $RUSTUP_VERSION does not match its published SHA-256 ($GOT, want ${WANT:-none})" >&2
    exit 1
  fi
  chmod +x "$T/rustup-init"
  "$T/rustup-init" -y --no-modify-path --profile minimal --default-toolchain none
fi

rustup toolchain install "$RUST_VERSION" --profile minimal --component clippy
# the pinned toolchain for this script, and for the later steps of a CI job; a machine's own default is left alone
RUSTUP_TOOLCHAIN=$RUST_VERSION; export RUSTUP_TOOLCHAIN
if [ -n "${GITHUB_ENV:-}" ]; then
  echo "RUSTUP_TOOLCHAIN=$RUST_VERSION" >> "$GITHUB_ENV"
  echo "$CARGO_HOME/bin" >> "$GITHUB_PATH"
fi
# shellcheck disable=SC2086 # three target names, split on purpose
rustup target add --toolchain "$RUST_VERSION" $TARGETS

if [ "$(cargo ndk --version 2>/dev/null | head -n 1 | awk '{print $2}')" != "$CARGO_NDK_VERSION" ]; then
  cargo install cargo-ndk --version "$CARGO_NDK_VERSION" --locked --force
fi
rustc --version; cargo --version; cargo ndk --version
