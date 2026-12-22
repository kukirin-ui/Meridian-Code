#!/usr/bin/env python3
"""The system map's facts: which engines there are, their parts, what they answer, who asks them, what each app has on its
page and where each part runs. Written from what already says it, never by hand:

  tools/check/engines.json                 the engines, their parts, and the page each one lives on ("page")
  kernel/page/web/meridian-page.js  ASKS   what an engine answers, and who asks it (the calls in the pages' code)
  front/<app>/web/assets.json              which stations' code is on an app's page
  bus/organism/conf/organism.json          a station's name and the app it runs in (tools/gen/registry.py)

  python3 tools/gen/enginemap.py           writes front/shell/web/meridian-enginemap.js
  python3 tools/gen/enginemap.py --check   exit 1 when it is out of date (tools/check/check.py)"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "tools", "check"))
import engines as E  # noqa: E402

OUT = os.path.join(ROOT, "front", "shell", "web", "meridian-enginemap.js")
APPS = ("chat", "core", "gaming", "nullcloud", "parallel")
ROW = re.compile(r'^\s*"([a-z]+)\.([a-z-]+)": \["([^"]+)", "(.*)", \d+\],?$', re.M)
FROM = re.compile(r'(?:MeridianEngines|\bE)\.ask\((?:(?!\.ask\()[\s\S]){0,900}?\bfrom: "([a-z][a-z0-9 -]*)"')


def load(p):
    return json.load(open(os.path.join(ROOT, p), encoding="utf-8"))


def short(t, n=110):
    """an ask's sentence up to its first detail"""
    t = re.split(r"[:;(]", t)[0].strip()
    return t if len(t) <= n else t[:n - 1].rstrip() + "…"


def build():
    m, of, _, _, used = E.collect()
    nodes = {n["id"]: n for n in load("bus/organism/conf/organism.json")["nodes"]}
    names = list(m["engines"])
    page = open(E.jsdeps.PAGE, encoding="utf-8").read()
    asks = [[e, a, short(w), sorted({of[s] for s in used.get((e, a), ()) if of.get(s) in m["engines"] and of[s] != e})] for e, a, _, w in ROW.findall(page)]
    here = {}
    for app in APPS:
        j = load("front/%s/web/assets.json" % app)
        files = list(j.get("www", {}).values()) + list(j.get("include", {}).values())
        here[app] = sorted({"/".join(f.split("/")[:2]) for f in files if f.endswith(".js")} & {s for s in of if of[s] in m["engines"]})
    # the name a caller gives itself ("coder", "model-lab"), and the engine its code belongs to; a name two engines use is left out
    froms = {}
    for s in E.stations():
        for f, text in E.pages(s):
            if f.startswith("kernel/page/") or "MeridianEngines" not in text:
                continue
            for x in FROM.findall(text):
                froms.setdefault(x, set()).add(of.get(s))
    who = {x: list(v)[0] for x, v in froms.items() if len(v) == 1 and list(v)[0] in m["engines"] and x not in names}
    ids = sorted(s for s in of if of[s] in m["engines"])
    return {
        "engines": [{"id": n, "name": n.capitalize(), "what": m["engines"][n]["purpose"], "page": m["engines"][n].get("page") or None,
                     "parts": [[k, v] for k, v in m["engines"][n]["parts"].items()]} for n in names],
        "stations": {s: [nodes[s]["name"], nodes[s]["home"]] for s in ids if s in nodes},
        "asks": asks, "here": here, "from": dict(sorted(who.items())),
    }


def text():
    d = build()
    def j(x):
        return json.dumps(x, ensure_ascii=False, separators=(",", ":"))
    return ("/* The system map's facts. Written by tools/gen/enginemap.py from tools/check/engines.json, the ASKS table, each app's\n"
            "   assets.json and the registry; never edited by hand.\n"
            "   engines: what each does, its parts and the page it lives on; stations: name and the app it runs in; asks: what an\n"
            "   engine answers and which engines ask it; here: the stations whose code is on an app's page; from: a caller's own name\n"
            "   and its engine */\n"
            "(function (W) {\n  \"use strict\";\n  W.MERIDIAN_ENGINE_MAP = {\n    engines: [\n      " + ",\n      ".join(j(e) for e in d["engines"]) + "\n    ],\n"
            "    asks: [\n      " + ",\n      ".join(j(a) for a in d["asks"]) + "\n    ],\n    stations: " + j(d["stations"]) + ",\n    here: " + j(d["here"]) + ",\n    from: " + j(d["from"]) + "\n  };\n})(typeof window === \"undefined\" ? globalThis : window);\n")


if __name__ == "__main__":
    t = text()
    old = open(OUT, encoding="utf-8").read() if os.path.isfile(OUT) else ""
    if "--check" in sys.argv:
        if old != t:
            print("enginemap: out of date: front/shell/web/meridian-enginemap.js (run python3 tools/gen/enginemap.py)")
            sys.exit(1)
    elif old != t:
        open(OUT, "w", encoding="utf-8").write(t)
        print("wrote front/shell/web/meridian-enginemap.js")
