#!/usr/bin/env python3
"""Write CHANGELOG.md from docs/highlights/<version>.md.

Newest version first. The date of a section is the date of the commit that added that file, today for one not committed yet.
    python3 tools/gen/changelog.py           write CHANGELOG.md
    python3 tools/gen/changelog.py --check   fail if CHANGELOG.md is stale
"""
import datetime, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
HIGH = os.path.join(ROOT, "docs", "highlights")
OUT = os.path.join(ROOT, "CHANGELOG.md")

def versions():
    out = []
    for name in os.listdir(HIGH):
        if not name.endswith(".md"): continue
        ver = name[:-3]
        path = os.path.join(HIGH, name)
        date = subprocess.check_output(
            ["git", "log", "-1", "--diff-filter=A", "--format=%ad", "--date=short", "--", path],
            cwd=ROOT, text=True).strip() or datetime.date.today().isoformat()   # not committed yet: today, as the commit will say
        text = open(path, encoding="utf-8").read().strip()
        out.append((ver, date, text))
    def key(v):
        parts = re.split(r"[.\-]", v[0])
        return tuple(int(p) if p.isdigit() else 0 for p in parts)
    out.sort(key=key, reverse=True)
    return out

def render(items):
    lines = ["# Changelog", ""]
    for ver, date, text in items:
        lines.append(f"## {ver} ({date})")
        lines.append("")
        lines.append(text)
        lines.append("")
    return "\n".join(lines).rstrip() + "\n"

def main():
    items = versions()
    text = render(items)
    if "--check" in sys.argv:
        if not os.path.isfile(OUT) or open(OUT, encoding="utf-8").read() != text:
            print("CHANGELOG.md is stale", file=sys.stderr)
            sys.exit(1)
        print("CHANGELOG.md is current")
        return
    open(OUT, "w", encoding="utf-8").write(text)
    print(f"wrote {OUT} ({len(items)} versions)")

if __name__ == "__main__":
    main()
