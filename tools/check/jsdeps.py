#!/usr/bin/env python3
"""The pages' dependencies between stations, as the browser sees them (tools/check/jsgraph.js: a scope analysis of every script
each app's index.html loads, in one global scope per app).

  python3 tools/check/jsdeps.py            write docs/JS_COUPLING.md and the baseline (tools/check/jsdeps-baseline.txt)
  python3 tools/check/jsdeps.py --check    exit 1 on: a name nothing defines that a page needs (a ReferenceError waiting), a
                                     global two stations define, a page dependency missing from web_after, or a wrong
                                     dependency (upward, a loop) that the baseline does not list; the baseline only shrinks
  python3 tools/check/jsdeps.py --declare  write every legal missing dependency into the user's "web_after", then exit

A use of another station's global (user -> owner) is
  hard      the page needs it: a call, a read or a write of the name (a missing one throws, or inside try { } silently
            switches the feature off)
  soft      the page checks first (typeof X, window.X): the owner is an optional part; it degrades, it never breaks
A hard use is legal when the owner is in the user's after/web_after (directly or further down), the owner is not an app's
own page (front/chat ...), it is not a higher layer (tools/check/layers.json) and declaring it makes no loop. Otherwise it is
  upward    the user needs an app's own page code or a higher layer: the higher side has to hand it in (a slot)
  loop      the two need each other: one of them has to own it
A soft use of a higher station is an optional hook the higher side may fill; it is listed, not an error.

"web_after" is the page's own dependency list. "after" is the Java one (the build closure, the registry): a page that
calls a station's page code does not make its Java need that station, so the two are kept apart.
"""
import collections
import glob
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DOC = os.path.join(ROOT, "docs", "JS_COUPLING.md")
BASE = os.path.join(ROOT, "tools", "check", "jsdeps-baseline.txt")
APPS = {"front/chat", "front/core", "front/gaming", "front/parallel", "front/nullcloud"}
LAYERS = json.load(open(os.path.join(ROOT, "tools", "check", "layers.json"), encoding="utf-8"))


def layer(st):
    if st in LAYERS["stations"]:
        return LAYERS["stations"][st][0]
    return LAYERS["areas"].get(st.split("/")[0], LAYERS["default"])


def meta(st):
    p = os.path.join(ROOT, st, "station.json")
    return json.load(open(p, encoding="utf-8")) if os.path.isfile(p) else {}


def deps(st, field):
    a = st.split("/")[0]
    return [x if "/" in x else a + "/" + x for x in meta(st).get(field, []) if isinstance(x, str)]


_cl = {}
def closure(st):
    """everything st's page may use: its after and web_after, all the way down"""
    if st not in _cl:
        seen, todo = set(), [st]
        while todo:
            s = todo.pop()
            if s in seen or not os.path.isfile(os.path.join(ROOT, s, "station.json")):
                continue
            seen.add(s)
            todo.extend(deps(s, "after") + deps(s, "web_after"))
        _cl[st] = seen
    return _cl[st]


_jc = {}
def java_closure(st):
    """what st's "after" alone reaches (the Java graph)"""
    if st not in _jc:
        seen, todo = set(), [st]
        while todo:
            s = todo.pop()
            if s in seen or not os.path.isfile(os.path.join(ROOT, s, "station.json")):
                continue
            seen.add(s)
            todo.extend(deps(s, "after"))
        _jc[st] = seen
    return _jc[st]


def wanted_web_after(g):
    """web_after as it has to be: every station whose page code this station's page uses (also a guarded use: the feature
    works with it, so it is a dependency like any other), when the use is legal, unless its Java "after" already reaches
    it. Nothing else: an entry no page needs is stale."""
    stations = sorted(os.path.relpath(os.path.dirname(p), ROOT).replace(os.sep, "/") for p in glob.glob(os.path.join(ROOT, "*", "*", "station.json")))
    out = {}
    for st in stations:
        hard = _need_hard.get(st, set())
        w = sorted(o for o in hard | _need_soft.get(st, set()) if o != st and o not in java_closure(st) and kind(st, o, o not in hard) == "declare")
        a = st.split("/")[0]
        out[st] = [o.split("/")[1] if o.split("/")[0] == a else o for o in w]
    return out


def graph():
    env = dict(os.environ)
    r = subprocess.run(["node", os.path.join(ROOT, "tools", "check", "jsgraph.js")], capture_output=True, text=True, env=env)
    if r.returncode != 0:
        sys.exit("jsdeps: tools/check/jsgraph.js failed (npm ci --prefix tools installs acorn, eslint-scope and globals):\n" + r.stderr[-2000:])
    return json.loads(r.stdout)


_need_hard, _need_soft = {}, {}   # station -> the stations its page uses (set by collect): a loop of several uses is found too
def reaches(a, b, soft=False):
    """a reaches b through after and the pages' uses (the guarded ones too when soft)"""
    seen, todo = set(), [a]
    while todo:
        s = todo.pop()
        if s == b:
            return True
        if s in seen:
            continue
        seen.add(s)
        todo.extend(deps(s, "after") + sorted(_need_hard.get(s, ())) + (sorted(_need_soft.get(s, ())) if soft else []))
    return False


def kind(user, own, soft=False):
    """a hard use is a loop when the owner reaches the user through after and the hard uses; a guarded use when it does
    through any use at all (so in a loop of a hard and a guarded use, the guarded one is the one to turn around)"""
    if own in APPS or layer(own) > layer(user):
        return "upward"
    if reaches(own, user, soft):
        return "loop"
    return "declare"


def collect(g):
    hard = collections.defaultdict(lambda: collections.defaultdict(set))   # (user, owner) -> name -> {app}
    soft = collections.defaultdict(lambda: collections.defaultdict(set))
    unresolved, twice, parse = [], [], []
    # the host contract: a name every app's own index.html defines (MERIDIAN_APP ...) or its host runtime file (the family
    # shell's mfConfirm, in jsgraph's HOST_FILES, which every page includes in its own inline block). A
    # station's page may rely on it like on a browser built-in: whichever app loads the page provides it.
    hosts = [set(d.get("host", [])) for app, d in g.items() if app != "core" and "/" not in app]
    contract = set.intersection(*hosts) if hosts else set()
    _need_hard.clear(); _need_soft.clear()
    edges = []
    for app, d in sorted(g.items()):
        for s in d["scripts"]:
            if s["error"]:
                parse.append("%s: %s does not parse: %s" % (app, s["file"], s["error"]))
        for m in d["missing"]:
            parse.append("%s: index.html loads %s, which assets.json does not name" % (app, m))
        for t in d["twice"]:
            twice.append("%s: %s is declared by %s and again by %s (the later script silently wins)" % (app, t["name"], t["first"], t["again"]))
        for x in d["unresolved"]:
            if x["hard"]:
                unresolved.append("%s: %s:%d uses %s, which nothing in the page defines%s" % (app, x["file"], x["line"], x["name"], " (inside try: the feature is silently off)" if x["caught"] else " (a ReferenceError when it runs)"))
        for e in d["edges"]:
            if e["name"] in contract and (e["owner"] in APPS or e.get("defFile") in d.get("hostFiles", [])):
                continue
            edges.append((app, e))
            if e["owner"] not in APPS and layer(e["owner"]) <= layer(e["user"]):
                (_need_hard if e["hard"] else _need_soft).setdefault(e["user"], set()).add(e["owner"])
    hard_pairs = set((e["user"], e["owner"]) for app, e in edges if e["hard"])
    for app, e in edges:
        u, o = e["user"], e["owner"]
        is_soft = (u, o) not in hard_pairs
        if kind(u, o, is_soft) == "declare":
            continue
        (soft if is_soft else hard)[(u, o)][e["name"]].add(app)
    collect.contract = sorted(contract)
    return hard, soft, unresolved, twice, parse


PAGE = os.path.join(ROOT, "kernel", "page", "web", "meridian-page.js")
CAP_CALL = re.compile(r'MeridianPage\.(provide|need|has|stub|unstub)\(\s*"([^"]*)"')


def caps(g):
    """kernel/page's capabilities: every literal provide/need/has/stub/unstub is a name in CAPS; a provide comes from the
    station CAPS names ("app" = each app's own page or front/chat-kit); everything asked for is handed in by some app."""
    table = dict(re.findall(r'^\s*"([^"]+)": \["([^"]+)",', open(PAGE, encoding="utf-8").read(), re.M))
    errs, provided, asked, by = [], set(), {}, collections.defaultdict(set)
    seen = set()
    for app, d in sorted(g.items()):
        for sc in d["scripts"]:
            f = sc["file"]
            if (f, app) in seen or f.startswith("kernel/page/") or not f.endswith(".js") and not f.endswith(".html"):
                continue
            seen.add((f, app))
            text = open(os.path.join(ROOT, f), encoding="utf-8").read()
            for m in CAP_CALL.finditer(text):
                op, cap = m.group(1), m.group(2)
                where = "%s:%d" % (f, text.count("\n", 0, m.start()) + 1)
                if cap not in table:
                    errs.append("%s: MeridianPage.%s(\"%s\"): not a capability in kernel/page CAPS" % (where, op, cap)); continue
                if op == "provide":
                    owner, st = table[cap], sc["station"]
                    ok = st == owner or owner == "app" and (st in APPS or st == "front/chat-kit")
                    if not ok:
                        errs.append("%s: hands in %s, which CAPS gives to %s" % (where, cap, owner))
                    provided.add(cap); by[cap].add(app.replace("front/", ""))
                elif op in ("need", "has"):
                    asked.setdefault(cap, where)
    errs += ["%s: asks for %s, which no app hands in" % (w, c) for c, w in sorted(asked.items()) if c not in provided]
    errs = sorted(set(errs))
    caps.table, caps.by = table, by
    return errs


def render(hard, soft, unresolved, twice, parse):
    by = collections.defaultdict(list)
    for (u, o), names in sorted(hard.items()):
        by[kind(u, o)].append((u, o, names))
    sk = collections.defaultdict(list)
    for (u, o), names in sorted(soft.items()):
        sk[kind(u, o, True)].append((u, o, names))
    L = ["# The pages' dependencies between stations", "",
         "Generated by `tools/check/jsdeps.py` from `tools/check/jsgraph.js`, a scope analysis of every script each app loads (the way the "
         "browser runs them: one global scope per app). `tools/check/check.py` fails on anything in the first three sections, on a "
         "missing `web_after` that is legal to declare, and on a new wrong dependency; the wrong ones listed here may only go.", ""]
    L += ["| | count |", "|---|---:|",
          "| names a page needs that nothing defines | %d |" % len(unresolved),
          "| globals two stations declare | %d |" % len(twice),
          "| scripts that do not parse or are not listed | %d |" % len(parse),
          "| wrong: upward (station pairs) | %d |" % len(by["upward"]),
          "| wrong: loop (station pairs) | %d |" % len(by["loop"]),
          "| missing from web_after, legal (station pairs) | %d |" % len(by["declare"]),
          "| optional hooks: a guarded use of a higher station (pairs) | %d |" % len(soft),
          "| capabilities a higher part hands in (`kernel/page`) | %d |" % len(getattr(caps, "table", {})), "",
          "The host contract (names every app's own index.html defines, so a station's page may rely on them like on a browser "
          "built-in): " + (", ".join("`%s`" % n for n in getattr(collect, "contract", [])) or "none") + ".", ""]
    for title, rows in (("Names a page needs that nothing defines", unresolved), ("Globals two stations declare", twice), ("Scripts", parse)):
        if rows:
            L += ["## " + title, ""] + ["- " + r for r in rows] + [""]
    def table(k, title, note):
        if not by[k]:
            return []
        out = ["## " + title, "", note, "", "| user | owner | names (app) |", "|---|---|---|"]
        for u, o, names in by[k]:
            out.append("| `%s` | `%s` | %s |" % (u, o, ", ".join("%s%s" % (n, "" if apps == {"chat"} else " (" + ",".join(sorted(apps)) + ")") for n, apps in sorted(names.items()))))
        return out + [""]
    L += table("upward", "Wrong: upward", "The user needs an app's own page code or a higher layer. The higher side hands it in (a slot it fills), or the name moves down to its owner.")
    L += table("loop", "Wrong: loop", "The two stations need each other. One of them owns the name; the other gets it handed in.")
    L += table("declare", "Missing from web_after (run --declare)", "Legal, but not declared.")
    if getattr(caps, "table", None):
        L += ["## Capabilities handed in (`kernel/page/web/meridian-page.js`)", "",
              "Where a lower part needs a higher one (Chat's windows for the engine's pages, an app's own screen for the theme and "
              "the shell), the higher part hands it in with `MeridianPage.provide(cap, getter)` and the lower part asks "
              "`MeridianPage.need(cap)`: no dependency upwards. `--check` fails on a name not in CAPS, a provide from another "
              "station, and a name nobody hands in.", "", "| capability | handed in by | apps that hand it in |", "|---|---|---|"]
        L += ["| `%s` | `%s` | %s |" % (c, o, ", ".join(sorted(caps.by.get(c, []))) or "none") for c, o in sorted(caps.table.items())] + [""]
    if soft:
        L += ["## Optional hooks", "", "A station's page checks for a higher station's global before it uses it (`typeof X`, `window.X`): it works without it.", "",
              "| user | owner | names |", "|---|---|---|"]
        L += ["| `%s` | `%s` | %s |" % (u, o, ", ".join(sorted(n))) for (u, o), n in sorted(soft.items())] + [""]
    return "\n".join(L)


def main():
    g = graph()
    hard, soft, unresolved, twice, parse = collect(g)
    cap_errs = caps(g)
    wrong = sorted(["%s -> %s" % p for p in hard if kind(*p) in ("upward", "loop")] + ["%s -> %s (guarded)" % p for p in soft])
    if "--declare" in sys.argv:
        n = 0
        for st, w in sorted(wanted_web_after(g).items()):
            p = os.path.join(ROOT, st, "station.json"); d = json.load(open(p, encoding="utf-8"))
            if d.get("web_after", []) == w:
                continue
            if w:
                keys = [k for k in d if k != "web_after"]
                at = keys.index("after") + 1 if "after" in keys else len(keys)
                keys.insert(at, "web_after"); d["web_after"] = w; d = {k: d[k] for k in keys}
            else:
                d.pop("web_after", None)
            json.dump(d, open(p, "w", encoding="utf-8"), indent=1, ensure_ascii=False); open(p, "a").write("\n")
            n += 1
        _cl.clear()
        print("wrote web_after in %d stations; run tools/check/jsdeps.py again to refresh the record" % n)
        return
    text = render(hard, soft, unresolved, twice, parse)
    if "--check" in sys.argv:
        base = [l for l in open(BASE, encoding="utf-8").read().split("\n") if l and not l.startswith("#")] if os.path.isfile(BASE) else []
        errs = list(unresolved) + list(twice) + list(parse) + cap_errs
        errs += ["page code in %s needs %s and it is not in web_after: run python3 tools/check/jsdeps.py --declare" % p for p in sorted(hard) if kind(*p) == "declare"]
        for st, w in sorted(wanted_web_after(g).items()):
            have = meta(st).get("web_after", [])
            if have != w:
                stale = sorted(set(have) - set(w))
                if stale:
                    errs.append("%s: web_after names %s, which its page does not need (or its after already reaches): run python3 tools/check/jsdeps.py --declare" % (st, ", ".join(stale)))
                missing = sorted(set(w) - set(have))
                if missing:
                    errs.append("%s: its page needs %s and it is not in web_after: run python3 tools/check/jsdeps.py --declare" % (st, ", ".join(missing)))
                elif not stale:
                    errs.append("%s: web_after is not in order: run python3 tools/check/jsdeps.py --declare" % st)
        def why(p):
            u, o = p.split(" -> ")
            if o.endswith(" (guarded)"):
                return "page code in %s checks for %s's global before it uses it, which is wrong (a guarded upward use): %s hands it in (kernel/page), or the name moves down to its owner" % (u, o[:-10], o[:-10])
            return "page code in %s uses %s, which is wrong (%s): the owner hands it in (kernel/page), or the name moves to the station that owns it" % (u, o, kind(u, o))
        errs += [why(p) for p in sorted(set(wrong) - set(base))]
        errs += ["the baseline still lists %s, which is gone: run python3 tools/check/jsdeps.py" % l for l in sorted(set(base) - set(wrong))]
        cur = open(DOC, encoding="utf-8").read() if os.path.isfile(DOC) else None
        if cur != text:
            errs.append("docs/JS_COUPLING.md is out of date: run python3 tools/check/jsdeps.py")
        for e in errs:
            print("jsdeps: " + e)
        sys.exit(1 if errs else 0)
    os.makedirs(os.path.dirname(DOC), exist_ok=True)
    open(DOC, "w", encoding="utf-8").write(text)
    open(BASE, "w", encoding="utf-8").write("# wrong page dependencies (upward, loops) that exist today (tools/check/jsdeps.py); this list may only shrink\n" + "\n".join(wrong) + "\n")
    for e in cap_errs:
        print("jsdeps: " + e)
    print("jsdeps: %d wrong (upward or loop) station pairs, %d of them guarded uses, %d undefined names, %d declared twice, %d capability errors"
          % (len(wrong), len(soft), len(unresolved), len(twice), len(cap_errs)))


if __name__ == "__main__":
    main()
