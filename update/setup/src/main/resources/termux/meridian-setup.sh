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
#   cmake PORT RECIPE MODE [FLAGS...]
#   search CARDS PORT
#   retired PORT
# Setup writes ~/.meridian/installed.json when it finishes: the bundle version, the models and their checksums,
# each built server's recipe and the binary's checksum, and the time.
set -u
M="$HOME/.meridian"; MODELS="$HOME/models"

# the packages this setup installs, in the order the inventory lists them (termux-api is its own item)
PKG_ORDER=(llama-cpp python nodejs clang make curl util-linux)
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
  [ -f "$1" ] || return 0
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
      search) SEARCH_CARDS=${1:-0}; SEARCH_PORT=${2:-} ;;
      retired) RETIRED+=("$1") ;;
    esac
  done < "$1"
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

# missing: no executable. old: the binary changed since it was recorded, or the recipe changed, or (no recipe recorded) the
# file is not the checksum the want file names. A recorded recipe is compared to the want file, never to the file's own hash.
bin_state() {
  local port=$1 sha=${2:-} path="$M/bin/$1/llama-server" got rec recipe file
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
    sys.stdout.write(e + "\t")
else:
    sys.stdout.write((e.get("recipe") or "") + "\t" + (e.get("file") or ""))
') || rec=""
  case "$rec" in
    *$'\t'*) recipe=${rec%%$'\t'*}; file=${rec#*$'\t'} ;;
    *) recipe=""; file="" ;;
  esac
  if [ -n "$file" ] && [ "$got" != "$file" ]; then printf old; return 0; fi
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
    items+=("{\"id\":\"$(jesc "$id")\",\"state\":\"$state\",\"file\":\"$(jesc "$file")\",\"sha\":\"$sha\"}")
  done
  for i in "${!BIN_PORT[@]}"; do
    state=$(bin_state "${BIN_PORT[$i]}" "${BIN_SHA[$i]}")
    items+=("{\"id\":\"$(jesc "bin:${BIN_PORT[$i]}")\",\"state\":\"$state\"}")
  done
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
  local joined
  local IFS=,
  joined="${items[*]}"
  printf '{"schema":1,"bundle":%s,"items":[%s],"old":%s}\n' "$bundle" "$joined" "$old_json"
}

if [ "${1:-}" = "--check" ]; then
  [ -n "${2:-}" ] && load_want "$2"
  inventory_line
  exit 0
fi

# one model server from its recipe (the want file's cmake line). Skipped when bin_state says it is already this recipe.
build_one() {
  local port=$1 sha=$2 spec=$3 mode flags dest got state
  mode=${spec%% *}
  flags=${spec#"$mode"}; flags=${flags# }
  state=$(bin_state "$port" "$sha")
  [ "$state" = ok ] && return 0
  dest="$M/bin/$port/llama-server"
  mkdir -p "$M/bin/$port" "$M/built"
  if [ -n "${MERIDIAN_BUILD:-}" ]; then
    "$MERIDIAN_BUILD" "$port" "$sha" $spec || return 1
  elif [ "$mode" = package ]; then
    cp "$(command -v llama-server)" "$dest" || return 1
  elif [ "$mode" = source ]; then
    mkdir -p "$M/build/$port"
    cmake -S "${LLAMA_SRC:-$M/src/llama.cpp}" -B "$M/build/$port" $flags || return 1
    cmake --build "$M/build/$port" --target llama-server || return 1
    if [ -f "$M/build/$port/bin/llama-server" ]; then cp "$M/build/$port/bin/llama-server" "$dest"
    elif [ -f "$M/build/$port/llama-server" ]; then cp "$M/build/$port/llama-server" "$dest"
    else return 1; fi
  else
    return 1
  fi
  [ -f "$dest" ] || return 1
  chmod +x "$dest" || return 1
  got=$(sha256sum "$dest" | cut -c1-64)
  printf '%s %s\n' "$sha" "$got" > "$M/built/$port"
  echo "OK build"
}

build_bins() {
  local i
  [ "${#CMAKE_PORT[@]}" -eq 0 ] && return 0
  for i in "${!CMAKE_PORT[@]}"; do
    build_one "${CMAKE_PORT[$i]}" "${CMAKE_SHA[$i]}" "${CMAKE_FLAGS[$i]}" || { echo "FAILED a model server did not build"; return 1; }
  done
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
            bins[name] = {"recipe": parts[0], "file": parts[1]}
if bins:
    o["bins"] = bins
if "models" not in o:
    o["models"] = []
if "at" not in o:
    o["at"] = int(time.time())
json.dump(o, open(dest, "w"), separators=(",", ":"))
PY
}

if [ "${1:-}" = "--build" ]; then
  [ -n "${2:-}" ] && load_want "$2"
  mkdir -p "$M"
  build_bins || exit 1
  merge_built || exit 1
  exit 0
fi

BUNDLE=${1:?bundle}; MANIFEST=${2:?manifest}; BIG=${3:-}
if [ -n "${MERIDIAN_WANT:-}" ]; then load_want "$MERIDIAN_WANT"; fi
mkdir -p "$M/logs" "$MODELS"
N=6; [ "$BIG" = big ] && N=7
step() { echo "STEP $1/$N $2"; }
fail() { echo "FAILED $*"; exit 1; }
need() { command -v "$1" >/dev/null 2>&1; }
packages_ok() {
  local p c
  for p in llama-cpp python nodejs clang make curl util-linux termux-api; do dpkg -s "$p" >/dev/null 2>&1 || return 1; done
  for c in llama-server python3 node clang curl; do need "$c" || return 1; done
}
tools_ok() {
  local ver have
  [ -x "$M/bin/meridian-embedding" ] || return 1
  [ -f "$M/installed.json" ] || return 1
  ver=$(sed -n 's/.*"bundle" *: *"\([^"]*\)".*/\1/p' "$MANIFEST" | head -n 1)
  have=$(sed -n 's/.*"bundle" *: *"\([^"]*\)".*/\1/p' "$M/installed.json" | head -n 1)
  [ -n "$ver" ] && [ "$ver" = "$have" ]
}
embedding_ok() {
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
  local f
  for f in "$M"/cards-*.vec.progress.json; do [ -f "$f" ] && return 1; done
  for f in "$M"/cards-*.vec; do [ -f "$f" ] && return 0; done
  return 1
}
write_installed() {
  python3 - "$M/installed.json" "$MANIFEST" <<'PY'
import json, sys, time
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
json.dump(out, open(dest, "w"), separators=(",", ":"))
PY
  [ $? -eq 0 ] || return 1
  merge_built
}

step 1 "Termux packages: the model server (llama.cpp), Python, Node.js, the C/C++ compiler and Termux:API"
# what Meridian runs in Termux: llama-cpp (Chat's models, search), python (search server, scripts), nodejs and clang/make
# (Parallel's sandbox runs and tests code in them), curl (downloads), termux-api (phone features), util-linux (taskset:
# models on the big cores). Java, Rust and Go are added by Parallel when a program needs them.
if packages_ok; then echo "OK packages"
else
  PKGS="llama-cpp python nodejs clang make curl termux-api util-linux"
  MISSING=""; for p in $PKGS; do dpkg -s "$p" >/dev/null 2>&1 || MISSING="$MISSING $p"; done
  if [ -n "$MISSING" ]; then
    yes | pkg update -y >/dev/null 2>&1 || true
    yes | pkg install -y $MISSING 2>&1 | tail -n 3 || fail "packages did not install:$MISSING (check Termux's internet, then Continue)"
  fi
  for c in llama-server python3 node clang curl; do need "$c" || fail "$c is still missing after installing"; done
  echo "OK packages"
fi
build_bins || exit 1

step 2 "Meridian's search tools and knowledge cards, from Core"
if tools_ok; then echo "OK tools"; rm -f "$BUNDLE"
else
  R="$M/repo"; rm -rf "$R.new"; mkdir -p "$R.new"
  tar -xzf "$BUNDLE" -C "$R.new" || fail "Core's bundle did not unpack"
  rm -rf "$R"; mv "$R.new" "$R"; rm -f "$BUNDLE"
  bash "$R/knowledge/pack/scripts/install-embedding-search.sh" >/dev/null || fail "search tools did not install"
  echo "OK tools"
fi

# fetch NAME URL SHA SIZE DEST: a pinned file, resumed if cut off, checked before it is used
fetch() {
  local name=$1 url=$2 sha=$3 size=$4 dest=$5 part="$5.part"
  if [ -f "$dest" ] && [ "$(wc -c < "$dest" | tr -d ' ')" = "$size" ] && [ "$(sha256sum "$dest" | cut -c1-64)" = "$sha" ]; then echo "OK $name (already here)"; return 0; fi
  ( while [ ! -f "$part.done" ]; do sleep 2; [ -f "$part" ] && echo "PROGRESS $(wc -c < "$part" | tr -d ' ') $size"; done ) & local watch=$!
  local ok=1; for i in 1 2 3 4 5; do curl -fsSL --retry 3 -C - -o "$part" "$url" && { ok=0; break; }; sleep 5; done
  touch "$part.done"; wait $watch 2>/dev/null; rm -f "$part.done"
  [ $ok = 0 ] || { echo "WARN $name: download stopped (it continues where it stopped next time)"; return 1; }
  [ "$(wc -c < "$part" | tr -d ' ')" = "$size" ] && [ "$(sha256sum "$part" | cut -c1-64)" = "$sha" ] || { rm -f "$part"; echo "WARN $name did not match its checksum, so it was not used"; return 1; }
  mv "$part" "$dest"; echo "OK $name"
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
else bash "$M/bin/search-up.sh" >"$M/logs/setup-search-start.log" 2>&1 || fail "search did not start: $(grep -aE '^(FAILED|KILLED|UNRESOLVED|LOW_RAM)' "$M/logs/setup-search-start.log" | tail -n 1) (see ~/.meridian/logs/embedding-server.log)"
  echo "OK search started"
fi

step 5 "Search by meaning: reading every card once (it continues where it stopped)"
if index_done; then echo "OK index"
else "$M/bin/meridian-embedding" build 2>&1 | grep -E "INDEXED|ERROR|DONE" | sed 's/^INDEXED \([0-9]*\) *\/ *\([0-9]*\).*/PROGRESS \1 \2/' || true
  echo "OK index"
fi

if [ "$BIG" = big ]; then
  step 6 "Qwen3.5-4B and Meridian's 14 adapters (Chat's own model, trained for Meridian's jobs)"
  # the model comes in parts (GitHub's 2 GB limit): joined, then checked as a whole. Already here and right: parts skipped.
  W=$(python3 -c 'import json,sys; w=json.load(open(sys.argv[1])).get("whole"); print(w["name"],w["sha"],w["size"]) if w else None' "$MANIFEST")
  HAVE=""; if [ -n "$W" ]; then set -- $W; [ -f "$MODELS/$1" ] && [ "$(wc -c < "$MODELS/$1" | tr -d ' ')" = "$3" ] && [ "$(sha256sum "$MODELS/$1" | cut -c1-64)" = "$2" ] && HAVE="$1"; fi
  files big | while read -r n u s z; do case "$n" in "$HAVE".part*) [ -n "$HAVE" ] && continue ;; esac; fetch "$n" "$u" "$s" "$z" "$MODELS/$n" || exit 1; done || fail "the model did not come down completely (it continues next time)"
  if [ -n "$W" ]; then set -- $W
    if [ -z "$HAVE" ]; then
      cat "$MODELS/$1".part[0-9][0-9] > "$MODELS/$1.joining" || fail "the model's parts did not join"
      [ "$(sha256sum "$MODELS/$1.joining" | cut -c1-64)" = "$2" ] || { rm -f "$MODELS/$1.joining"; fail "the joined model did not match its checksum"; }
      mv "$MODELS/$1.joining" "$MODELS/$1"; rm -f "$MODELS/$1".part[0-9][0-9]
    fi
    echo "OK $1"
  fi
fi

step $N "Done: Meridian is set up"
write_installed || exit 1
echo "SETUP_DONE"
