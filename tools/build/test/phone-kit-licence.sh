#!/bin/sh
# The phone kit's Google licence gate (tools/build/phone-kit.sh, Termux only): nothing of Google's is fetched before the
# licence is accepted, and only the exact answers count. No network. No phone.
#   sh tools/build/test/phone-kit-licence.sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../../.." && pwd)
KITSH="$ROOT/tools/build/phone-kit.sh"
SDK_LINE="android-sdk-license 24333f8a63b6825ea9c5514f83c2829b004d1fee"
bad() { echo "FAIL $1"; printf '%s\n' "$2" | tail -n 40; exit 1; }
ok() { echo "ok   $1"; }
has_line() { grep -qx "$SDK_LINE" "$1/.sdk-licence-accepted"; }

sh -n "$KITSH"
[ ! -e "$ROOT/tools/build/phone-kit-guest.sh" ] || bad "the Debian half is still there" ""

python3 - "$KITSH" << 'PY'
import re, sys
o = open(sys.argv[1], encoding="utf-8").read()
code = "\n".join(l for l in o.splitlines() if not l.lstrip().startswith("#"))
assert "proot" not in code and "debian" not in code.lower() and "apt-get" not in code, "the kit is Termux only"
pkg = code.index("pkg install -y $PACKAGES")
first_google = code.index('curl -fsSL -o "$T/repo.xml"')
gate = code.index("  google_gate\n", pkg)
assert pkg < gate < first_google, (pkg, gate, first_google)
assert "dl.google.com" not in code[pkg:gate]
assert not re.search(r"(?m)^\s*(export\s+)?MF_SDK_LICENCE=", code), "the kit never answers the licence for the owner"
assert "studio/terms" not in o and "preview-license" not in o
print("order ok")
PY
ok "source order: Termux's packages, then the gate, then Google's package list; no Debian"

# no terminal at all: not the controlling one (setsid) and not as input either (run from Termux, this script's own input is
# the terminal, and the kit would wait there for an answer nobody sees it ask for)
run_lic() { env -u MF_SDK_LICENCE ${MF_SDK_LICENCE+MF_SDK_LICENCE="$MF_SDK_LICENCE"} KIT="$1" MF_KIT_CHECK=licence setsid sh "$KITSH" < /dev/null; }

d=$(mktemp -d)
set +e; out=$(run_lic "$d" 2>&1); code=$?; set -e
[ "$code" -ne 0 ] || bad "no-tty should refuse" "$out"
printf '%s\n' "$out" | grep -q "no terminal" || bad "no-tty message" "$out"
[ ! -e "$d/.sdk-licence-accepted" ] || bad "no-tty wrote a marker" "$out"
ok "no acceptance and no terminal: refuse, no marker"

for badval in yes no 1 true YES; do
  d=$(mktemp -d)
  set +e; out=$(MF_SDK_LICENCE="$badval" run_lic "$d" 2>&1); code=$?; set -e
  [ "$code" -ne 0 ] || bad "env $badval should refuse" "$out"
  printf '%s\n' "$out" | grep -q "is not acceptance" || bad "env $badval message" "$out"
  [ ! -e "$d/.sdk-licence-accepted" ] || bad "env $badval wrote a marker" "$out"
done
ok "invalid MF_SDK_LICENCE values are refused and do not open a terminal"

d=$(mktemp -d)
set +e; out=$(MF_SDK_LICENCE=accepted run_lic "$d" 2>&1); code=$?; set -e
[ "$code" -eq 0 ] || bad "accepted env" "$out"
printf '%s\n' "$out" | grep -q "not a signature" || bad "accepted env should say it is not a signature" "$out"
has_line "$d" || bad "accepted env marker" "$(cat "$d/.sdk-licence-accepted" 2>/dev/null || true)"
ok "MF_SDK_LICENCE=accepted records the licence and says it is not a signature"

d=$(mktemp -d)
printf '%s\n' "$SDK_LINE" > "$d/.sdk-licence-accepted"
set +e; out=$(run_lic "$d" 2>&1); code=$?; set -e
[ "$code" -eq 0 ] && printf '%s\n' "$out" | grep -q "already recorded" || bad "replay" "$out"
ok "a recorded licence is not asked again"

d=$(mktemp -d)
printf '%s\n' "android-sdk-license d56f5187479451eabf01fb78af6dfcb131a6481e" > "$d/.sdk-licence-accepted"
set +e; out=$(run_lic "$d" 2>&1); code=$?; set -e
[ "$code" -ne 0 ] || bad "old hash should refuse" "$out"
ok "a marker with an old licence hash is not acceptance"

pty_ans() {
  # $1 kit  $2 answer bytes like y or n or yes
  python3 - "$1" "$2" "$KITSH" "$ROOT" << 'PY'
import os, pty, select, sys, time
kit, answer, script, root = sys.argv[1:5]
pid, fd = pty.fork()
if pid == 0:
    os.environ["KIT"] = kit
    os.environ["MF_KIT_CHECK"] = "licence"
    os.environ.pop("MF_SDK_LICENCE", None)
    os.execv("/bin/sh", ["sh", script])
os.write(fd, (answer + "\n").encode())
data = b""
deadline = time.time() + 20
status = None
while time.time() < deadline:
    r, _, _ = select.select([fd], [], [], 0.2)
    if r:
        try:
            chunk = os.read(fd, 4096)
        except OSError:
            chunk = b""
        if not chunk:
            break
        data += chunk
    elif status is not None:
        break   # it ended, and everything it wrote is read
    if status is None:
        done, st = os.waitpid(pid, os.WNOHANG)
        if done:
            status = st
if status is None:
    try:
        os.kill(pid, 15)
    except OSError:
        pass
    _, status = os.waitpid(pid, 0)
sys.stdout.buffer.write(data.replace(b"\r", b""))
sys.exit(os.waitstatus_to_exitcode(status))
PY
}

d=$(mktemp -d)
set +e; out=$(pty_ans "$d" n 2>&1); code=$?; set -e
[ "$code" -ne 0 ] && printf '%s\n' "$out" | grep -q "Not accepted" && [ ! -e "$d/.sdk-licence-accepted" ] || bad "tty n" "$out"
ok "a terminal n is a refusal and fetches nothing"

d=$(mktemp -d)
set +e; out=$(pty_ans "$d" yes 2>&1); code=$?; set -e
[ "$code" -ne 0 ] && [ ! -e "$d/.sdk-licence-accepted" ] || bad "tty yes should refuse (only y/Y)" "$out"
ok "a terminal yes is not y, so it is a refusal"

d=$(mktemp -d)
set +e; out=$(pty_ans "$d" y 2>&1); code=$?; set -e
[ "$code" -eq 0 ] && printf '%s\n' "$out" | grep -q "repository2-3.xml" && has_line "$d" || bad "tty y" "$out"
ok "a terminal y records the licence after showing where its text is"
echo "all passed"
