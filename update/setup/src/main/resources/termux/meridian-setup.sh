#!/data/data/com.termux/files/usr/bin/bash
# Meridian's setup in Termux. Core runs this (Setup, on Core's first start): nothing to type.
# Core hands it its bundle (the search scripts and the knowledge cards) and the pinned models' addresses and checksums.
# Every step prints "STEP n/N what it does" and, while downloading, "PROGRESS done total"; Core shows them. Safe to run
# again: a step whose items are already ok is not run again. The STEP lines stay as they are.
#   meridian-setup.sh --check [want]                 look only; one JSON inventory on the last line; changes nothing
#   meridian-setup.sh --build [want]                 build only the model servers whose recipe is not already installed
#   meridian-setup.sh BUNDLE.tgz MANIFEST.json [big] big: also Qwen3.5-4B and the 14 adapters (asked once in Core)
# The want file is one fact a line, what this Core brings (no port and no build flag is written in this script):
#   bundle VERSION
#   pkg NAME [VERSION]
#   model ID FILE SHA SIZE
#   bin PORT [RECIPE]          RECIPE is the checksum of that port's build recipe, not of the binary
# Every port is installed at ~/.meridian/ports/PORT/bin/llama-server, matching engine/start-port and search-up.
# Source builds also install that port's shared libraries at ~/.meridian/ports/PORT/lib.
# A litert recipe (`litert VERSION`) installs LiteRT-LM's runtime instead: its Android arm64 wheel (litert-lm-api) in
# ~/.meridian/ports/PORT/lib/python and the launcher ~/.meridian/ports/PORT/bin/litert-server, which runs
# engine/start-port/script/litert-server.py with that runtime.
# Every run installs the engine scripts to ~/.meridian/engine (they are the program, so they are always replaced) and
# each shipped preset to ~/.meridian/ports/PORT/preset.env when that file is not already there. A LiteRT-LM port also
# gets an empty dispatch folder and a cache folder. Vendor libraries are not in the bundle.
#   cmake PORT RECIPE MODE [FLAGS...]
#   A prebuilt recipe is `prebuilt <kind> <url> <sha256> <bytes>`: the ready-built engine for that port.
#   search CARDS PORT
#   retired PORT
# Setup writes ~/.meridian/installed.json when it finishes: the bundle version, the models and their checksums,
# each built server's recipe and the binary's checksum, and the time.
set -u
M="$HOME/.meridian"; MODELS="$HOME/models"
# the owner's own embedding model: the embedding port's preset names a file that is on the phone (any model; the pinned one is only the offer)
own_embedding() {
  local pf f=""
  for pf in "$M"/ports/*/preset.env; do
    [ -f "$pf" ] && grep -q "^ROLE='embedding'" "$pf" 2>/dev/null || continue
    f=$(sed -n "s/^MODEL='\([^']*\)'.*/\1/p" "$pf" | head -n 1); break
  done
  [ -n "$f" ] && [ -s "$f" ]
}

# the packages this setup always installs, in the order the inventory lists them (termux-api is its own item).
# clang, make, cmake, ninja, vulkan-headers, shaderc, opencl-headers, ocl-icd and clinfo are not here: they are
# only for compiling an engine yourself (Core's Setup page, "Build tools"). llama-cpp stays, because a phone
# whose CPU cannot run the ready-built engine falls back to that package.
PKG_ORDER=(llama-cpp python nodejs npm curl util-linux git unzip rsync libpopt openssl-tool openssl vulkan-loader-android)
SOURCE_REPO=""; SOURCE_REF=""
declare -A PKG_WANT
for _p in "${PKG_ORDER[@]}"; do PKG_WANT[$_p]=""; done
MODEL_ID=(); MODEL_FILE=(); MODEL_SHA=(); MODEL_SIZE=()
BIN_PORT=(); BIN_SHA=()
CMAKE_PORT=(); CMAKE_SHA=(); CMAKE_FLAGS=()
SEARCH_CARDS=0; SEARCH_PORT=""; RETIRED=(); BUNDLE_WANT=""

jesc() {
  local s=$1
  s=${s//\\/\\\\}; s=${s//\"/\\\"}; s=${s//$'\n'/\\n}; s=${s//$'\r'/\\r}; s=${s//$'\t'/\\t}
  printf '%s' "$s"
}

load_want() {
  local line k
  [ -n "${1:-}" ] && [ -r "$1" ] || return 0
  while IFS= read -r line || [ -n "$line" ]; do
    case $line in ''|\#*) continue ;; esac
    set -- $line
    k=$1; shift || true
    case $k in
      bundle) BUNDLE_WANT=${1:-} ;;
      pkg)
        if [ -z "${PKG_WANT[$1]+x}" ]; then PKG_ORDER+=("$1"); fi
        PKG_WANT[$1]=${2:-} ;;
      model) MODEL_ID+=("$1"); MODEL_FILE+=("$2"); MODEL_SHA+=("$3"); MODEL_SIZE+=("$4") ;;
      bin) BIN_PORT+=("$1"); BIN_SHA+=("${2:-}") ;;
      cmake)
        [ $# -ge 2 ] || continue
        CMAKE_PORT+=("$1"); CMAKE_SHA+=("$2"); shift 2
        CMAKE_FLAGS+=("$*") ;;
      source) SOURCE_REPO=${1:-}; SOURCE_REF=${2:-} ;;
      search) SEARCH_CARDS=${1:-0}; SEARCH_PORT=${2:-} ;;
      retired) RETIRED+=("$1") ;;
      seal) SEAL_WANT=${1:-} ;;
    esac
  done < "$1"
}

# ---- the seal: nobody but this script changes Meridian's own files in Termux ----
# $M/seal names every official file with its SHA-256: the engine scripts, the search tools, each port's server and its libraries.
# Core keeps the seal's own SHA-256 to itself (the SEAL line), outside Termux: a changed file does not match the seal, and a changed
# seal does not match Core. The presets, the models, the search index and the logs are the owner's and stand in no seal.
SEAL_WANT=""
sealed_files() {
  (cd "$M" 2>/dev/null && { find engine bin repo -type f ! -name '*.pyc' ! -name '*.new' ! -name '*.backup.*' ! -name meridian-diagnostics.sh
    find ports -mindepth 3 -type f \( -path 'ports/*/bin/*' -o -path 'ports/*/lib/*' \) ! -name '*.pyc'; } 2>/dev/null | LC_ALL=C sort)
}
seal_write() {   # after everything this script changed; read-only from then on, so a slip does not change them either
  sealed_files > "$M/seal.files"
  (cd "$M" && tr '\n' '\0' < seal.files | xargs -0 -r chmod a-w 2>/dev/null; tr '\n' '\0' < seal.files | xargs -0 -r sha256sum > seal.new && mv -f seal.new seal)
  rm -f "$M/seal.files"
  echo "SEAL $(sha256sum "$M/seal" | cut -c1-64)"
}
seal_broken() {   # [PREFIX]: the official files that are not as Setup left them, one a line; nothing when all are, or when none were sealed yet
  [ -n "$SEAL_WANT" ] || return 0
  [ "$(sha256sum "$M/seal" 2>/dev/null | cut -c1-64)" = "$SEAL_WANT" ] || { echo seal; return 0; }
  (cd "$M" && grep "^[0-9a-f]*  ${1:-}" seal | sha256sum -c 2>/dev/null | sed -n 's/: FAILED.*//p')
}
# one setup at a time: two at once would write over each other's files. The lock is a link that names its process
take_lock() {
  local l="$M/setup.lock" p
  mkdir -p "$M"
  for _ in 1 2 3; do
    ln -s "$$" "$l" 2>/dev/null && { trap 'rm -f "$M/setup.lock"' EXIT; return 0; }
    p=$(readlink "$l" 2>/dev/null)
    case "$p" in ''|*[!0-9]*) ;; *) [ "$p" = "$$" ] && return 0
      # alive, and a shell: a number Android gave to something else since is no setup
      kill -0 "$p" 2>/dev/null && tr '\0' ' ' < "/proc/$p/cmdline" 2>/dev/null | grep -qE '(^|/)(ba)?sh ' && { echo "FAILED another setup is running in Termux; this one changed nothing"; return 1; };; esac
    rm -f "$l"
  done
  echo "FAILED the setup lock could not be taken"; return 1
}

pkg_ver() {
  local v
  v=$(dpkg -s "$1" 2>/dev/null | sed -n 's/^Version: //p' | head -n 1 || true)
  [ -n "$v" ] || return 1
  printf '%s' "$v"
}

bytes_of() {
  if [ -d "$1" ]; then du -sb "$1" 2>/dev/null | awk '{print $1; exit}'; else wc -c < "$1" | tr -d ' '; fi
}

# ARM feature line (Android /proc/cpuinfo "Features :"). A desktop has flags, not Features: that is not a phone.
cpu_arm_features() {
  local f=${MERIDIAN_CPUINFO:-/proc/cpuinfo} line
  [ -r "$f" ] || return 1
  line=$(awk 'BEGIN{IGNORECASE=1} $1=="Features" {print; exit}' "$f" || true)
  [ -n "$line" ] || return 1
  printf '%s' "$line"
}
# 0: this ARM CPU has i8mm, bf16 and asimdhp (it can run the ready-built engine).
# 1: it is an ARM CPU and one of those is missing. 2: there is no ARM feature line.
cpu_prebuilt() {
  local line
  line=$(cpu_arm_features) || return 2
  case " $line " in *" i8mm "*) ;; *) return 1 ;; esac
  case " $line " in *" bf16 "*) ;; *) return 1 ;; esac
  case " $line " in *" asimdhp "*) ;; *) return 1 ;; esac
  return 0
}
runtime_lib_sha() {
  local dir=$1
  if [ ! -d "$dir" ]; then printf none; return 0; fi
  (cd "$dir" && find . -maxdepth 1 -type f -name '*.so*' -print0 | sort -z | xargs -0 -r sha256sum | sha256sum | cut -c1-64)
}

# missing: no executable. old: the binary, recipe or recorded source-runtime libraries changed.
bin_state() {
  local port=$1 sha=${2:-} path="$M/ports/$1/bin/llama-server" got rec recipe file libsha
  [ -x "$M/ports/$1/bin/litert-server" ] && path="$M/ports/$1/bin/litert-server"
  [ "$sha" = "-" ] && sha=""
  if [ ! -x "$path" ]; then printf missing; return 0; fi
  got=$(sha256sum "$path" | cut -c1-64)
  rec=$(MERIDIAN_INST="$M/installed.json" MERIDIAN_PORT="$port" python3 -c '
import json, os, sys
path = os.environ.get("MERIDIAN_INST", "")
port = os.environ.get("MERIDIAN_PORT", "")
try:
    o = json.load(open(path))
except Exception:
    raise SystemExit
b = o.get("bins") if isinstance(o, dict) else None
if not isinstance(b, dict) or port not in b:
    raise SystemExit
e = b[port]
if isinstance(e, str):
    sys.stdout.write(e + "\t\t")
else:
    sys.stdout.write((e.get("recipe") or "") + "\t" + (e.get("file") or "") + "\t" + (e.get("libs") or ""))
') || rec=""
  # what this server's own install wrote counts before installed.json when it speaks of the very file that lies there: a server
  # that came after the last whole setup was called out of date although everything matched (S26, 28 December). It is also all
  # there is when setup stopped before its end
  local own
  own=$(awk 'NR == 1 && NF >= 2 { printf "%s\t%s\t%s", $1, $2, ($3 == "none" ? "" : $3) }' "$M/built/$port" 2>/dev/null) || own=""
  if [ -n "$own" ] && { [ -z "$rec" ] || [ "$(printf '%s' "$own" | cut -f2)" = "$got" ]; }; then rec="$own"; fi
  IFS=$'\t' read -r recipe file libsha <<EOF_REC
$rec
EOF_REC
  if [ -n "$file" ] && [ "$got" != "$file" ]; then printf old; return 0; fi
  if [ -n "$libsha" ]; then
    local current_libsha
    current_libsha=$(runtime_lib_sha "$M/ports/$port/lib")
    [ "$current_libsha" = "$libsha" ] || { printf old; return 0; }
  fi
  if [ -n "$sha" ] && [ -n "$recipe" ] && [ "$sha" != "$recipe" ]; then printf old; return 0; fi
  if [ -z "$recipe" ] && [ -n "$sha" ] && [ "$got" != "$sha" ]; then printf old; return 0; fi
  printf ok
}

inventory_line() {
  local items=() id have want state name file sha size path got part c t of cards
  local bundle="null" b
  if [ -f "$M/installed.json" ]; then
    b=$(sed -n 's/.*"bundle" *: *"\([^"]*\)".*/\1/p' "$M/installed.json" | head -n 1)
    [ -n "$b" ] && bundle="\"$(jesc "$b")\""
  fi
  for name in "${PKG_ORDER[@]}"; do
    want=${PKG_WANT[$name]}
    have=$(pkg_ver "$name" || true)
    if [ -z "$have" ]; then state=missing
    elif [ -n "$want" ] && [ "$have" != "$want" ]; then state=old
    else state=ok; fi
    items+=("{\"id\":\"$(jesc "pkg:$name")\",\"state\":\"$state\",\"have\":\"$(jesc "$have")\",\"want\":\"$(jesc "$want")\"}")
  done
  if pkg_ver termux-api >/dev/null || command -v termux-battery-status >/dev/null 2>&1; then state=ok; else state=missing; fi
  items+=("{\"id\":\"termux:api\",\"state\":\"$state\"}")
  local i
  for i in "${!MODEL_ID[@]}"; do
    id="model:${MODEL_ID[$i]}"; file=${MODEL_FILE[$i]}; sha=${MODEL_SHA[$i]}; size=${MODEL_SIZE[$i]}
    path="$MODELS/$file"; part="$path.part"
    if [ -f "$path" ]; then
      got=$(sha256sum "$path" | cut -c1-64)
      if [ "$got" = "$sha" ] && [ "$(wc -c < "$path" | tr -d ' ')" = "$size" ]; then state=ok; sha=ok; else state=bad; sha=wrong; fi
    elif [ -f "$part" ]; then state=bad; sha=partial
    else state=missing; sha=wrong; fi
    [ "${MODEL_ID[$i]}" = embedding ] && [ "$state" != ok ] && own_embedding && { state=ok; sha=ok; }
    items+=("{\"id\":\"$(jesc "$id")\",\"state\":\"$state\",\"file\":\"$(jesc "$file")\",\"sha\":\"$sha\"}")
  done
  for i in "${!BIN_PORT[@]}"; do
    state=$(bin_state "${BIN_PORT[$i]}" "${BIN_SHA[$i]}")
    items+=("{\"id\":\"$(jesc "bin:${BIN_PORT[$i]}")\",\"state\":\"$state\"}")
  done
  # a phone whose CPU cannot run the ready-built engine: one sentence, and setup uses Termux's llama-server instead
  if cpu_prebuilt; then :; else
    local cpu_rc=$?
    if [ "$cpu_rc" = 1 ]; then
      local pre=0 spec
      for spec in "${CMAKE_FLAGS[@]}"; do case $spec in prebuilt*) pre=1 ;; esac; done
      [ "$pre" = 1 ] && items+=("{\"id\":\"engine:cpu\",\"state\":\"ok\"}")
    fi
  fi
  of=$SEARCH_CARDS; cards=0; state=missing
  local progress="" vec="" f n
  for f in "$M"/cards-*.vec.progress.json; do [ -f "$f" ] && progress=$f; done
  if [ -n "$progress" ]; then
    c=$(sed -n 's/.*"completed" *: *\([0-9][0-9]*\).*/\1/p' "$progress" | head -n 1)
    t=$(sed -n 's/.*"total" *: *\([0-9][0-9]*\).*/\1/p' "$progress" | head -n 1)
    cards=${c:-0}
    [ -n "${t:-}" ] && [ "$of" = 0 ] && of=$t
    if [ "$of" != 0 ] && [ "$cards" = "$of" ]; then state=ok; else state=partial; fi
  else
    for f in "$M"/cards-*.vec; do [ -f "$f" ] && vec=$f; done
    if [ -n "$vec" ]; then
      n=$(head -n 1 "$vec" | sed -n 's/.*"n" *: *\([0-9][0-9]*\).*/\1/p' | head -n 1)
      cards=${n:-0}
      [ "$of" = 0 ] && of=$cards
      if [ "$of" != 0 ] && [ "$cards" = "$of" ]; then state=ok; else state=partial; fi
    fi
  fi
  items+=("{\"id\":\"search:index\",\"state\":\"$state\",\"cards\":$cards,\"of\":$of}")
  if [ -n "$SEARCH_PORT" ] && curl -fsS -m 3 "http://127.0.0.1:${SEARCH_PORT}/health" >/dev/null 2>&1; then state=ok; else state=down; fi
  items+=("{\"id\":\"search:up\",\"state\":\"$state\"}")
  # what the packages still to install would download, measured by apt itself (null when apt cannot say)
  local miss=() dl=0 uris
  for name in "${PKG_ORDER[@]}"; do case "$(pkg_ver "$name" || true)" in "") miss+=("$name");; esac; done
  if [ ${#miss[@]} -gt 0 ]; then
    dl=null
    if command -v apt-get >/dev/null 2>&1 && uris=$(apt-get install --print-uris -qq "${miss[@]}" 2>/dev/null) && [ -n "$uris" ]; then
      dl=$(printf '%s\n' "$uris" | awk '{ s += $3 } END { printf "%d", s }')
    fi
  fi
  # the daily learning merge (library/learn-merge), installed with the engine scripts; it needs python3
  if [ -f "$M/engine/learn-merge/script/merge.py" ] && command -v python3 >/dev/null 2>&1; then state=ok; else state=missing; fi
  items+=("{\"id\":\"engine:learn-merge\",\"state\":\"$state\"}")
  if [ -n "$SEAL_WANT" ]; then
    b=$(seal_broken | head -n 1); state=ok; [ -z "$b" ] || state=bad
    items+=("{\"id\":\"seal:files\",\"state\":\"$state\",\"file\":\"$(jesc "$b")\"}")
  fi
  # each port's own model: the file its preset names (the owner's choice) must be on the phone; a port with no MODEL is skipped
  local pf pm pp
  for pf in "$M"/ports/*/preset.env; do
    [ -f "$pf" ] || continue
    pm=$(sed -n "s/^MODEL='\([^']*\)'.*/\1/p" "$pf" | head -n 1); [ -n "$pm" ] || continue
    pp=$(basename "$(dirname "$pf")")
    # the model Core named when it made the port, never downloaded: an offer, nothing that is missing
    if [ -s "$pm" ]; then state=ok; elif [ "$pm" = "$(sed -n "s/^MODEL='\([^']*\)'.*/\1/p" "$(dirname "$pf")/preset.shipped" 2>/dev/null | head -n 1)" ]; then state=optional; else state=missing; fi
    items+=("{\"id\":\"portmodel:$(jesc "$pp")\",\"state\":\"$state\",\"file\":\"$(jesc "$pm")\"}")
  done
  local old_json="[" first=1 o list
  list=$(
    if [ -d "$HOME/.termux/boot" ]; then
      for f in "$HOME/.termux/boot"/*; do [ -e "$f" ] && printf '%s\n' "$f"; done
    fi
    if [ -d "$M" ]; then
      for p in "${RETIRED[@]}"; do
        [ -n "$p" ] || continue
        find "$M" "$HOME/.termux" -name "*${p}*" 2>/dev/null || true
      done
    fi
  )
  if [ -n "$list" ]; then
    while IFS= read -r o; do
      [ -n "$o" ] || continue
      [ $first = 1 ] || old_json="$old_json,"
      first=0
      b=$(bytes_of "$o" || true)
      [ -n "$b" ] || b=0
      old_json="$old_json{\"path\":\"$(jesc "$o")\",\"what\":\"left by an older Meridian\",\"bytes\":$b}"
    done < <(printf '%s\n' "$list" | sed '/^$/d' | sort -u)
  fi
  old_json="$old_json]"
  # the Coder's own tools (reverse engineering, other languages): optional, never part of "ready"; the Coder asks before
  # installing them, and Core's Setup screen offers them in one tap. jadx is not a Termux package: the Coder fetches it.
  local tools=() tn tv
  for tn in binutils radare2 openjdk-21 clang make kotlin rust golang lua54 ruby perl php ffmpeg; do
    tv=$(pkg_ver "$tn" || true)
    if [ -n "$tv" ]; then state=ok; else state=absent; fi
    tools+=("{\"id\":\"tool:$tn\",\"state\":\"$state\",\"have\":\"$(jesc "$tv")\"}")
  done
  if [ -x "$HOME/.meridian/tools/jadx/bin/jadx" ]; then state=ok; else state=absent; fi
  tools+=("{\"id\":\"tool:jadx\",\"state\":\"$state\"}")
  local joined tjoined
  local IFS=,
  joined="${items[*]}"; tjoined="${tools[*]}"
  printf '{"schema":1,"bundle":%s,"items":[%s],"old":%s,"download":%s,"tools":[%s]}\n' "$bundle" "$joined" "$old_json" "$dl" "$tjoined"
}

# --sealed SHA: only the seal is looked at (Core's care does so by itself). SEALED, or one CHANGED line a file
if [ "${1:-}" = "--sealed" ]; then
  SEAL_WANT=${2:-}
  p=$(readlink "$M/setup.lock" 2>/dev/null); [ -z "$p" ] || ! kill -0 "$p" 2>/dev/null || { echo "SEALED"; exit 0; }   # Setup is at work: it seals at its end
  OFF=$(seal_broken); [ -n "$OFF" ] || { echo "SEALED"; exit 0; }
  printf '%s\n' "$OFF" | sed 's/^/CHANGED /'
  exit 0
fi

if [ "${1:-}" = "--check" ]; then
  if [ -n "${2:-}" ]; then
    [ -r "$2" ] || { echo "Core's list of parts could not be read"; exit 1; }   # without it every model and server would be missing from the answer
    load_want "$2"
  fi
  inventory_line
  exit 0
fi

# Source builds use one reviewed upstream commit. A shallow fetch keeps the phone's download bounded and reproducible.
ensure_llama_source() {
  local src="$M/src/llama.cpp" have=""
  [ -n "$SOURCE_REPO" ] && [ -n "$SOURCE_REF" ] || { echo "FAILED source recipe has no pinned repository and commit"; return 1; }
  case "$SOURCE_REPO" in https://github.com/*) ;; *) echo "FAILED source repository is not an allowed HTTPS GitHub URL"; return 1 ;; esac
  case "$SOURCE_REF" in *[!0-9a-f]*|'') echo "FAILED source ref must be a full lowercase commit SHA"; return 1 ;; esac
  [ "${#SOURCE_REF}" -eq 40 ] || { echo "FAILED source ref must be a full lowercase commit SHA"; return 1; }
  command -v git >/dev/null 2>&1 || { echo "FAILED git is required for a source build"; return 1; }
  if [ -d "$src/.git" ]; then
    local origin
    origin=$(git -C "$src" remote get-url origin 2>/dev/null || true)
    [ "$origin" = "$SOURCE_REPO" ] || { echo "FAILED $src belongs to another repository; it was left untouched"; return 1; }
    have=$(git -C "$src" rev-parse HEAD 2>/dev/null || true)
    if [ "$have" = "$SOURCE_REF" ]; then return 0; fi
  else
    [ ! -e "$src" ] || { echo "FAILED $src exists but is not a Git checkout; it was left untouched"; return 1; }
    mkdir -p "$M/src"
    git init "$src" >/dev/null 2>&1 || { echo "FAILED could not initialize llama.cpp source folder"; return 1; }
    git -C "$src" remote add origin "$SOURCE_REPO" || { echo "FAILED could not set llama.cpp source"; return 1; }
  fi
  git -C "$src" fetch --depth 1 origin "$SOURCE_REF" || { echo "FAILED could not fetch pinned llama.cpp source"; return 1; }
  git -C "$src" checkout --detach FETCH_HEAD || { echo "FAILED could not check out pinned llama.cpp source"; return 1; }
  have=$(git -C "$src" rev-parse HEAD 2>/dev/null || true)
  [ "$have" = "$SOURCE_REF" ] || { echo "FAILED llama.cpp source revision did not match the pin ($have)"; return 1; }
  echo "OK llama.cpp source $have"
}

# one model server from its recipe (the want file's cmake line). Skipped when bin_state says it is already this recipe.
build_one() {
  local port=$1 sha=$2 spec=$3 mode flags portdir stage destdir dest got state builddir libdir f base libs backup_bin backup_lib
  mode=${spec%% *}
  flags=${spec#"$mode"}; flags=${flags# }
  state=$(bin_state "$port" "$sha")
  # its own files are not as Setup left them: it is installed again, from the package on the phone when that is still the right one
  [ "$state" != ok ] || ! printf '%s\n' "${SEAL_OFF:-}" | grep -qE "^(seal|ports/$port/)" || state=old
  [ "$state" = ok ] && return 0
  portdir="$M/ports/$port"; stage="$portdir/.stage"; destdir="$stage/bin"; dest="$destdir/llama-server"
  [ "$mode" = litert ] && dest="$destdir/litert-server"
  libdir="$stage/lib"; builddir="$M/build/$port"
  mkdir -p "$M/built" "$portdir"
  rm -rf "$stage"; mkdir -p "$destdir" "$libdir"
  if [ -n "${MERIDIAN_BUILD:-}" ]; then
    MERIDIAN_BUILD_OUT="$stage" "$MERIDIAN_BUILD" "$port" "$sha" $spec || { rm -rf "$stage"; return 1; }
  elif [ "$mode" = package ]; then
    # A package recipe means use the Termux package as the source, but install a private copy for this port.
    # CMake flags are not meaningful for package mode; the recipe is simply `package`.
    command -v llama-server >/dev/null 2>&1 || { echo "FAILED llama-server package is missing"; rm -rf "$stage"; return 1; }
    cp "$(command -v llama-server)" "$dest" || { rm -rf "$stage"; return 1; }
  elif [ "$mode" = litert ]; then
    # LiteRT-LM's runtime, the version the recipe pins: the Android arm64 wheel (bionic, as Termux), installed under a
    # neutral tag because pip in Termux reports linux_aarch64. It needs only Python's standard library and Android's libraries.
    local ver=${flags%% *} wh="$stage/wheels" w
    case "$ver" in [0-9]*.[0-9]*.[0-9]*) ;; *) echo "FAILED litert recipe without a version"; rm -rf "$stage"; return 1;; esac
    command -v python3 >/dev/null 2>&1 || { echo "FAILED python3 is required for LiteRT-LM"; rm -rf "$stage"; return 1; }
    mkdir -p "$wh" "$libdir/python"
    python3 -m pip download -q --no-deps --only-binary=:all: --platform android_24_arm64_v8a -d "$wh" "litert-lm-api==$ver" || { echo "FAILED LiteRT-LM $ver did not download"; rm -rf "$stage"; return 1; }
    w=$(ls "$wh"/litert_lm_api-"$ver"-*.whl 2>/dev/null | head -n 1); [ -z "$w" ] || case "$ver $(sha256sum "$w" | cut -c1-64)" in
      # the published checksum of each version a recipe has pinned: a program from outside runs here only when it is the one we looked at
      '0.20.1 32aea3a8712bd9a8a00895d27f7ffd5c6a0689d5a4e55bb97badc71f0a001357') ;;
      *) echo "FAILED LiteRT-LM $ver is not the file Meridian knows, so it was not installed"; rm -rf "$stage"; return 1;;
    esac
    [ -n "$w" ] || { echo "FAILED no LiteRT-LM $ver wheel for Android arm64"; rm -rf "$stage"; return 1; }
    mv "$w" "$wh/litert_lm_api-$ver-py3-none-any.whl" || { rm -rf "$stage"; return 1; }
    python3 -m pip install -q --no-deps --no-compile --target "$libdir/python" "$wh/litert_lm_api-$ver-py3-none-any.whl" || { echo "FAILED LiteRT-LM $ver did not install"; rm -rf "$stage"; return 1; }
    rm -rf "$wh"
    [ -f "$libdir/python/litert_lm/liblitert-lm.so" ] || { echo "FAILED LiteRT-LM's library is not in the wheel"; rm -rf "$stage"; return 1; }
    cat > "$dest" <<'LAUNCH'
#!/data/data/com.termux/files/usr/bin/sh
# This port's LiteRT-LM server: its own runtime (../lib/python) and Meridian's server (engine/start-port/script/litert-server.py).
D=$(cd "$(dirname "$0")/.." && pwd)
E="${MERIDIAN_ENGINE:-$HOME/.meridian/engine}"
PYTHONPATH="$D/lib/python${PYTHONPATH:+:$PYTHONPATH}" exec python3 "$E/start-port/script/litert-server.py" "$@"
LAUNCH
  elif [ "$mode" = prebuilt ]; then
    # flags: <kind> <url> <sha256> <bytes>. kind is the recipe's word (gpu or cpu); the package is the sha256.
    local kind="" url="" pkgsha="" bytes="" cache file got sz record
    set -- $flags
    kind=${1:-}; url=${2:-}; pkgsha=${3:-}; bytes=${4:-}
    case "$url" in *://*) ;; *) url=$kind; pkgsha=$2; bytes=$3; kind="" ;; esac
    if [ -z "$url" ] || [ -z "$pkgsha" ] || [ "$pkgsha" = "-" ] || [ -z "${bytes:-}" ] || [ "$bytes" = 0 ]; then
      if command -v llama-server >/dev/null 2>&1; then
        echo "NOTE The ready-built engine is not published yet, so setup used Termux's llama-server instead."
        cp "$(command -v llama-server)" "$dest" || { rm -rf "$stage"; return 1; }
        mode=package
      else
        echo "FAILED The ready-built engine is not published yet."; rm -rf "$stage"; return 1
      fi
    fi
    if [ "$mode" = prebuilt ]; then
      cpu_prebuilt
      local cpu_rc=$?
      if [ "$cpu_rc" = 1 ]; then
        echo "NOTE This phone's CPU cannot run the ready-built engine, so setup used Termux's llama-server instead."
        command -v llama-server >/dev/null 2>&1 || { echo "FAILED llama-server package is missing"; rm -rf "$stage"; return 1; }
        cp "$(command -v llama-server)" "$dest" || { rm -rf "$stage"; return 1; }
        mode=package
      fi
    fi
    if [ "$mode" = prebuilt ]; then
      cache="$M/cache/engine"; file="$cache/$pkgsha.tar.gz"; mkdir -p "$cache"
      if [ -f "$file" ]; then
        got=$(sha256sum "$file" | cut -c1-64); sz=$(wc -c < "$file" | tr -d ' ')
        if [ "$got" != "$pkgsha" ] || [ "$sz" != "$bytes" ]; then rm -f "$file"; fi
      fi
      # the same package may lie in the phone's Download folder already (the owner fetched it, or it came with an update)
      [ -f "$file" ] || for have in "$HOME"/storage/shared/Download/meridian-engine-*.tar.gz; do
        [ -f "$have" ] && [ "$(wc -c < "$have" | tr -d ' ')" = "$bytes" ] && [ "$(sha256sum "$have" | cut -c1-64)" = "$pkgsha" ] && cp "$have" "$file.part" && mv "$file.part" "$file" && break
      done
      if [ ! -f "$file" ] && [ "${MERIDIAN_METERED:-}" = 1 ]; then
        echo "FAILED The ready-built engine waits for Wi-Fi or Download now."; rm -rf "$stage"; return 1
      fi
      if [ ! -f "$file" ]; then
        curl -fsSL --retry 3 -C - -o "$file.part" "$url" || { rm -f "$file.part"; echo "FAILED The ready-built engine did not download."; rm -rf "$stage"; return 1; }
        # checked before it gets its name: no half or foreign file ever stands where the package belongs
        [ "$(sha256sum "$file.part" | cut -c1-64)" = "$pkgsha" ] || { rm -f "$file.part"; echo "FAILED The ready-built engine did not match its checksum, so it was not installed."; rm -rf "$stage"; return 1; }
        mv "$file.part" "$file" || { rm -rf "$stage"; return 1; }
      fi
      got=$(sha256sum "$file" | cut -c1-64); sz=$(wc -c < "$file" | tr -d ' ')
      if [ "$got" != "$pkgsha" ] || [ "$sz" != "$bytes" ]; then
        rm -f "$file"
        echo "FAILED The ready-built engine did not match its checksum, so it was not installed."
        rm -rf "$stage"; return 1
      fi
      tar -xzf "$file" -C "$stage" || { echo "FAILED The ready-built engine did not unpack."; rm -rf "$stage"; return 1; }
      [ -f "$stage/bin/llama-server" ] || { echo "FAILED The ready-built engine has no llama-server."; rm -rf "$stage"; return 1; }
    fi
  elif [ "$mode" = source ]; then
    ensure_llama_source || { rm -rf "$stage"; return 1; }
    command -v cmake >/dev/null 2>&1 || { echo "FAILED cmake is required for a source build"; rm -rf "$stage"; return 1; }
    command -v ninja >/dev/null 2>&1 || { echo "FAILED ninja is required for a source build"; rm -rf "$stage"; return 1; }
    command -v glslc >/dev/null 2>&1 && GLSLC="-DVulkan_GLSLC_EXECUTABLE=$PREFIX/bin/glslc" || GLSLC=""
    # Reconfigure from a clean per-port build directory: stale objects from another backend must never leak in.
    rm -rf "$builddir"; mkdir -p "$builddir"
    cmake -S "$M/src/llama.cpp" -B "$builddir" -G Ninja -DCMAKE_BUILD_TYPE=Release \
      -DBUILD_SHARED_LIBS=ON -DLLAMA_BUILD_SERVER=ON -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF \
      $GLSLC $flags || { rm -rf "$stage"; return 1; }
    cmake --build "$builddir" --target llama-server --parallel "${MERIDIAN_BUILD_JOBS:-2}" || { rm -rf "$stage"; return 1; }
    if [ -f "$builddir/bin/llama-server" ]; then cp "$builddir/bin/llama-server" "$dest"
    elif [ -f "$builddir/llama-server" ]; then cp "$builddir/llama-server" "$dest"
    else rm -rf "$stage"; return 1; fi
    # Keep the runtime libraries built for this exact port beside its executable. Never borrow another port's .so files.
    while IFS= read -r -d '' f; do
      base=${f##*/}
      if [ -f "$libdir/$base" ] && ! cmp -s "$f" "$libdir/$base"; then
        echo "FAILED conflicting runtime library $base in port $port build"; rm -rf "$stage"; return 1
      fi
      [ -f "$libdir/$base" ] || cp -L "$f" "$libdir/$base" || { rm -rf "$stage"; return 1; }
    done < <(find "$builddir" -type f -name '*.so*' -print0)
  else
    rm -rf "$stage"; return 1
  fi
  [ -f "$dest" ] || { rm -rf "$stage"; return 1; }
  chmod +x "$dest" || { rm -rf "$stage"; return 1; }
  got=$(sha256sum "$dest" | cut -c1-64)
  libs=none
  if [ "$mode" = source ] || [ "$mode" = prebuilt ]; then libs=$(runtime_lib_sha "$libdir"); fi
  printf '%s %s %s\n' "$sha" "$got" "$libs" > "$M/built/$port.new" || { rm -rf "$stage"; return 1; }
  # Replace the executable and its private libraries together, preserving the previous working build on failure.
  backup_bin="$portdir/.bin.previous"; backup_lib="$portdir/.lib.previous"
  rm -rf "$backup_bin" "$backup_lib"
  [ ! -d "$portdir/bin" ] || mv "$portdir/bin" "$backup_bin" || { rm -rf "$stage"; return 1; }
  [ ! -d "$portdir/lib" ] || mv "$portdir/lib" "$backup_lib" || { [ ! -d "$backup_bin" ] || mv "$backup_bin" "$portdir/bin"; rm -rf "$stage"; return 1; }
  if ! mv "$stage/bin" "$portdir/bin" || ! mv "$stage/lib" "$portdir/lib"; then
    rm -rf "$portdir/bin" "$portdir/lib"
    [ ! -d "$backup_bin" ] || mv "$backup_bin" "$portdir/bin"
    [ ! -d "$backup_lib" ] || mv "$backup_lib" "$portdir/lib"
    rm -rf "$stage" "$M/built/$port.new"; return 1
  fi
  rm -rf "$backup_bin" "$backup_lib" "$stage"
  mv "$M/built/$port.new" "$M/built/$port" || return 1
  echo "OK build"
}

build_bins() {
  local i bad=""
  [ "${#CMAKE_PORT[@]}" -eq 0 ] && return 0
  for i in "${!CMAKE_PORT[@]}"; do
    # one server that did not come stops neither the others nor the rest of the setup; it is named here and asked again next time
    build_one "${CMAKE_PORT[$i]}" "${CMAKE_SHA[$i]}" "${CMAKE_FLAGS[$i]}" 2>&1 | sed -u 's/^FAILED /NOTE /'
    [ "${PIPESTATUS[0]}" = 0 ] || bad="$bad ${CMAKE_PORT[$i]}"
  done
  [ -z "$bad" ] || { echo "NOTE these model servers did not build:$bad. The others are ready; Run setup tries again."; [ "${1:-}" != strict ] || { echo "FAILED a model server did not build:$bad"; return 1; }; }
}

# installed.json's bins: the recipe checksum and the binary's checksum, from $M/built/<port>
merge_built() {
  mkdir -p "$M"
  python3 - "$M/installed.json" "$M/built" <<'PY'
import json, os, sys, time
dest, built = sys.argv[1], sys.argv[2]
try:
    o = json.load(open(dest))
    if not isinstance(o, dict):
        o = {}
except Exception:
    o = {}
bins = o.get("bins")
if not isinstance(bins, dict):
    bins = {}
if os.path.isdir(built):
    for name in sorted(os.listdir(built)):
        p = os.path.join(built, name)
        if not os.path.isfile(p):
            continue
        parts = open(p).read().split()
        if len(parts) >= 2:
            entry = {"recipe": parts[0], "file": parts[1]}
            if len(parts) >= 3 and parts[2] != "none":
                entry["libs"] = parts[2]
            bins[name] = entry
if bins:
    o["bins"] = bins
if "models" not in o:
    o["models"] = []
if "at" not in o:
    o["at"] = int(time.time())
with open(dest + ".new", "w") as f: json.dump(o, f, separators=(",", ":"))
os.replace(dest + ".new", dest)
PY
}

# The engine scripts and the shipped presets, from Core's bundle, on every run. The scripts are always replaced.
# A preset is written only when the phone has none, so an edited one stays. A LiteRT-LM preset also gets an empty
# dispatch folder (the vendor's libraries, not shipped) and a cache folder.
install_ports() {
  [ -f "$BUNDLE" ] || { echo "FAILED Core's bundle is missing"; return 1; }
  local tmp src rel port b
  tmp=$(mktemp -d) || return 1
  tar -xzf "$BUNDLE" -C "$tmp" engine ports || { rm -rf "$tmp"; echo "FAILED Core's bundle did not unpack"; return 1; }
  [ -d "$tmp/engine" ] || { rm -rf "$tmp"; echo "FAILED the engine scripts are not in Core's bundle"; return 1; }
  mkdir -p "$M/engine"
  find "$tmp/engine" -type f > "$tmp/files"
  while IFS= read -r src; do
    [ -n "$src" ] || continue
    rel=${src#"$tmp/engine/"}
    mkdir -p "$M/engine/$(dirname "$rel")" || { rm -rf "$tmp"; return 1; }
    # beside it and then in its place in one step: whoever runs the old one meanwhile reads it to its end, nobody ever sees half a script
    cp -f "$src" "$M/engine/$rel.new" || { rm -rf "$tmp"; return 1; }
    case "$rel" in *.sh|*.py) chmod 755 "$M/engine/$rel.new" || { rm -rf "$tmp"; return 1; } ;; esac
    mv -f "$M/engine/$rel.new" "$M/engine/$rel" || { rm -rf "$tmp"; return 1; }
  done < "$tmp/files"
  for rel in \
    start-port/script/start.sh \
    start-port/script/litert-server.py \
    start-port/script/fetch-model.sh \
    stop-port/script/stop.sh \
    port-health/script/health.sh \
    fit/script/decide.sh \
    port-preset/script/check.sh \
    port-preset/script/set.sh \
    port-preset/script/change.sh \
    port-preset/script/cores.sh \
    port-preset/script/compare.sh \
    model-catalog/script/models.sh
  do
    [ -f "$M/engine/$rel" ] || { rm -rf "$tmp"; echo "FAILED the engine scripts are not in Core's bundle"; return 1; }
  done
  if [ -d "$tmp/ports" ]; then
    find "$tmp/ports" -mindepth 2 -maxdepth 2 -name preset.env > "$tmp/presets"
    while IFS= read -r src; do
      [ -n "$src" ] || continue
      port=$(basename "$(dirname "$src")")
      case "$port" in *[!0-9]*|"") continue ;; esac
      mkdir -p "$M/ports/$port" || { rm -rf "$tmp"; return 1; }
      b=$(sed -n "s/^BUILD='\([^']*\)'.*/\1/p" "$src" | head -n 1)
      if [ "$b" = litert ]; then mkdir -p "$M/ports/$port/dispatch" "$M/ports/$port/cache"; fi
      if [ ! -f "$M/ports/$port/preset.env" ]; then cp "$src" "$M/ports/$port/preset.env" || { rm -rf "$tmp"; return 1; }; fi
      # the shipped preset, kept beside the phone's own: Core › Models › "Back to the shipped preset" (port-preset/script/change.sh)
      cp -f "$src" "$M/ports/$port/preset.shipped" || { rm -rf "$tmp"; return 1; }
    done < "$tmp/presets"
  fi
  rm -rf "$tmp"
  echo "OK engine"
}

if [ "${1:-}" = "--build" ]; then
  [ -n "${2:-}" ] && load_want "$2"
  take_lock || exit 1
  build_bins strict || { merge_built; seal_write; exit 1; }
  merge_built || exit 1
  seal_write
  exit 0
fi

if [ "${1:-}" = "--place" ]; then
  BUNDLE=${2:?bundle}
  take_lock || exit 1
  install_ports || exit 1
  seal_write
  echo "PLACED"
  exit 0
fi

BUNDLE=${1:?bundle}; MANIFEST=${2:?manifest}; BIG=${3:-}
if [ -n "${MERIDIAN_WANT:-}" ]; then load_want "$MERIDIAN_WANT"; fi
take_lock || exit 1
mkdir -p "$M/logs" "$MODELS"
SEAL_OFF=$(seal_broken); [ -z "$SEAL_OFF" ] || echo "NOTE changed by something other than Setup, put back now: $(printf '%s' "$SEAL_OFF" | tr '\n' ' ' | cut -c1-300)"
N=6; [ "$BIG" = big ] && N=7
step() { echo "STEP $1/$N $2"; }
fail() { echo "FAILED $*"; exit 1; }
need() { command -v "$1" >/dev/null 2>&1; }
packages_ok() {
  local p c
  for p in "${PKG_ORDER[@]}" termux-api; do dpkg -s "$p" >/dev/null 2>&1 || return 1; done
  for c in llama-server python3 node npm curl git unzip rsync openssl; do need "$c" || return 1; done
}
tools_ok() {
  local ver have
  [ -x "$M/bin/meridian-embedding" ] || return 1
  [ -f "$M/installed.json" ] || return 1
  printf '%s\n' "$SEAL_OFF" | grep -qE '^(seal|bin/|repo/)' && return 1   # one of them was changed: all come from Core's bundle again
  ver=$(sed -n 's/.*"bundle" *: *"\([^"]*\)".*/\1/p' "$MANIFEST" | head -n 1)
  have=$(sed -n 's/.*"bundle" *: *"\([^"]*\)".*/\1/p' "$M/installed.json" | head -n 1)
  [ -n "$ver" ] && [ "$ver" = "$have" ]
}
embedding_ok() {
  own_embedding && return 0
  python3 - "$MANIFEST" "$MODELS" <<'PY'
import json, sys, os, hashlib
man, models = sys.argv[1], sys.argv[2]
rows = json.load(open(man)).get("embedding") or []
if not rows: sys.exit(1)
for f in rows:
    p = os.path.join(models, f["name"])
    if not os.path.isfile(p) or os.path.getsize(p) != f["size"]: sys.exit(1)
    if hashlib.sha256(open(p, "rb").read()).hexdigest() != f["sha"]: sys.exit(1)
PY
}
index_done() {
  local f b="$M/repo/knowledge/pack/build_vectors.py"
  # asked of the builder itself: an index of older cards is not this one
  if [ -f "$b" ]; then MERIDIAN_REPO="$M/repo" python3 "$b" --ready >/dev/null 2>&1; return $?; fi
  for f in "$M"/cards-*.vec.progress.json; do [ -f "$f" ] && return 1; done
  for f in "$M"/cards-*.vec; do [ -f "$f" ] && return 0; done
  return 1
}
write_installed() {
  python3 - "$M/installed.json" "$MANIFEST" <<'PY'
import json, os, sys, time
dest, manifest = sys.argv[1], sys.argv[2]
man = json.load(open(manifest))
models = [{"file": f["name"], "sha": f["sha"]} for f in (man.get("embedding") or [])]
w = man.get("whole")
if isinstance(w, dict) and w.get("name"): models.append({"file": w["name"], "sha": w.get("sha", "")})
try:
    old = json.load(open(dest))
except Exception:
    old = {}
bins = old.get("bins") if isinstance(old, dict) else None
out = {"bundle": str(man.get("bundle") or ""), "models": models, "at": int(time.time())}
if isinstance(bins, dict) and bins:
    out["bins"] = bins
with open(dest + ".new", "w") as f: json.dump(out, f, separators=(",", ":"))
os.replace(dest + ".new", dest)
PY
  [ $? -eq 0 ] || return 1
  merge_built
}

# With no mirror chosen, pkg takes one of all by chance each time, and one that is half copied installs nothing (seen on a
# Galaxy S26). Termux's own default is chosen then, as termux-change-repo would; a choice the owner made stays.
one_mirror() {
  local t="$PREFIX/etc/termux"
  if [ ! -e "$t/chosen_mirrors" ] && [ -f "$t/mirrors/default" ]; then ln -sfn "$t/mirrors/default" "$t/chosen_mirrors"; fi
}

step 1 "Termux packages: model runtime, Python, Node.js and Termux:API"
# llama-cpp stays installed: a phone that cannot run the ready-built engine uses that package.
# Compiling (clang, cmake, ninja, the Vulkan and OpenCL headers) is not installed here.
if packages_ok; then echo "OK packages"
else
  PKGS="${PKG_ORDER[*]} termux-api"
  MISSING=""; for p in $PKGS; do dpkg -s "$p" >/dev/null 2>&1 || MISSING="$MISSING $p"; done
  if [ -n "$MISSING" ]; then
    one_mirror
    # --check-mirror: for six hours pkg otherwise keeps the server it had, also a broken one and after another was chosen
    pkg --check-mirror update -y >/dev/null 2>&1 || true
    pkg install -y -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold $MISSING 2>&1 | tail -n 3
    # asked of dpkg itself: the pipe's end is tail's, which is always well
    LEFT=""; for p in $MISSING; do dpkg -s "$p" >/dev/null 2>&1 || LEFT="$LEFT $p"; done
    [ -z "$LEFT" ] || fail "packages did not install:$LEFT (check Termux's internet, then Continue)"
  fi
  for c in llama-server python3 node npm curl git unzip rsync openssl; do need "$c" || fail "$c is still missing after installing"; done
  echo "OK packages"
fi
build_bins || exit 1
merge_built || true   # known from now on, also when a later step stops

step 2 "Meridian's search tools and knowledge cards, from Core"
# before tools_ok deletes the bundle: the engine and the presets have to land even when search is already installed
install_ports || exit 1
if tools_ok; then echo "OK tools"; rm -f "$BUNDLE"
else
  R="$M/repo"; rm -rf "$R.new"; mkdir -p "$R.new"
  tar -xzf "$BUNDLE" -C "$R.new" || fail "Core's bundle did not unpack"
  rm -rf "$R"; mv "$R.new" "$R"; rm -f "$BUNDLE"
  bash "$R/knowledge/pack/scripts/install-embedding-search.sh" >/dev/null || fail "search tools did not install"
  # a search server that still runs is the old one: step 4 starts the new
  "$M/bin/stop-vector-search-server.sh" >/dev/null 2>&1 || true
  echo "OK tools"
fi
seal_write   # already here, so that a step that stops later leaves no file without its seal

# fetch NAME URL SHA SIZE DEST: a pinned file, resumed if cut off, checked before it is used.
# The one implementation is the engine script installed above (engine/start-port/script/fetch-model.sh).
fetch() {
  sh "$M/engine/start-port/script/fetch-model.sh" "$@"
}
# the manifest: one line per file, "name url sha size", in sections; Core writes it (python reads the JSON)
files() { python3 -c 'import json,sys; [print(f["name"],f["url"],f["sha"],f["size"]) for f in json.load(open(sys.argv[1]))[sys.argv[2]]]' "$MANIFEST" "$1"; }

step 3 "The embedding model (Qwen3-Embedding 0.6B): Meridian's search by meaning"
if embedding_ok; then files embedding | while read -r n u s z; do echo "OK $n (already here)"; done
else files embedding | while read -r n u s z; do fetch "$n" "$u" "$s" "$z" "$MODELS/$n" || exit 1; done || fail "the embedding model did not come down (it continues next time)"
fi

step 4 "Search by meaning: starting it"
# the one starter (search-up.sh): detached servers, ready only when an embedding really comes back, a reason when not
if [ -n "${SP:-}" ] && curl -fsS -m 3 "http://127.0.0.1:${SP}/health" >/dev/null 2>&1; then echo "OK search started"
else bash "$M/bin/search-up.sh" >"$M/logs/setup-search-start.log" 2>&1 || fail "search did not start: $(grep -aE '^(FAILED|KILLED|UNRESOLVED|LOW_RAM)' "$M/logs/setup-search-start.log" | tail -n 1) (see ~/.meridian/ports/${EP:-PORT}/server.log)"
  echo "OK search started"
fi

step 5 "Search by meaning: reading every card once (it continues where it stopped)"
if index_done; then echo "OK index"
else
  # one line at a time: a pipe through grep holds the count until the build ends, so Core never saw it move
  rm -f "$M/logs/index-why"
  "$M/bin/meridian-embedding" build 2>&1 | while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in
      INDEXED\ *)
        rest=${line#INDEXED }
        echo "PROGRESS ${rest%% /*} ${rest##*/ }"
        ;;
      ERROR*) echo "$line"; printf "%s" "${line#ERROR }" | cut -c1-160 > "$M/logs/index-why" ;;
      Incomplete*|DONE*) echo "$line" ;;
    esac
  done
  code=${PIPESTATUS[0]}; WHY=$(cat "$M/logs/index-why" 2>/dev/null) || WHY=""
  [ "$code" = 0 ] && index_done || fail "the search index did not finish${WHY:+: $WHY}"
  echo "OK index"
fi

if [ "$BIG" = big ]; then
  step 6 "Qwen3.5-4B and Meridian's 14 adapters (Chat's own model, trained for Meridian's jobs)"
  # the model comes whole (Hugging Face's original) or in parts (GitHub's 2 GB limit, joined, then checked as a whole).
  # Already here and right: neither is fetched again.
  W=$(python3 -c 'import json,sys; w=json.load(open(sys.argv[1])).get("whole"); print(w["name"],w["sha"],w["size"]) if w else None' "$MANIFEST")
  HAVE=""; if [ -n "$W" ]; then set -- $W; [ -f "$MODELS/$1" ] && [ "$(wc -c < "$MODELS/$1" | tr -d ' ')" = "$3" ] && [ "$(sha256sum "$MODELS/$1" | cut -c1-64)" = "$2" ] && HAVE="$1"; fi
  files big | while read -r n u s z; do case "$n" in "$HAVE"|"$HAVE".part*) [ -n "$HAVE" ] && continue ;; esac; fetch "$n" "$u" "$s" "$z" "$MODELS/$n" || exit 1; done || fail "the model did not come down completely (it continues next time)"
  if [ -n "$W" ]; then set -- $W
    if [ -z "$HAVE" ] && [ -f "$MODELS/$1" ]; then :   # came whole: fetch-model.sh already checked its size and SHA-256
    elif [ -z "$HAVE" ]; then
      cat "$MODELS/$1".part[0-9][0-9] > "$MODELS/$1.joining" || fail "the model's parts did not join"
      [ "$(sha256sum "$MODELS/$1.joining" | cut -c1-64)" = "$2" ] || { rm -f "$MODELS/$1.joining"; fail "the joined model did not match its checksum"; }
      mv "$MODELS/$1.joining" "$MODELS/$1"; rm -f "$MODELS/$1".part[0-9][0-9]
    fi
    echo "OK $1"
  fi
fi

step $N "Done: Meridian is set up"
write_installed || fail "everything is installed, but Setup could not write that down (its record installed.json)"
seal_write
echo "SETUP_DONE"
