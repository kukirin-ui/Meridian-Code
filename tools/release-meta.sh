# tools/release-meta.sh: a release's name and notes heading, in one place (sourced by release.sh and update-website.sh).
#   MF_CHANNEL=stable   (the default) tag v<version>, "Meridian <version>", marked Latest: the website's downloads serve it
#   MF_CHANNEL=beta     tag v<version>-beta, "Meridian <version> beta", a pre-release that never becomes Latest
# What's new comes only from docs/highlights/<version>.md: features, written for the people who use the apps (3.0.40 rule:
# no bug fixes, no build notes, no commit subjects, no internal names). A version with no highlights file has no What's new
# section, which is right for a bug-fix build that keeps its version name.

mf_channel() {
  case "${MF_CHANNEL:-stable}" in
    stable) echo stable ;;
    beta) echo beta ;;
    *) echo "MF_CHANNEL is stable or beta (found: $MF_CHANNEL)" >&2; return 1 ;;
  esac
}
mf_tag() { if [ "$(mf_channel)" = beta ]; then echo "v$1-beta"; else echo "v$1"; fi; }
mf_title() { if [ "$(mf_channel)" = beta ]; then echo "Meridian $1 beta"; else echo "Meridian $1"; fi; }
mf_headline() { if [ "$(mf_channel)" = beta ]; then echo "Meridian Family $1, beta. Android 11 or newer."; else echo "Meridian Family $1. Android 11 or newer."; fi; }
# gh release flags: a stable release is Latest; a beta is a pre-release and leaves Latest where it is
mf_release_flags() { if [ "$(mf_channel)" = beta ]; then echo "--prerelease --latest=false"; else echo "--latest"; fi; }

# the "What's new" lines (markdown): the version's highlights file, its "- " lines only
mf_whatsnew() {
  F="docs/highlights/${1:-}.md"
  [ -n "${1:-}" ] && [ -f "$F" ] || return 0
  grep '^- ' "$F" || true
}
