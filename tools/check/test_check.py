#!/usr/bin/env python3
"""Negative tests for tools/check/check.py: each case breaks one rule in a throwaway copy of the repository and expects
check.py --check to fail with that rule's message. A checker that never fails proves nothing.

  python3 tools/check/test_check.py      exit 0 when every case is caught (CI runs it)

The copy is a git worktree of HEAD plus the working tree's tracked changes, so the cases run against what is being committed.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# the copy has no node_modules (not tracked): the page analysis (tools/check/jsgraph.js) takes this repository's
os.environ.setdefault("MERIDIAN_NODE_MODULES", os.path.join(ROOT, "tools", "node_modules"))


def sh(args, cwd, check=True):
    return subprocess.run(args, cwd=cwd, capture_output=True, text=True, check=check)


def write_file(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, "w", encoding="utf-8").write(text)


def rust_without_toolchain(root):
    """Core builds the Rust core but core.yml loses its Rust step. Works whether kernel/rust exists or not: a stand-in
    station (a copy of kernel/tasks) is made only when there is none, and Core needs it only when it does not already"""
    rust = os.path.join(root, "kernel", "rust")
    if not os.path.isdir(rust):
        shutil.copytree(os.path.join(root, "kernel", "tasks"), rust)
        edit_json(os.path.join(rust, "station.json"), lambda d: d.update(id="rust", name="Rust core"))
    edit_json(os.path.join(root, "front", "core", "station.json"),
              lambda d: None if "kernel/rust" in d["after"] else d["after"].append("kernel/rust"))
    drop_step(os.path.join(root, ".github", "workflows", "core.yml"), "sh tools/build/rust-toolchain.sh")


def drop_step(path, marker):
    """removes the whole workflow step (from its "- " line to the next step) whose lines hold marker"""
    lines = open(path, encoding="utf-8").read().split("\n")
    at = next(i for i, l in enumerate(lines) if marker in l)
    start = max(i for i in range(at + 1) if lines[i].lstrip().startswith("- "))
    indent = len(lines[start]) - len(lines[start].lstrip())
    end = at + 1
    while end < len(lines) and lines[end].strip() and len(lines[end]) - len(lines[end].lstrip()) > indent:
        end += 1
    open(path, "w", encoding="utf-8").write("\n".join(lines[:start] + lines[end:]))


def drop_line(path, line):
    text = open(path, encoding="utf-8").read()
    assert line + "\n" in text, line
    open(path, "w", encoding="utf-8").write(text.replace(line + "\n", "", 1))


def edit_json(path, change):
    d = json.load(open(path))
    change(d)
    json.dump(d, open(path, "w"), indent=1, ensure_ascii=False)


def swap(path, old, new):
    text = open(path, encoding="utf-8").read()
    open(path, "w", encoding="utf-8").write(text.replace(old, new))


def first_built(root, area):
    for n in sorted(os.listdir(os.path.join(root, area))):
        p = os.path.join(root, area, n, "station.json")
        if os.path.isfile(p) and json.load(open(p)).get("state") == "built":
            return area + "/" + n
    raise SystemExit("no built station in " + area)


def pillow_missing():
    """tools/gen/art.py checks the launcher marks' pixels only with Pillow; without it the check says ART SKIP"""
    try:
        import PIL  # noqa: F401
        return None
    except Exception:
        return "Pillow is not installed: pkg install python-pillow (Termux) or pip install pillow"


def cases(root):
    a = first_built(root, "kernel")          # a station that others need
    b = first_built(root, "library")
    a_id, b_id = a.split("/")[1], b.split("/")[1]

    def dup_class():
        src = None
        for dp, _, fn in os.walk(os.path.join(root, a, "src", "main", "java")):
            for f in fn:
                if f.endswith(".java"):
                    src = os.path.join(dp, f); break
            if src: break
        rel = os.path.relpath(src, os.path.join(root, a, "src", "main", "java"))
        dst = os.path.join(root, b, "src", "main", "java", rel)
        os.makedirs(os.path.dirname(dst), exist_ok=True); shutil.copy(src, dst)

    return [
        ("diagnosis tools copy is old", lambda: open(os.path.join(root, "fixer", "diag-tools", "script", "monitor.py"), "a").write("\n# changed\n"), "meridian-diag-tools.js is not what fixer/diag-tools/script gives"),
        ("an app's header mark is not its launcher art", lambda: __import__("shutil").copyfile(os.path.join(root, "front", "theme", "web", "img", "apps", "core.webp"), os.path.join(root, "front", "theme", "web", "img", "apps", "chat.webp")), "chat.webp is not what its launcher art makes", pillow_missing),
        ("backup copies a folder", lambda: open(os.path.join(root, "front", "chat", "src", "android", "res", "xml", "backup_rules.xml"), "a").write('<!-- <include domain="file" path="." /> -->'), "is not what core/secrets/conf/backup.json gives"),
        ("backup switched off in a manifest", lambda: swap(os.path.join(root, "front", "core", "src", "android", "AndroidManifest.xml"), 'android:allowBackup="true"', 'android:allowBackup="false"'), "the manifest's backup attributes"),
        ("unknown state", lambda: edit_json(os.path.join(root, a, "station.json"), lambda d: d.update(state="finished")), "state must be one of"),
        ("unknown kind", lambda: edit_json(os.path.join(root, a, "station.json"), lambda d: d.update(kind="thing")), "kind must be one of"),
        ("unknown field", lambda: edit_json(os.path.join(root, a, "station.json"), lambda d: d.update(aftre=[])), "unknown field(s) in station.json: aftre"),
        ("after names nothing", lambda: edit_json(os.path.join(root, b, "station.json"), lambda d: d["after"].append("kernel/no-such")), "which is not a station"),
        ("after is not a list", lambda: edit_json(os.path.join(root, b, "station.json"), lambda d: d.update(after="kernel/json")), "after must be a list"),
        ("loop across areas", lambda: (edit_json(os.path.join(root, a, "station.json"), lambda d: d["after"].append(b)),
                                       edit_json(os.path.join(root, b, "station.json"), lambda d: d["after"].append(a))), "a loop in 'after'"),
        ("merged without into", lambda: edit_json(os.path.join(root, b, "station.json"), lambda d: d.update(state="merged")), "state merged needs"),
        ("merged into nothing", lambda: edit_json(os.path.join(root, b, "station.json"), lambda d: d.update(state="merged", into="library/no-such")), "state merged needs"),
        ("id is not the folder", lambda: edit_json(os.path.join(root, a, "station.json"), lambda d: d.update(id=a_id + "-x")), "id is not the folder name"),
        ("class in two places", dup_class, "is in two places"),
        ("stale ORDER", lambda: open(os.path.join(root, "kernel", "ORDER"), "a").write("x\n"), "ORDER is out of date"),
        ("a stale CONTEXT header", lambda: swap(os.path.join(root, b, "CONTEXT.md"), "- Kind:", "- Kind: (old)"), "CONTEXT.md header is out of date"),
        ("an area's station list edited by hand", lambda: open(os.path.join(root, "kernel", "CONTEXT.md"), "a").write("- [`gone`](gone/CONTEXT.md) (service, built): x\n"), "CONTEXT.md station list is out of date"),
        ("stale inventory", lambda: edit_json(os.path.join(root, b, "station.json"), lambda d: d.update(state="planned")), "inventory: out of date"),
        ("missing run script", lambda: os.remove(os.path.join(root, b, "run")), "run missing"),
        ("built with open work left", lambda: open(os.path.join(root, b, "TASK.md"), "w").write("# open work\n"), "built, but TASK.md"),
        ("built without its own rules", lambda: open(os.path.join(root, b, "RULES.md"), "w").write("# rules\n\n## Its own\n\nnothing yet\n"), "has no rules of its own"),
        ("built with a NOTBUILT check", lambda: open(os.path.join(root, b, "check"), "a").write('echo "NOTBUILT x"\n'), "still says NOTBUILT"),
        ("a page needs a name nothing defines", lambda: open(os.path.join(root, KT), "a").write("\nfunction zzProbe() { return zzNoSuchName(); }\n"), "which nothing in the page defines"),
        ("a page reaches up into its app", lambda: open(os.path.join(root, KT), "a").write("\nfunction zzUp() { return paintPage(); }\n"), "which is wrong (upward)"),
        ("a page asks for a capability nobody hands in", lambda: open(os.path.join(root, KT), "a").write('\nfunction zzAsk() { return MeridianPage.need("app.go") && MeridianPage.need("zz.nothing"); }\n'), "not a capability in kernel/page CAPS"),
        ("a page dependency is not declared", lambda: edit_json(os.path.join(root, "engine", "fit", "station.json"), lambda d: d.update(web_after=d["web_after"][1:])), "not in web_after"),
        ("web_after names what the page does not need", lambda: edit_json(os.path.join(root, "hardware", "cpu-clusters", "station.json"), lambda d: d.update(web_after=["kernel/json"])), "which its page does not need"),
        ("a page stops at start-up", lambda: open(os.path.join(root, KT), "a").write("\nthrow new Error('zz start-up');\n"), "stops at start-up"),
        # the Run engine's one public entry (engines.json): only that global, only its listed functions, only while it is documented
        ("an engine goes past another's public entry", lambda: open(os.path.join(root, "library", "card-search", "web", "meridian-cards.js"), "a").write("\nfunction zzDoor() { return termuxRun('true'); }\n"), "library/card-search -> phone/termux-jobs is a new link"),
        ("a public entry's unlisted function is used", lambda: open(os.path.join(root, "library", "card-search", "web", "meridian-cards.js"), "a").write("\nfunction zzDoor() { return MeridianJobs.zzHidden(); }\n"), "MeridianJobs.zzHidden, which the head of its file does not list"),
        ("a public entry nobody documents", lambda: swap(os.path.join(root, "phone", "termux-jobs", "web", "meridian-jobs.js"), "   window.MeridianJobs\n", "\n"), "the entry phone/termux-jobs is not documented"),
        ("a public entry in another engine's name", lambda: edit_json(os.path.join(root, "tools", "check", "engines.json"), lambda d: d["engines"]["models"].update(entry={"phone/files": {"file": "phone/files/web/x.js", "name": "X", "why": "x"}})), "the entry phone/files of the models engine is not in"),
        ("a dependency points up the layers", lambda: edit_json(os.path.join(root, a, "station.json"), lambda d: d["after"].append("front/shell")), "a higher layer"),
        ("stray file in a station", lambda: open(os.path.join(root, b, "notes.txt"), "w").write("x"), "not allowed in a station folder"),
        ("a function written twice", lambda: [open(os.path.join(root, "kernel", d, "src", "main", "java", "meridian", "kernel", d, c + ".java"), "w").write(TWICE % (d, c)) for d, c in (("text", "ZzA"), ("json", "ZzB"))], "written twice: twice"),
        ("a stale atlas", lambda: edit_json(os.path.join(root, "bus", "organism", "conf", "atlas.json"), lambda d: d["areas"]["care"].update(what="changed")), "docs/ATLAS.md is stale"),
        ("a stale workflow filter", lambda: drop_line(os.path.join(root, ".github", "workflows", "gaming.yml"), "      - 'front/gaming/**'"), "ci_paths: out of date"),
        ("Kotlin in native/", lambda: write_file(os.path.join(root, "native", "crates", "x", "Bad.kt"), "class Bad\n"), "native/ holds no Kotlin"),
        ("an app builds the Rust core but its workflow sets up no Rust", lambda: rust_without_toolchain(root), "does not run sh tools/build/rust-toolchain.sh"),
    ]


KT = os.path.join("kernel", "text", "web", "chat-kernel-text.js")   # a script every Chat page loads
TWICE = ("package meridian.kernel.%s;\n\nfinal class %s {\n    static int twice(int[] a) {\n        int total = 0;\n        java.util.Set<Integer> seen = new java.util.HashSet<>();\n"
         "        for (int x : a) {\n            if (!seen.add(x)) continue;\n            total += x * 2 + 1;\n        }\n        int spread = a.length > 0 ? a[0] - a[a.length - 1] : 0, middle = a.length > 2 ? a[a.length / 2] : 0;\n        return total + seen.size() * 3 + spread * 7 + middle * 11 + (total > 1000 ? 1 : 0);\n    }\n}\n")


def say(text):
    print(text, flush=True)   # shown as it comes, also through a pipe


def main():
    """The cases run in several copies at once. Each case is first judged by check.py --fast (its own rules and the quick
    checkers); only when the wanted message is not there do the slow checkers run too."""
    tmp = tempfile.mkdtemp(prefix="meridian-check-")
    copies = max(1, min(4, (os.cpu_count() or 2) // 2))
    trees = [os.path.join(tmp, "repo%d" % i) for i in range(copies)]
    diff = sh(["git", "diff", "HEAD", "--binary"], ROOT).stdout
    untracked = [x for x in sh(["git", "ls-files", "--others", "--exclude-standard"], ROOT).stdout.split("\n") if x]

    def sync(wt):
        """the copy = HEAD + the working tree's tracked changes + its new files"""
        if diff:
            p = subprocess.run(["git", "apply", "--whitespace=nowarn", "-"], cwd=wt, input=diff, text=True, capture_output=True)
            if p.returncode != 0: raise SystemExit("could not copy the working tree's changes: " + p.stderr)
        for f in untracked:
            os.makedirs(os.path.dirname(os.path.join(wt, f)), exist_ok=True)
            shutil.copy2(os.path.join(ROOT, f), os.path.join(wt, f))

    def check(wt, *more):
        return subprocess.run([sys.executable, os.path.join(wt, "tools", "check", "check.py"), "--check"] + list(more), cwd=wt, capture_output=True, text=True)

    names = [c[0] for c in cases(ROOT)]
    todo, lock, result = list(range(len(names))), threading.Lock(), {"bad": 0, "skipped": 0, "done": 0}

    def work(wt):
        while True:
            with lock:
                if not todo: return
                i = todo.pop(0)
            case = cases(wt)[i]; name, breakit, want = case[:3]
            missing = case[3]() if len(case) > 3 else None
            if missing:
                # the rule's own checker skips without this tool (and says so), so the case cannot be judged here
                line = "skipped " + name + "  (" + missing + ")"
            else:
                breakit()
                r = check(wt, "--fast"); out = r.stdout + r.stderr
                if r.returncode == 0 or want not in out: r = check(wt); out = r.stdout + r.stderr
                ok = r.returncode != 0 and want in out
                line = ("caught  " if ok else "MISSED  ") + name + ("" if ok else "  (exit %d, wanted %r)\n%s" % (r.returncode, want, out[-600:]))
                sh(["git", "checkout", "--", "."], wt); sh(["git", "clean", "-fdq"], wt)
                sync(wt)
            with lock:
                result["done"] += 1; result["bad"] += line.startswith("MISSED"); result["skipped"] += line.startswith("skipped")
                say("%2d/%d %s" % (result["done"], len(names), line))
    try:
        for wt in trees:
            sh(["git", "worktree", "add", "--detach", wt, "HEAD"], ROOT); sync(wt)
        say("the checker's own test: %d broken copies, each must be caught (%d at a time)" % (len(names), copies))
        base = check(trees[0])
        if base.returncode != 0:
            raise SystemExit("the unbroken copy already fails, so no case can be judged:\n" + base.stdout + base.stderr)
        with ThreadPoolExecutor(max_workers=copies) as pool:
            for f in [pool.submit(work, wt) for wt in trees]: f.result()
        bad, skipped = result["bad"], result["skipped"]
        say(("%d case(s) missed" % bad if bad else "every case caught") + (", %d skipped (see above)" % skipped if skipped else ""))
        sys.exit(1 if bad else 0)
    finally:
        for wt in trees: subprocess.run(["git", "worktree", "remove", "--force", wt], cwd=ROOT, capture_output=True)
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
