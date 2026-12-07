#!/usr/bin/env python3
"""One app of the old system taken apart, class by class.

    python3 tools/anatomy.py --old <clean-meridian checkout> --app core

For every code file of the app: its lines and units, what its own header says it is (the first sentences of its first
doc comment), how Android reaches it (the manifest: activity, service, provider, receiver, with exported and
permission), who else names it (other files of the whole old repository), its tests, and where slot.py sends it.
Writes atlas/anatomy/<app>.md and <app>.jsonl. Reads only; needs atlas/inventory and atlas/slot.
"""
import argparse, collections, json, os, re, subprocess, sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ATLAS = os.path.join(HERE, "atlas")


def header(text, lang):
    """the first sentences of the first doc comment (or leading comment block)"""
    if lang in ("java", "kotlin", "javascript", "c", "cpp"):
        m = re.search(r"/\*\*?(.*?)\*/", text, re.S)
        if not m: return ""
        body = re.sub(r"(?m)^\s*\*\s?", "", m.group(1))
    elif lang in ("python", "bash"):
        m = re.search(r'"""(.*?)"""', text, re.S)
        body = m.group(1) if m else "\n".join(l.lstrip("# ") for l in text.split("\n")[:12] if l.startswith("#") and not l.startswith("#!"))
    else:
        return ""
    body = re.sub(r"\s+", " ", body).strip()
    parts = re.split(r"(?<=[.!?])\s", body)
    return " ".join(parts[:2])[:400]


def manifest(old, app):
    out = {}
    for root, _, files in os.walk(os.path.join(old, "apps", app)):
        if "build" in root.split(os.sep): continue
        for f in files:
            if f != "AndroidManifest.xml": continue
            s = open(os.path.join(root, f), encoding="utf-8", errors="replace").read()
            pkg = (re.search(r'package="([^"]+)"', s) or [None, ""])[1]
            for m in re.finditer(r"<(activity|activity-alias|service|provider|receiver)\b(.*?)(/>|</\1>)", s, re.S):
                body = m.group(2); n = re.search(r'android:name="([^"]+)"', body)
                if not n: continue
                name = n.group(1); name = pkg + name if name.startswith(".") else name
                attrs = dict(re.findall(r'android:(exported|permission|authorities|foregroundServiceType)="([^"]+)"', body))
                acts = [a.split(".")[-1] for a in re.findall(r'<action android:name="([^"]+)"', body)]
                out[name.split(".")[-1]] = {"kind": m.group(1), "exported": attrs.get("exported", "?"), "permission": attrs.get("permission", ""),
                                            "authorities": attrs.get("authorities", ""), "fgs": attrs.get("foregroundServiceType", ""), "actions": acts}
    return out


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--old", required=True); ap.add_argument("--app", required=True); a = ap.parse_args()
    files = [json.loads(l) for l in open(os.path.join(ATLAS, "inventory", "files.jsonl"))]
    units = collections.defaultdict(list)
    for l in open(os.path.join(ATLAS, "inventory", "units.jsonl")):
        u = json.loads(l)
        if u["top"]: units[u["file"]].append(u)
    slot = {json.loads(l)["path"]: json.loads(l) for l in open(os.path.join(ATLAS, "slot", "files.jsonl"))}
    pre = "apps/%s/" % a.app
    mine = [f for f in files if f["path"].startswith(pre) and f["group"] in ("code", "test") and f["lang"] in ("java", "kotlin", "javascript", "html", "c", "cpp", "python", "bash")]
    comps = manifest(a.old, a.app)
    rows = []
    for f in sorted(mine, key=lambda f: f["path"]):
        text = open(os.path.join(a.old, f["path"]), encoding="utf-8", errors="replace").read()
        cls = os.path.splitext(os.path.basename(f["path"]))[0]
        # who else names this class or file: git grep for the word, outside the file itself and outside the old map
        # Kotlin files hold top-level classes and functions under other names than the file's: those count too
        words = [cls] if f["lang"] == "java" else [os.path.basename(f["path"])]
        if f["lang"] == "kotlin": words = sorted({cls} | {u["name"] for u in units.get(f["path"], []) if u["parent"] is None and len(u["name"]) > 3})
        hits = set()
        for word in words:
            hits.update(subprocess.run(["git", "-C", a.old, "grep", "-lw" if f["lang"] in ("java", "kotlin") else "-lF", word, "--", ".", ":!system/", ":!docs/", ":!*.md"],
                                       capture_output=True, text=True).stdout.split())
        hits = sorted(hits)
        hits = [h for h in hits if h != f["path"]]
        tests = [h for h in hits if "/src/test/" in h or h.startswith("tests/")]
        users = [h for h in hits if h not in tests]
        rows.append({"path": f["path"], "class": cls, "lang": f["lang"], "lines": f["lines"], "units": len(units.get(f["path"], [])),
                     "says": header(text, f["lang"]), "android": comps.get(cls), "users": users, "tests": tests,
                     "to": slot.get(f["path"], {}).get("to"), "group": f["group"]})
    out = os.path.join(ATLAS, "anatomy"); os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, a.app + ".jsonl"), "w") as w:
        for r in rows: w.write(json.dumps(r, ensure_ascii=False) + "\n")
    code = [r for r in rows if r["group"] == "code"]
    o = ["# %s, taken apart" % a.app.capitalize(), "", "Generated by tools/anatomy.py; do not edit.", "",
         "%d code files, %d lines; %d test files. %d parts Android starts (manifest)." % (len(code), sum(r["lines"] for r in code), len(rows) - len(code), len(comps)), "",
         "## What Android starts", "", "| component | kind | exported | permission | started by |", "|---|---|---|---|---|"]
    for n, c in sorted(comps.items()):
        o.append("| %s | %s | %s | %s | %s |" % (n, c["kind"], c["exported"], c["permission"].split(".")[-1] or "-", ", ".join(c["actions"]) or (c["authorities"] or "-")))
    by_dir = collections.defaultdict(list)
    for r in code: by_dir[os.path.dirname(r["path"]).split("/java/")[-1].replace("/", ".") or "."].append(r)
    for d in sorted(by_dir, key=lambda d: -sum(r["lines"] for r in by_dir[d])):
        rs = by_dir[d]
        o += ["", "## %s (%d files, %d lines)" % (d, len(rs), sum(r["lines"] for r in rs)), "", "| class | lines | what its header says | used by | tests | goes to |", "|---|---|---|---|---|---|"]
        for r in sorted(rs, key=lambda r: -r["lines"]):
            users = len(r["users"]); outside = len([u for u in r["users"] if not u.startswith("apps/%s/" % a.app)])
            o.append("| %s%s | %d | %s | %d (%d outside) | %d | %s |" % (r["class"], " (Android)" if r["android"] else "", r["lines"],
                                                                     (r["says"] or "-").replace("|", "/"), users, outside, len(r["tests"]), r["to"] or "-"))
    orphans = [r for r in code if not r["users"] and not r["android"] and r["lang"] in ("java", "kotlin")]
    o += ["", "## Named by nobody (%d)" % len(orphans), "", "Not in the manifest and not named by any other file: dead, or reached only by reflection.", ""]
    o += ["- %s (%d lines)" % (r["path"], r["lines"]) for r in orphans]
    open(os.path.join(out, a.app + ".md"), "w").write("\n".join(o) + "\n")
    print("%s: %d code files, %d lines, %d Android parts, %d named by nobody" % (a.app, len(code), sum(r["lines"] for r in code), len(comps), len(orphans)))


if __name__ == "__main__":
    sys.exit(main())
