#!/usr/bin/env python3
"""Builds Chat's www/ (what goes into the app) from the map: front/chat/web/assets.json. Usage:
   python3 tools/build/assemble_chat.py <out dir>                    copy every asset there
   python3 tools/build/assemble_chat.py <out dir> --compare <clean-meridian>  then compare with the old sources: every file the
       old page (apps/chat/web/index.html) loads, from apps/chat/web or shared/web, must be the same, except chat.js
       (moved as pieces, proven by tools/split_chatjs.js --check and tools/check_chatjs_load.js)"""
import base64, hashlib, json, os, re, shutil, sys
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
args = sys.argv[1:]
if not args or args[0].startswith("-"):
    sys.exit("usage: python3 tools/build/assemble_chat.py <out dir> [--app chat] [--compare <clean-meridian>]")
out = args[0]
app = args[args.index("--app") + 1] if "--app" in args else "chat"
assets = json.load(open(os.path.join(ROOT, "front", app, "web", "assets.json")))
www = assets["www"]; included = assets.get("include", {})
os.makedirs(out, exist_ok=True)
for name, src in www.items():
    os.makedirs(os.path.dirname(os.path.join(out, name)), exist_ok=True); shutil.copyfile(os.path.join(ROOT, src), os.path.join(out, name))

# The page steps of the old tools/assemble.py, for Chat: /*#include x#*/ replaced by the file, meridian-start.js loaded
# before every other script file, every script file accounted for, and the Content-Security-Policy with the SHA-256 of
# each inline script (a page that carries bridges to Termux runs only its own scripts).
INCLUDE = re.compile(r"/\*#include ([\w./-]+)#\*/")
INLINE = re.compile(r"<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)</script>")
CSP_META = re.compile(r'<meta http-equiv="Content-Security-Policy" content="([^"]*)"\s*/?>')
SCRIPT_SRC = re.compile(r'<script[^>]*\bsrc="([^"]+)"')
# Chat's page loads two scripts from inside other files, not from a <script src>. Other apps name theirs in assets.json "lazy".
LAZY = {"skill-trees.js": "meridian-cardrouter.js", "meridian-licenses.js": "index.html"} if app == "chat" else {}
LAZY.update(assets.get("lazy") or {})
START_WATCH = open(os.path.join(ROOT, "front/shell/web/meridian-start.js"), encoding="utf-8").read()
WALK = open(os.path.join(ROOT, "care/walk/web/meridian-walk.js"), encoding="utf-8").read()

def include(m):
    src = included.get(m.group(1)) or www.get(m.group(1))
    if not src: sys.exit("assemble: index.html includes %s, which is not in assets.json" % m.group(1))
    return open(os.path.join(ROOT, src), encoding="utf-8").read().strip()

def watch(html):
    open(os.path.join(out, "meridian-start.js"), "w", encoding="utf-8").write(START_WATCH)
    tag = '<script src="meridian-start.js"></script>'
    if tag not in html:
        m = re.search(r"<script[^>]*\bsrc=", html)
        html = html[:m.start()] + tag + "\n" + html[m.start():] if m else html.replace("</head>", tag + "\n</head>", 1)
    # Self-Test's button walk (care/walk) fences the bridges into Android before any script of the page can take hold of one,
    # so it stands before the first script of all, inline ones too
    open(os.path.join(out, "meridian-walk.js"), "w", encoding="utf-8").write(WALK)
    walk = '<script src="meridian-walk.js"></script>'
    if walk not in html:
        i = html.index("<script"); html = html[:i] + walk + "\n" + html[i:]
    return html

def check_scripts(html):
    loaded, bad = [], []
    # every page of the app, also one only Java opens (the storage move ran 30 s for nothing at every start of three apps:
    # its page loads meridian-clock.js, which they did not carry)
    more = {n: open(os.path.join(out, n), encoding="utf-8").read() for n in www if n.endswith(".html") and n != "index.html" and n not in PAGES}
    for page_name, text in [("index.html", html)] + sorted({**PAGES, **more}.items()):
        here = [s for s in SCRIPT_SRC.findall(text) if not re.match(r"^[a-z]+:", s)]; loaded += here
        bad += ["%s loads %s, which is not in the app" % (page_name, s) for s in here if not os.path.isfile(os.path.join(out, s))]
    for name in sorted(f for f in os.listdir(out) if f.endswith(".js")):
        if name in loaded: continue
        loader = LAZY.get(name)
        if loader:
            text = html if loader == "index.html" else open(os.path.join(out, loader), encoding="utf-8", errors="replace").read() if os.path.isfile(os.path.join(out, loader)) else ""
            if name in text: continue
            bad.append("%s is declared as loaded by %s, which does not name it" % (name, loader)); continue
        bad.append("%s ships but nothing loads it" % name)
    return bad

def csp(html):
    hashes = " ".join("'sha256-%s'" % base64.b64encode(hashlib.sha256(b.encode("utf-8")).digest()).decode() for b in dict.fromkeys(INLINE.findall(html)))
    m = CSP_META.search(html)
    if m:
        if "'unsafe-inline'" not in re.search(r"script-src([^;]*)", m.group(1)).group(1): return html
        rules = re.sub(r"(script-src[^;]*?)\s*'unsafe-inline'", lambda x: x.group(1) + (" " + hashes if hashes else ""), m.group(1))
        return html[:m.start()] + '<meta http-equiv="Content-Security-Policy" content="%s" />' % rules + html[m.end():]
    rules = "; ".join([
        "default-src 'self'",
        "script-src 'self'%s" % (" " + hashes if hashes else ""),
        "style-src 'self' 'unsafe-inline'",                  # style attributes and <style> blocks in every page
        "img-src 'self' data: blob:",                        # inlined art, canvas snapshots, opened photos (meridian-media.js)
        "media-src 'self' data: blob:",                      # opened movies and rendered sound (meridian-media.js)
        "font-src 'self' data:",
        # loopback model and search servers (127.0.0.1 and localhost, any port); Chat's two direct calls: the GitHub
        # API (its GitHub link) and Hugging Face's whoami (checking a token); everything else online goes through Java
        "connect-src 'self' http://127.0.0.1:* http://localhost:* https://api.github.com https://huggingface.co",
        "worker-src 'self' blob:",
        "object-src 'none'", "base-uri 'none'", "frame-src 'none'"])
    return re.sub(r"<head>", '<head>\n<meta http-equiv="Content-Security-Policy" content="%s" />' % rules, html, count=1)

# the app's other pages (assets.json "pages"; Parallel's engine.html, its engines without a screen): their scripts are accounted
# for like index.html's, and they get the same Content-Security-Policy
PAGES = {n: open(os.path.join(out, n), encoding="utf-8").read() for n in assets.get("pages") or []}
for n, text in PAGES.items(): open(os.path.join(out, n), "w", encoding="utf-8").write(csp(text))
page = os.path.join(out, "index.html")
html = watch(INCLUDE.sub(include, open(page, encoding="utf-8").read()))
bad = check_scripts(html)
if bad: sys.exit("assemble: %s:\n  " % app + "\n  ".join(bad))
open(page, "w", encoding="utf-8").write(csp(html))
print("assembled %d files into %s" % (len(www) + 1, out))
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
