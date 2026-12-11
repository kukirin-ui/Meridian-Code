#!/usr/bin/env python3
"""Moves a page file to the station that owns it: git mv, and every app's assets.json (www and include) and
tools/web_map.json point at the new place. The file's text does not change.

  python3 tools/mvweb.py <from> <to>     e.g. agent/turn/web/x.js kernel/json/web/x.js"""
import glob, json, os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main(src, dst):
    os.makedirs(os.path.join(ROOT, os.path.dirname(dst)), exist_ok=True)
    subprocess.run(["git", "mv", src, dst], cwd=ROOT, check=True)
    n = 0
    for p in glob.glob(os.path.join(ROOT, "front", "*", "web", "assets.json")):
        d = json.load(open(p, encoding="utf-8")); changed = False
        for sec in ("www", "include"):
            for k, v in list(d.get(sec, {}).items()):
                if v == src:
                    d[sec][k] = dst; changed = True
        if changed:
            json.dump(d, open(p, "w", encoding="utf-8"), indent=1, ensure_ascii=False); open(p, "a").write("\n"); n += 1
    wm = os.path.join(ROOT, "tools", "web_map.json")
    if os.path.isfile(wm):
        t = open(wm, encoding="utf-8").read()
        old_st, new_st = "/".join(src.split("/")[:2]), "/".join(dst.split("/")[:2])
        d = json.loads(t)
        def walk(o):
            if isinstance(o, dict):
                for k, v in o.items():
                    if isinstance(v, str) and k.endswith("/" + os.path.basename(src)) and v == old_st: o[k] = new_st
                    else: walk(v)
        walk(d)
        json.dump(d, open(wm, "w", encoding="utf-8"), indent=1, ensure_ascii=False); open(wm, "a").write("\n")
    print("%s -> %s (%d apps' assets.json)" % (src, dst, n))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
