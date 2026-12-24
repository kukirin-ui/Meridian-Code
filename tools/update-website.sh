#!/bin/sh
# Update the public Meridian site's What's New page from the exact release notes.
# The release itself remains hosted in meridian-releases; this commits the matching
# version entry to meridian-site so GitHub Pages redeploys the website automatically.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
NOTES=${1:?usage: sh tools/update-website.sh RELEASE_NOTES VERSION}
VERSION=${2:?usage: sh tools/update-website.sh RELEASE_NOTES VERSION [TAG]}
. "$ROOT/tools/release-meta.sh"
TAG=${3:-$(mf_tag "$VERSION")}   # the release's tag (release.sh passes it; else from MF_CHANNEL, stable by default)
SITE_REPO=${MF_SITE_REPO:-kukirin-ui/meridian-site}
SITE_BRANCH=${MF_SITE_BRANCH:-main}
RELEASE_REPO=${MF_RELEASE_REPO:-kukirin-ui/meridian-releases}
PAGE=whatsnew.html
command -v gh >/dev/null 2>&1 || { echo "GitHub CLI required for website update." >&2; exit 1; }
command -v base64 >/dev/null 2>&1 || { echo "base64 required for website update." >&2; exit 1; }
[ -s "$NOTES" ] || { echo "Release notes are missing or empty." >&2; exit 1; }

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
# When GitHub's contents API refuses a write (it answered HTTP 400 for whatsnew.html on 2026-12-14 from Termux), the
# same file goes up as a normal git commit instead: a shallow clone of the site, the one file, a push.
git_put() {   # git_put <file in the site> <new content> <message>
  G="$TMP/git-site"
  [ -d "$G/.git" ] || git clone -q --depth 1 --branch "$SITE_BRANCH" "https://github.com/$SITE_REPO.git" "$G" || return 1
  git -C "$G" pull -q --ff-only origin "$SITE_BRANCH" || return 1
  cp "$2" "$G/$1" && git -C "$G" add "$1" || return 1
  git -C "$G" diff --cached --quiet && return 0
  # the commit's author: the GitHub account gh is signed in as, else git's own settings (a fresh clone in Termux has none, or
  # still a tutorial's sample name and e-mail, which put a stranger under 4.0.9's README); the push signs in through gh
  GN=$(gh api user --jq '.name // .login' 2>/dev/null || git -C "$ROOT" config user.name 2>/dev/null)
  GE=$(gh api user --jq '"\(.id)+\(.login)@users.noreply.github.com"' 2>/dev/null || git -C "$ROOT" config user.email 2>/dev/null)
  [ -n "$GN" ] && [ -n "$GE" ] || { echo "git_put: no author name or e-mail (git config user.name / user.email, or gh auth login)" >&2; return 1; }
  git -C "$G" -c user.name="$GN" -c user.email="$GE" commit -q -m "$3" \
    && git -C "$G" -c credential.helper= -c credential.helper='!gh auth git-credential' push -q origin "HEAD:$SITE_BRANCH"
}
META="$TMP/meta.json"
CONTENT="$TMP/page.b64"
# Fetch current file and blob SHA; fail rather than overwrite an unknown/missing page.
gh api "repos/$SITE_REPO/contents/$PAGE?ref=$SITE_BRANCH" > "$META"
python3 - "$META" "$CONTENT" <<'PYFETCH'
import json, sys
obj=json.load(open(sys.argv[1], encoding="utf-8"))
if obj.get("encoding") != "base64" or not obj.get("sha") or not obj.get("content"):
    raise SystemExit("GitHub did not return a complete whatsnew.html file")
open(sys.argv[2], "w", encoding="ascii").write(obj["content"].replace("\n", ""))
PYFETCH
base64 -d "$CONTENT" > "$TMP/whatsnew.html"
BLOB_SHA=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["sha"])' "$META")

# The page keeps exactly the newest three releases (tools/whatsnew.py): each with its highlights (docs/highlights/<version>.md
# when written, else from its notes), nothing else; older releases are in Documentation: Release history.
gh api "repos/$RELEASE_REPO/releases?per_page=100" > "$TMP/releases.json"
python3 - "$TMP/releases.json" "$NOTES" "$VERSION" "$TAG" "$ROOT/docs/highlights" "$TMP/rels.json" <<'PYRELS'
import json, os, re, sys
from datetime import datetime, timezone
src, notes, version, tag, hdir, out = sys.argv[1:]
def ver(t): return re.sub(r"-beta$", "", t[1:] if t.startswith("v") else t)
rels = [{"tag": r["tag_name"], "version": ver(r["tag_name"]), "date": r.get("published_at") or "", "body": r.get("body") or ""}
        for r in json.load(open(src, encoding="utf-8")) if r.get("tag_name", "").startswith("v") and not r.get("draft")]
rels = [r for r in rels if r["tag"] != tag]
# newest published first: GitHub lists releases by their tag commit's date, so 3.0.1.4 (tagged on an older commit) came
# after 3.0.10 and fell off the page
rels.sort(key=lambda r: r["date"], reverse=True)
rels.insert(0, {"tag": tag, "version": version, "date": datetime.now(timezone.utc).strftime("%Y-%m-%d"), "body": open(notes, encoding="utf-8").read()})
for r in rels:
    f = os.path.join(hdir, r["version"] + ".md")
    if os.path.isfile(f): r["highlights"] = [l[2:].strip() for l in open(f, encoding="utf-8") if l.startswith("- ")]
json.dump(rels[:3], open(out, "w", encoding="utf-8"))
PYRELS
python3 "$ROOT/tools/whatsnew.py" "$TMP/whatsnew.html" "$TMP/rels.json"

# The release history first (tools/site_history.py): every published release's What's new, and nothing else. If it does
# not go up, What's New is left as it is, so a release never disappears from the site.
python3 "$ROOT/tools/site_history.py" "$TMP/releases.json" "$TMP/site"
python3 "$ROOT/tools/site_history.py" --publish "$TMP/site" "$SITE_REPO" "$SITE_BRANCH" "Meridian $VERSION: release history" \
  || { echo "Release history was not updated, so What's New was left as it is." >&2; exit 1; }

# Build the JSON request body in a file. Passing the base64-encoded HTML
# through -f content=... can exceed the operating system argument limit on
# Android/Termux (E2BIG: Argument list too long).
RESPONSE="$TMP/update.json"
python3 - "$TMP/whatsnew.html" "$RESPONSE" "$VERSION" "$BLOB_SHA" "$SITE_BRANCH" <<'PYREQUEST'
import base64, json, sys
page_path, output_path, version, sha, branch = sys.argv[1:]
content = base64.b64encode(open(page_path, "rb").read()).decode("ascii")
payload = {
    "message": "Meridian " + version + " release notes",
    "content": content,
    "sha": sha,
    "branch": branch,
}
with open(output_path, "w", encoding="utf-8") as f:
    json.dump(payload, f, separators=(",", ":"))
PYREQUEST
if gh api -X PUT "repos/$SITE_REPO/contents/$PAGE" --input "$RESPONSE" > "$TMP/api-response.json"; then
  COMMIT=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["commit"]["sha"])' "$TMP/api-response.json")
  [ -n "$COMMIT" ] || { echo "GitHub did not confirm the website commit." >&2; exit 1; }
  echo "Website source updated: $SITE_REPO/$PAGE ($COMMIT), saved through the API"
else
  echo "GitHub's API refused $PAGE; sending it as a git commit instead." >&2
  git_put "$PAGE" "$TMP/whatsnew.html" "Meridian $VERSION release notes" || { echo "What's New could not be written to $SITE_REPO." >&2; exit 1; }
  echo "Website source updated: $SITE_REPO/$PAGE, saved through git"
fi

# The home page: its "New in" button names this release and opens What's New at the top (tools/whatsnew.py --home).
# Read first, then written back only when it changed; a failure here leaves the release and What's New as they are.
HOME_META="$TMP/home-meta.json"
if gh api "repos/$SITE_REPO/contents/index.html?ref=$SITE_BRANCH" > "$HOME_META" 2>/dev/null; then
  # the home page is over 1 MB: the contents API gives no content above that, so its blob is read (up to 100 MB)
  HOME_SHA=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["sha"])' "$HOME_META")
  gh api "repos/$SITE_REPO/git/blobs/$HOME_SHA" > "$TMP/home-blob.json"
  python3 - "$TMP/home-blob.json" "$TMP/index.html" <<'PYHOME'
import base64, json, sys
o = json.load(open(sys.argv[1], encoding="utf-8"))
data = base64.b64decode(o.get("content", "").replace("\n", "")) if o.get("encoding") == "base64" else b""
# never write back a page that did not come whole
if len(data) < 10000 or b"</html>" not in data[-2000:]: raise SystemExit("the home page did not come down whole; left as it is")
open(sys.argv[2], "wb").write(data)
PYHOME
  [ -s "$TMP/index.html" ] || { echo "WARNING: the home page was not read; its New in button was not updated." >&2; HOME_SKIP=1; }
  [ -n "${HOME_SKIP:-}" ] || cp "$TMP/index.html" "$TMP/index.before.html"
  [ -n "${HOME_SKIP:-}" ] || python3 "$ROOT/tools/whatsnew.py" --home "$TMP/index.html" "$TMP/rels.json"
  if [ -z "${HOME_SKIP:-}" ] && ! cmp -s "$TMP/index.html" "$TMP/index.before.html"; then
    python3 - "$TMP/index.html" "$HOME_META" "$TMP/home-put.json" "$VERSION" "$SITE_BRANCH" <<'PYHOMEPUT'
import base64, json, sys
page, meta, out, version, branch = sys.argv[1:]
json.dump({"message": "Meridian " + version + ": the home page names the newest release",
           "content": base64.b64encode(open(page, "rb").read()).decode("ascii"),
           "sha": json.load(open(meta, encoding="utf-8"))["sha"], "branch": branch}, open(out, "w", encoding="utf-8"), separators=(",", ":"))
PYHOMEPUT
    # The home page is over 6 MB, so its PUT body is over 8 MB of base64 JSON in one request (What's New: under 100 KB).
    # GitHub's contents API supports files fully only up to 1 MB (docs.github.com/en/rest/repos/contents), and those
    # oversized PUTs failed with varying errors (HTTP 400 on 4.0.4, HTTP 401 on 4.0.5) while every small call with the
    # same token passed. A body over 1 MB therefore goes straight up as a git commit; a smaller one tries the API first.
    HOME_PUT_BYTES=$(wc -c < "$TMP/home-put.json")
    HOME_SAVED=
    if [ "$HOME_PUT_BYTES" -le 1048576 ]; then
      if gh api -X PUT "repos/$SITE_REPO/contents/index.html" --input "$TMP/home-put.json" >/dev/null; then HOME_SAVED="the API"
      else echo "GitHub's API refused index.html; sending it as a git commit instead." >&2; fi
    else
      echo "index.html request is $HOME_PUT_BYTES bytes, over the contents API's 1 MB; sending it as a git commit." >&2
    fi
    if [ -z "$HOME_SAVED" ] && git_put index.html "$TMP/index.html" "Meridian $VERSION: the home page names the newest release"; then
      HOME_SAVED=git
    fi
    if [ -n "$HOME_SAVED" ]; then
      echo "Home page updated: New in $VERSION, saved through $HOME_SAVED"
    else echo "WARNING: the home page was not updated (What's New was)." >&2; fi
  fi
else
  echo "WARNING: could not read the home page; its New in button was not updated." >&2
fi
# the list of pages with the day of this release, for the search engines; it never stops a release
if python3 "$ROOT/tools/whatsnew.py" --sitemap "$TMP/rels.json" > "$TMP/sitemap.xml" && git_put sitemap.xml "$TMP/sitemap.xml" "Meridian $VERSION: the list of pages"; then echo "sitemap.xml updated"
else echo "WARNING: sitemap.xml was not updated." >&2; fi
echo "GitHub Pages will deploy the pushed main-branch change automatically."
