#!/usr/bin/env python3
"""The engines: every station belongs to one engine, to the Foundation or to the apps (tools/check/engines.json), and engines
reach each other through their asks only (MeridianEngines in kernel/page/web/meridian-page.js).

  python3 tools/check/engines.py            the engines, their asks and the links that still go around them; writes the baseline
  python3 tools/check/engines.py --check    exit 1 on: a station in no engine or in two, an ask nobody answers or nobody asks,
                                            an answer from another station than ASKS says, or a new link around an engine

A link is a station of one engine that names a station of another in "after" or "web_after", or asks MeridianPage for something
that station hands in. tools/check/engines-baseline.txt lists the links that exist today; the list may only shrink. The
Foundation and the apps are no engines: anyone may stand on the first, and the apps only show things."""
import glob
import json
import os
import re
import sys

import jsdeps

ROOT = jsdeps.ROOT
MAP = os.path.join(ROOT, "tools", "check", "engines.json")
BASE = os.path.join(ROOT, "tools", "check", "engines-baseline.txt")
HEAD = "# links between engines that go around their asks (tools/check/engines.py); this list may only shrink\n"
ASK_ROW = re.compile(r'^\s*"([a-z]+)\.([a-z-]+)": \["([^"]+)", ".*", \d+\],?$', re.M)
ASK_CALL = re.compile(r'MeridianEngines\.(ask|answer|has)\(\s*"([^"]*)",\s*"([^"]*)"')
CTX_CALL = re.compile(r'ctx\.(ask)\(\s*"([^"]*)",\s*"([^"]*)"')


def stations():
    return sorted(os.path.relpath(os.path.dirname(p), ROOT).replace(os.sep, "/") for p in glob.glob(os.path.join(ROOT, "*", "*", "station.json")))


def pages(st):
    for r, ds, fs in os.walk(os.path.join(ROOT, st, "web")):
        ds[:] = [d for d in ds if d not in ("node_modules", "build")]
        for f in sorted(fs):
            if f.endswith((".js", ".html")):
                p = os.path.join(r, f)
                yield os.path.relpath(p, ROOT).replace(os.sep, "/"), open(p, encoding="utf-8").read()


def collect():
    m = json.load(open(MAP, encoding="utf-8"))
    errs, of = [], {}
    for name, l in [(e, [s for part in d["parts"].values() for s in part]) for e, d in m["engines"].items()] + [("foundation", m["foundation"]), ("apps", m["apps"])]:
        for s in l:
            if s in of:
                errs.append("%s is in %s and in %s: a station belongs to one engine" % (s, of[s], name))
            of[s] = name
    have = stations()
    errs += ["%s is in no engine: add it to tools/check/engines.json" % s for s in have if s not in of]
    errs += ["tools/check/engines.json names %s, which does not exist" % s for s in sorted(of) if s not in have]
    page = open(jsdeps.PAGE, encoding="utf-8").read()
    asks = {(a, b): st for a, b, st in ASK_ROW.findall(page)}
    caps = dict(re.findall(r'^\s*"([^"]+)": \["([^"]+)",', page, re.M))
    for (e, a), st in sorted(asks.items()):
        if e not in m["engines"]:
            errs.append("ASKS has %s.%s, but there is no engine %s" % (e, a, e))
        elif of.get(st) != e:
            errs.append("ASKS gives %s.%s to %s, which is not in the %s engine" % (e, a, st, e))
    links, answered, used = {}, set(), {}
    def link(u, o):
        if u in of and o in of and of[u] != of[o] and of[u] in m["engines"] and of[o] in m["engines"]:
            links["%s -> %s" % (u, o)] = (of[u], of[o])
    for s in have:
        for x in jsdeps.deps(s, "after") + jsdeps.deps(s, "web_after"):
            link(s, x)
        for f, text in pages(s):
            if f.startswith("kernel/page/"):
                continue
            for op, cap in jsdeps.CAP_CALL.findall(text):
                if op in ("need", "has") and cap in caps:
                    link(s, caps[cap])
            for op, e, a in ASK_CALL.findall(text) + CTX_CALL.findall(text):
                if (e, a) not in asks:
                    errs.append("%s: MeridianEngines.%s(\"%s\", \"%s\") is not in ASKS (kernel/page)" % (f, op, e, a)); continue
                if op == "answer":
                    answered.add((e, a))
                    if asks[(e, a)] != s:
                        errs.append("%s answers %s.%s, which ASKS gives to %s" % (f, e, a, asks[(e, a)]))
                elif op == "ask" and of.get(s) != e:
                    used.setdefault((e, a), set()).add(s)
    errs += ["nobody answers %s.%s" % k for k in sorted(asks) if k not in answered]
    errs += ["nothing outside the engine asks %s.%s: it is not connected" % k for k in sorted(asks) if k not in used]
    return m, of, errs, links, used


def main():
    m, of, errs, links, used = collect()
    base = [l for l in open(BASE, encoding="utf-8").read().split("\n") if l and not l.startswith("#")] if os.path.isfile(BASE) else []
    if "--check" in sys.argv:
        for l in sorted(set(links) - set(base)):
            errs.append("%s is a new link from %s to %s around the engine: ask it (MeridianEngines.ask), or add the ask it lacks" % ((l,) + links[l]))
        errs += ["the baseline still lists %s, which is gone: run python3 tools/check/engines.py" % l for l in sorted(set(base) - set(links))]
        for e in errs:
            print("engines: " + e)
        sys.exit(1 if errs else 0)
    for e, d in m["engines"].items():
        n = sum(len(p) for p in d["parts"].values())
        out = sum(1 for a, b in links.values() if a == e); into = sum(1 for a, b in links.values() if b == e)
        print("%-10s %2d parts, %2d stations; links around asks: %d out, %d in" % (e, len(d["parts"]), n, out, into))
        for (x, a), by in sorted(used.items()):
            if x == e:
                print("           %s.%s, asked by %s" % (x, a, ", ".join(sorted(by))))
    for e in errs:
        print("engines: " + e)
    print("engines: %d links go around the asks (before: %d)" % (len(links), len(base)))
    open(BASE, "w", encoding="utf-8").write(HEAD + "\n".join(sorted(links)) + "\n")


if __name__ == "__main__":
    main()
