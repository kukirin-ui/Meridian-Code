#!/bin/sh
# tools/public-tidy.sh: what the public sees of Meridian, put right in one go (GitHub needs your own login for these).
#   1. every published release's notes on kukirin-ui/meridian-releases: features only (docs/release-notes/<tag>.md)
#   2. the public repositories' description, website and topics
# Run it again any time: a release whose notes already match is left alone. Needs gh, logged in (gh auth status).
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
REPO=${MF_RELEASE_REPO:-kukirin-ui/meridian-releases}
command -v gh >/dev/null 2>&1 || { echo "gh is needed: pkg install gh, then gh auth login" >&2; exit 1; }
gh auth status >/dev/null 2>&1 || { echo "gh is not logged in: gh auth login" >&2; exit 1; }
export GH_PROMPT_DISABLED=1 GH_NO_UPDATE_NOTIFIER=1 GH_PAGER=cat NO_COLOR=1
T=""; command -v timeout >/dev/null 2>&1 && T="timeout 60"
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
echo "Reading the published releases (one call)..."
$T gh api "repos/$REPO/releases?per_page=100" --paginate > "$TMP/live.json" || { echo "Could not read the releases of $REPO (network or login)." >&2; exit 1; }
python3 - "$TMP/live.json" "$ROOT/docs/release-notes" > "$TMP/todo" <<'PY'
import json, os, sys
raw = open(sys.argv[1], encoding="utf-8").read()
live, dec, i = {}, json.JSONDecoder(), 0
while i < len(raw):
    if raw[i].isspace(): i += 1; continue
    page, i = dec.raw_decode(raw, i)
    for r in page: live[r["tag_name"]] = r.get("body") or ""
norm = lambda t: "\n".join(l.rstrip() for l in t.replace("\r", "").strip().split("\n"))
d = sys.argv[2]
for f in sorted(os.listdir(d)):
    if f.endswith(".md"):
        tag = f[:-3]
        if tag not in live: print("missing", tag)
        elif norm(live[tag]) != norm(open(os.path.join(d, f), encoding="utf-8").read()): print("edit", tag)
        else: print("same", tag)
PY
same=$(grep -c '^same ' "$TMP/todo" || true); total=$(grep -c '^edit ' "$TMP/todo" || true)
grep '^missing ' "$TMP/todo" | while read -r _ tag; do echo "no such release on GitHub: $tag" >&2; done
echo "$same already right, $total to change."
n=0; bad=0; i=0
for tag in $(grep '^edit ' "$TMP/todo" | cut -d' ' -f2); do
  i=$((i+1))
  if $T gh release edit "$tag" --repo "$REPO" --notes-file "$ROOT/docs/release-notes/$tag.md" >/dev/null 2>"$TMP/err"; then n=$((n+1)); echo "[$i/$total] $tag changed"
  else bad=$((bad+1)); echo "[$i/$total] $tag not changed: $(head -c 200 "$TMP/err")" >&2; fi
done
echo "Release notes: $n changed, $same already right, $bad refused."
echo "Repository descriptions and topics..."
topics() { r=$1; shift; for t in "$@"; do $T gh repo edit "kukirin-ui/$r" --add-topic "$t" >/dev/null 2>&1 || true; done; }
$T gh repo edit kukirin-ui/meridian-site --description "Meridian Family website: what the five apps do, how to start, and what's new." --homepage "https://kukirin-ui.github.io/meridian-site/" >/dev/null && echo "meridian-site: description" || echo "meridian-site: not changed" >&2
topics meridian-site android termux local-ai llama-cpp offline-first android-apps
$T gh repo edit kukirin-ui/meridian-releases --description "Download Meridian Family: five Android apps for local AI, Termux and phone tools (Core, Chat, Gaming, Parallel, NullCloud). Signed APKs and release notes." --homepage "https://kukirin-ui.github.io/meridian-site/" >/dev/null && echo "meridian-releases: description" || echo "meridian-releases: not changed" >&2
topics meridian-releases android termux local-ai llama-cpp offline-first apk
$T gh repo edit kukirin-ui/meridian-showcase --description "Meridian Family at a glance: what the five apps do and how to use them. Offline-first Android apps with local AI, built on a phone." --homepage "https://kukirin-ui.github.io/meridian-site/" >/dev/null && echo "meridian-showcase: description" || echo "meridian-showcase: not changed" >&2
topics meridian-showcase android termux local-ai llama-cpp offline-first on-device-ai
$T gh repo edit kukirin-ui/minicpm-android-fieldtest --description "Field test of MiniCPM5-15B-A2.5B run entirely from an Android phone in Termux: tool calling, long context, JSON and load, every answer checked automatically." >/dev/null && echo "minicpm-android-fieldtest: description" || echo "minicpm-android-fieldtest: not changed" >&2
topics minicpm-android-fieldtest minicpm llm-evaluation benchmark android termux tool-calling
$T gh repo edit kukirin-ui/s26-llamacpp-tuning --description "llama.cpp on a Galaxy S26 (Exynos 2600) in Termux: builds, flags, Vulkan, threads and flash attention measured, with the scripts behind every number." >/dev/null && echo "s26-llamacpp-tuning: description" || echo "s26-llamacpp-tuning: not changed" >&2
topics s26-llamacpp-tuning llama-cpp android termux vulkan benchmark exynos
$T gh repo edit kukirin-ui/kukirin-ui --description "Alen Požun: offline-first Android apps and local AI on phones." >/dev/null && echo "profile: description" || echo "profile: not changed" >&2
echo "Done."
