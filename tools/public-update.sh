#!/bin/sh
# tools/public-update.sh [TAG]: after a release, everything public says the same: this repository's README, the README of
# meridian-releases (the old place of the releases: it says where they are now), the website's pages and the three repositories' descriptions (tools/public_docs.py has the rules; the
# words are in docs/public/words.json). tools/release.sh runs it; by hand it is safe to run again at any time: what is right
# already is left alone, and one part that fails does not stop the others.
#   TAG   the release to name; without it GitHub's latest
#   MF_PUBLIC_DRY=1   shows what would change and sends nothing
set -u
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
CODE=${MF_CODE_REPO:-kukirin-ui/Meridian-Code}; CODE_BRANCH=${MF_CODE_BRANCH:-integration-audited}
REL=${MF_OLD_REPO:-kukirin-ui/meridian-releases}; SITE=${MF_SITE_REPO:-kukirin-ui/meridian-site}
for c in git gh python3 node; do command -v "$c" >/dev/null 2>&1 || { echo "public-update: $c is missing." >&2; exit 1; }; done
# the counts read the pages with the checks' own tools (acorn ..). The fresh copy below has none, so it uses this folder's
export MERIDIAN_NODE_MODULES=${MERIDIAN_NODE_MODULES:-$ROOT/tools/node_modules}
[ -d "$MERIDIAN_NODE_MODULES/acorn" ] || { command -v npm >/dev/null 2>&1 && npm ci --silent --no-audit --no-fund --prefix "$ROOT/tools" </dev/null >/dev/null 2>&1; }
[ -d "$MERIDIAN_NODE_MODULES/acorn" ] || { echo "public-update: the page tools are missing. Run: npm ci --prefix tools" >&2; exit 1; }
TAG=${1:-$(gh api "repos/$CODE/releases/latest" --jq .tag_name)}
[ -n "$TAG" ] || { echo "public-update: no release was found in $CODE." >&2; exit 1; }
T=$(mktemp -d) || exit 1
trap 'rm -rf "$T"' EXIT
GN=$(gh api user --jq '.name // .login' 2>/dev/null || git -C "$ROOT" config user.name 2>/dev/null)
GE=$(gh api user --jq '"\(.id)+\(.login)@users.noreply.github.com"' 2>/dev/null || git -C "$ROOT" config user.email 2>/dev/null)
[ -n "$GN" ] && [ -n "$GE" ] || { echo "public-update: no author name or e-mail (gh auth login)." >&2; exit 1; }
bad=0
take() { git clone -q --depth 1 --branch "$2" "https://github.com/$1.git" "$3" || { echo "public-update: $1 could not be read." >&2; return 1; }; }
send() {   # send <folder> <branch> <message>
  git -C "$1" add -A
  if git -C "$1" diff --cached --quiet; then echo "  already right"; return 0; fi
  git -C "$1" diff --cached --stat | sed 's/^/  /'
  [ -z "${MF_PUBLIC_DRY:-}" ] || return 0
  git -C "$1" -c user.name="$GN" -c user.email="$GE" commit -q -m "$3" \
    && git -C "$1" -c credential.helper= -c credential.helper='!gh auth git-credential' push -q origin "HEAD:$2" && echo "  sent"
}

echo "== $CODE"
take "$CODE" "$CODE_BRANCH" "$T/code" || exit 1
P="$T/code/tools/public_docs.py"
python3 "$P" --release "$TAG" || exit 1
V=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["version"])' "$T/code/docs/public/release.json")
python3 "$P" --write || bad=1
send "$T/code" "$CODE_BRANCH" "README: Meridian $V" || bad=1

echo "== $REL"
if take "$REL" main "$T/rel" && python3 "$P" --releases "$T/rel"; then send "$T/rel" main "README: Meridian $V" || bad=1; else bad=1; fi

echo "== $SITE"
if take "$SITE" main "$T/site" && python3 "$P" --site "$T/site"; then send "$T/site" main "Meridian $V: versions and counts" || bad=1; else bad=1; fi

echo "== the descriptions on GitHub"
python3 "$P" --about > "$T/about" || bad=1
HOME_PAGE=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["homepage"])' "$T/code/docs/public/words.json")
while IFS="$(printf '\t')" read -r repo text; do
  now=$(gh api "repos/$repo" --jq '.description // ""')
  if [ "$now" = "$text" ]; then echo "  $repo: already right"
  elif [ -n "${MF_PUBLIC_DRY:-}" ]; then echo "  $repo: $text"
  elif gh api -X PATCH "repos/$repo" -f description="$text" -f homepage="$HOME_PAGE" >/dev/null; then echo "  $repo: $text"
  else echo "  $repo: GitHub refused the new description" >&2; bad=1; fi
done < "$T/about"
[ "$bad" = 0 ] && echo "Public pages: all say Meridian $V." || echo "Public pages: something is not right yet (named above). Run it again: sh tools/public-update.sh $TAG" >&2
exit "$bad"
