#!/usr/bin/env python3
"""Check every station and write each area's ORDER.

A station is a folder with:
    station.json   what it is (id, name, kind, state, purpose) and what it needs first (after)
    CONTEXT.md     the same in plain words: what it does, inputs, outputs, open questions
    RULES.md       what it must always and never do, and what checks each rule
    TASK.md        its open work, while it is not built
    run            its program (exit 3 = NOTBUILT while it is not written)
    check          says whether it is ready (0) or not
    conf/ data/ log/   its own settings, data and log, nobody else's

The order: a station comes after every station named in its "after" ("name" in its own area, "area/name" in another
area; a station of another area must exist, its order is that area's own). ORDER lists the stations so that each one follows
everything it needs; a loop is an error, because then no order exists.

    python3 tools/check/check.py           check, and rewrite <area>/ORDER
    python3 tools/check/check.py --check   check only; fail if an ORDER is out of date (CI)
"""
import glob, json, re
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
KINDS = {"service", "script", "converter", "store", "endpoint", "rule", "ui", "app"}
STATES = {"planned", "proposed", "merged", "built"}
# every field a station.json may have; a new field is added here on purpose, so a typo ("aftre") is never silently ignored
FIELDS = {"station", "area", "id", "name", "kind", "state", "purpose", "after", "runs", "every_min", "repair", "manual",
          "from", "test_with", "jvm_only", "android", "offers", "commands", "readings", "events", "parameters", "apk", "uses", "home",
          "termux_bundle", "into", "web_after", "probe"}
RUNS = ("always", "on-demand", "daily", "weekly", "core-open", "dormant")
# the only names a station folder may hold (build/ is Gradle's output and is not tracked)
ALLOWED = {"script", "web", "station.json", "CONTEXT.md", "RULES.md", "TASK.md", "run", "check", "conf", "data", "log", "src", "build",
           "golden", "golden.js", "golden.py", "TRANSLATED.md", "test"}
AREA_FILES = ("AGENTS.md", "RULES.md", "ROADMAP.md", "ORDER")


def areas():
    # build: Gradle's own output at the root; native: the Rust workspace (kernel/rust's library), its own rules below
    ignored = {"tools", "gradle", "atlas", "models", "docs", "build", "native", "reports"}
    for a in sorted(os.listdir(ROOT)):
        p = os.path.join(ROOT, a)
        if os.path.isdir(p) and not a.startswith(".") and a not in ignored:
            yield a, p


def main():
    only_check = "--check" in sys.argv
    errs = []
    # the one registry (bus/organism) must say what the stations say
    import subprocess
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "gen", "registry.py"), "--check"], capture_output=True, text=True)
    if r.returncode != 0: errs.append((r.stdout + r.stderr).strip())
    # the port topology (bus/ports/conf/ports.json, the ports' and the router's files) must match its generated copies
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "gen", "genports.py"), "--check"], capture_output=True, text=True)
    if r.returncode != 0: errs.append((r.stdout + r.stderr).strip())
    # the secret shapes (core/secrets/conf/secret-rules.json) must match the page's and Core's generated copies
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "gen", "gensecrets.py"), "--check"], capture_output=True, text=True)
    if r.returncode != 0: errs.append((r.stdout + r.stderr).strip())
    # the pages' hidden coupling (docs/JS_COUPLING.md): no new undeclared call between stations' page code, and the list only shrinks
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "check", "jsdeps.py"), "--check"], capture_output=True, text=True)
    if r.returncode != 0: errs.append((r.stdout + r.stderr).strip())
    # every Java file parses, src/android too (compiled only in an APK build)
    # every repeating job of a page rides the page's one clock (kernel/clock); the list of files with their own timers only shrinks
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "check", "clockuse.py"), "--check"], capture_output=True, text=True)
    if r.returncode != 0: errs.append((r.stdout + r.stderr).strip())
    # every part that can break has a probe for the Board (care/pulse), and the waiting list only shrinks
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "check", "probes.py"), "--check"], capture_output=True, text=True)
    if r.returncode != 0: errs.append((r.stdout + r.stderr).strip())
    # CHANGELOG.md is made from docs/highlights (tools/gen/changelog.py), never written by hand
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "gen", "changelog.py"), "--check"], capture_output=True, text=True)
    if r.returncode != 0: errs.append((r.stdout + r.stderr).strip())
    # every command the owner runs is in COMMANDS.md, made from tools/commands/commands.json, and each script it names exists
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "gen", "commands.py"), "--check"], capture_output=True, text=True)
    if r.returncode != 0: errs.append((r.stdout + r.stderr).strip())
    # what Meridian can do is in CAPABILITIES.md, made from tools/capabilities/capabilities.json; each station it names is built
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "gen", "capabilities.py"), "--check"], capture_output=True, text=True)
    if r.returncode != 0: errs.append((r.stdout + r.stderr).strip())
    # other people's code is credited in NOTICE (the repository is GPL-3.0; their licences stay theirs)
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "check", "notice.py")], capture_output=True, text=True)
    if r.returncode != 0: errs.append((r.stdout + r.stderr).strip())
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "check", "javasyntax.py"), "--check"], capture_output=True, text=True)
    if r.returncode != 0: errs.append((r.stdout + r.stderr).strip())
    # the page's SoC presets are what hardware/cpu-clusters/conf/soc-presets.json gives (tools/gen/gensoc.py)
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "gen", "gensoc.py"), "--check"], capture_output=True, text=True)
    if r.returncode != 0: errs.append((r.stdout + r.stderr).strip())
    # Aurora's manual and her list of every station are what the stations and docs/manual give today (tools/gen/manual.py)
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "gen", "manual.py"), "--check"], capture_output=True, text=True)
    if r.returncode != 0: errs.append((r.stdout + r.stderr).strip())
    # the doctor's read-only steps, as ReadOnlyGuardTest reads them, are what the doctor's code gives today
    r = subprocess.run(["node", os.path.join(ROOT, "tools", "gen", "doctor_steps.js"), "--check"], capture_output=True, text=True)
    if r.returncode != 0: errs.append((r.stdout + r.stderr).strip())
    # the five apps' backup rules and manifest attributes are what core/secrets/conf/backup.json gives (tools/gen/genbackup.py)
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "gen", "genbackup.py"), "--check"], capture_output=True, text=True)
    if r.returncode != 0: errs.append((r.stdout + r.stderr).strip())
    # Parallel's copy of the diagnosis tools is what fixer/diag-tools/script gives today (tools/gen/gendiag.py)
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "gen", "gendiag.py"), "--check"], capture_output=True, text=True)
    if r.returncode != 0: errs.append((r.stdout + r.stderr).strip())
    # each app's header mark is what its launcher art makes (tools/gen/art.py; the launcher layers are there)
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "gen", "art.py"), "--check"], capture_output=True, text=True)
    if r.returncode != 0: errs.append((r.stdout + r.stderr).strip())
    # every app's page starts in a stand-in browser without an error (tools/check/pageload.js: all its scripts, in order)
    for app in ("chat", "core", "gaming", "parallel", "nullcloud"):
        r = subprocess.run(["node", os.path.join(ROOT, "tools", "check", "pageload.js"), app, "--check"], capture_output=True, text=True)
        if r.returncode != 0: errs.append((r.stdout + r.stderr).strip())
    # the station inventory (docs/INVENTORY.md, the counts in each area's CONTEXT.md) is generated from the stations
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "gen", "genstations.py"), "--check"], capture_output=True, text=True)
    if r.returncode != 0: errs.append((r.stdout + r.stderr).strip())
    # Core's Termux bundle: the manifest names every file, and the archive it builds lists exactly those
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "build", "termux_bundle.py"), "--check"], capture_output=True, text=True)
    if r.returncode != 0: errs.append((r.stdout + r.stderr).strip())
    # Core's Boot list: the same port.json, preset.env, model.json and jobs.json the stations own
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "build", "topology_assets.py"), "--check"], capture_output=True, text=True)
    if r.returncode != 0: errs.append((r.stdout + r.stderr).strip())
    # native/: the Rust workspace, the one top-level folder that is code but no area; no Kotlin
    nat = os.path.join(ROOT, "native")
    if os.path.isdir(nat):
        for dp, dn, fn in os.walk(nat):
            dn[:] = [d for d in dn if d != "target" or dp != nat]   # cargo's own output
            for f in fn:
                if f.endswith((".kt", ".kts")): errs.append(os.path.relpath(os.path.join(dp, f), ROOT) + ": native/ holds no Kotlin")
    # each app's workflow builds again only when one of its own inputs changes (.github/workflows/<app>.yml on.push.paths)
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "gen", "ci_paths.py"), "--check"], capture_output=True, text=True)
    if r.returncode != 0: errs.append((r.stdout + r.stderr).strip())
    everywhere = {a + "/" + n for a, ap in areas() for n in os.listdir(ap) if os.path.isfile(os.path.join(ap, n, "station.json"))}
    # layers (tools/check/layers.json): no station needs a station of a higher layer, except the listed, explained ones
    LAY = json.load(open(os.path.join(ROOT, "tools", "check", "layers.json"), encoding="utf-8"))
    def lay(st): return LAY["stations"][st][0] if st in LAY["stations"] else LAY["areas"].get(st.split("/")[0], LAY["default"])
    seen_exc = set()
    for full in sorted(everywhere):
        try:
            m = json.load(open(os.path.join(ROOT, full, "station.json")))
        except Exception:
            continue
        both = [x for f in ("after", "web_after") if isinstance(m.get(f, []), list) for x in m.get(f, [])]
        for x in both:
            if not isinstance(x, str): continue
            dep = x if "/" in x else full.split("/")[0] + "/" + x
            if dep in everywhere and lay(dep) > lay(full):
                key = full + " -> " + dep
                if key in LAY["exceptions"]: seen_exc.add(key)
                else: errs.append("%s needs %s, a higher layer (%d > %d, tools/check/layers.json): the higher side hands in an interface instead" % (full, dep, lay(dep), lay(full)))
    for key in sorted(set(LAY["exceptions"]) - seen_exc):
        errs.append("tools/check/layers.json lists the exception %s, which no longer exists: remove it" % key)
    # a loop that crosses areas (core/x after library/y after core/x) is found here; one inside an area also by its ORDER below
    graph = {}
    for full in everywhere:
        try:
            m = json.load(open(os.path.join(ROOT, full, "station.json")))
        except Exception:
            continue
        a0 = full.split("/")[0]
        graph[full] = [x if "/" in x else a0 + "/" + x for f in ("after", "web_after") for x in m.get(f, []) if isinstance(x, str)]
    state, loops = {}, set()
    def visit(n, path):
        state[n] = 1; path.append(n)
        for x in graph.get(n, []):
            if x not in graph: continue
            if state.get(x) == 1:
                loops.add(" -> ".join(path[path.index(x):] + [x]))
            elif not state.get(x):
                visit(x, path)
        path.pop(); state[n] = 2
    sys.setrecursionlimit(10000)
    for n in sorted(graph):
        if not state.get(n): visit(n, [])
    for l in sorted(loops):
        errs.append("a loop in 'after'/'web_after': " + l)
    for area, ap in areas():
        st = {}
        for f in AREA_FILES[:3]:
            if not os.path.isfile(os.path.join(ap, f)):
                errs.append(area + ": " + f + " missing (python3 tools/gen/scaffold.py fill)")
        for name in sorted(os.listdir(ap)):
            d = os.path.join(ap, name)
            if not os.path.isdir(d):
                if name not in AREA_FILES and name != "CONTEXT.md":
                    errs.append(area + ": not allowed in an area folder: " + name)
                continue
            where = area + "/" + name
            try:
                m = json.load(open(os.path.join(d, "station.json")))
            except Exception as e:
                errs.append(where + ": station.json missing or not JSON (%s)" % e)
                continue
            if m.get("id") != name:
                errs.append(where + ": id is not the folder name")
            if m.get("area") != area:
                errs.append(where + ": area is not " + area)
            if m.get("kind") not in KINDS:
                errs.append(where + ": kind must be one of " + ", ".join(sorted(KINDS)))
            if m.get("runs") not in RUNS:
                errs.append(where + ": runs must be one of " + ", ".join(RUNS))
            if not isinstance(m.get("every_min"), int) or m.get("every_min") < 0:
                errs.append(where + ": every_min must be a whole number of minutes, 0 or more")
            elif m.get("runs") in ("daily", "weekly") and m.get("every_min") == 0:
                errs.append(where + ": runs " + m.get("runs") + " needs every_min")
            for k in ("repair", "manual"):
                if not isinstance(m.get(k), str):
                    errs.append(where + ": " + k + " must be text (\"\" when none)")
            if m.get("state") not in STATES:
                errs.append(where + ": state must be one of " + ", ".join(sorted(STATES)))
            unknown = sorted(set(m) - FIELDS)
            if unknown:
                errs.append(where + ": unknown field(s) in station.json: " + ", ".join(unknown) + " (a new field goes into FIELDS in tools/check/check.py)")
            for fld in ("after", "web_after"):
                if not isinstance(m.get(fld, []), list) or not all(isinstance(a, str) for a in m.get(fld, [])):
                    errs.append(where + ": " + fld + " must be a list of station names")
            if m.get("state") == "merged":
                into = m.get("into")
                if not isinstance(into, str) or not os.path.isfile(os.path.join(ROOT, into, "station.json")):
                    errs.append(where + ": state merged needs \"into\": the area/id of the station it was folded into")
            extra = sorted(set(os.listdir(d)) - ALLOWED)
            if extra:
                errs.append(where + ": not allowed in a station folder: " + ", ".join(extra))
            need = ["CONTEXT.md", "RULES.md", "run", "check"] + (["TASK.md"] if m.get("state") != "built" else [])
            for f in need:
                if not os.path.isfile(os.path.join(d, f)):
                    errs.append(where + ": " + f + " missing")
            for f in ("run", "check"):
                p = os.path.join(d, f)
                if os.path.isfile(p) and not os.access(p, os.X_OK):
                    errs.append(where + ": " + f + " is not executable")
            # built means done: no open-work file, its own rules written, run and check that say what it is
            if m.get("state") == "built":
                if os.path.isfile(os.path.join(d, "TASK.md")):
                    errs.append(where + ": built, but TASK.md (its open work) is still there")
                rp = os.path.join(d, "RULES.md")
                if os.path.isfile(rp):
                    rt = open(rp, encoding="utf-8").read()
                    own = rt.split("## Its own", 1)[1] if "## Its own" in rt else ""
                    if "Written when the station is built" in rt or not re.search(r"Checked by:", own):
                        errs.append(where + ": built, but RULES.md has no rules of its own, each with what checks it")
                for f in ("run", "check"):
                    p = os.path.join(d, f)
                    if os.path.isfile(p) and "NOTBUILT" in open(p, encoding="utf-8", errors="replace").read():
                        errs.append(where + ": built, but its " + f + " script still says NOTBUILT")
            for sub in ("conf", "data", "log"):
                if not os.path.isdir(os.path.join(d, sub)):
                    errs.append(where + ": " + sub + "/ missing")
            st[name] = m
        for name, m in st.items():
            for fld in ("after", "web_after"):
                for a in m.get(fld, []) if isinstance(m.get(fld, []), list) else []:
                    if "/" in a:
                        if a not in everywhere:
                            errs.append("%s/%s: %s names %s, which is not a station" % (area, name, fld, a))
                    elif a not in st:
                        errs.append("%s/%s: %s names %s, which is not a station of %s" % (area, name, fld, a, area))
        # the order: Kahn's algorithm, alphabetical among stations that are ready at the same time
        need = {n: set(a for a in m.get("after", []) if a in st) for n, m in st.items()}
        order, ready = [], sorted(n for n, s in need.items() if not s)
        while ready:
            n = ready.pop(0)
            order.append(n)
            for k, s in need.items():
                if n in s:
                    s.discard(n)
                    if not s and k not in order and k not in ready:
                        ready.append(k)
                        ready.sort()
        if len(order) != len(st):
            errs.append(area + ": a loop in 'after' among " + ", ".join(sorted(set(st) - set(order))))
            continue
        text = "# %s: the order its stations come in (generated by tools/check/check.py; each line needs only lines above it)\n" % area
        text += "".join("%-34s %-9s %s\n" % (n, st[n]["state"], ", ".join(st[n].get("after", [])) or "-") for n in order)
        op = os.path.join(ap, "ORDER")
        old = open(op).read() if os.path.isfile(op) else ""
        if only_check and old != text:
            errs.append(area + ": ORDER is out of date (run python3 tools/check/check.py)")
        elif not only_check:
            open(op, "w").write(text)
    # one class in one place: the same class in two stations would be two copies of one function (and clash in the APK)
    owner = {}
    for _, ap in areas():
        for dp, dn, fn in os.walk(ap):
            if "/build" in dp or "/test/" in dp + "/": continue
            for f in fn:
                if not f.endswith(".java"): continue
                path = os.path.join(dp, f); i = path.find("/java/")
                if i < 0: continue
                cls = path[i + 6:-5].replace("/", ".")
                if cls in owner: errs.append("class " + cls + " is in two places: " + owner[cls] + " and " + path)
                else: owner[cls] = path
    # one engine for each job: no function body is written in two files (tools/check/dups.py)
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "check", "dups.py"), "--check"], capture_output=True, text=True)
    if r.returncode: errs += [l for l in r.stdout.split("\n") if l.startswith("written twice")]
    for e in errs:
        print("error: " + e)
    print("stations ok" if not errs else "%d error(s)" % len(errs))
    sys.exit(1 if errs else 0)


if __name__ == "__main__":
    main()
