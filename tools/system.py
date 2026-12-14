#!/usr/bin/env python3
"""The whole system, checked: atlas/system.json against the old code (Clean-Meridian) and this repo's folders.

    python3 tools/system.py --old <clean-meridian>            check, write atlas/SYSTEM.md
    python3 tools/system.py --old <clean-meridian> --make     also make every missing function's station folder (planned)

Checks: every native function an old app exposed to its page (by name), every old web file and every Core class is placed
in exactly one function (a web file split between functions says "(part)" at each place); every placement exists in the
old code; every station folder in a module is a function of the map. Exit 1 when something is off.
"""
import argparse, json, os, re, subprocess, sys, collections

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
THIRD = ("com/k2fsa/", "io/github/muntashirakon/")


def old_items(old):
    methods, web, classes = set(), set(), set()
    apps = os.path.join(old, "apps")
    for app in os.listdir(apps):
        for root, _, fs in os.walk(os.path.join(apps, app)):
            if "/build/" in root + "/" or "/img/" in root + "/" or "/node_modules/" in root: continue
            for f in fs:
                p = os.path.join(root, f); rel = os.path.relpath(p, apps)
                if f.endswith(".smali"):
                    s = open(p, errors="ignore").read()
                    for m in re.finditer(r"\.method public (?:final )?(\w+)\([^)]*\)[^\n]*\n(?:(?!\.end method).)*?Landroid/webkit/JavascriptInterface;", s, re.S): methods.add(m.group(1))
                elif f.endswith((".java", ".kt")):
                    s = open(p, errors="ignore").read()
                    for m in re.finditer(r"@JavascriptInterface\s+(?:public\s+)?(?:fun\s+|[\w<>\[\]]+\s+)(\w+)\s*\(", s): methods.add(m.group(1))
                    if app == "core" and "/src/main/java/" in p and not any(t in p for t in THIRD):
                        c = re.sub(r"^.*/src/main/java/(com|app)/meridian/core/", "", p)
                        if c.startswith("com/meridian/hub/") or "/meridian/hub/" in p: c = "hub/" + os.path.basename(p)
                        classes.add(c.rsplit(".", 1)[0])
                if rel.split("/")[1:2] == ["web"] and (f.endswith(".js") or f == "index.html") and not f.endswith(".min.js"): web.add(rel)
    sw = os.path.join(old, "shared", "web")   # the web code every app loads: one place each, like the apps' own
    if os.path.isdir(sw):
        for f in sorted(os.listdir(sw)):
            if f.endswith(".js") and not f.endswith(".min.js"): web.add("shared/" + f)
    return methods, web, classes


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--old", required=True); ap.add_argument("--make", action="store_true"); a = ap.parse_args()
    sysm = json.load(open(os.path.join(HERE, "atlas", "system.json")))
    methods, web, classes = old_items(a.old)
    placed = collections.defaultdict(list); errs = []
    for mod, mv in sysm["modules"].items():
        for fn, fv in mv["functions"].items():
            where = mod + "/" + fn
            for m in fv.get("methods", []):
                part = m.endswith(" (part)"); placed[("method", m.replace(" (part)", ""))].append((where, part))
            for w in fv.get("web", []):
                part = w.endswith(" (part)"); placed[("web", w.replace(" (part)", ""))].append((where, part))
            for c in fv.get("classes", []): placed[("class", c)].append((where, False))
    def expand(kind, name):
        if kind == "class" and name.endswith("/*"): return [c for c in classes if c.startswith(name[:-1])]
        return [name]
    have = {("method", m) for m in methods} | {("web", w) for w in web} | {("class", c) for c in classes}
    covered = collections.defaultdict(list)
    for (kind, name), wh in placed.items():
        names = expand(kind, name)
        if not any((kind, n) in have for n in names): errs.append("placed but not in the old code: %s %s (%s)" % (kind, name, ", ".join(w for w, _ in wh)))
        for n in names: covered[(kind, n)] += wh
    for item in sorted(have):
        wh = covered.get(item, [])
        if not wh: errs.append("not placed: %s %s" % item)
        elif len(wh) > 1 and not all(p for _, p in wh): errs.append("placed twice: %s %s -> %s" % (item[0], item[1], ", ".join(w for w, _ in wh)))
    # folders
    states = {}
    for mod, mv in sysm["modules"].items():
        d = os.path.join(HERE, mod)
        for fn in mv["functions"]:
            f = os.path.join(d, fn, "station.json")
            if os.path.isfile(f): states[mod + "/" + fn] = json.load(open(f)).get("state", "?")
            elif a.make:
                subprocess.run([sys.executable, os.path.join(HERE, "tools", "gen", "scaffold.py"), "new", mod + "/" + fn, "--name", fn.replace("-", " ").capitalize(), "--kind", "service", "--purpose", mv["what"].split(":")[0] + ": " + fn.replace("-", " ") + "."], check=True, stdout=subprocess.DEVNULL)
                states[mod + "/" + fn] = "planned"
            else: states[mod + "/" + fn] = "missing"
        if os.path.isdir(d):
            for x in sorted(os.listdir(d)):
                if os.path.isfile(os.path.join(d, x, "station.json")) and x not in mv["functions"]: errs.append("station not in the map: %s/%s" % (mod, x))
    for x in sorted(os.listdir(HERE)):
        if os.path.isfile(os.path.join(HERE, x, "ORDER")) and x not in sysm["modules"]: errs.append("area not in the map: " + x)
    incat = collections.Counter(m for c in sysm.get("categories", {}).values() for m in c["modules"])
    for m in sysm["modules"]:
        if incat[m] != 1: errs.append("module %s is in %d categories (must be in exactly one)" % (m, incat[m]))
    # the picture
    o = ["# The system", "", "Generated by tools/system.py from atlas/system.json, checked against the old code. Do not edit by hand.", "",
         "Old code placed: %d native functions the apps exposed, %d web files, %d Core classes; %d problems." % (len(methods), len(web), len(classes), len(errs)), ""]
    cnt = collections.Counter(states.values())
    o.append("Functions: %d (%s)." % (len(states), ", ".join("%d %s" % (v, k) for k, v in sorted(cnt.items()))))
    o.append("")
    for cid, cv in sysm["categories"].items():
      o.append("# %s (%s)" % (cv["name"], cid)); o.append(""); o.append(cv["what"]); o.append("")
      for mod in cv["modules"]:
        mv = sysm["modules"][mod]
        o.append("## %s" % mod); o.append(""); o.append(mv["what"]); o.append("")
        for fn, fv in mv["functions"].items():
            src = []
            if fv.get("methods"): src.append("native: " + ", ".join(fv["methods"]))
            if fv.get("web"): src.append("web: " + ", ".join(w.split("/")[-1] for w in fv["web"]))
            if fv.get("classes"): src.append("Core: " + ", ".join(c.split("/")[-1] for c in fv["classes"]))
            o.append("- **%s** (%s)%s" % (fn, states[mod + "/" + fn], ("  \n  " + "; ".join(src)) if src else ""))
        o.append("")
    if errs: o += ["## Problems", ""] + ["- " + e for e in errs] + [""]
    open(os.path.join(HERE, "atlas", "SYSTEM.md"), "w").write("\n".join(o))
    for e in errs: print(e)
    print("%d functions (%s); old: %d native, %d web, %d classes; %d problem(s)" % (len(states), ", ".join("%d %s" % (v, k) for k, v in sorted(cnt.items())), len(methods), len(web), len(classes), len(errs)))
    sys.exit(1 if errs else 0)


if __name__ == "__main__":
    main()
