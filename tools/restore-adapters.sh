#!/data/data/com.termux/files/usr/bin/sh
# Put Meridian's 14 Qwen3.5-4B adapters back on the models' release (kukirin-ui/meridian-releases, tag 14Qwen3.5_4B),
# from wherever copies of them are on the phone. Core's setup downloads them from there.
#   sh tools/restore-adapters.sh [FOLDER ...]
# With no folder it looks in ~/pack, ~/models, ~/storage/downloads and ~/storage/shared, every depth.
# Every .gguf whose name has "lora" in it is read; a file is used only when its SHA-256 is one of the 14 pinned in
# update/setup/src/main/resources/termux/models.json, so a renamed copy ("... (1).gguf") is found and a wrong or older
# version is never uploaded. It uploads each found adapter under its pinned name and says which are still missing.
set -u
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
MODELS="$ROOT/update/setup/src/main/resources/termux/models.json"
REPO=kukirin-ui/meridian-releases TAG=14Qwen3.5_4B
command -v gh >/dev/null || { echo "gh is missing: pkg install gh, then gh auth login"; exit 1; }
[ "$#" -gt 0 ] || set -- "$HOME/pack" "$HOME/models" "$HOME/storage/downloads" "$HOME/storage/shared"
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
# the 14 pinned adapters: "sha size name" a line
python3 -c 'import json,sys
for f in json.load(open(sys.argv[1]))["presets"][0]["files"]:
    if f["name"].endswith(".lora.gguf"): print(f["sha"], f["size"], f["name"])' "$MODELS" > "$W/pinned"
echo "Looking for the 14 adapters in: $*"
for d in "$@"; do [ -d "$d" ] && find -L "$d" -type f -iname '*lora*.gguf' 2>/dev/null; done | sort -u > "$W/cands"
mkdir -p "$W/up"
while IFS= read -r f; do
  sz=$(wc -c < "$f" | tr -d ' ')
  grep -q " $sz " "$W/pinned" || continue
  sha=$(sha256sum "$f" | cut -c1-64)
  name=$(awk -v s="$sha" '$1 == s { print $3 }' "$W/pinned")
  [ -n "$name" ] && [ ! -e "$W/up/$name" ] && ln -s "$f" "$W/up/$name" && echo "found $name  <- $f"
done < "$W/cands"
found=$(ls "$W/up" | wc -l | tr -d ' ')
echo "$found of 14 found with the right SHA-256."
[ "$found" -gt 0 ] || exit 1
gh release view "$TAG" -R "$REPO" >/dev/null 2>&1 \
  || gh release create "$TAG" -R "$REPO" --latest=false --title "Meridian models" \
       --notes "Meridian's 14 LoRA adapters for Qwen3.5-4B. Core's setup downloads them and checks each by its SHA-256. The 4B itself and the 0.6B embedding model come from Hugging Face." \
  || { echo "The release could not be made."; exit 1; }
for a in "$W/up"/*; do
  gh release upload "$TAG" -R "$REPO" --clobber "$a" && echo "uploaded $(basename "$a")" || echo "FAILED $(basename "$a")"
done
echo "Still missing:"; awk '{ print $3 }' "$W/pinned" | while read -r n; do [ -e "$W/up/$n" ] || echo "  $n"; done
