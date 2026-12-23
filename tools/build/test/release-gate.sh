#!/bin/sh
# tools/release-all.sh must refuse a commit whose tests did not pass, before it builds, signs or publishes anything.
#   sh tools/build/test/release-gate.sh
# A throwaway git clone with a stand-in phone-test.sh, phone-build.sh and gh, and its own HOME. Run by phone-test.sh (kit).
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../../.." && pwd)
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
mkdir -p "$T/r/tools/check" "$T/r/tools/build" "$T/h" "$T/bin"
cp "$ROOT/tools/release-all.sh" "$T/r/tools/"
printf '#!/bin/sh\necho tested >> "%s/log"\n[ -f "%s/green" ] || exit 1\nmkdir -p "$HOME/.meridian/tests"; git -C "%s/r" rev-parse HEAD > "$HOME/.meridian/tests/passed"\n' "$T" "$T" "$T" > "$T/r/tools/check/phone-test.sh"
printf '#!/bin/sh\necho built >> "%s/log"\nexit 1\n' "$T" > "$T/r/tools/build/phone-build.sh"
printf '#!/bin/sh\necho "gh $*" >> "%s/log"\nexit 1\n' "$T" > "$T/bin/gh"; chmod +x "$T/bin/gh"
g() { git -C "$T/r" -c user.name=t -c user.email=t@t "$@"; }
g init -q; g add -A; g commit -qm one
go() { HOME="$T/h" PATH="$T/bin:$PATH" sh "$T/r/tools/release-all.sh" phone > "$T/out" 2>&1 || true; }
bad() { echo "FAIL $1"; cat "$T/out" "$T/log" 2>/dev/null; exit 1; }
: > "$T/log"; go
grep -q "Not released: a test fails" "$T/out" || bad "a red commit is refused"
[ "$(cat "$T/log")" = tested ] || bad "a red commit is neither built nor published"
: > "$T/green"; : > "$T/log"; go
[ "$(tr '\n' ' ' < "$T/log")" = "tested built " ] || bad "a green commit goes on to the build"
: > "$T/log"; go
[ "$(tr '\n' ' ' < "$T/log")" = "built " ] || bad "a commit that passed is not tested twice"
echo x > "$T/r/new"; g add -A; g commit -qm two; rm "$T/green"; : > "$T/log"; go
[ "$(cat "$T/log")" = tested ] || bad "a new commit is tested again"
# the quick tests' own mark counts too, and a release asks for the quick ones
git -C "$T/r" rev-parse HEAD > "$T/h/.meridian/tests/passed-quick"; : > "$T/log"; go
[ "$(tr '\n' ' ' < "$T/log")" = "built " ] || bad "a commit the quick tests passed goes on to the build"
grep -q 'phone-test.sh" quick' "$T/r/tools/release-all.sh" || bad "a release runs the quick tests"
echo "release gate ok"
