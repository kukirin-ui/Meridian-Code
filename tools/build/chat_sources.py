#!/usr/bin/env python3
"""The Java files of one Meridian app and every station it needs ("after", followed through): src/main/java and
src/android/java. Stations marked "apk": false (kernel/android-json: the phone has its own org.json) are left out.
One file lists the sources for every app. Usage:
    python3 tools/build/chat_sources.py              front/chat
    python3 tools/build/chat_sources.py front/core   that app
    python3 tools/build/chat_sources.py --stations front/core
                                               the station ids, one a line (the build uses this for native libraries)
    python3 tools/build/chat_sources.py --resources front/core
                                               each Java resource: its path in the APK, a tab, the file
"""
import json, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

def meta(st): return json.load(open(os.path.join(ROOT, st, "station.json")))

def closure(start):
    seen, todo = [], [start]
    while todo:
        st = todo.pop(0)
        if st in seen: continue
        seen.append(st)
        area = st.split("/")[0]
        for dep in meta(st).get("after", []) or []:
            todo.append(dep if "/" in dep else area + "/" + dep)
    return [s for s in seen if meta(s).get("apk", True) is not False]

def sources(start):
    out = []
    for st in closure(start):
        for part in ("src/main/java", "src/android/java"):
            d = os.path.join(ROOT, st, part)
            for dp, dn, fn in sorted(os.walk(d)):
                for n in sorted(fn):
                    if n.endswith(".java"): out.append(os.path.relpath(os.path.join(dp, n), ROOT))
    return out

def resources(start):
    """every file in src/main/resources of the app's stations, as (path inside the APK, file): Java reads them with
    getResourceAsStream, which on the phone looks at the APK's root. Two stations may not ship different files at the
    same path."""
    out, seen = [], {}
    for st in closure(start):
        d = os.path.join(ROOT, st, "src", "main", "resources")
        for dp, dn, fn in sorted(os.walk(d)):
            dn.sort()
            for n in sorted(fn):
                p = os.path.join(dp, n); rel = os.path.relpath(p, d).replace(os.sep, "/")
                if rel in seen:
                    if open(seen[rel], "rb").read() != open(p, "rb").read():
                        sys.exit("two stations ship different files at " + rel + ": " + os.path.relpath(seen[rel], ROOT) + " and " + os.path.relpath(p, ROOT))
                    continue
                seen[rel] = p; out.append((rel, p))
    return out

if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a not in ("--stations", "--resources")]
    start = args[0] if args else "front/chat"
    if "--stations" in sys.argv:
        for st in closure(start): print(st)
    elif "--resources" in sys.argv:
        for rel, p in resources(start): print(rel + "\t" + os.path.relpath(p, ROOT))
    else:
        for f in sources(start): print(f)
