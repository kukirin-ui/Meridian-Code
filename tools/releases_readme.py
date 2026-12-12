#!/usr/bin/env python3
"""tools/releases_readme.py: keeps the README of kukirin-ui/meridian-releases current with the release just published.

The README said "Current release: 3.0.00" and "New in 3.0.00" for weeks after 3.0.16 was out: nothing updated it. release.sh
now runs this after a release is published and verified. It rewrites three parts of the README and nothing else:
  - the "**Current release: x**" line
  - the apps table (from docs/releases/apps-table.md, kept in this repository next to the code it describes)
  - the "## New in x" section (the release's own What's new lines, and the link to its notes)

    python3 tools/releases_readme.py README.md VERSION TAG WHATSNEW_FILE [APPS_TABLE]   edits README.md in place
Exit 1 when a part is not where it is expected (the README is then left as it was)."""
import re, sys

def main():
    path, version, tag, new_file = sys.argv[1:5]
    table_file = sys.argv[5] if len(sys.argv) > 5 else None
    src = open(path, encoding="utf-8").read()
    out = src
    out, n1 = re.subn(r"\*\*Current release: [^*]+\*\*", "**Current release: " + version + "**", out, count=1)
    new = [l.rstrip() for l in open(new_file, encoding="utf-8").read().splitlines() if l.strip()]
    if not new:
        print("releases_readme: no What's new lines", file=sys.stderr); return 1
    sec = "## New in " + version + "\n\n" + "\n".join(new) + "\n\nEverything new in each release is in the [release notes](https://github.com/kukirin-ui/meridian-releases/releases) and on the website's [What's new](https://kukirin-ui.github.io/meridian-site/whatsnew.html).\n"
    out, n2 = re.subn(r"## New in [^\n]+\n[\s\S]*?(?=\n---\n)", lambda m: sec, out, count=1)
    n3 = 1
    if table_file:
        table = open(table_file, encoding="utf-8").read().strip() + "\n"
        out, n3 = re.subn(r"\| App \| What it is for \| Latest APK \|\n(?:\|[^\n]*\n)+", lambda m: table, out, count=1)
    if not (n1 and n2 and n3):
        print("releases_readme: not found:" + ("" if n1 else " current-release line") + ("" if n2 else " New-in section") + ("" if n3 else " apps table"), file=sys.stderr)
        return 1
    if out != src:
        open(path, "w", encoding="utf-8").write(out)
    return 0

if __name__ == "__main__":
    sys.exit(main())
