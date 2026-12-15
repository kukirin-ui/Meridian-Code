#!/bin/sh
# The phone kit's Google licence gate and the NDK channel choice. No network. No phone.
#   sh tools/build/test/phone-kit-licence.sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../../.." && pwd)
GUEST="$ROOT/tools/build/phone-kit-guest.sh"
OUTER="$ROOT/tools/build/phone-kit.sh"
SDK_LINE="android-sdk-license 24333f8a63b6825ea9c5514f83c2829b004d1fee"
PRE_LINE="android-sdk-preview-license 84831b9409646a918e30573bab4c9c91346d8abd"
bad() { echo "FAIL $1"; printf '%s\n' "$2" | tail -n 40; exit 1; }
ok() { echo "ok   $1"; }
has_both() { grep -qx "$SDK_LINE" "$1/.sdk-licence-accepted" && grep -qx "$PRE_LINE" "$1/.sdk-licence-accepted"; }

sh -n "$OUTER"
sh -n "$GUEST"
sh -n "$ROOT/tools/build/android-sdk.sh"

python3 - "$GUEST" "$OUTER" << 'PY'
import re, sys
g = open(sys.argv[1], encoding="utf-8").read()
o = open(sys.argv[2], encoding="utf-8").read()
apt = g.index("apt-get update")
url = g.index("repository2-3.xml", apt)
region = g[apt:url]
calls = [c.strip() for c in re.findall(r"(?m)^[ \t]*google_gate[ \t]*$", region)]
assert calls == ["google_gate"], calls
before = region.split("google_gate", 1)[0]
assert "dl.google.com" not in before, before
assert "curl -fsSL" not in before
assert '[ "${MF_SDK_LICENCE:-}" = accepted ]' not in g
assert "studio/terms" not in o and "studio/terms" not in g
assert "preview-accept" not in g
assert "MF_SDK_LICENCE=accepted" not in o
assert 'MF_SDK_LICENCE="${MF_SDK_LICENCE-}"' in o
assert "date -u" not in o
assert o.index("proot-distro install debian") < o.index("phone-kit-guest.sh")
assert "24333f8a63b6825ea9c5514f83c2829b004d1fee" in g
assert "84831b9409646a918e30573bab4c9c91346d8abd" in g
print("order ok")
PY
ok "source order: Debian packages, then the gate, then Google's package list"

run_lic() {
  # $1 kit dir. Remaining env is the caller's.
  env -u MF_SDK_LICENCE ${MF_SDK_LICENCE+MF_SDK_LICENCE="$MF_SDK_LICENCE"} \
    KIT="$1" TERMUX_PREFIX="$1" MF_KIT_CHECK=licence setsid sh "$GUEST" "$ROOT"
}

# no acceptance, no terminal
d=$(mktemp -d)
set +e
out=$(run_lic "$d" 2>&1)
code=$?
set -e
[ "$code" -ne 0 ] || bad "no-tty should refuse" "$out"
printf '%s\n' "$out" | grep -q "no terminal" || bad "no-tty message" "$out"
[ ! -e "$d/.sdk-licence-accepted" ] || bad "no-tty wrote a marker" "$out"
ok "no acceptance and no terminal: refuse, no marker"

# invalid env does not fall through to a terminal, and does not write a marker
for badval in yes no 1 true YES; do
  d=$(mktemp -d)
  set +e
  out=$(MF_SDK_LICENCE="$badval" run_lic "$d" 2>&1)
  code=$?
  set -e
  [ "$code" -ne 0 ] || bad "env $badval should refuse" "$out"
  printf '%s\n' "$out" | grep -q "is not acceptance" || bad "env $badval message" "$out"
  [ ! -e "$d/.sdk-licence-accepted" ] || bad "env $badval wrote a marker" "$out"
done
ok "invalid MF_SDK_LICENCE values are refused and do not open a terminal"

# the exact word records both hashes. It is described as a claim, not a signature.
d=$(mktemp -d)
set +e
out=$(MF_SDK_LICENCE=accepted run_lic "$d" 2>&1)
code=$?
set -e
[ "$code" -eq 0 ] || bad "accepted env" "$out"
printf '%s\n' "$out" | grep -q "licence-gate-ok" || bad "accepted env missing ok" "$out"
printf '%s\n' "$out" | grep -q "not a signature" || bad "accepted env should say it is not a signature" "$out"
has_both "$d" || bad "accepted env marker" "$(cat "$d/.sdk-licence-accepted" 2>/dev/null || true)"
ok "MF_SDK_LICENCE=accepted records both hashes and says it is not a signature"

# a complete marker is not asked again
d=$(mktemp -d)
printf '%s\n%s\n' "$SDK_LINE" "$PRE_LINE" > "$d/.sdk-licence-accepted"
set +e
out=$(run_lic "$d" 2>&1)
code=$?
set -e
[ "$code" -eq 0 ] || bad "replay" "$out"
printf '%s\n' "$out" | grep -q "already recorded" || bad "replay message" "$out"
ok "a marker with both hashes is not asked again"

# an older SDK hash, or a timestamp, is not enough
d=$(mktemp -d)
printf '%s\n' "android-sdk-license d56f5187479451eabf01fb78af6dfcb131a6481e" > "$d/.sdk-licence-accepted"
before=$(cat "$d/.sdk-licence-accepted")
set +e
out=$(run_lic "$d" 2>&1)
code=$?
set -e
[ "$code" -ne 0 ] || bad "old hash should refuse" "$out"
[ "$(cat "$d/.sdk-licence-accepted")" = "$before" ] || bad "old hash was rewritten" "$out"
printf '%s\n' "2026-12-15T00:00:00Z" > "$d/.sdk-licence-accepted"
set +e
out=$(run_lic "$d" 2>&1)
code=$?
set -e
[ "$code" -ne 0 ] || bad "timestamp marker should refuse" "$out"
ok "a marker with only the old SDK hash, or a timestamp, is not acceptance"

pty_ans() {
  # $1 kit  $2 answer bytes like y or n or yes
  python3 - "$1" "$2" "$GUEST" "$ROOT" << 'PY'
import os, pty, select, sys, time
kit, answer, guest, root = sys.argv[1:5]
pid, fd = pty.fork()
if pid == 0:
    os.environ["KIT"] = kit
    os.environ["TERMUX_PREFIX"] = kit
    os.environ["MF_KIT_CHECK"] = "licence"
    os.environ.pop("MF_SDK_LICENCE", None)
    os.execv("/bin/sh", ["sh", guest, root])
os.write(fd, (answer + "\n").encode())
data = b""
deadline = time.time() + 5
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
    done, st = os.waitpid(pid, os.WNOHANG)
    if done:
        status = st
        break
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
set +e
out=$(pty_ans "$d" n 2>&1)
code=$?
set -e
[ "$code" -ne 0 ] || bad "tty n should refuse" "$out"
printf '%s\n' "$out" | grep -q "Not accepted" || bad "tty n message" "$out"
[ ! -e "$d/.sdk-licence-accepted" ] || bad "tty n wrote a marker" "$out"
ok "a terminal n is a refusal and fetches nothing"

d=$(mktemp -d)
set +e
out=$(pty_ans "$d" yes 2>&1)
code=$?
set -e
[ "$code" -ne 0 ] || bad "tty yes should refuse (only y/Y)" "$out"
[ ! -e "$d/.sdk-licence-accepted" ] || bad "tty yes wrote a marker" "$out"
ok "a terminal yes is not y, so it is a refusal"

d=$(mktemp -d)
set +e
out=$(pty_ans "$d" y 2>&1)
code=$?
set -e
[ "$code" -eq 0 ] || bad "tty y" "$out"
printf '%s\n' "$out" | grep -q "licence-gate-ok" || bad "tty y missing ok" "$out"
printf '%s\n' "$out" | grep -q "repository2-3.xml" || bad "tty y did not show the licence URL" "$out"
has_both "$d" || bad "tty y marker" "$(cat "$d/.sdk-licence-accepted" 2>/dev/null || true)"
ok "a terminal y records both hashes after showing the repository URL"

# apt failure, and a refusal after apt, must not call curl. A failed Google download keeps the marker.
stub_tools() {
  bind=$1
  kit=$2
  for c in apt-get java python3 cmake ninja aidl; do
    printf '%s\n' '#!/bin/sh' 'echo "ok $0 $*"' 'exit 0' > "$bind/$c"
    chmod +x "$bind/$c"
  done
  mkdir -p "$kit/bin"
  printf '%s\n' '#!/bin/sh' 'echo "Android Asset Packaging Tool"' 'exit 0' > "$kit/bin/aapt2"
  chmod +x "$kit/bin/aapt2"
  printf '%s\n' '#!/bin/sh' 'echo "$*" >> "$CURL_SPY"' 'exit 1' > "$bind/curl"
  chmod +x "$bind/curl"
}

d=$(mktemp -d)
bind=$(mktemp -d)
spy="$d/curlspy"
: >"$spy"
printf '%s\n' '#!/bin/sh' 'echo "$*" >> "$APT_SPY"' 'exit 1' > "$bind/apt-get"
printf '%s\n' '#!/bin/sh' 'echo "$*" >> "$CURL_SPY"' 'exit 1' > "$bind/curl"
chmod +x "$bind/apt-get" "$bind/curl"
set +e
out=$(env -u MF_SDK_LICENCE -u MF_KIT_CHECK PATH="$bind:$PATH" KIT="$d" TERMUX_PREFIX="$d" APT_SPY="$d/aptspy" CURL_SPY="$spy" setsid sh "$GUEST" "$ROOT" 2>&1)
code=$?
set -e
[ "$code" -ne 0 ] || bad "apt fail should stop" "$out"
[ -s "$d/aptspy" ] || bad "apt was not called" "$out"
[ ! -s "$spy" ] || bad "apt fail still called curl" "$out $(cat "$spy")"
[ ! -e "$d/.sdk-licence-accepted" ] || bad "apt fail wrote a marker" "$out"
ok "an apt failure happens before the licence and does not fetch Google"

d=$(mktemp -d)
bind=$(mktemp -d)
spy="$d/curlspy"
: >"$spy"
stub_tools "$bind" "$d"
set +e
out=$(env -u MF_SDK_LICENCE -u MF_KIT_CHECK PATH="$bind:$PATH" KIT="$d" TERMUX_PREFIX="$d" CURL_SPY="$spy" setsid sh "$GUEST" "$ROOT" 2>&1)
code=$?
set -e
[ "$code" -ne 0 ] || bad "gate after apt should refuse" "$out"
printf '%s\n' "$out" | grep -q "no terminal" || bad "gate after apt message" "$out"
[ ! -s "$spy" ] || bad "refusal after apt still called curl" "$out"
ok "Debian's packages can succeed and the gate still stops before Google"

d=$(mktemp -d)
bind=$(mktemp -d)
spy="$d/curlspy"
: >"$spy"
stub_tools "$bind" "$d"
set +e
out=$(env -u MF_KIT_CHECK MF_SDK_LICENCE=accepted PATH="$bind:$PATH" KIT="$d" TERMUX_PREFIX="$d" CURL_SPY="$spy" setsid sh "$GUEST" "$ROOT" 2>&1)
code=$?
set -e
[ "$code" -ne 0 ] || bad "curl fail should stop" "$out"
printf '%s\n' "$out" | grep -q "Could not download" || bad "curl fail message" "$out"
[ -s "$spy" ] || bad "accepted path did not try the download" "$out"
has_both "$d" || bad "a failed download forgot the acceptance" "$(cat "$d/.sdk-licence-accepted" 2>/dev/null || true)"
printf '%s\n' "$out" | grep -q "Ready:" && bad "a failed download was called ready" "$out" || true
ok "acceptance is kept when the Google download fails, and that failure is not success"

# NDK channel. A fake sdkmanager. The gate still has to pass, so the env word is set.
ndk_run() {
  mode=$1
  home=$(mktemp -d)
  mkdir -p "$home/cmdline-tools/latest/bin" "$home/ndk"
  cat > "$home/cmdline-tools/latest/bin/sdkmanager" << EOF
#!/bin/sh
printf '%s\n' "\$*" >> "$home/calls"
n=\$(wc -l < "$home/calls")
mode=\$(cat "$home/mode")
case "\$mode" in
  net)
    echo "Warning: Failed to download repository" >&2
    exit 1 ;;
  stable)
    mkdir -p "$home/ndk/31.0.16996043/toolchains/llvm/prebuilt/linux-arm64/bin"
    printf '%s\n' '#!/bin/sh' 'echo clang' > "$home/ndk/31.0.16996043/toolchains/llvm/prebuilt/linux-arm64/bin/clang"
    chmod +x "$home/ndk/31.0.16996043/toolchains/llvm/prebuilt/linux-arm64/bin/clang"
    exit 0 ;;
esac
if [ "\$n" -eq 1 ]; then
  echo "Warning: Failed to find package 'ndk;31.0.16996043'" >&2
  exit 1
fi
case "\$mode" in
  beta)
    mkdir -p "$home/ndk/31.0.16996043/toolchains/llvm/prebuilt/linux-arm64/bin"
    printf '%s\n' '#!/bin/sh' 'echo clang' > "$home/ndk/31.0.16996043/toolchains/llvm/prebuilt/linux-arm64/bin/clang"
    chmod +x "$home/ndk/31.0.16996043/toolchains/llvm/prebuilt/linux-arm64/bin/clang"
    exit 0 ;;
  neither)
    echo "Still missing" >&2
    exit 1 ;;
  licbeta)
    echo "Accept? (y/n)" >&2
    echo "The license has not been accepted" >&2
    exit 1 ;;
esac
exit 1
EOF
  chmod +x "$home/cmdline-tools/latest/bin/sdkmanager"
  printf '%s\n' "$mode" > "$home/mode"
  kit=$(mktemp -d)
  set +e
  out=$(env MF_SDK_LICENCE=accepted MF_KIT_CHECK=ndk ANDROID_HOME="$home" KIT="$kit" TERMUX_PREFIX="$kit" setsid sh "$GUEST" "$ROOT" 2>&1)
  code=$?
  set -e
  calls=$(cat "$home/calls" 2>/dev/null || true)
  printf '%s\n' "$code"
  printf '%s\n' "$out"
  printf '%s\n' "---CALLS---" "$calls"
  # marker from the gate, even if ndk fails
  if has_both "$kit"; then printf '%s\n' "---MARKER---"; else printf '%s\n' "---NOMARKER---"; fi
}

check_ndk() {
  mode=$1
  blob=$(ndk_run "$mode")
  code=$(printf '%s\n' "$blob" | head -n 1)
  printf '%s\n' "$mode $code" >/dev/null
  eval "NDK_CODE_$mode=\$code"
  eval "NDK_BLOB_$mode=\$blob"
}

# Run and assert inline so a failure names the mode.
one_ndk() {
  mode=$1
  blob=$(ndk_run "$mode")
  code=$(printf '%s\n' "$blob" | head -n 1)
  rest=$(printf '%s\n' "$blob" | tail -n +2)
  ncalls=$(printf '%s\n' "$rest" | sed -n '/^---CALLS---$/,/^---MARKER---$/p' | grep -c . || true)
  # simpler: extract calls between markers
  calls=$(printf '%s\n' "$rest" | awk 'f&&/^---/{exit} f; /^---CALLS---$/{f=1}')
  lines=$(printf '%s\n' "$calls" | grep -c . || true)
  case "$mode" in
    net)
      [ "$code" != 0 ] || bad "net should fail" "$rest"
      [ "$lines" -eq 1 ] || bad "net tried more than the stable call" "$calls"
      printf '%s\n' "$calls" | grep -q -- "--channel" && bad "net used a channel flag" "$calls" || true
      printf '%s\n' "$rest" | grep -q "beta channel was not tried" || bad "net message" "$rest"
      printf '%s\n' "$rest" | grep -q "ndk-install-ok" && bad "net claimed success" "$rest" || true
      printf '%s\n' "$rest" | grep -q -- "---MARKER---" || bad "net dropped the acceptance" "$rest"
      ;;
    stable)
      [ "$code" = 0 ] || bad "stable should succeed" "$rest"
      [ "$lines" -eq 1 ] || bad "stable tried beta" "$calls"
      printf '%s\n' "$calls" | grep -q -- "--channel" && bad "stable used a channel flag" "$calls" || true
      printf '%s\n' "$rest" | grep -q "installed from the stable channel" || bad "stable message" "$rest"
      printf '%s\n' "$rest" | grep -q "ndk-install-ok" || bad "stable missing ok" "$rest"
      ;;
    beta)
      [ "$code" = 0 ] || bad "beta should succeed" "$rest"
      [ "$lines" -eq 2 ] || bad "beta call count" "$calls"
      first=$(printf '%s\n' "$calls" | head -n 1)
      second=$(printf '%s\n' "$calls" | tail -n 1)
      printf '%s\n' "$first" | grep -q -- "--channel" && bad "first beta call used a channel" "$calls" || true
      printf '%s\n' "$second" | grep -q -- "--channel=1" || bad "second call missing --channel=1" "$calls"
      printf '%s\n' "$rest" | grep -q "installed from the beta channel" || bad "beta message" "$rest"
      printf '%s\n' "$rest" | grep -q "ndk-install-ok" || bad "beta missing ok" "$rest"
      ;;
    neither)
      [ "$code" != 0 ] || bad "neither should fail" "$rest"
      [ "$lines" -eq 2 ] || bad "neither call count" "$calls"
      printf '%s\n' "$rest" | grep -q "stable channel said the package was missing" || bad "neither stable half" "$rest"
      printf '%s\n' "$rest" | grep -q "beta channel (--channel=1)" || bad "neither beta half" "$rest"
      printf '%s\n' "$rest" | grep -q "ndk-install-ok" && bad "neither claimed success" "$rest" || true
      ;;
    licbeta)
      [ "$code" != 0 ] || bad "licbeta should fail" "$rest"
      [ "$lines" -eq 2 ] || bad "licbeta call count" "$calls"
      printf '%s\n' "$rest" | grep -q "licence text may have changed" || bad "licbeta message" "$rest"
      printf '%s\n' "$rest" | grep -q "did not install linux-arm64 clang either" && bad "licbeta used the generic both-missing message" "$rest" || true
      printf '%s\n' "$rest" | grep -q "ndk-install-ok" && bad "licbeta claimed success" "$rest" || true
      ;;
  esac
  ok "NDK $mode"
}

one_ndk net
one_ndk stable
one_ndk beta
one_ndk neither
one_ndk licbeta

# repeated: the recorded marker still passes, and a second y is not required
d=$(mktemp -d)
printf '%s\n%s\n' "$SDK_LINE" "$PRE_LINE" > "$d/.sdk-licence-accepted"
set +e
out=$(run_lic "$d" 2>&1)
code=$?
set -e
[ "$code" -eq 0 ] || bad "repeat" "$out"
ok "repeated invocation with a recorded licence does not ask again"

# this machine is not an ARM64 phone: the outer script stops before pkg
set +e
out=$(sh "$OUTER" 2>&1)
code=$?
set -e
[ "$code" -ne 0 ] || bad "outer should refuse this host" "$out"
printf '%s\n' "$out" | grep -q "ARM64" || bad "outer host message" "$out"
printf '%s\n' "$out" | grep -q "pkg " && bad "outer reached pkg on the wrong host" "$out" || true
ok "on this host the outer script stops before Termux pkg"

echo "all passed"
