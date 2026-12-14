#!/usr/bin/env python3
"""The Java files of one Meridian app and every station it needs ("after", followed through): src/main/java and
src/android/java. Stations marked "apk": false (kernel/android-json: the phone has its own org.json) are left out.
One file lists the sources for every app. Usage:
    python3 tools/build/chat_sources.py              front/chat
    python3 tools/build/chat_sources.py front/core   that app
    python3 tools/build/chat_sources.py --stations front/core
                                               the station ids, one a line (the build uses this for native libraries)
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

if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--stations"]
    stations_only = "--stations" in sys.argv
    start = args[0] if args else "front/chat"
    if stations_only:
        for st in closure(start): print(st)
    else:
        for f in sources(start): print(f)
