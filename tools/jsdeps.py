#!/usr/bin/env python3
"""The pages' hidden coupling: a station's web/*.js calling a function another station's web/*.js defines, without
that station in its "after". The pages are classic scripts sharing one global scope, so the browser never complains;
this is the only place such a dependency becomes visible.

  python3 tools/jsdeps.py            write docs/JS_COUPLING.md and the baseline (tools/jsdeps-baseline.txt)
  python3 tools/jsdeps.py --check    exit 1 when a page gains an undeclared dependency the baseline does not list,
                                     or the baseline lists one that is gone (so the list only shrinks); check.py runs it
  python3 tools/jsdeps.py --declare  add the owner to "after" for every pair that is safe to declare (below), then exit

A pair (user -> owner) is one of:
  declare   safe to write into the user's "after": the owner is not an app page (front/chat ...), it does not make a
            loop, and a lower layer does not reach up (kernel uses only kernel). --declare does exactly these.
  upward    the user calls into an app's own page code (paint, saveX, curChat ... in front/chat), or a station calls a
            higher layer (LAYER below: kernel < library, fixer, lang, bus < device and service areas < agent < front):
            the call has to go through an interface the higher side hands in, not a dependency; kept in the baseline
  loop      declaring it would make a loop in "after": the two stations call each other and need one owner; baseline
  unbuilt   the owner's state is not built (its page code was moved from the old app, its own rewrite is still to come):
            declaring it would mark every station above it blocked in the registry, so it stays visible here instead

Definitions are top-level `function f(`, `var/let/const f =` and `window.MeridianX =`. Uses are calls `f(` and
`MeridianX` outside comments and strings. A name defined in two stations is reported as an error (two copies of one
global: the later script silently wins).
"""
import collections
import glob
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOC = os.path.join(ROOT, "docs", "JS_COUPLING.md")
BASE = os.path.join(ROOT, "tools", "jsdeps-baseline.txt")
APPS = {"front/chat", "front/core", "front/gaming", "front/parallel", "front/nullcloud"}
# who may depend on whom: a station may use its own layer or lower ones. kernel is the shared primitives; library,
# fixer, lang and bus are the knowledge, diagnosis and messaging layers built on them; the device and service areas sit
# above those; agent orchestrates them; front (the pages) is on top and nothing below may reach into it.
LAYER = {"kernel": 0, "library": 1, "fixer": 1, "lang": 1, "bus": 1, "agent": 3, "front": 4}
def layer(st): return LAYER.get(st.split("/")[0], 2)
DEF = re.compile(r"^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(|^(?:var|let|const)\s+([A-Za-z_$][\w$]*)\s*=|"
                 r"(?:window|self|globalThis)\.(Meridian[A-Z]\w*)\s*=(?!=)", re.M)
STRIP = re.compile(r"//[^\n]*|/\*.*?\*/|`(?:\\.|[^`\\])*`|\"(?:\\.|[^\"\\\n])*\"|'(?:\\.|[^'\\\n])*'", re.S)
CALL = re.compile(r"(?<![\w$.])([A-Za-z_$][\w$]*)\s*\(")
NS = re.compile(r"(?<![\w$.])(Meridian[A-Z]\w*)\b")


def station_of(path):
    return "/".join(os.path.relpath(path, ROOT).replace(os.sep, "/").split("/")[:2])


def meta(st):
    return json.load(open(os.path.join(ROOT, st, "station.json"), encoding="utf-8"))


def after(st):
    a = st.split("/")[0]
    return [x if "/" in x else a + "/" + x for x in meta(st).get("after", [])]


_cl = {}
def closure(st):
    if st not in _cl:
        seen, todo = set(), [st]
        while todo:
            s = todo.pop()
            if s in seen or not os.path.isfile(os.path.join(ROOT, s, "station.json")):
                continue
            seen.add(s); todo.extend(after(s))
        _cl[st] = seen
    return _cl[st]


def scan():
    files = sorted(glob.glob(os.path.join(ROOT, "*", "*", "web", "*.js")))
    owner, twice = {}, collections.defaultdict(set)
    for f in files:
        st = station_of(f)
        for m in DEF.finditer(open(f, encoding="utf-8", errors="replace").read()):
            n = m.group(1) or m.group(2) or m.group(3)
            if n in owner and owner[n] != st:
                twice[n].update({owner[n], st})
            owner.setdefault(n, st)
    pairs = collections.defaultdict(set)
    for f in files:
        st = station_of(f)
        t = STRIP.sub(" ", open(f, encoding="utf-8", errors="replace").read())
        for n in set(CALL.findall(t)) | set(NS.findall(t)):
            o = owner.get(n)
            if o and o != st and o not in closure(st):
                pairs[(st, o)].add(n)
    return pairs, twice


def kind(user, own):
    if own in APPS or layer(own) > layer(user):
        return "upward"
    if meta(own).get("state") != "built":
        return "unbuilt"
    if user in closure(own):
        return "loop"
    return "declare"


def render(pairs, twice):
    L = ["# Pages' hidden coupling", "", "Generated by `tools/jsdeps.py`. A station's page code calls a function another station's page code defines, "
         "without that station in its `after`. `tools/check.py` fails when a new one appears; this list may only shrink.", ""]
    if twice:
        L += ["## Defined in two stations (an error)", ""] + ["- `%s`: %s" % (n, ", ".join(sorted(s))) for n, s in sorted(twice.items())] + [""]
    by = collections.defaultdict(list)
    for (u, o), names in sorted(pairs.items()):
        by[kind(u, o)].append((u, o, names))
    L += ["| kind | pairs |", "|---|---:|"] + ["| %s | %d |" % (k, len(by[k])) for k in ("upward", "loop", "unbuilt", "declare")] + [""]
    for k, title in (("upward", "Calls into an app's own page code, or upward"), ("loop", "Would make a loop if declared"),
                     ("unbuilt", "Calls into a station that is not built yet"), ("declare", "Safe to declare (run --declare)")):
        if not by[k]:
            continue
        L += ["## " + title, "", "| user | owner | functions |", "|---|---|---|"]
        L += ["| `%s` | `%s` | %s |" % (u, o, ", ".join(sorted(n))) for u, o, n in by[k]] + [""]
    return "\n".join(L)


def main():
    pairs, twice = scan()
    lines = sorted("%s -> %s" % p for p in pairs)
    text = render(pairs, twice)
    if "--declare" in sys.argv:
        n = 0
        for (u, o) in sorted(pairs):
            if kind(u, o) != "declare":
                continue
            p = os.path.join(ROOT, u, "station.json"); d = json.load(open(p, encoding="utf-8"))
            same = o.split("/")[0] == u.split("/")[0]
            name = o.split("/")[1] if same else o
            if name not in d.get("after", []):
                d.setdefault("after", []).append(name)
                json.dump(d, open(p, "w", encoding="utf-8"), indent=1, ensure_ascii=False); open(p, "a").write("\n")
                _cl.clear(); n += 1
        print("declared %d dependencies; run tools/jsdeps.py again to refresh the baseline" % n)
        return
    if "--check" in sys.argv:
        base = [l for l in open(BASE, encoding="utf-8").read().split("\n") if l and not l.startswith("#")] if os.path.isfile(BASE) else []
        new, gone = sorted(set(lines) - set(base)), sorted(set(base) - set(lines))
        errs = ["page code in %s calls %s without it in after (declare it, or hand the function in)" % tuple(l.split(" -> ")) for l in new]
        errs += ["the baseline still lists %s, which is gone: run python3 tools/jsdeps.py" % l for l in gone]
        errs += ["%s is defined in two stations: %s" % (n, ", ".join(sorted(s))) for n, s in sorted(twice.items())]
        cur = open(DOC, encoding="utf-8").read() if os.path.isfile(DOC) else None
        if cur != text:
            errs.append("docs/JS_COUPLING.md is out of date: run python3 tools/jsdeps.py")
        for e in errs:
            print("jsdeps: " + e)
        sys.exit(1 if errs else 0)
    os.makedirs(os.path.dirname(DOC), exist_ok=True)
    open(DOC, "w", encoding="utf-8").write(text)
    open(BASE, "w", encoding="utf-8").write("# undeclared page dependencies that exist today (tools/jsdeps.py); this list may only shrink\n" + "\n".join(lines) + "\n")
    print("jsdeps: %d undeclared pairs, %d names defined twice" % (len(lines), len(twice)))


if __name__ == "__main__":
    main()
