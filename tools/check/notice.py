#!/usr/bin/env python3
"""Other people's code must be credited in NOTICE.

A source file whose header names another copyright holder (a "Copyright" line that is not Meridian's) must sit under a
path that NOTICE lists, and every folder in third/ must be listed too. So code taken from elsewhere cannot come in
uncredited, whoever adds it (a person or an agent).   python3 tools/check/notice.py
"""
import os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = (".java", ".kt", ".js", ".rs", ".py", ".sh", ".c", ".cc", ".cpp", ".h", ".css", ".html")
COPY = re.compile(r"Copyright\s*(\(c\)|\(C\)|©)", re.I)
OURS = re.compile(r"Meridian|Po[žz]un", re.I)

def main():
    notice_path = os.path.join(ROOT, "NOTICE")
    if not os.path.isfile(notice_path):
        print("notice: NOTICE is missing"); return 1
    notice = open(notice_path, encoding="utf-8").read()
    listed = set(re.findall(r"((?:[a-z0-9_-]+/)+[A-Za-z0-9_./-]*)", notice))
    files = subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True).stdout.split("\n")
    bad = []
    for third in sorted({f.split("/")[1] for f in files if f.startswith("third/") and f.count("/") >= 2}):
        if "third/" + third + "/" not in notice:
            bad.append("third/%s/ is not listed in NOTICE" % third)
    for f in files:
        if not f.endswith(SRC) or "/node_modules/" in f:
            continue
        try:
            head = open(os.path.join(ROOT, f), encoding="utf-8", errors="ignore").read(3000)
        except OSError:
            continue
        for line in head.split("\n")[:40]:
            if COPY.search(line) and not OURS.search(line):
                if not any(f.startswith(p.rstrip("/")) for p in listed if "/" in p):
                    bad.append("%s: '%s' is not credited in NOTICE" % (f, line.strip()[:90]))
                break
    for b in bad:
        print("notice: " + b)
    print("notice: " + ("%d problem(s)" % len(bad) if bad else "every third-party file is credited"))
    return 1 if bad else 0

if __name__ == "__main__":
    sys.exit(main())
