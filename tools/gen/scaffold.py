#!/usr/bin/env python3
"""Make stations, and keep every station and area complete.

    python3 tools/gen/scaffold.py new <area>/<id> --name "..." --kind <kind> --purpose "..." [--after a,b]
    python3 tools/gen/scaffold.py fill          add what is missing to every station and area; never changes or removes a file
    python3 tools/gen/scaffold.py built <area>/<id> --rule "what | checked by" ...
                                           a station whose code and tests are done: state built, its TASK.md gone (its work
                                           is done), run and check say where it is tested, its own rules written

A station gets:
    station.json   what it is, what it needs first (after)
    CONTEXT.md     what it is and how it works
    RULES.md       what it must always and never do, and what checks each rule
    TASK.md        the open work, while the station is not built
    run            start it (exit 3 = not built yet)
    check          start | ready | alive: three separate answers (exit 3 = not built yet)
    conf/ data/ log/

An area gets AGENTS.md (how to work in it), RULES.md (what holds for all its stations) and ROADMAP.md (where it goes).
"""
import argparse, json, os, re, sys

HERE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
KINDS = ("service", "script", "converter", "store", "endpoint", "rule", "ui", "app")
SKIP = ("tools", "gradle", "build", "atlas", "native")

ALL_RULES = [
    ("Uses only the stations named in `after` in station.json.", "Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet)."),
    ("Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.", "tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end)."),
    ("The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.", "this station's tests."),
]
KIND_RULES = {
    "store": ("Every read and write of its data goes through this station; nobody else opens its files or tables.", "not checked yet."),
    "endpoint": ("Starts and stops only through its run script, and declares the RAM it needs and its limit before it starts.", "os/ budget check before start (not built yet)."),
    "service": ("When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.", "os/supervisor (built; wired at the end)."),
    "converter": ("The same input gives the same output: no clock and no randomness unless they are passed in.", "not checked yet (a run-twice test per station)."),
    "rule": ("Changes only through a decision record.", "review (no tool)."),
    "script": ("Running it twice is safe: the second run changes nothing the first did not.", "not checked yet (a run-twice test per station)."),
    "ui": ("Shows readings and sends commands; holds no logic of its own.", "review (no tool)."),
    "app": ("One family app: its manifest, its page and the stations it needs. No second copy of a rule.", "tools/check/check.py (one class in one place) and the app's build."),
}


def write_new(path, text, mode=None):
    if os.path.exists(path): return False
    with open(path, "w") as f: f.write(text)
    if mode: os.chmod(path, mode)
    return True


def tests_of(d):
    out = []
    for root, _, files in os.walk(os.path.join(d, "src", "test")):
        out += sorted(f for f in files if f.endswith(".java"))
    return out


def rules_md(area, sid, m, d):
    o = ["# %s: rules" % m.get("name", sid), "", "What this station must always and never do, and what checks each rule.", "", "## For every station", ""]
    for i, (r, c) in enumerate(ALL_RULES, 1): o.append("%d. %s  \n   Checked by: %s" % (i, r, c))
    kr = KIND_RULES.get(m.get("kind"))
    if kr: o.append("%d. %s  \n   Checked by: %s" % (len(ALL_RULES) + 1, kr[0], kr[1]))
    o += ["", "## Its own", ""]
    t = tests_of(d)
    if m.get("state") == "built" and t:
        o.append("Behaves as its tests say: " + ", ".join(t) + " (gradle :%s:%s:test)." % (area, sid))
    else:
        o.append("Written when the station is built: each rule with the test that checks it.")
    return "\n".join(o) + "\n"


def task_md(area, sid, m):
    found = m.get("found") or []
    n = sum(len(e.get("symbols") or []) for e in found)
    src = ", ".join(sorted({e["path"].split("/")[-1] for e in found})) or "nothing found yet"
    return "\n".join([
        "# %s: open work" % m.get("name", sid), "",
        "State: %s." % m.get("state"), "",
        "1. Write src/ against found/ (%d named parts from %s)." % (n, src),
        "2. Carry its old tests over, and a same-as-old test against answers recorded from the old code.",
        "3. Write its own rules in RULES.md, each with its test.",
        "4. Set state to built in station.json; delete this file.", ""])


def station_files(area, sid, m, d):
    made = []
    for sub in ("conf", "data", "log"):
        os.makedirs(os.path.join(d, sub), exist_ok=True)
        if write_new(os.path.join(d, sub, ".keep"), ""): pass
    if write_new(os.path.join(d, "CONTEXT.md"), "# %s\n\n%s\n\n- Kind: %s · state: %s · after: %s\n" % (m.get("name", sid), m.get("purpose", ""), m.get("kind"), m.get("state"), ", ".join(m.get("after", [])) or "-")): made.append("CONTEXT.md")
    if write_new(os.path.join(d, "RULES.md"), rules_md(area, sid, m, d)): made.append("RULES.md")
    if m.get("state") != "built" and write_new(os.path.join(d, "TASK.md"), task_md(area, sid, m)): made.append("TASK.md")
    if write_new(os.path.join(d, "run"), "#!/bin/sh\n# %s run\necho \"NOTBUILT %s\"\nexit 3\n" % (sid, sid), 0o755): made.append("run")
    if write_new(os.path.join(d, "check"), "#!/bin/sh\n# %s check: start | ready | alive\ncase \"${1:-ready}\" in start|ready|alive) ;; *) echo \"usage: check start|ready|alive\"; exit 2;; esac\necho \"NOTBUILT %s ($1)\"\nexit 3\n" % (sid, sid), 0o755): made.append("check")
    return made


def area_files(area, ap):
    made = []
    names = sorted(n for n in os.listdir(ap) if os.path.isfile(os.path.join(ap, n, "station.json")))
    if write_new(os.path.join(ap, "AGENTS.md"), "# %s: how to work here\n\n- Each folder is one station; its station.json says what it is and what it needs first; ORDER says the order to build them.\n- Before changing a station, read its CONTEXT.md and RULES.md; open work is in its TASK.md.\n- Test one station: gradle :%s:<id>:test. Check every station: python3 tools/check/check.py.\n- New station: python3 tools/gen/scaffold.py new %s/<id> --name ... --kind ... --purpose ...\n" % (area, area, area)): made.append("AGENTS.md")
    if write_new(os.path.join(ap, "RULES.md"), "# %s: rules for every station here\n\nEvery station follows the rules in its own RULES.md; the first ones are the same everywhere (tools/gen/scaffold.py).\nRules that hold for this area as a whole are added here, each with what checks it.\n" % area): made.append("RULES.md")
    if write_new(os.path.join(ap, "ROADMAP.md"), "# %s: where it goes\n\n%d stations. What is built and what comes next: ORDER (generated) and each station's TASK.md.\n" % (area, len(names))): made.append("ROADMAP.md")
    return made


def areas():
    for a in sorted(os.listdir(HERE)):
        p = os.path.join(HERE, a)
        if os.path.isdir(p) and not a.startswith(".") and a not in SKIP: yield a, p


def fill():
    total = 0
    for area, ap in areas():
        m = area_files(area, ap)
        if m: print("%s: %s" % (area, ", ".join(m))); total += len(m)
        for sid in sorted(os.listdir(ap)):
            d = os.path.join(ap, sid); f = os.path.join(d, "station.json")
            if not os.path.isfile(f): continue
            made = station_files(area, sid, json.load(open(f)), d)
            if made: print("%s/%s: %s" % (area, sid, ", ".join(made))); total += len(made)
    print("%d file(s) added" % total)


def new(a):
    area, sid = a.station.split("/", 1)
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", area) or not re.fullmatch(r"[a-z0-9][a-z0-9-]*", sid): sys.exit("area and id: lower case letters, digits and -")
    if a.kind not in KINDS: sys.exit("kind must be one of " + ", ".join(KINDS))
    ap = os.path.join(HERE, area); d = os.path.join(ap, sid)
    if os.path.exists(d): sys.exit(a.station + " exists")
    os.makedirs(d)
    m = {"station": 1, "area": area, "id": sid, "name": a.name, "kind": a.kind, "state": "planned", "purpose": a.purpose,
         "after": [x for x in (a.after or "").split(",") if x], "runs": "on-demand", "every_min": 0, "repair": "", "manual": a.purpose}
    with open(os.path.join(d, "station.json"), "w") as f: f.write(json.dumps(m, indent=1, ensure_ascii=False) + "\n")
    station_files(area, sid, m, d); area_files(area, ap)
    print("made " + a.station + "; run python3 tools/check/check.py")


def built(a):
    area, sid = a.station.split("/", 1); d = os.path.join(HERE, area, sid); f = os.path.join(d, "station.json")
    if not os.path.isfile(f): sys.exit(a.station + " is not a station")
    page = os.path.join(d, "test")
    if not os.path.isdir(os.path.join(d, "src", "test")) and not (os.path.isdir(page) and any(n.endswith("test.js") for n in os.listdir(page))): sys.exit(a.station + " has no tests: it is not built")
    m = json.load(open(f)); m["state"] = "built"
    with open(f, "w") as w: w.write(json.dumps(m, indent=1, ensure_ascii=False) + "\n")
    if os.path.exists(os.path.join(d, "TASK.md")): os.remove(os.path.join(d, "TASK.md"))
    with open(os.path.join(d, "run"), "w") as w: w.write('#!/bin/sh\n# %s run\necho "LIBRARY %s: used inside the system, nothing to run alone"\nexit 0\n' % (sid, sid))
    with open(os.path.join(d, "check"), "w") as w: w.write('#!/bin/sh\n# %s check: start | ready | alive\necho "READY %s: tested (gradle :%s:%s:test)"\nexit 0\n' % (sid, sid, area, sid))
    os.chmod(os.path.join(d, "run"), 0o755); os.chmod(os.path.join(d, "check"), 0o755)
    r = open(os.path.join(d, "RULES.md")).read(); r = r[:r.index("## Its own")] + "## Its own\n\n"
    for i, x in enumerate(a.rule or [], 1):
        what, by = [y.strip() for y in x.split("|", 1)]
        r += "%d. %s  \n   Checked by: %s\n" % (i, what, by)
    with open(os.path.join(d, "RULES.md"), "w") as w: w.write(r)
    print(a.station + " built")


def main():
    ap = argparse.ArgumentParser(); sp = ap.add_subparsers(dest="cmd", required=True)
    b = sp.add_parser("built"); b.add_argument("station"); b.add_argument("--rule", action="append")
    n = sp.add_parser("new"); n.add_argument("station"); n.add_argument("--name", required=True); n.add_argument("--kind", required=True)
    n.add_argument("--purpose", required=True); n.add_argument("--after")
    sp.add_parser("fill")
    a = ap.parse_args()
    fill() if a.cmd == "fill" else built(a) if a.cmd == "built" else new(a)


if __name__ == "__main__":
    main()
