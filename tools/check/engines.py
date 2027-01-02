#!/usr/bin/env python3
"""The engines: every station belongs to one engine, to the Foundation or to the apps (tools/check/engines.json), and engines
reach each other through their asks only (MeridianEngines in kernel/page/web/meridian-page.js).

  python3 tools/check/engines.py            the engines, their asks and the links that still go around them; writes the baseline
  python3 tools/check/engines.py --check    exit 1 on: a station in no engine or in two, an ask nobody answers or nobody asks,
                                            an answer from another station than ASKS says, or a new link around an engine

A link is a station of one engine that names a station of another in "after" or "web_after", or asks MeridianPage for something
that station hands in. An engine may name one public entry of one of its stations ("entry" in engines.json: the file, the
one global it defines, and why an ask cannot carry it). A page that uses nothing of that station but that global, and of it
only the functions the file's own header lists, comes in by the door and is no link; every other name of the station still is
one, and so is a Java dependency ("after"), except on care/pulse by a station with a "probe" of its own. tools/check/engines-baseline.txt lists the links that exist today; the list may only shrink. The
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
CORE_ASKS = os.path.join(ROOT, "front", "core", "src", "android", "java", "com", "meridian", "core", "CoreAsks.java")
CORE_ANSWER = re.compile(r'\.local\("([a-z]+)\.([a-z-]+)"')
SCRIPT_CALL = re.compile(r'MeridianEngines\.(script|model)\(')   # run.script and run.model in their short form (kernel/page)
CTX_CALL = re.compile(r'ctx\.(ask)\(\s*"([^"]*)",\s*"([^"]*)"')

# Core's Java hands an ask to the app that has the engine (AskLine.DESK or AskLine.answer, peer/online OnlineApi): engine("aurora.tools", ...)
JAVA_ASK = re.compile(r'\bengine\("([a-z]+)\.([a-z-]+)",')

# Aurora's plan (voice/aurora meridian-plan.js) asks the engines by its table: each row "engine.ask": { what: ... } is one she asks
PLAN_ROW = re.compile(r'^    "([a-z]+)\.([a-z-]+)": \{ what:', re.M)


def stations():
    return sorted(os.path.relpath(os.path.dirname(p), ROOT).replace(os.sep, "/") for p in glob.glob(os.path.join(ROOT, "*", "*", "station.json")))


def pages(st):
    for r, ds, fs in os.walk(os.path.join(ROOT, st, "web")):
        ds[:] = [d for d in ds if d not in ("node_modules", "build")]
        for f in sorted(fs):
            if f.endswith((".js", ".html")):
                p = os.path.join(r, f)
                yield os.path.relpath(p, ROOT).replace(os.sep, "/"), open(p, encoding="utf-8").read()


def entries(m, of):
    """the declared public entries: station -> (its global, the functions its file's header lists)"""
    out, errs = {}, []
    for e, d in m["engines"].items():
        for st, x in d.get("entry", {}).items():
            p = os.path.join(ROOT, x.get("file", ""))
            text = open(p, encoding="utf-8").read() if os.path.isfile(p) else ""
            head, name = text.split("*/")[0], x.get("name", "")
            if of.get(st) != e or not x.get("file", "").startswith(st + "/web/"):
                errs.append("the entry %s of the %s engine is not in a web file of a station of that engine" % (st, e)); continue
            if not name or not re.search(r"^\s*(?:W|window)\.%s = \{" % re.escape(name or "-"), text, re.M):
                errs.append("the entry %s: %s does not define %s" % (st, x["file"], name or "its global")); continue
            if "window." + name not in head or not str(x.get("why", "")).strip():
                errs.append("the entry %s is not documented: the head of %s has to list window.%s, and engines.json has to say why no ask carries it" % (st, x["file"], name)); continue
            made = set(re.findall(r"\b(\w+):", re.search(r"^\s*(?:W|window)\.%s = \{([^}]*)\}" % re.escape(name), text, re.M).group(1)))
            out[st] = (name, {f for f in made if re.search(r"\b%s\b" % f, head)})
    return out, errs


def by_the_door(entry, graph, have):
    """the (user, station) pairs whose page uses only the entry of that station; a function its header does not list is an error"""
    used, errs = {}, []
    for d in graph.values():
        for x in d["edges"]:
            if x["owner"] in entry and x["user"] != x["owner"]:
                used.setdefault((x["user"], x["owner"]), set()).add(x["name"])
    ok = {k for k, names in used.items() if names == {entry[k[1]][0]} and k[1] not in jsdeps.deps(k[0], "after")}
    for u, o in sorted(ok):
        name, funcs = entry[o]
        for f, text in pages(u):
            for fn in sorted(set(re.findall(r"\b%s\.(\w+)" % name, text)) - funcs):
                errs.append("%s uses %s.%s, which the head of its file does not list" % (f, name, fn))
    return ok, errs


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
    entry, more = entries(m, of); errs += more
    door, more = by_the_door(entry, jsdeps.graph(), have) if entry else (set(), []); errs += more
    links, answered, used, connected = {}, set(), {}, set()
    def link(u, o):
        if (u, o) in door:
            return
        if u in of and o in of and of[u] != of[o] and of[u] in m["engines"] and of[o] in m["engines"]:
            links["%s -> %s" % (u, o)] = (of[u], of[o])
    # what a page really uses, name by name: "web_after" alone hides a use that comes through a third station's declaration
    for d in jsdeps.graph().values():
        for x in d["edges"]:
            link(x["user"], x["owner"])
    for s in have:
        for x in jsdeps.deps(s, "after") + jsdeps.deps(s, "web_after"):
            if x == "care/pulse" and "probe" in json.load(open(os.path.join(ROOT, s, "station.json"), encoding="utf-8")):
                continue   # a station's own look for the Board (station.json "probe") is how the assurance engine is told a state
            link(s, x)
        for p in glob.glob(os.path.join(ROOT, s, "src", "android", "java", "**", "*.java"), recursive=True):
            java = open(p, encoding="utf-8").read()
            for e, a in JAVA_ASK.findall(java) if "AskLine.DESK" in java or "AskLine.answer(" in java else []:
                if (e, a) in asks:
                    connected.add((e, a))
                else:
                    errs.append("%s: Core asks %s.%s, which is not in ASKS (kernel/page)" % (os.path.relpath(p, ROOT), e, a))
        for f, text in pages(s):
            if f.startswith("kernel/page/"):
                continue
            for op, cap in jsdeps.CAP_CALL.findall(text):
                if op in ("need", "has") and cap in caps:
                    link(s, caps[cap])
            if f.endswith("/meridian-plan.js"):
                for e, a in PLAN_ROW.findall(text):
                    if (e, a) in asks and of.get(s) != e:
                        used.setdefault((e, a), set()).add(s)
            for op, e, a in ASK_CALL.findall(text) + CTX_CALL.findall(text) + [("ask", "run", a) for a in SCRIPT_CALL.findall(text)]:
                if (e, a) not in asks:
                    errs.append("%s: MeridianEngines.%s(\"%s\", \"%s\") is not in ASKS (kernel/page)" % (f, op, e, a)); continue
                if op == "answer":
                    answered.add((e, a))
                    if asks[(e, a)] != s:
                        errs.append("%s answers %s.%s, which ASKS gives to %s" % (f, e, a, asks[(e, a)]))
                elif op == "ask" and s != asks[(e, a)]:
                    connected.add((e, a))
                if op == "ask" and of.get(s) != e:
                    used.setdefault((e, a), set()).add(s)
    # what Core answers by itself (bus/ports AskDesk, CoreAsks): the one answerer of an ask whose station answers nothing on a page
    for e, a in CORE_ANSWER.findall(open(CORE_ASKS, encoding="utf-8").read()):
        if (e, a) in asks and not any("MeridianEngines.answer(" in t for _, t in pages(asks[(e, a)])):
            answered.add((e, a))
    errs += ["nobody answers %s.%s" % k for k in sorted(asks) if k not in answered]
    errs += ["nothing but the station that answers it asks %s.%s: it is not connected" % k for k in sorted(asks) if k not in used and k not in connected]
    collect.door = sorted("%s -> %s" % (u, o) for u, o in door if of.get(u) in m["engines"] and of.get(u) != of.get(o))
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
    for l in collect.door:
        print("engines: %s, by its public entry" % l)
    for e in errs:
        print("engines: " + e)
    print("engines: %d links go around the asks (before: %d)" % (len(links), len(base)))
    open(BASE, "w", encoding="utf-8").write(HEAD + "\n".join(sorted(links)) + "\n")


if __name__ == "__main__":
    main()
