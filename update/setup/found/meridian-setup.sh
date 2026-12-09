#!/data/data/com.termux/files/usr/bin/bash
# found: clean-meridian@5cc46d7 tools/termux/meridian-setup.sh, whole file (lines 1-79)
# Meridian's setup in Termux (3.0.00). Meridian Core runs this by itself (Setup, on Core's first start): nothing to type.
# Core hands it its bundle (the search scripts and the knowledge cards) and the pinned models' addresses and checksums.
# Every step prints "STEP n/N what it does" and, while downloading, "PROGRESS done total"; Core shows them. Safe to run
# again: what is already in place is kept (packages, a model that matches its checksum, the search index's progress).
#   meridian-setup.sh BUNDLE.tgz MANIFEST.json [big]     big: also Qwen3.5-4B and the 14 adapters (asked once in Core)
set -u
BUNDLE=${1:?bundle}; MANIFEST=${2:?manifest}; BIG=${3:-}
M="$HOME/.meridian"; MODELS="$HOME/models"; mkdir -p "$M/logs" "$MODELS"
N=6; [ "$BIG" = big ] && N=7
step() { echo "STEP $1/$N $2"; }
fail() { echo "FAILED $*"; exit 1; }
need() { command -v "$1" >/dev/null 2>&1; }

step 1 "Termux packages: the model server (llama.cpp), Python, Node.js, the C/C++ compiler and Termux:API"
# what Meridian runs in Termux: llama-cpp (Chat's models, search), python (search server, scripts), nodejs and clang/make
# (Parallel's sandbox runs and tests code in them), curl (downloads), termux-api (phone features), util-linux (taskset:
# models on the big cores). Java, Rust and Go are added by Parallel when a program needs them.
PKGS="llama-cpp python nodejs clang make curl termux-api util-linux"
MISSING=""; for p in $PKGS; do dpkg -s "$p" >/dev/null 2>&1 || MISSING="$MISSING $p"; done
if [ -n "$MISSING" ]; then
  yes | pkg update -y >/dev/null 2>&1 || true
  yes | pkg install -y $MISSING 2>&1 | tail -n 3 || fail "packages did not install:$MISSING (check Termux's internet, then Continue)"
fi
for c in llama-server python3 node clang curl; do need "$c" || fail "$c is still missing after installing"; done
echo "OK packages"

step 2 "Meridian's search tools and knowledge cards, from Core"
R="$M/repo"; rm -rf "$R.new"; mkdir -p "$R.new"
tar -xzf "$BUNDLE" -C "$R.new" || fail "Core's bundle did not unpack"
rm -rf "$R"; mv "$R.new" "$R"; rm -f "$BUNDLE"
bash "$R/knowledge/pack/scripts/install-embedding-search.sh" >/dev/null || fail "search tools did not install"
echo "OK tools"

# fetch NAME URL SHA SIZE DEST: a pinned file, resumed if cut off, checked before it is used
fetch() {
  local name=$1 url=$2 sha=$3 size=$4 dest=$5 part="$5.part"
  if [ -f "$dest" ] && [ "$(wc -c < "$dest")" = "$size" ] && [ "$(sha256sum "$dest" | cut -c1-64)" = "$sha" ]; then echo "OK $name (already here)"; return 0; fi
  ( while [ ! -f "$part.done" ]; do sleep 2; [ -f "$part" ] && echo "PROGRESS $(wc -c < "$part") $size"; done ) & local watch=$!
  local ok=1; for i in 1 2 3 4 5; do curl -fsSL --retry 3 -C - -o "$part" "$url" && { ok=0; break; }; sleep 5; done
  touch "$part.done"; wait $watch 2>/dev/null; rm -f "$part.done"
  [ $ok = 0 ] || { echo "WARN $name: download stopped (it continues where it stopped next time)"; return 1; }
  [ "$(wc -c < "$part")" = "$size" ] && [ "$(sha256sum "$part" | cut -c1-64)" = "$sha" ] || { rm -f "$part"; echo "WARN $name did not match its checksum, so it was not used"; return 1; }
  mv "$part" "$dest"; echo "OK $name"
}
# the manifest: one line per file, "name url sha size", in sections; Core writes it (python reads the JSON)
files() { python3 -c 'import json,sys; [print(f["name"],f["url"],f["sha"],f["size"]) for f in json.load(open(sys.argv[1]))[sys.argv[2]]]' "$MANIFEST" "$1"; }

step 3 "The embedding model (Qwen3-Embedding 0.6B): Meridian's search by meaning"
files embedding | while read -r n u s z; do fetch "$n" "$u" "$s" "$z" "$MODELS/$n" || exit 1; done || fail "the embedding model did not come down (it continues next time)"

step 4 "Search by meaning: starting it"
# 3.0.15: the one starter (search-up.sh): detached servers, ready only when an embedding really comes back, a reason when not
bash "$M/bin/search-up.sh" >"$M/logs/setup-search-start.log" 2>&1 || fail "search did not start: $(grep -aE '^(FAILED|KILLED|UNRESOLVED|LOW_RAM)' "$M/logs/setup-search-start.log" | tail -n 1) (see ~/.meridian/logs/embedding-server.log)"
echo "OK search started"

step 5 "Search by meaning: reading every card once (it continues where it stopped)"
"$M/bin/meridian-embedding" build 2>&1 | grep -E "INDEXED|ERROR|DONE" | sed 's/^INDEXED \([0-9]*\) *\/ *\([0-9]*\).*/PROGRESS \1 \2/' || true
echo "OK index"

if [ "$BIG" = big ]; then
  step 6 "Qwen3.5-4B and Meridian's 14 adapters (Chat's own model, trained for Meridian's jobs)"
  # the model comes in parts (GitHub's 2 GB limit): joined, then checked as a whole. Already here and right: parts skipped.
  W=$(python3 -c 'import json,sys; w=json.load(open(sys.argv[1])).get("whole"); print(w["name"],w["sha"],w["size"]) if w else None' "$MANIFEST")
  HAVE=""; if [ -n "$W" ]; then set -- $W; [ -f "$MODELS/$1" ] && [ "$(wc -c < "$MODELS/$1")" = "$3" ] && [ "$(sha256sum "$MODELS/$1" | cut -c1-64)" = "$2" ] && HAVE="$1"; fi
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
echo "SETUP_DONE"
