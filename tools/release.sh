#!/bin/sh
# Termux: publishes the five signed apps as a public release on kukirin-ui/meridian-releases.
#   sh tools/release-all.sh  the whole release with one yes: signs the five apps from their CI builds, then runs this
#   sh tools/release.sh      only the publishing: checks the five signed APKs and publishes them
# The version is the apps' own (front/<app>/conf/version.properties; all five must be the same). What's new is
# docs/highlights/<version>.md: a new version without it is refused (write what is new first); a rebuild of a version
# already published keeps its notes (a bug-fix build has nothing new to say).
# What it does, in order, and it stops at the first problem:
#   1. takes exactly five files, Download/meridian-<app>-<version>.apk (what tools/sign-app.sh writes), and nothing else
#   2. checks that every APK is the app and the version its name says (tools/check/apkid.py), and its signature (APK Signature Scheme v2) and that all five are signed by the same certificate
#   3. compares that certificate with tools/family-cert.sha256 (the public fingerprint, kept in the repo); the first
#      time, it shows the fingerprint, asks you to confirm it, and writes the file (commit it afterwards)
#   4. copies them under fixed names (meridian-core.apk, ...) and writes SHA256SUMS.txt and the release notes
#   5. shows everything and asks "Publish?" before anything leaves the phone
#   6. publishes on the code's own repository, Meridian-Code: one place for the code, the releases and the reports (the
#      owner, 27 December). The tag stands on the commit the apps were built from. 4.2.3 goes to the old place,
#      meridian-releases, once more: the apps before it look for a newer version only there, and find with it the one that
#      looks here. After that nothing new goes there; its engines and models stay, older apps download them from it.
#   7. keeps only the 3 newest releases (the owner's rule); the one just published stays
# The key and its password are not read, not needed and never touched. Only the five APKs and the checksum file are uploaded.
# Needs: gh (logged in), python3 with python-cryptography (the same as sign-all.sh).
set -e

# The orchestrator asks once, before CI/sign/install/publish. Standalone use asks here.
if [ "${MF_RELEASE_APPROVED:-}" != "yes" ]; then
  [ -t 0 ] || { echo "Interactive terminal required; refusing non-interactive publish." >&2; exit 1; }
fi
ROOT=$(cd "$(dirname "$0")/.." && pwd)
REPO="${MF_RELEASE_REPO:-kukirin-ui/Meridian-Code}"
BRIDGE="4.2.3"   # the last version the old place gets
VNAME=""
for app in core chat gaming parallel nullcloud; do
  v=$(sed -n 's/^versionName=//p' "$ROOT/front/$app/conf/version.properties" 2>/dev/null)
  [ -n "$v" ] || { echo "front/$app/conf/version.properties has no versionName" >&2; exit 1; }
  [ -z "$VNAME" ] || [ "$v" = "$VNAME" ] || { echo "The apps are not on one version ($app is $v, the others $VNAME). A release ships all five together." >&2; exit 1; }
  VNAME=$v
done
if [ "$VNAME" = "$BRIDGE" ]; then MIRROR_REPO="${MF_MIRROR_REPO-kukirin-ui/meridian-releases}"; else MIRROR_REPO="${MF_MIRROR_REPO-}"; fi
SRC_SHA=$(git -C "$ROOT" rev-parse HEAD 2>/dev/null || true)
. "$ROOT/tools/release-meta.sh"   # the release name and notes heading, shared with update-website.sh
TAG=$(mf_tag "$VNAME"); TITLE=$(mf_title "$VNAME"); FLAGS="--latest"
SRC="${MF_DEST:-$HOME/storage/downloads}"
PIN="$ROOT/tools/family-cert.sha256"
command -v gh >/dev/null 2>&1 || { echo "The GitHub CLI is missing: pkg install gh, then gh auth login" >&2; exit 1; }
python3 -c "import cryptography" 2>/dev/null || { echo "python-cryptography is missing: pkg install python-cryptography" >&2; exit 1; }

gh api "repos/$REPO" >/dev/null 2>&1 || { echo "Cannot see $REPO. Is it created, and is gh logged in (gh auth status)?" >&2; exit 1; }
gh api "repos/$REPO/commits?per_page=1" >/dev/null 2>&1 || { echo "$REPO is empty. A release needs one commit: on GitHub open the repo and add a README, then run this again." >&2; exit 1; }

# a new version says what is new: its highlights are written before it is published
if ! gh release view "$TAG" --repo "$REPO" >/dev/null 2>&1 && [ ! -f "$ROOT/docs/highlights/$VNAME.md" ]; then
  echo "docs/highlights/$VNAME.md is missing: write what is new in $VNAME (features, one line each, \"- **Lead.** sentence\"), commit it, then run this again." >&2; exit 1
fi

STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT

# 1. exactly the five APKs, copied one by one under fixed names: nothing else can reach the upload folder
for app in core chat gaming parallel nullcloud; do
  f="$SRC/meridian-$app-$VNAME.apk"
  [ -f "$f" ] || { echo "Missing: $f  (sign it first: sh tools/sign-app.sh $app, or the whole release: sh tools/release-all.sh)" >&2; exit 1; }
  cp "$f" "$STAGE/meridian-$app.apk"
done

# 2. each APK says itself which app and which version it is (a file can carry any name), then the signatures, and one certificate
#    for all five
set --
for app in core chat gaming parallel nullcloud; do set -- "$@" "$app=$STAGE/meridian-$app.apk"; done
python3 "$ROOT/tools/check/apkid.py" "$@" || { echo "Nothing was published." >&2; exit 1; }
FP=$(python3 - "$ROOT/tools" "$STAGE" <<'EOF'
import sys, os
sys.path.insert(0, sys.argv[1])
from apksign import verify_v2
from cryptography.hazmat.primitives import hashes
fps = set()
for app in ["core", "chat", "gaming", "parallel", "nullcloud"]:
    p = os.path.join(sys.argv[2], "meridian-%s.apk" % app)
    try:
        cert = verify_v2(p)
    except Exception as e:
        sys.exit("The signature of meridian-%s.apk does not check out: %s" % (app, e))
    fps.add(cert.fingerprint(hashes.SHA256()).hex(":").upper())
if len(fps) != 1:
    sys.exit("The five apps are not signed by the same certificate. Nothing was published.")
print(fps.pop())
EOF
) || exit 1
echo "All five are signed by one certificate:"
echo "  SHA-256 $FP"

# 3. the public fingerprint, pinned in the repo
if [ -f "$PIN" ]; then
  [ "$(tr -d ' \n' < "$PIN")" = "$(echo "$FP" | tr -d ' \n')" ] || { echo "This is NOT the family certificate in tools/family-cert.sha256. Nothing was published." >&2; exit 1; }
  echo "  matches tools/family-cert.sha256"
else
  echo "tools/family-cert.sha256 does not exist yet. Is this the fingerprint of your family key?"
  printf "Type yes to keep it: "; read -r a
  [ "$a" = "yes" ] || { echo "Nothing was published." >&2; exit 1; }
  echo "$FP" > "$PIN"
  echo "Written tools/family-cert.sha256 (public, commit it: git add tools/family-cert.sha256 && git commit -m 'Family certificate fingerprint' && git push)"
fi

# 4. checksums and notes
( cd "$STAGE" && sha256sum meridian-*.apk > SHA256SUMS.txt )
NOTES="$STAGE/notes.md"
{
  mf_headline "$VNAME"
  echo
  # What's new: docs/highlights/<version>.md only, features for people (release-meta.sh); none for a bug-fix build
  NEW=$(cd "$ROOT" && mf_whatsnew "$VNAME")
  if [ -n "$NEW" ]; then echo "## What's new"; echo; echo "$NEW"; echo; fi
  echo "## Install"
  echo
  echo "Install **Meridian Core** first: the other apps work through it."
  echo "Android asks once to allow installing from your browser."
  echo
  echo "All five are signed with the same certificate:"
  echo
  echo '```'
  echo "SHA-256 $FP"
  echo '```'
  echo
  echo "Checksums (also in SHA256SUMS.txt):"
  echo
  echo '```'
  cat "$STAGE/SHA256SUMS.txt"
  echo '```'
  echo
  echo "Found a problem? Use Report a problem in any app's Settings, or open an issue here."
} > "$NOTES"

# A version already published is published again only from the commit its tag stands on. Otherwise the new APKs would
# replace the old ones while the tag still names the old commit.
if gh release view "$TAG" --repo "$REPO" >/dev/null 2>&1; then
  tag_commit=$(gh api "repos/$REPO/commits/$TAG" --jq .sha 2>/dev/null || true)
  [ -n "$SRC_SHA" ] || { echo "This is not a git clone, so it cannot be told which commit $TAG was published from. Nothing was published." >&2; exit 1; }
  [ -n "$tag_commit" ] || { echo "GitHub did not say which commit $TAG stands on. Nothing was published." >&2; exit 1; }
  [ "$tag_commit" = "$SRC_SHA" ] || { echo "$TAG already exists and stands on commit $tag_commit, this is $SRC_SHA. Publishing again would replace its APKs while the tag stays on the old commit. Nothing was published. Release a new version instead." >&2; exit 1; }
fi

# 5. show, ask, publish
echo
echo "Release notes:"
echo "----------------------------------------"
cat "$NOTES"
echo "----------------------------------------"
echo "Answer no to stop. You can also edit the notes on GitHub after publishing."
echo
echo "Release $TAG on $REPO, files:"
ls -l "$STAGE"/meridian-*.apk "$STAGE/SHA256SUMS.txt" | awk '{print "  " $5 "  " $NF}' | sed "s#$STAGE/##"
if [ "${MF_RELEASE_APPROVED:-}" != "yes" ]; then
  printf "Publish? Type yes: "; read -r a
  [ "$a" = "yes" ] || { echo "Nothing was published."; exit 0; }
else
  echo "Publication approved by the single confirmation in release-all.sh."
fi
# Create the release shell first, then upload each asset independently.
# GitHub's upload endpoint can return HTTP 408 on large APK transfers. A single
# multi-file upload aborts at the first timeout; per-file retries preserve assets
# already uploaded and resume safely on the next run.
if gh release view "$TAG" --repo "$REPO" >/dev/null 2>&1; then
  echo "$TAG already exists on this commit; preserving it and repairing missing/failed assets."
  gh release edit "$TAG" --repo "$REPO" --title "$TITLE" --notes-file "$NOTES" $FLAGS
else
  gh release create "$TAG" --repo "$REPO" --title "$TITLE" --notes-file "$NOTES" ${SRC_SHA:+--target "$SRC_SHA"} $FLAGS
fi

# 3.0.00: an asset counts as published only when it is THIS file: GitHub's sha256 digest (or, where GitHub gives none,
# the byte size) must match. Checking the name alone kept the old APKs on a re-release of the same version, while the
# notes listed the new checksums.
asset_present() {
  name=$(basename "$1")
  want_sha=$(sha256sum "$1" | cut -d' ' -f1)
  want_size=$(wc -c < "$1" | tr -d ' ')
  got=$(gh api "repos/${R:-$REPO}/releases/tags/$TAG" --jq ".assets[] | select(.name == \"$name\") | \"\(.digest // \"\") \(.size)\"" 2>/dev/null | head -n 1)
  [ -n "$got" ] || return 1
  got_digest=${got% *}; got_size=${got##* }
  if [ -n "$got_digest" ]; then [ "$got_digest" = "sha256:$want_sha" ]; else [ "$got_size" = "$want_size" ]; fi
}

upload_asset() {
  file="$1"
  name=$(basename "$file")
  attempt=1
  while [ "$attempt" -le 5 ]; do
    if asset_present "$file"; then
      echo "Verified on GitHub: $name (same file)"
      return 0
    fi
    echo "Uploading $name (attempt $attempt/5)..."
    if gh release upload "$TAG" "$file" --repo "${R:-$REPO}" --clobber; then
      if asset_present "$file"; then
        echo "Verified on GitHub: $name"
        return 0
      fi
      echo "Upload command succeeded but GitHub asset listing has not confirmed $name yet."
    else
      echo "Upload attempt $attempt failed for $name."
    fi
    case "$attempt" in
      1) sleep 3 ;;
      2) sleep 8 ;;
      3) sleep 15 ;;
      4) sleep 30 ;;
    esac
    attempt=$((attempt + 1))
  done
  echo "ERROR: Could not upload/verify $name after 5 attempts. Re-run this script to resume; verified assets will be skipped." >&2
  exit 1
}

for app in core chat gaming parallel nullcloud; do
  upload_asset "$STAGE/meridian-$app.apk"
done
upload_asset "$STAGE/SHA256SUMS.txt"
gh release edit "$TAG" --repo "$REPO" --title "$TITLE" --notes-file "$NOTES" $FLAGS
echo "Published: https://github.com/$REPO/releases/tag/$TAG"
# Verify GitHub has the exact release and all five fixed-name assets before reporting success.
ASSETS=$(gh api "repos/$REPO/releases/tags/$TAG" --jq '[.assets[].name] | sort | join(" ")')
for app in core chat gaming parallel nullcloud; do
  case " $ASSETS " in *" meridian-$app.apk "*) : ;; *) echo "Release verification failed: meridian-$app.apk is missing from $TAG." >&2; exit 1 ;; esac
done
# 6. The bridge: the same release once more on the old place, for the apps that look only there. In a subshell: whatever
# fails here is reported and leaves the published release be.
if [ -n "$MIRROR_REPO" ] && [ "$MIRROR_REPO" != "$REPO" ]; then
  if ( R="$MIRROR_REPO"
       if gh release view "$TAG" --repo "$R" >/dev/null 2>&1; then gh release edit "$TAG" --repo "$R" --title "$TITLE" --notes-file "$NOTES" $FLAGS
       else gh release create "$TAG" --repo "$R" --title "$TITLE" --notes-file "$NOTES" $FLAGS; fi
       for app in core chat gaming parallel nullcloud; do upload_asset "$STAGE/meridian-$app.apk"; done
       upload_asset "$STAGE/SHA256SUMS.txt" ); then
    echo "Also on the old place, for the apps before $BRIDGE: https://github.com/$MIRROR_REPO/releases/tag/$TAG"
  else
    echo "The copy on $MIRROR_REPO did not finish (the lines above say why); the release on $REPO is published. Run tools/release.sh again to finish it." >&2
  fi
fi
# 7. Only the 3 newest releases stay in each repository (by when they were made); the one just published is never removed.
prune_releases() {
  r=$1
  # only the app releases (vX.Y.Z) are counted and removed; every other release stays, above all the models' release
  # (14Qwen3.5_4B: the 4B, its 14 adapters and the 0.6B embedding model Core's setup downloads). The first version of
  # this removed every release but the 3 newest, the models' release with them.
  old=$(gh api "repos/$r/releases?per_page=100" --jq '[.[] | select(.tag_name | test("^v[0-9]+\\.[0-9]+\\.[0-9]+$"))] | sort_by(.created_at) | reverse | .[3:] | .[].tag_name' 2>/dev/null) || { echo "Could not list the releases of $r; nothing removed." >&2; return 0; }
  for t in $old; do
    [ "$t" = "$TAG" ] && continue
    if gh release delete "$t" --repo "$r" --yes --cleanup-tag >/dev/null 2>&1; then echo "Removed the old release $t from $r (only the 3 newest stay)."
    else echo "Could not remove $t from $r; remove it by hand if you want." >&2; fi
  done
}
prune_releases "$REPO"
[ -z "$MIRROR_REPO" ] || [ "$MIRROR_REPO" = "$REPO" ] || prune_releases "$MIRROR_REPO"
# Update the separate website repository's What's New page from the exact release notes.
sh "$ROOT/tools/update-website.sh" "$NOTES" "$VNAME" "$TAG"
# Everything else that names the release: this repository's README, the releases README, the website's pages and the three
# repositories' descriptions (tools/public-update.sh). A problem there is named and does not undo the published release.
sh "$ROOT/tools/public-update.sh" "$TAG" || true
SITE_URL="${MF_SITE_URL:-https://kukirin-ui.github.io/meridian-site}"
command -v curl >/dev/null 2>&1 || { echo "curl is required to verify the live website." >&2; exit 1; }
SITE_HTML=$(mktemp)
trap 'rm -rf "$STAGE"; rm -f "$SITE_HTML"' EXIT
# Pages deployment is asynchronous. Wait for the new version to be visible, and fail
# visibly if the source commit was accepted but Pages has not deployed within 3 minutes.
DEPLOYED=no
n=0
while [ "$n" -lt 36 ]; do
  if curl -fsSL "$SITE_URL/whatsnew.html?release=$VNAME" -o "$SITE_HTML" 2>/dev/null && grep -qF "$VNAME" "$SITE_HTML"; then DEPLOYED=yes; break; fi
  n=$((n+1)); sleep 5
done
[ "$DEPLOYED" = yes ] || { echo "Release published and website source committed, but live Pages deployment did not show $VNAME within 3 minutes. Check Actions in $SITE_REPO." >&2; exit 1; }
curl -fsSL "$SITE_URL/explore.html?release=$VNAME" -o "$SITE_HTML" || { echo "Release published and What's New deployed, but Explore page verification failed." >&2; exit 1; }
grep -qF "\"$REPO\"" "$SITE_HTML" || echo "The website's Explore page does not read $REPO yet (Pages may still be publishing it): sh tools/public-update.sh $TAG puts it right." >&2
echo "Website deployed and verified: $SITE_URL (What's New includes $VNAME; download cards use latest release)."
echo "Stable downloads: https://github.com/$REPO/releases/latest/download/meridian-core.apk (and chat, gaming, parallel, nullcloud)."
