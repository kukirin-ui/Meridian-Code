#!/usr/bin/env python3
"""Parallel's copy of the diagnosis tools: fixer/flow/web/meridian-diag-tools.js from fixer/diag-tools/script/*.py.

  python3 tools/gen/gendiag.py          write it
  python3 tools/gen/gendiag.py --check  exit 1 when it is not what the two tools give today

Diagnose writes the tools into Termux from this copy (printf ... | base64 -d | gzip -dc), only after the owner taps the
command that does it. version: the first 12 hex digits of the tools' SHA-256, so the page knows when Termux has an older copy.
"""
import base64, gzip, hashlib, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, "fixer", "diag-tools", "script")
OUT = os.path.join(ROOT, "fixer", "flow", "web", "meridian-diag-tools.js")
NAMES = ("analyze.py", "monitor.py")


def text():
    h, files = hashlib.sha256(), {}
    for n in NAMES:
        data = open(os.path.join(SRC, n), "rb").read()
        h.update(n.encode() + b"\0" + data + b"\0")
        files[n] = {"bytes": len(data), "gz64": base64.b64encode(gzip.compress(data, 9, mtime=0)).decode("ascii")}
    return ("/* Written by tools/gen/gendiag.py from fixer/diag-tools/script/*.py. Do not edit. */\nwindow.MERIDIAN_DIAG_TOOLS = "
            + json.dumps({"version": h.hexdigest()[:12], "files": files}, sort_keys=True) + ";\n")


def same(have):
    """the page's copy holds these two files byte for byte, under this version (gzip's own bytes differ between zlib builds,
    so the copy is compared by what it unpacks to, not by its compressed text)"""
    try:
        d = json.loads(have.split("window.MERIDIAN_DIAG_TOOLS = ", 1)[1].rstrip().rstrip(";"))
        want = json.loads(text().split("window.MERIDIAN_DIAG_TOOLS = ", 1)[1].rstrip().rstrip(";"))
        if d["version"] != want["version"] or sorted(d["files"]) != sorted(NAMES):
            return False
        for n in NAMES:
            data = open(os.path.join(SRC, n), "rb").read()
            if gzip.decompress(base64.b64decode(d["files"][n]["gz64"])) != data or d["files"][n]["bytes"] != len(data):
                return False
        return True
    except Exception:
        return False


def main():
    want = text()
    have = open(OUT, encoding="utf-8").read() if os.path.isfile(OUT) else ""
    if "--check" in sys.argv:
        if not same(have):
            print("gendiag: fixer/flow/web/meridian-diag-tools.js is not what fixer/diag-tools/script gives (python3 tools/gen/gendiag.py)")
            return 1
        return 0
    open(OUT, "w", encoding="utf-8").write(want)
    print("gendiag: %d tools, %d KB" % (len(NAMES), len(want) // 1024))
    return 0


if __name__ == "__main__":
    sys.exit(main())
