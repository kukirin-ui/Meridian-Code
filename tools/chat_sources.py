#!/usr/bin/env python3
"""The Java files of Meridian Chat: front/chat and every station it needs ("after", followed through), their src/main/java
and src/android/java. Stations marked "apk": false (kernel/android-json: the phone has its own org.json) are left out.
    python3 tools/chat_sources.py            one file a line"""
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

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

if __name__ == "__main__":
    for st in closure("front/chat"):
        for part in ("src/main/java", "src/android/java"):
            d = os.path.join(ROOT, st, part)
            for dp, dn, fn in sorted(os.walk(d)):
                for n in sorted(fn):
                    if n.endswith(".java"): print(os.path.relpath(os.path.join(dp, n), ROOT))
