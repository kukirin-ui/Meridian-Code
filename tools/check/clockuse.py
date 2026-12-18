#!/usr/bin/env python3
"""Every repeating job of a page rides the one clock (kernel/clock, MeridianClock.every); no page keeps a setInterval of its own.

    python3 tools/check/clockuse.py --check   no setInterval in the pages' code, except in the files still waiting to move
                                              to the clock; the waiting list only shrinks
    python3 tools/check/clockuse.py --list    write the waiting list again (only to take files off it)

The waiting list is kernel/clock/conf/own-timers.json: page file -> how many setInterval calls it still has. A count
may only go down. A short one-off setTimeout (a debounce, a fade, a retry) is not a clock and is not counted.
"""
import json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WAITING = os.path.join(ROOT, "kernel", "clock", "conf", "own-timers.json")
OWNER = "kernel/clock/web/meridian-clock.js"
CALL = re.compile(r"(?<![\w.])(?:W\.|window\.)?setInterval\s*\(")


def counts():
    files = subprocess.run(["git", "ls-files", "*/web/*.js", "*/*/web/*.js", "*/*/web/**/*.js"], cwd=ROOT, capture_output=True, text=True).stdout.split()
    out = {}
    for f in sorted(set(files)):
        if f == OWNER or "/test/" in f or f.startswith("third/") or not os.path.isfile(os.path.join(ROOT, f)): continue
        n = 0
        for line in open(os.path.join(ROOT, f), encoding="utf-8", errors="replace"):
            code = line.split("//", 1)[0]
            n += len(CALL.findall(code))
        if n: out[f] = n
    return out


def main():
    now = counts()
    if "--list" in sys.argv:
        old = json.load(open(WAITING, encoding="utf-8"))["files"] if os.path.exists(WAITING) else None
        if old is not None:
            grew = [f for f, n in now.items() if n > old.get(f, 0)]
            if grew: sys.exit("not written: these files have more setInterval than before; use MeridianClock.every: " + ", ".join(grew))
        doc = {"_doc": "Page files that still keep their own setInterval instead of riding the page's one clock (kernel/clock). "
                       "Only ever shrinks: move a file's timers to MeridianClock.every and run python3 tools/check/clockuse.py --list.",
               "files": now}
        os.makedirs(os.path.dirname(WAITING), exist_ok=True)
        open(WAITING, "w", encoding="utf-8").write(json.dumps(doc, indent=1) + "\n")
        print("clock: %d files with %d own timers still wait" % (len(now), sum(now.values())))
        return
    old = json.load(open(WAITING, encoding="utf-8"))["files"] if os.path.exists(WAITING) else {}
    errs = []
    for f, n in now.items():
        if n > old.get(f, 0):
            errs.append(f + ": " + str(n) + " setInterval (" + str(old.get(f, 0)) + " allowed): a repeating job rides the page's clock, MeridianClock.every (kernel/clock)")
    for f, n in old.items():
        if now.get(f, 0) < n:
            errs.append(f + " has fewer own timers now (" + str(now.get(f, 0)) + " of " + str(n) + "): take it down the list with python3 tools/check/clockuse.py --list")
    if errs:
        print("clock:\n  " + "\n  ".join(errs)); sys.exit(1)
    print("clock: %d files with %d own timers still wait" % (len(old), sum(old.values())))


if __name__ == "__main__":
    main()
