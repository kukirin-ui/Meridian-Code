#!/bin/sh
# Termux: the whole Meridian release with one yes.
#   sh tools/release-all.sh            the same as phone: builds the five on this phone, then releases them
#   sh tools/release-all.sh phone      builds the five on this phone first, in Termux (tools/build/phone-build.sh, the
#                                      kit from tools/build/phone-kit.sh), then releases them
#   sh tools/release-all.sh DIR        the five unsigned APKs already on the phone, in DIR
#                                      (meridian-<app>-<version>-unsigned.apk, built from this commit), when CI cannot run
# One typed "yes" runs: the five builds -> each signed on the phone with the family key (tools/sign-app.sh) ->
# tools/release.sh (signatures checked against the pinned certificate, the release published, the website's What's new
# and history, the releases README) -> Android's installer for each of the five in turn, Core first: the next one
# opens after Enter, and an app already at this build is skipped.
# Before anything else the tests run on this commit (once per commit); a failing one stops the release. The quick ones when
# the long ones have passed on this phone before (sh tools/check/phone-test.sh quick), otherwise the long ones.
# GleGoo, the sixth app, is signed with them and installed on this phone last; it is not published until it is proven with Google.
# The key password is asked once and stays on the phone.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
fail() { echo "ERROR: $*" >&2; exit 1; }
LOCAL=""
# nothing red is released: this exact commit must have passed the tests on this phone (tools/check/phone-test.sh writes the
# commit it passed: "passed" the long ones, "passed-quick" the quick ones). 4.0.7 went out with three failing tests and Setup's own tests not compiling, because nothing asked.
HEAD_SHA=$(git -C "$ROOT" rev-parse HEAD) || fail "This is not a git clone."
PASSED="$HOME/.meridian/tests/passed"
if ! cat "$PASSED" "$PASSED-quick" 2>/dev/null | grep -qx "$HEAD_SHA"; then
  [ -z "$(git -C "$ROOT" status --porcelain)" ] || fail "There are changes not committed: commit what you want released first."
  echo "Testing this commit first ($HEAD_SHA). It is done once per commit."
  sh "$ROOT/tools/check/phone-test.sh" quick || fail "Not released: a test fails (named above). Nothing was built, signed or published."
fi
if [ $# -eq 0 ] || [ "${1:-}" = phone ]; then
  # no word, or "phone": the five are built on this phone. GitHub Actions has no minutes, so waiting for CI builds is no default any more.
  # build the five on this phone first (the kit: sh tools/build/phone-kit.sh), then release what was built
  sh "$ROOT/tools/build/phone-build.sh" "$HOME/mapk" || fail "The build on the phone stopped."
  set -- "$HOME/mapk"
fi
if [ -n "${1:-}" ]; then [ -d "$1" ] || fail "$1 is not a folder."; LOCAL=$(CDPATH= cd -- "$1" && pwd); fi
cd "$ROOT"

[ -t 0 ] || fail "Run it in Termux itself: a piped yes is refused."
for cmd in git gh curl python3 sha256sum; do command -v "$cmd" >/dev/null 2>&1 || fail "Missing $cmd (pkg install $cmd)."; done
python3 -c 'import cryptography' >/dev/null 2>&1 || fail "Missing python-cryptography (pkg install python-cryptography)."
gh auth status >/dev/null 2>&1 || fail "gh is not logged in: gh auth login"
[ -z "$(git status --porcelain)" ] || fail "There are changes not committed: commit what you want released first."

VNAME=$(sed -n 's/^versionName=//p' front/core/conf/version.properties)
PLUS=glegoo   # built, signed and installed here, not published yet
APPS="core chat gaming parallel nullcloud"   # Core first: the order the installer opens them
# the signed APKs stay in a folder of Termux's own until they are published: Download can be written by other apps on the phone
SIGNED="${MF_DEST:-$HOME/.meridian/release}"; mkdir -p "$SIGNED" && chmod 700 "$SIGNED" || { echo "ERROR: cannot make $SIGNED" >&2; exit 1; }
export MF_DEST="$SIGNED"
OPEN="$HOME/storage/downloads"   # where the installer reads them, after the release
[ -n "$VNAME" ] || fail "front/core/conf/version.properties has no versionName."
. "$ROOT/tools/release-meta.sh"
TAG=$(mf_tag "$VNAME")
KEY=${MF_KEY:-$HOME/meridian-keys/meridian-family.p12}
[ -s "$KEY" ] || fail "The family key is not at $KEY (python3 tools/new-family-key.py makes one; MF_KEY=… points elsewhere)."
RELEASE_REPO=${MF_RELEASE_REPO:-kukirin-ui/Meridian-Code}
SITE_REPO=${MF_SITE_REPO:-kukirin-ui/meridian-site}
[ "$(gh api "repos/$RELEASE_REPO" --jq '.permissions.push // false' 2>/dev/null || echo false)" = true ] || fail "Your GitHub account cannot push to $RELEASE_REPO."
[ "$(gh api "repos/$SITE_REPO" --jq '.permissions.push // false' 2>/dev/null || echo false)" = true ] || fail "Your GitHub account cannot push to $SITE_REPO."
gh release view "$TAG" --repo "$RELEASE_REPO" >/dev/null 2>&1 || [ -f "docs/highlights/$VNAME.md" ] || fail "docs/highlights/$VNAME.md is missing: write what is new in $VNAME first."
if [ -n "$LOCAL" ]; then
  for app in $APPS; do
    [ -s "$LOCAL/meridian-$app-$VNAME-unsigned.apk" ] || fail "$LOCAL/meridian-$app-$VNAME-unsigned.apk is missing."
  done
  for S in SHA256SUMS.txt SHA256SUMS; do
    [ ! -f "$LOCAL/$S" ] || (cd "$LOCAL" && sha256sum -c --quiet "$S") || fail "An APK in $LOCAL does not match its $S."
  done
  # the file name is only a name: each APK must say itself that it is this app and this version, before it is signed
  set --
  for app in $APPS; do set -- "$@" "$app=$LOCAL/meridian-$app-$VNAME-unsigned.apk"; done
  python3 "$ROOT/tools/check/apkid.py" "$@" || fail "Nothing was signed. Build this version again: sh tools/build/phone-build.sh"
  # the same version can be built from different commits: the folder says which commit its APKs were built from
  python3 "$ROOT/tools/check/apkid.py" --source "$LOCAL" || fail "Nothing was signed. Build this commit again: sh tools/build/phone-build.sh"
fi

BRANCH=$(git branch --show-current)
git fetch -q origin "$BRANCH" || fail "Could not fetch origin/$BRANCH."
SHA=$(git rev-parse HEAD)
# a commit that is only on this phone is pushed with the one yes (4.2.5 stopped here after the whole build); one that does not
# stand on what GitHub has is never forced. CI's own builds need it there already
PUSH=""
if [ "$(git rev-parse "refs/remotes/origin/$BRANCH" 2>/dev/null || true)" != "$SHA" ]; then
  git merge-base --is-ancestor "refs/remotes/origin/$BRANCH" "$SHA" 2>/dev/null || fail "GitHub has commits this phone does not have (origin/$BRANCH). Nothing was changed. Get them first: git pull --rebase"
  [ -n "$LOCAL" ] || fail "This commit is not pushed (origin/$BRANCH differs). Push it first."
  PUSH=yes
fi

# Core's setup downloads the model engines from GitHub: no release without them
sh "$ROOT/tools/engines.sh" check || fail "Nothing was signed or published."

# what of this version's What's new the website cannot show in its other languages yet: said before the question, stops nothing
echo; sh "$ROOT/tools/site-languages.sh" "$VNAME" || true

cat <<SUMMARY

MERIDIAN RELEASE $VNAME (tag $TAG)
Source: $(git remote get-url origin) @ $BRANCH $SHA
After your one yes:$( [ -z "$PUSH" ] || printf '\n  0. pushes this commit to GitHub (%s)' "$BRANCH" )
  1. $( [ -n "$LOCAL" ] && echo "takes the five unsigned APKs in $LOCAL" || echo "waits for the five CI builds of this commit and downloads them" )
  2. signs all five on this phone with the family key (the password is asked once)
  3. checks the five for 16 KB page alignment (tools/check/elf16k.py) and their signatures against the pinned family certificate
  4. publishes the five APKs and their checksums in $RELEASE_REPO
  5. updates the website ($SITE_REPO): What's new and the release history, then checks it is live
  6. opens Android's installer for each of the five, Core first, and for GleGoo (only on this phone): tap Install on each
SUMMARY
printf '\nType yes to release %s: ' "$VNAME"
IFS= read -r OK
# a phone keyboard adds a space, a capital or an invisible sign; only the letters count
[ "$(printf %s "$OK" | tr -cd 'A-Za-z' | tr 'A-Z' 'a-z')" = yes ] || { echo "Nothing was started."; exit 0; }
# the password is tried on the key before anything is pushed or signed, and asked again when it is wrong (4.2.7 stopped halfway for one
# mistyped letter, after the commit was already on GitHub)
opens() { KS_PASS="$1" python3 -c 'import os,sys; sys.path.insert(0, sys.argv[1]); import apksign; apksign.load_key(sys.argv[2], os.environ["KS_PASS"])' "$ROOT/tools" "$KEY" 2>/dev/null; }
if [ -n "${MF_KEY_PASS:-}" ]; then opens "$MF_KEY_PASS" || fail "MF_KEY_PASS does not open $KEY. Nothing was changed."
else
  trap 'stty echo 2>/dev/null || true' EXIT; trap 'exit 130' INT TERM
  n=0
  until [ -n "${MF_KEY_PASS:-}" ] && opens "$MF_KEY_PASS"; do
    [ "$n" -eq 0 ] || echo "That password does not open the key. Once more ($n of 4)."
    n=$((n+1)); [ "$n" -le 4 ] || fail "The key was not opened. Nothing was pushed, signed or published; the APKs stay in ${LOCAL:-CI}."
    printf "Key password: "; stty -echo 2>/dev/null || true; IFS= read -r MF_KEY_PASS; stty echo 2>/dev/null || true; echo
  done
fi
MF_KEY=$KEY
export MF_KEY MF_RELEASE_APPROVED=yes MF_RELEASE_REPO="$RELEASE_REPO" MF_SITE_REPO="$SITE_REPO"

[ -z "$PUSH" ] || git push origin "$SHA:refs/heads/$BRANCH" || fail "GitHub did not take the commit. Nothing was signed or published."
printf '\n[1/3] %s -> signed on the phone\n' "$( [ -n "$LOCAL" ] && echo "the APKs in $LOCAL" || echo "CI builds of $SHA" )"
for app in $APPS; do
  if [ -n "$LOCAL" ]; then MF_KEY_PASS="$MF_KEY_PASS" sh "$ROOT/tools/sign-app.sh" "$app" "$LOCAL/meridian-$app-$VNAME-unsigned.apk"; continue; fi
  RUN=""; n=0
  while [ -z "$RUN" ]; do
    RES=$(gh run list --workflow "$app.yml" --commit "$SHA" --json databaseId,status,conclusion --jq '.[0] | "\(.databaseId) \(.status) \(.conclusion)"' 2>/dev/null || true)
    set -- $RES
    case "${2:-}:${3:-}" in
      completed:success) RUN=$1 ;;
      completed:*) fail "The $app build of this commit failed ($3): https://github.com/$(git remote get-url origin | sed 's#.*github.com[:/]##; s#\.git$##')/actions/runs/$1" ;;
      *) n=$((n+1)); [ "$n" -le 90 ] || fail "The $app build of this commit did not finish in 30 minutes."; [ "$n" -eq 1 ] && echo "Waiting for the $app build…"; sleep 20 ;;
    esac
  done
  MF_KEY_PASS="$MF_KEY_PASS" sh "$ROOT/tools/sign-app.sh" "$app" "$RUN"
done
# GleGoo, when it was built: a fault here stops none of the five
for app in $PLUS; do
  P="$LOCAL/meridian-$app-$VNAME-unsigned.apk"; [ -n "$LOCAL" ] && [ -s "$P" ] && MF_KEY_PASS="$MF_KEY_PASS" sh "$ROOT/tools/sign-app.sh" "$app" "$P" && continue
  echo "$app was not signed: it is not installed this time." >&2; PLUS=""
done
unset MF_KEY_PASS   # only signing needs it: not the network programs after it
# Android 15/16 16 KB pages: every 64-bit .so in the five signed APKs must have 16 KB PT_LOAD alignment and sit
# uncompressed at a 16 KB offset inside the APK; nothing is published when one does not
set --
for app in $APPS; do set -- "$@" "$SIGNED/meridian-$app-$VNAME.apk"; done
python3 "$ROOT/tools/check/elf16k.py" "$@" || fail "A signed APK is not 16 KB page aligned (tools/check/elf16k.py above): nothing was published."

printf '\n[2/3] Publish -> website\n'
sh "$ROOT/tools/engines.sh" publish || fail "The model engines are not on GitHub, so the apps were not published either."
sh "$ROOT/tools/release.sh"
printf '\n[3/3] Install: Android asks once for each app (Core first); tap Install\n'
if command -v termux-open >/dev/null 2>&1; then
  # one installer at a time: the next opens only after Enter here, once Play Protect and Install are done for this one;
  # an app already at this build's versionCode is skipped
  for app in $APPS $PLUS; do
    want=$(sed -n 's/^versionCode=//p' "$ROOT/front/$app/conf/version.properties")
    pkg="com.meridian.$app"; [ "$app" != gaming ] || pkg=com.meridian.shell.gaming
    have=$(cmd package list packages --show-versioncode "$pkg" 2>/dev/null | sed -n "s/^package:$pkg versionCode://p")
    if [ -n "$want" ] && [ "$have" = "$want" ]; then echo "$app: already installed ($want)"; continue; fi
    cp -f "$SIGNED/meridian-$app-$VNAME.apk" "$OPEN/" && cmp -s "$SIGNED/meridian-$app-$VNAME.apk" "$OPEN/meridian-$app-$VNAME.apk" || { echo "$app: could not be put into Download whole; it lies in $SIGNED" >&2; continue; }
    termux-open "$OPEN/meridian-$app-$VNAME.apk" || { echo "Open $OPEN/meridian-$app-$VNAME.apk yourself to install it." >&2; continue; }
    printf '%s: tap Install, wait until it is installed, then press Enter here ' "$app"; IFS= read -r _
  done
else
  cp -f "$SIGNED"/meridian-*-"$VNAME".apk "$OPEN/" || true
  echo "termux-open is missing (pkg install termux-tools): install the five from Download, Core first."
fi
rm -f "$SIGNED"/meridian-*-"$VNAME".apk   # published, and in Download
printf '\nDone: Meridian %s is published, on the website, and handed to the installer.\n' "$VNAME"
