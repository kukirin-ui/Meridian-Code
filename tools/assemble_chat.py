#!/usr/bin/env python3
"""Builds Chat's www/ (what goes into the app) from the map: front/chat/web/assets.json. Usage:
   python3 tools/assemble_chat.py <out dir>                    copy every asset there
   python3 tools/assemble_chat.py <out dir> --compare <clean-meridian>  then compare with the old sources: every file the
       old page (apps/chat/web/index.html) loads, from apps/chat/web or shared/web, must be the same, except chat.js
       (moved as pieces, proven by tools/split_chatjs.js --check and tools/check_chatjs_load.js)"""
import json, os, re, shutil, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
out = sys.argv[1]; www = json.load(open(os.path.join(ROOT, "front/chat/web/assets.json")))["www"]
os.makedirs(out, exist_ok=True)
for name, src in www.items():
    os.makedirs(os.path.dirname(os.path.join(out, name)), exist_ok=True); shutil.copyfile(os.path.join(ROOT, src), os.path.join(out, name))
print("assembled %d files into %s" % (len(www), out))
if "--compare" in sys.argv:
    repo = sys.argv[sys.argv.index("--compare") + 1]
    page = open(os.path.join(repo, "apps/chat/web/index.html"), encoding="utf-8").read()
    def oldfile(n):
        for d in ("apps/chat/web", "shared/web"):
            if os.path.exists(os.path.join(repo, d, n)): return os.path.join(repo, d, n)
        return os.path.join(repo, "apps/chat/web", n)
    loaded = re.findall(r'(?:src|href)="([^":/]+\.(?:js|css))"', page)
    diff = [n for n in loaded if n != "chat.js" and open(oldfile(n), "rb").read() != open(os.path.join(out, n), "rb").read()]
    missing = [n for n in loaded if n != "chat.js" and not os.path.exists(os.path.join(out, n))]
    print("old page loads %d files; differ: %s; missing: %s" % (len(loaded), diff or "none", missing or "none"))
    sys.exit(1 if diff or missing else 0)
