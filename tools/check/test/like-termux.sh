#!/bin/sh
# Runs the phone's tests on a Linux machine as Termux on Android would run them, to find what fails only on the phone.
#   sudo sh tools/check/test/like-termux.sh                  all of tools/check/phone-test.sh
#   sudo sh tools/check/test/like-termux.sh pages            one part of it (checks, pages, gradle or kit)
#   sudo sh tools/check/test/like-termux.sh -- node x.js     any other command, run in the repository
# Never on the phone itself, and phone-test.sh does not call it. It needs root, a Debian or Ubuntu machine (dpkg, util-linux,
# mksh, clang, lld) and the phone kit's tools: java, python3, node, gradle, cargo. The tests run on a copy of this tree (its
# commit plus its changes), in mount, process, network and user namespaces, so nothing outside the work folder is touched.
# What is like the phone:
#   - no /usr/bin, no /bin/bash, no /tmp; /bin is Android's (mksh as sh, toybox); Termux's programs are in
#     /data/data/com.termux/files/usr/bin, only those the phone kit has (dash as sh, clang as cc; no perl, zip, nc, gdb)
#   - pgrep -x and pkill -x compare the first word of a command line, as Termux's do
#   - termux-exec: /bin/x and /usr/bin/x run Termux's x, unless the process was given an environment of its own; hard links
#     are refused (termux-exec.c)
#   - an ordinary user, not root; /proc/stat, /proc/loadavg, /proc/net and the like cannot be read; no network; a home
#     folder with no git identity; the time zone is Zagreb's
#   - ports 8080-8090 and 17331 are held, as by a running Meridian; that holder must be alive at the end
#   - Java computes exp, sin, log and pow without Intel's own library, so their last digits differ as they do on ARM
# What is not: the processor (x86, not ARM), Android's C library and SELinux, toybox where it is not installed (Debian's own
# tools stand in), a phone's speed. Newer versions, as Termux has them, are used when these name a folder with bin/ inside:
#   LT_NODE, LT_PYTHON, LT_GRADLE, LT_CLANG    LT_TOYBOX=<the toybox program>    LT_WORK=<the work folder, kept between runs>
set -eu
P=/data/data/com.termux/files
if [ "${1:-}" = __mounts ]; then
  # inside the new namespaces, still root: the phone's file tree is put together in $W/root
  W=${2:?}; shift 2; R=$W/root
  mount --make-rprivate /
  mount -t tmpfs -o mode=755 tmpfs "$R"
  mkdir -p "$R/usr" "$R/system/bin" "$R/dev" "$R/etc" "$R/proc" "$R/sys" "$R$P/usr" "$R$P/home"
  for d in lib lib64 share include; do if [ -d /usr/$d ]; then mkdir "$R/usr/$d"; mount --rbind -o ro /usr/$d "$R/usr/$d"; fi; done
  ln -s usr/lib "$R/lib"; ln -s usr/lib64 "$R/lib64"; ln -s system/bin "$R/bin"
  mount --bind "$W/usr" "$R$P/usr"; mount --bind "$W/home" "$R$P/home"
  mount --bind -o ro /usr/bin "$R$P/usr/libexec/host-bin"
  while read -r name dir; do mount --bind -o ro "$dir" "$R$P/usr/opt/$name"; done < "$W/tools"
  mount --rbind /dev "$R/dev"; mount --bind -o ro /etc "$R/etc"; mount --bind "$W/passwd" "$R/etc/passwd"
  mount -t proc proc "$R/proc"; mount --rbind -o ro /sys "$R/sys"
  for f in stat loadavg version vmstat diskstats sys/kernel/ostype; do mount --bind "$W/unreadable" "$R/proc/$f"; done
  for d in class/net class/thermal; do [ ! -d "$R/sys/$d" ] || mount --bind "$W/closed" "$R/sys/$d"; done
  cp "$W/mksh" "$R/system/bin/sh"; chmod 755 "$R/system/bin/sh"
  if [ -s "$W/toybox" ]; then
    cp "$W/toybox" "$R/system/bin/toybox"; chmod 755 "$R/system/bin/toybox"
    for t in $("$W/toybox"); do [ -e "$R/system/bin/$t" ] || ln -s toybox "$R/system/bin/$t"; done
  else
    for t in cat ls grep sed head tail tr cut sort uniq wc rm mv cp mkdir rmdir ln chmod sleep date id ps kill mktemp dirname \
      basename readlink stat touch env printf echo true false test expr find xargs timeout setsid nohup sha256sum base64 od tee; do
      [ ! -e "/usr/bin/$t" ] || ln -s "$P/usr/libexec/host-bin/$t" "$R/system/bin/$t"; done
  fi
  mount -o remount,ro "$R"
  # the loopback device up (SIOCSIFFLAGS, IFF_UP), without needing iproute2
  python3 -c 'import fcntl, socket, struct; fcntl.ioctl(socket.socket(), 0x8914, struct.pack("16sH14x", b"lo", 1))'
  B=$P/usr/bin
  exec unshare -U --map-user=10234 --map-group=10234 --root="$R" --wd="$P/home/Meridian-Code" "$B/env" -i \
    HOME="$P/home" PREFIX="$P/usr" TMPDIR="$P/usr/tmp" PATH="$B" SHELL="$B/bash" LANG=en_US.UTF-8 TERM=xterm-256color TZ=Europe/Zagreb \
    ANDROID_ROOT=/system ANDROID_DATA=/data TERMUX_VERSION=0.118.3 LD_PRELOAD="$P/usr/lib-exec/libtermux-exec.so" JAVA_HOME="$P/usr/opt/java" \
    ${MERIDIAN_TEST_JOBS:+MERIDIAN_TEST_JOBS="$MERIDIAN_TEST_JOBS"} CARGO_NET_OFFLINE=true GRADLE_OPTS="-Djava.io.tmpdir=$P/usr/tmp" "$B/sh" "$P/usr/inside.sh" "$@"
fi

[ -z "${TERMUX_VERSION:-}" ] || { echo "This is Termux itself: run sh tools/check/phone-test.sh" >&2; exit 2; }
[ "$(id -u)" = 0 ] || { echo "like-termux.sh needs root for its namespaces: sudo sh tools/check/test/like-termux.sh" >&2; exit 2; }
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../../.." && pwd)
for t in dpkg unshare mksh clang ld.lld java python3 node npm gradle cargo rustc git flock; do
  command -v $t >/dev/null || { echo "Missing $t." >&2; exit 2; }; done
W=${LT_WORK:-${TMPDIR:-/tmp}/meridian-like-termux}
mkdir -p "$W"; W=$(cd "$W" && pwd)
exec 9> "$W/lock"; flock -n 9 || { echo "Another run is using $W (LT_WORK names a different folder)." >&2; exit 2; }
rm -rf "${W:?}/usr"
mkdir -p "$W/root" "$W/home" "$W/closed" "$W/usr/bin" "$W/usr/tmp" "$W/usr/lib-exec" "$W/usr/libexec/host-bin" "$W/usr/opt"
: > "$W/unreadable"; chmod 000 "$W/unreadable" "$W/closed"
cp "$(readlink -f "$(command -v mksh)")" "$W/mksh"
: > "$W/toybox"; TB=${LT_TOYBOX:-$(command -v toybox || true)}; [ -z "$TB" ] || cp "$TB" "$W/toybox"; chmod 755 "$W/toybox"
{ grep -v '^u0_a234:' /etc/passwd; echo "u0_a234:x:10234:10234::$P/home:$P/usr/bin/bash"; } > "$W/passwd"

# each tool's own folder, shown under $PREFIX/opt
folder() { dirname "$(dirname "$(readlink -f "$(command -v "$1")")")"; }
{ echo "node ${LT_NODE:-$(folder node)}"; echo "python ${LT_PYTHON:-$(folder python3)}"; echo "gradle ${LT_GRADLE:-$(folder gradle)}"
  echo "java $(folder java)"; echo "rust $(cd "$ROOT/native" && rustc --print sysroot)"; echo "clang ${LT_CLANG:-$(folder clang)}"; } > "$W/tools"
while read -r name dir; do
  [ -d "$dir/bin" ] || { echo "$name: $dir has no bin folder" >&2; exit 2; }
  mkdir -p "$W/usr/opt/$name"
  case "$name" in
    node) only="node npm npx" ;; python) only="python3 python" ;; gradle) only=gradle ;; java) only="javac jar keytool" ;;
    rust) only="cargo rustc rustdoc rustfmt" ;;
    clang) only="clang clang++ lld ld.lld $(cd "$dir/bin" && ls -d llvm-*)" ;;
  esac
  for f in $only; do [ ! -e "$dir/bin/$f" ] || ln -s "$P/usr/opt/$name/bin/$f" "$W/usr/bin/$f"; done
done < "$W/tools"
# Termux's base packages and the kit's, by the names of Debian's packages
for p in coreutils dash bash grep sed gawk mawk findutils procps util-linux tar gzip xz-utils bzip2 unzip curl diffutils patch \
  psmisc lsof less ed debianutils net-tools git make cmake ninja-build patchelf; do dpkg -L $p 2>/dev/null || true; done \
  | sed -n -e 's,^/bin/,,p' -e 's,^/usr/bin/,,p' | { cat; echo awk; echo which; } | sort -u | while read -r f; do
  [ -e "/usr/bin/$f" ] && [ ! -L "$W/usr/bin/$f" ] || continue
  t=$(readlink -f "/usr/bin/$f"); case "$t" in /usr/bin/*) t=$P/usr/libexec/host-bin/${t#/usr/bin/} ;; esac
  ln -s "$t" "$W/usr/bin/$f"
done
# clang under gcc's names and llvm's tools under binutils', as Termux's packages have them
for f in cc:clang gcc:clang c++:clang++ g++:clang++ ld:ld.lld c++filt:llvm-cxxfilt; do ln -sf "${f#*:}" "$W/usr/bin/${f%%:*}"; done
for f in ar nm objdump objcopy readelf ranlib size strings strip addr2line; do ln -sf llvm-$f "$W/usr/bin/$f"; done
# Termux's java has its own temporary folder built in; Debian's says /tmp
printf '#!%s/usr/bin/sh\nexec %s/usr/opt/java/bin/java -Djava.io.tmpdir=%s/usr/tmp "$@"\n' "$P" "$P" "$P" > "$W/usr/bin/java"
chmod 755 "$W/usr/bin/java"
ln -sf dash "$W/usr/bin/sh"
rm -f "$W/usr/bin/uname"
printf '#!%s/usr/bin/sh\ncase "${1:-}" in -m) echo aarch64 ;; -o) echo Android ;; *) exec %s/usr/libexec/host-bin/uname "$@" ;; esac\n' "$P" "$P" > "$W/usr/bin/uname"
chmod 755 "$W/usr/bin/uname"
# Termux's pgrep and pkill (procps-ng 4.0.7 on the owner's phone, 2026-12-23): -x compares the first word of the command line,
# where a program run by an interpreter has the interpreter's name; Debian's compares the kernel's name of the process
for f in pgrep pkill; do rm -f "$W/usr/bin/$f"; cat > "$W/usr/bin/$f" << PGREP
#!$P/usr/bin/dash
me=$f; real=$P/usr/libexec/host-bin/$f
PGREP
cat >> "$W/usr/bin/$f" << 'PGREP'
exact=0; for a in "$@"; do [ "$a" != -x ] || exact=1; pat=$a; done
[ "$exact" = 1 ] || exec "$real" "$@"
r=1; for d in /proc/[0-9]*; do
  { tr '\0' '\n' < "$d/cmdline"; } 2>/dev/null | head -n 1 | grep -qxE -- "$pat" || continue
  r=0; if [ "$me" = pgrep ]; then echo "${d#/proc/}"; else case "$1" in -x) s=-TERM;; *) s=$1;; esac; kill "$s" "${d#/proc/}" 2>/dev/null; fi
done; exit $r
PGREP
chmod 755 "$W/usr/bin/$f"; done
clang -shared -fPIC -O1 -Wall -o "$W/usr/lib-exec/libtermux-exec.so" "$ROOT/tools/check/test/termux-exec.c"

# the copy: this commit, this tree's changes, its new files
T=$W/home/Meridian-Code; HEAD=$(git -C "$ROOT" rev-parse HEAD)
[ -d "$T/.git" ] || git clone -q --no-checkout "$ROOT" "$T"
git -C "$T" fetch -q "$ROOT" "$HEAD"; git -C "$T" checkout -q -f --detach "$HEAD"; git -C "$T" clean -fdq
git -C "$ROOT" diff HEAD --binary > "$W/diff"; [ ! -s "$W/diff" ] || git -C "$T" apply --whitespace=nowarn "$W/diff"
(cd "$ROOT" && git ls-files --others --exclude-standard) | while read -r f; do mkdir -p "$T/$(dirname "$f")"; cp -p "$ROOT/$f" "$T/$f"; done

# what the phone's first run downloads is fetched here, before the network is gone
npm ci --prefix "$T/tools" --no-audit --no-fund >/dev/null; touch "$T/tools/node_modules/.package-lock.json"
CARGO_HOME=$W/home/.cargo cargo fetch -q --locked --manifest-path "$T/native/Cargo.toml"
mkdir -p "$W/home/.gradle/init.d"
cat > "$W/home/.gradle/init.d/like-termux.gradle" << 'GRADLE'
// no network; Java's own exp, sin, log and pow, not Intel's; and every test that is skipped is named
gradle.startParameter.offline = !System.getenv('LT_FETCH')
allprojects { tasks.withType(Test).configureEach {
    jvmArgs '-XX:+UnlockDiagnosticVMOptions', '-XX:-UseLibmIntrinsic'; testLogging { events 'failed', 'skipped' }
    systemProperty 'java.io.tmpdir', '/data/data/com.termux/files/usr/tmp/' } }   // as Termux's Java has it built in
GRADLE
GH=$(sed -n 's/^gradle //p' "$W/tools")
if [ "$(cat "$W/home/.gradle/fetched" 2>/dev/null)" != "$GH" ]; then
  (cd "$T" && LT_FETCH=1 "$GH/bin/gradle" --no-daemon -q -g "$W/home/.gradle" :kernel:text:test)
  echo "$GH" > "$W/home/.gradle/fetched"
fi

cat > "$W/usr/libexec/llama-server" << 'PY'
# the running Meridian: it answers on Meridian's ports and must survive the tests
import ctypes, http.server, signal, sys, threading
ctypes.CDLL(None).prctl(15, b"llama-server", 0, 0, 0)   # its process name, as pgrep -x reads it
signal.pthread_sigmask(signal.SIG_BLOCK, {signal.SIGTERM})
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200); self.end_headers(); self.wfile.write(b'{"status":"ok"}')
    do_POST = do_GET
    def log_message(self, *a): pass
for p in list(range(8080, 8091)) + [17331]:
    threading.Thread(target=http.server.ThreadingHTTPServer(("127.0.0.1", p), H).serve_forever, daemon=True).start()
# PID 0 sent it: a process outside this run (another test run on this machine), which says nothing about these tests
sys.exit(75 if signal.sigwaitinfo({signal.SIGTERM}).si_pid == 0 else 1)
PY
cat > "$W/usr/inside.sh" << 'INSIDE'
( while :; do python3 "$PREFIX/libexec/llama-server" -m "$HOME/models/real.gguf" --port 8080; [ $? = 75 ] || break; done; : > "$PREFIX/stopped" ) &
sleep 1
rc=0
if [ "${1:-}" = -- ]; then shift; "$@" || rc=$?; else sh tools/check/phone-test.sh "$@" || rc=$?; fi
[ ! -e "$PREFIX/stopped" ] || { echo "FAIL a test stopped the running Meridian (the stand-in on ports 8080-8090)"; rc=1; }
left=$(ls -A "$TMPDIR" | head -n 20); [ -z "$left" ] || { echo "left behind in \$TMPDIR:"; echo "$left"; }
exit $rc
INSIDE
exec unshare -m -n -p --fork sh "$0" __mounts "$W" "$@"
