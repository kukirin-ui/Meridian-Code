#!/usr/bin/env python3
"""What's new in the app (M5): the version's highlights as the page reads them, from docs/highlights/<version>.md, the same
file the release uses. Prints {"version", "lines"}: up to three of its "- " lines, as plain text (no ** marks). A version
without the file prints {"version", "lines": []} and the app shows nothing.

    python3 tools/build/whatsnew_card.py 4.0.0 > www/whatsnew.json        (tools/build/build-app.sh)
"""
import json
import os
import re
import sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
KEEP = 3


def short(t, room=240):
    """whole sentences only, as many as fit: a line cut in the middle of a word says nothing"""
    if len(t) <= room:
        return t
    ends = [m.end() for m in re.finditer(r"[.!?](?=\s)", t) if m.end() <= room]
    return t[:ends[-1]] if ends else t[:room].rsplit(" ", 1)[0] + "…"


def lines(md):
    out = []
    for l in md.splitlines():
        if not l.startswith("- "):
            continue
        t = re.sub(r"\*\*([^*]+)\*\*", r"\1", l[2:]).replace("`", "").strip()
        if t:
            out.append(short(t))
        if len(out) == KEEP:
            break
    return out


def card(version):
    f = os.path.join(ROOT, "docs", "highlights", version + ".md")
    return {"version": version, "lines": lines(open(f, encoding="utf-8").read()) if os.path.exists(f) else []}


if __name__ == "__main__":
    if len(sys.argv) != 2 or not re.match(r"^[0-9][0-9.]*$", sys.argv[1]):
        sys.exit("usage: whatsnew_card.py VERSION")
    print(json.dumps(card(sys.argv[1]), ensure_ascii=False))
