#!/usr/bin/env python3
"""Puts the old apps' web files on the map, unchanged (tools/web_map.json), and writes Chat's page and asset list.
   python3 tools/place_web.py --old <clean-meridian>          copy, write front/chat/web/index.html and assets.json
   python3 tools/place_web.py --old <clean-meridian> --check  exit 1 when a placed file differs from the old one
front/chat/web/index.html is the old page with its one <script src="chat.js"> replaced by the moved pieces in
chat.load.json's order; front/chat/web/assets.json says which repository file becomes which file of the app's www/."""
import argparse, json, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def main():
    a = argparse.ArgumentParser(); a.add_argument("--old", required=True); a.add_argument("--check", action="store_true"); o = a.parse_args()
    m = {k: v for k, v in json.load(open(os.path.join(ROOT, "tools/web_map.json"))).items() if k != "_doc"}
    bad = 0; assets = {}
    for old, st in m.items():
        src = os.path.join(o.old, old); dst = os.path.join(ROOT, st, "web", os.path.basename(old))
        data = open(src, "rb").read()
        if os.path.basename(old) == "index.html": continue
        if o.check:
            if not os.path.exists(dst) or open(dst, "rb").read() != data: print("differs from the old file: " + os.path.relpath(dst, ROOT)); bad += 1
        else:
            os.makedirs(os.path.dirname(dst), exist_ok=True); open(dst, "wb").write(data)
        assets[os.path.basename(old)] = os.path.relpath(dst, ROOT)
    order = json.load(open(os.path.join(ROOT, "front/chat/web/chat.load.json")))["order"]
    for f in order: assets[os.path.basename(f)] = f
    page = open(os.path.join(o.old, "apps/chat/web/index.html"), encoding="utf-8").read()
    tag = re.search(r'<script[^>]*src="chat\.js"[^>]*></script>', page)
    if not tag: sys.exit("the old page has no chat.js script tag")
    pieces = "\n".join(tag.group(0).replace("chat.js", os.path.basename(f)) for f in order)
    page = page[:tag.start()] + pieces + page[tag.end():]
    for name in re.findall(r'(?:src|href)="([^":/]+\.(?:js|css))"', page):
        if name not in assets: print("the page loads " + name + ", which is on no station"); bad += 1
    used = set(re.findall(r'(?:src|href)="([^":/]+\.(?:js|css))"', page))
    out = {"index.html": "front/chat/web/index.html"}; out.update(dict(sorted((k, v) for k, v in assets.items() if k in used)))
    if o.check:
        if open(os.path.join(ROOT, "front/chat/web/index.html"), encoding="utf-8").read() != page: print("front/chat/web/index.html is stale"); bad += 1
        if json.load(open(os.path.join(ROOT, "front/chat/web/assets.json")))["www"] != out: print("assets.json is stale"); bad += 1
        if bad: sys.exit(1)
        print("Chat's web on the map: %d files, page and assets current" % len(out)); return
    open(os.path.join(ROOT, "front/chat/web/index.html"), "w", encoding="utf-8").write(page)
    json.dump({"_doc": "Chat's www/: file name in the app -> where it lives in this repository. Written by tools/place_web.py.", "www": out},
              open(os.path.join(ROOT, "front/chat/web/assets.json"), "w"), indent=1); open(os.path.join(ROOT, "front/chat/web/assets.json"), "a").write("\n")
    print("placed %d files; Chat's page loads %d" % (len(m), len(out)))
if __name__ == "__main__": main()
