#!/data/data/com.termux/files/usr/bin/sh
# Put Meridian's 14 Qwen3.5-4B adapters back on the models' release (kukirin-ui/meridian-releases, tag 14Qwen3.5_4B),
# from wherever copies of them are on the phone. Core's setup downloads them from there.
#   sh tools/restore-adapters.sh [FOLDER ...]
# With no folder it looks in ~/pack, ~/models, ~/storage/downloads and ~/storage/shared, every depth.
# Every .gguf whose name has "lora" in it is read; a file is used only when its SHA-256 is one of the 14 pinned in
# update/setup/src/main/resources/termux/models.json, so a renamed copy ("... (1).gguf") is found and a wrong or older
# version is never used. Each one found goes, under its pinned name, into one zip (Download/Meridian-adapters.zip), into
# Termux's ~/models, and onto the release; at the end it says which are still missing.
set -u
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
MODELS="$ROOT/update/setup/src/main/resources/termux/models.json"
REPO=kukirin-ui/meridian-releases TAG=14Qwen3.5_4B
command -v gh >/dev/null || { echo "gh is missing: pkg install gh, then gh auth login"; exit 1; }
command -v zip >/dev/null && command -v unzip >/dev/null || pkg install -y zip unzip >/dev/null || { echo "zip and unzip are missing: pkg install zip unzip"; exit 1; }
[ "$#" -gt 0 ] || set -- "$HOME/pack" "$HOME/models" "$HOME/storage/downloads" "$HOME/storage/shared"
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
# the 14 pinned adapters: "sha size name" a line
python3 -c 'import json,sys
for f in json.load(open(sys.argv[1]))["presets"][0]["files"]:
    if f["name"].endswith(".lora.gguf"): print(f["sha"], f["size"], f["name"])' "$MODELS" > "$W/pinned"
echo "Looking for the 14 adapters in: $*"
# a zip that holds adapters (new-adapters.zip from Drive) is opened into the work folder first
for d in "$@"; do [ -d "$d" ] && find -L "$d" -maxdepth 3 -type f -iname '*.zip' 2>/dev/null; done | while IFS= read -r z; do
  unzip -l "$z" 2>/dev/null | grep -qi 'lora.*\.gguf' || continue
  k=$(ls "$W" | grep -c '^zip'); unzip -q -o "$z" -d "$W/zip$k" && echo "opened $z"
done
for d in "$@" "$W"; do [ -d "$d" ] && find -L "$d" -type f -iname '*lora*.gguf' -not -path "$W/up/*" 2>/dev/null; done | sort -u > "$W/cands"
mkdir -p "$W/up"
while IFS= read -r f; do
  sz=$(wc -c < "$f" | tr -d ' ')
  grep -q " $sz " "$W/pinned" || continue
  sha=$(sha256sum "$f" | cut -c1-64)
  name=$(awk -v s="$sha" '$1 == s { print $3 }' "$W/pinned")
  [ -n "$name" ] && [ ! -e "$W/up/$name" ] && ln -s "$f" "$W/up/$name" && echo "found $name  <- $f"
done < "$W/cands"
# what each one really is, read from its GGUF header: tensor types (Q8_0, F16...), LoRA alpha, and any training keys
python3 - "$W/up" <<'PYGGUF'
import os, struct, sys
T = {0: "F32", 1: "F16", 8: "Q8_0", 30: "BF16"}
def rd(f, fmt): return struct.unpack("<" + fmt, f.read(struct.calcsize(fmt)))[0]
def rs(f): return f.read(rd(f, "Q")).decode("utf-8", "replace")
SC = {0: "B", 1: "b", 2: "H", 3: "h", 4: "I", 5: "i", 6: "f", 7: "?", 10: "Q", 11: "q", 12: "d"}
def val(f, t):
    if t == 8: return rs(f)
    if t == 9:
        it, n = rd(f, "I"), rd(f, "Q"); return [val(f, it) for _ in range(n)]
    return rd(f, SC[t])
for n in sorted(os.listdir(sys.argv[1])):
    with open(os.path.join(sys.argv[1], n), "rb") as f:
        if f.read(4) != b"GGUF": print("  %s: not a GGUF file" % n); continue
        rd(f, "I"); nt, nk = rd(f, "Q"), rd(f, "Q"); kv = {}
        for _ in range(nk):
            k = rs(f); kv[k] = val(f, rd(f, "I"))
        types = {}
        for _ in range(nt):
            rs(f); nd = rd(f, "I"); [rd(f, "Q") for _ in range(nd)]; t = rd(f, "I"); rd(f, "Q")
            types[T.get(t, str(t))] = types.get(T.get(t, str(t)), 0) + 1
    extra = ["%s=%s" % (k, v) for k, v in kv.items() if any(w in k.lower() for w in ("step", "train", "rank", "epoch", "iter"))]
    print("  %s: %s, alpha %s%s" % (n, " ".join("%s x%d" % kv2 for kv2 in sorted(types.items())), kv.get("adapter.lora.alpha", "?"), (", " + ", ".join(extra)) if extra else ""))
PYGGUF
found=$(ls "$W/up" | wc -l | tr -d ' ')
echo "$found of 14 found with the right SHA-256."
[ "$found" -gt 0 ] || exit 1
# one zip of every checked adapter in Download, and a copy of each in Termux's ~/models (where Core and Chat look)
ZIP="$HOME/storage/downloads/Meridian-adapters.zip"
if [ -d "$HOME/storage/downloads" ]; then
  rm -f "$ZIP"; (cd "$W/up" && zip -q -0 "$ZIP" ./*.gguf) && echo "one zip: Download/Meridian-adapters.zip ($found adapters)"
fi
mkdir -p "$HOME/models"
for a in "$W/up"/*; do n=$(basename "$a"); [ -f "$HOME/models/$n" ] && cmp -s "$a" "$HOME/models/$n" || cp -L "$a" "$HOME/models/$n"; done
echo "copied to ~/models: $found adapters"
gh release view "$TAG" -R "$REPO" >/dev/null 2>&1 \
  || gh release create "$TAG" -R "$REPO" --latest=false --title "Meridian models" \
       --notes "Meridian's 14 LoRA adapters for Qwen3.5-4B. Core's setup downloads them and checks each by its SHA-256. The 4B itself and the 0.6B embedding model come from Hugging Face." \
  || { echo "The release could not be made."; exit 1; }
for a in "$W/up"/*; do
  gh release upload "$TAG" -R "$REPO" --clobber "$a" && echo "uploaded $(basename "$a")" || echo "FAILED $(basename "$a")"
done
miss=$(awk '{ print $3 }' "$W/pinned" | while read -r n; do [ -e "$W/up/$n" ] || echo "  $n"; done)
if [ -n "$miss" ]; then echo "Still missing:"; echo "$miss"; else echo "Nothing is missing: all 14 are on the release and in ~/models."; fi
