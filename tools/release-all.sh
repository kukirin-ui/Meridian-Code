#!/bin/sh
# Termux: the whole Meridian release with one yes.
#   sh tools/release-all.sh            (MF_CHANNEL=beta for a pre-release)
# One typed "yes" runs: the five CI builds of this exact commit -> each signed on the phone with the family key
# (tools/sign-app.sh) -> tools/release.sh (signatures checked against the pinned certificate, the release published,
# the website's What's new and history, the releases README). The key password is asked once and stays on the phone;
# installing is yours (any Meridian app's drawer updates the family in one tap, or open the APKs in Download).
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"
fail() { echo "ERROR: $*" >&2; exit 1; }

[ -t 0 ] || fail "Run it in Termux itself: a piped yes is refused."
for cmd in git gh curl python3 sha256sum; do command -v "$cmd" >/dev/null 2>&1 || fail "Missing $cmd (pkg install $cmd)."; done
python3 -c 'import cryptography' >/dev/null 2>&1 || fail "Missing python-cryptography (pkg install python-cryptography)."
gh auth status >/dev/null 2>&1 || fail "gh is not logged in: gh auth login"
[ -z "$(git status --porcelain)" ] || fail "There are changes not committed: commit what you want released first."

VNAME=$(sed -n 's/^versionName=//p' front/core/conf/version.properties)
[ -n "$VNAME" ] || fail "front/core/conf/version.properties has no versionName."
. "$ROOT/tools/release-meta.sh"
CHANNEL=$(mf_channel) || fail "MF_CHANNEL is stable or beta."
TAG=$(mf_tag "$VNAME")
KEY=${MF_KEY:-$HOME/meridian-keys/meridian-family.p12}
[ -s "$KEY" ] || fail "The family key is not at $KEY (python3 tools/new-family-key.py makes one; MF_KEY=… points elsewhere)."
RELEASE_REPO=${MF_RELEASE_REPO:-kukirin-ui/meridian-releases}
SITE_REPO=${MF_SITE_REPO:-kukirin-ui/meridian-site}
[ "$(gh api "repos/$RELEASE_REPO" --jq '.permissions.push // false' 2>/dev/null || echo false)" = true ] || fail "Your GitHub account cannot push to $RELEASE_REPO."
[ "$(gh api "repos/$SITE_REPO" --jq '.permissions.push // false' 2>/dev/null || echo false)" = true ] || fail "Your GitHub account cannot push to $SITE_REPO."
gh release view "$TAG" --repo "$RELEASE_REPO" >/dev/null 2>&1 || [ -f "docs/highlights/$VNAME.md" ] || fail "docs/highlights/$VNAME.md is missing: write what is new in $VNAME first."

BRANCH=$(git branch --show-current)
git fetch -q origin "$BRANCH" || fail "Could not fetch origin/$BRANCH."
SHA=$(git rev-parse HEAD)
[ "$(git rev-parse "refs/remotes/origin/$BRANCH" 2>/dev/null || true)" = "$SHA" ] || fail "This commit is not pushed (origin/$BRANCH differs). Push it first."

cat <<SUMMARY

MERIDIAN RELEASE $VNAME ($CHANNEL, tag $TAG)
Source: $(git remote get-url origin) @ $BRANCH $SHA
After your one yes:
  1. waits for the five CI builds of this commit and downloads them
  2. signs all five on this phone with the family key (the password is asked once)
  3. checks the five signatures against the pinned family certificate
  4. publishes the five APKs and their checksums in $RELEASE_REPO
  5. updates the website ($SITE_REPO): What's new and the release history, then checks it is live
SUMMARY
printf '\nType yes to release %s: ' "$VNAME"
IFS= read -r OK
[ "$OK" = yes ] || { echo "Nothing was started."; exit 0; }
if [ -z "${MF_KEY_PASS:-}" ]; then printf "Key password: "; stty -echo 2>/dev/null || true; IFS= read -r MF_KEY_PASS; stty echo 2>/dev/null || true; echo; fi
MF_KEY=$KEY
export MF_KEY MF_KEY_PASS MF_RELEASE_APPROVED=yes MF_RELEASE_REPO="$RELEASE_REPO" MF_SITE_REPO="$SITE_REPO"

printf '\n[1/2] CI builds of %s -> signed on the phone\n' "$SHA"
for app in core chat gaming parallel nullcloud; do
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
  sh "$ROOT/tools/sign-app.sh" "$app" "$RUN"
done

printf '\n[2/2] Publish -> website\n'
sh "$ROOT/tools/release.sh"
printf '\nDone: Meridian %s is published and on the website. Update the apps from any Meridian app'"'"'s drawer.\n' "$VNAME"
