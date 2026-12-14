#!/usr/bin/env python3
"""The station inventory, generated from the stations themselves (station.json, sources, tests), never typed.

  python3 tools/gen/genstations.py           write docs/INVENTORY.md and the counts block in each area's CONTEXT.md
  python3 tools/gen/genstations.py --check   exit 1 when either is out of date (tools/check/check.py runs it)

What a station's state means (tools/check/check.py STATES):
  found     the old code that does this was located and recorded (found/); nothing new is written yet
  planned   what it should do is recorded; it is not written yet
  proposed  a design waiting to be accepted
  merged    folded into another station (station.json names it in "into")
  built     written here; the evidence column says what proves it works

Evidence, strongest first (a station gets the first that applies):
  tests                  its own tests (src/test/java, or golden/run.sh)
  page tests             its own page tests (test/*.js: the old repository's tests carried over, or new ones), run by CI
                         (tools/check/test_stations.js) against its page files in the real app page or a stand-in
  covered by A, B        no own tests, but the tests of stations A, B use its classes
  interface (impl: X)    only an interface; what proves it is the tests of the classes that implement it
  config (genports)      a model port's configuration (conf/port.json); tools/gen/genports.py --check validates it against the
                         topology, and its run/check scripts are what the phone runs
  android: <app> build   Android code only; it is compiled into that app's APK by CI, no JVM test can run it
  script                 a script station with its own check script
  none                   nothing proves it yet

"Connected" (callers column) is not claimed here: a station is connected when another station's code calls it, which
this file lists as "used by" from the stations' "after" fields. Whether the call works on a phone is only proven on a phone.
"""
import glob
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "docs", "INVENTORY.md")
FOUND = os.path.join(ROOT, "docs", "FOUND.md")
BEGIN, END = "<!-- INVENTORY-BEGIN (tools/gen/genstations.py writes this block) -->", "<!-- INVENTORY-END -->"
STATES = ["built", "planned", "proposed", "found", "merged"]


def stations():
    out = []
    for p in sorted(glob.glob(os.path.join(ROOT, "*", "*", "station.json"))):
        rel = os.path.relpath(os.path.dirname(p), ROOT).replace(os.sep, "/")
        try:
            d = json.load(open(p, encoding="utf-8"))
        except Exception:
            continue
        out.append((rel, d))
    return out


def java_classes(st, roots):
    names = set()
    for r in roots:
        for f in glob.glob(os.path.join(ROOT, st, "src", r, "java", "**", "*.java"), recursive=True):
            names.add(os.path.basename(f)[:-5])
    return names


def own_tests(st):
    return bool(glob.glob(os.path.join(ROOT, st, "src", "test", "java", "**", "*.java"), recursive=True)) or \
        os.path.isfile(os.path.join(ROOT, st, "golden", "run.sh"))


def evidence(all_st):
    test_text = {}
    for st, _ in all_st:
        txt = []
        for f in sorted(glob.glob(os.path.join(ROOT, st, "src", "test", "java", "**", "*.java"), recursive=True)):
            txt.append(open(f, encoding="utf-8", errors="replace").read())
        test_text[st] = "\n".join(txt)
    apps = {}
    for st, d in all_st:
        if d.get("kind") == "app":
            apps[st] = d
    ev = {}
    for st, d in all_st:
        if own_tests(st):
            ev[st] = "tests"; continue
        if glob.glob(os.path.join(ROOT, st, "test", "*.js")):
            ev[st] = "page tests"; continue
        cls = java_classes(st, ["main", "android"])
        impl = implementers(st, cls, all_st)
        if impl:
            ev[st] = "interface (impl: " + ", ".join(impl) + ")"; continue
        if os.path.isfile(os.path.join(ROOT, st, "conf", "port.json")):
            ev[st] = "config (genports)"; continue
        by = []
        for other, t in test_text.items():
            if other == st or not t:
                continue
            if any(re.search(r"\b" + re.escape(c) + r"\b", t) for c in cls):
                by.append(other)
        if by:
            ev[st] = "covered by " + ", ".join(sorted(by)); continue
        if cls and not java_classes(st, ["main"]):
            users = [a.split("/")[1] for a in sorted(apps) if reaches(a, st, all_st)]
            ev[st] = "android: " + (", ".join(users) if users else "no app") + " build"; continue
        if d.get("kind") == "script" and os.path.isfile(os.path.join(ROOT, st, "check")):
            ev[st] = "script"; continue
        ev[st] = "none"
    return ev


def implementers(st, cls, all_st):
    """the stations whose classes implement this station's interfaces, when every main class here is an interface"""
    files = glob.glob(os.path.join(ROOT, st, "src", "main", "java", "**", "*.java"), recursive=True)
    if not files or not all(re.search(r"\bpublic\s+interface\s+\w+", open(f, encoding="utf-8").read()) for f in files):
        return []
    out = set()
    for other, _ in all_st:
        if other == st:
            continue
        for f in glob.glob(os.path.join(ROOT, other, "src", "*", "java", "**", "*.java"), recursive=True):
            t = open(f, encoding="utf-8", errors="replace").read()
            if any(re.search(r"implements\s+[\w.,\s]*\b" + re.escape(c) + r"\b", t) for c in cls):
                out.add(other)
    return sorted(out)


def deps(st, d):
    area = st.split("/")[0]
    return [a if "/" in a else area + "/" + a for a in d.get("after", [])]


_closure = {}
def reaches(app, target, all_st):
    if app not in _closure:
        by = dict(all_st); seen = set(); todo = [app]
        while todo:
            s = todo.pop()
            if s in seen or s not in by:
                continue
            seen.add(s); todo.extend(deps(s, by[s]))
        _closure[app] = seen
    return target in _closure[app]


def render(all_st):
    ev = evidence(all_st)
    used = {}
    for st, d in all_st:
        for a in deps(st, d):
            used.setdefault(a, []).append(st)
    areas = sorted({st.split("/")[0] for st, _ in all_st})
    L = ["# Station inventory", "", "Generated by `tools/gen/genstations.py` from every `station.json`, the sources and the tests. Do not edit by hand;",
         "`tools/check/check.py --check` fails when it is out of date. What each state and evidence word means is in the script's header.", ""]
    L += ["## Counts", "", "| area | stations | " + " | ".join(STATES) + " | built with no evidence |", "|---|---:|" + "---:|" * len(STATES) + "---:|"]
    tot = {s: 0 for s in STATES}; tn = 0; tnone = 0
    for a in areas:
        rows = [(st, d) for st, d in all_st if st.startswith(a + "/")]
        c = {s: sum(1 for _, d in rows if d.get("state") == s) for s in STATES}
        none = sum(1 for st, d in rows if d.get("state") == "built" and ev[st] == "none")
        for s in STATES: tot[s] += c[s]
        tn += len(rows); tnone += none
        L.append("| %s | %d | %s | %d |" % (a, len(rows), " | ".join(str(c[s]) for s in STATES), none))
    L.append("| **all** | **%d** | %s | **%d** |" % (tn, " | ".join("**%d**" % tot[s] for s in STATES), tnone))
    L += ["", "## Stations", "", "| station | kind | state | evidence | needs first | used by |", "|---|---|---|---|---|---|"]
    for st, d in all_st:
        L.append("| `%s` | %s | %s | %s | %s | %s |" % (st, d.get("kind", ""), d.get("state", ""), ev[st],
                 ", ".join(deps(st, d)) or "-", ", ".join(sorted(used.get(st, []))) or "-"))
    L.append("")
    return "\n".join(L), ev, tot, areas


def found_doc(all_st):
    """every harvested file and what becomes of it. No found/ file is ever built into an app (tools/build/chat_sources.py takes
    only src/main/java and src/android/java; tools/check/check.py refuses an assets.json entry inside found/), so each one is a
    reference: replaced when its station is built, awaiting its rewrite otherwise."""
    rows, n = [], 0
    for st, d in all_st:
        fd = os.path.join(ROOT, st, "found")
        if not os.path.isdir(fd):
            continue
        files = sorted(os.path.relpath(os.path.join(dp, f), fd).replace(os.sep, "/") for dp, _, fs in os.walk(fd) for f in fs)
        if not files:
            continue
        n += len(files)
        disp = "replaced: reference only" if d.get("state") == "built" else "awaiting rewrite: reference only"
        rows.append("| `%s` | %s | %d | %s |" % (st, d.get("state", ""), len(files), disp))
    return "\n".join(["# Harvested legacy files (found/)", "", "Generated by `tools/gen/genstations.py`. %d files in %d stations. None is part of any app:" % (n, len(rows)),
                      "the app builds take only `src/main/java`, `src/android/java` and the files `web/assets.json` names, and `tools/check/check.py`",
                      "refuses an `assets.json` entry inside `found/`. A station's `found/` is the old code it was written from, kept for comparison.", "",
                      "| station | state | files | disposition |", "|---|---|---:|---|"] + rows + [""])


def area_block(area, all_st, ev):
    rows = [(st, d) for st, d in all_st if st.startswith(area + "/")]
    c = {s: sum(1 for _, d in rows if d.get("state") == s) for s in STATES}
    parts = ["%d %s" % (c[s], s) for s in STATES if c[s]]
    none = [st.split("/")[1] for st, d in rows if d.get("state") == "built" and ev[st] == "none"]
    s = "%d stations: %s." % (len(rows), ", ".join(parts))
    if none:
        s += " Built with no test yet: " + ", ".join(none) + "."
    return BEGIN + "\n" + s + " The full list with evidence is in docs/INVENTORY.md.\n" + END


def contexts(all_st, ev, areas):
    out = {}
    for a in areas:
        p = os.path.join(ROOT, a, "CONTEXT.md")
        if not os.path.isfile(p):
            continue
        t = open(p, encoding="utf-8").read()
        blk = area_block(a, all_st, ev)
        if BEGIN in t and END in t:
            t2 = t[:t.index(BEGIN)] + blk + t[t.index(END) + len(END):]
        else:
            lines = t.split("\n")
            i = 1 if lines and lines[0].startswith("#") else 0
            t2 = "\n".join(lines[:i] + ["", blk] + lines[i:])
        out[p] = t2
    return out


def main():
    check = "--check" in sys.argv
    all_st = stations()
    text, ev, _, areas = render(all_st)
    files = {OUT: text, FOUND: found_doc(all_st)}
    files.update(contexts(all_st, ev, areas))
    stale = []
    for p, t in files.items():
        cur = open(p, encoding="utf-8").read() if os.path.isfile(p) else None
        if cur != t:
            stale.append(os.path.relpath(p, ROOT))
            if not check:
                os.makedirs(os.path.dirname(p), exist_ok=True)
                open(p, "w", encoding="utf-8").write(t)
    if check and stale:
        print("inventory: out of date (run python3 tools/gen/genstations.py): " + ", ".join(stale))
        sys.exit(1)
    if not check:
        print("inventory: " + (", ".join(stale) if stale else "nothing changed"))


if __name__ == "__main__":
    main()
