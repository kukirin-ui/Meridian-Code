# tools/release-meta.sh: a release's name and notes heading, in one place (sourced by release.sh and update-website.sh).
# There is one kind of release: tag v<version>, "Meridian <version>", marked Latest, which is what the website's downloads,
# the apps' updater and the README serve.
# What's new comes only from docs/highlights/<version>.md: features, written for the people who use the apps (3.0.40 rule:
# no bug fixes, no build notes, no commit subjects, no internal names). A version with no highlights file has no What's new
# section, which is right for a bug-fix build that keeps its version name.

mf_tag() { echo "v$1"; }
mf_title() { echo "Meridian $1"; }
mf_headline() { echo "Meridian Family $1. Android 11 or newer."; }

# the "What's new" lines (markdown): the version's highlights file, its "- " lines only
mf_whatsnew() {
  F="docs/highlights/${1:-}.md"
  [ -n "${1:-}" ] && [ -f "$F" ] || return 0
  grep '^- ' "$F" || true
}
