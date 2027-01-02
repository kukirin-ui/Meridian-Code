#!/usr/bin/env python3
"""The repair loop: from an app that fell over to a new APK that no longer does, all on this phone (Termux).

    python3 tools/repair/loop.py start APP [FILE]     the newest crash file of APP in Download (or FILE), and where in the source it happened
    python3 tools/repair/loop.py read FILE FROM TO    lines of the source, as the repair sees it
    python3 tools/repair/loop.py prove FILE           a new test from stdin. It counts only when it FAILS on the source as it is
    python3 tools/repair/loop.py patch                the repair from stdin (a git diff). It counts only when that test and all tests of its station pass
    python3 tools/repair/loop.py build                the one app, unsigned, in ~/mapk/repair
    python3 tools/repair/loop.py sign                 the OWNER signs it, in Termux itself: the key's password is asked here and stays here
    python3 tools/repair/loop.py close WORDS          after the same taps were done again: closed only when the app left no new crash file
    python3 tools/repair/loop.py keep                 the test and the repair as one commit on this phone's branch; nothing is pushed
    python3 tools/repair/loop.py show [--json]        each step, what it proved and how long it took
    python3 tools/repair/loop.py drop                 ends it and removes its copy of the source

No step can be skipped, and nothing is taken on anyone's word: each one is measured here. The work happens in a copy of the
source (a git worktree in ~/.meridian/repair), so a bad repair never touches the real one. A repair may not change the tests
it is judged by, nor Meridian's own tools, checks, signing or release.
"""
import hashlib, json, os, re, shutil, subprocess, sys, time

HOME = os.path.expanduser("~")
ROOT = os.path.realpath(os.path.join(os.path.dirname(__file__), "..", ".."))
BASE = os.environ.get("MERIDIAN_REPAIR_DIR") or os.path.join(HOME, ".meridian", "repair")
DOWNLOAD = os.environ.get("MERIDIAN_DOWNLOAD") or os.path.join(HOME, "storage", "shared", "Download")
APPS = ("core", "chat", "gaming", "parallel", "nullcloud", "glegoo")
STEPS = ("found", "proved", "repaired", "built", "signed", "closed")
SHUT = re.compile(r"^(tools/|\.github/|build\.gradle$|settings\.gradle$|gradle|docs/history/|.*(\.p12|\.jks|\.keystore)$)")


class No(Exception):
    """a step that was not done, with the reason in words"""


def run(args, cwd, stdin=None, seconds=1500, env=None):
    e = dict(os.environ); e.update(env or {})
    try:
        p = subprocess.run(args, cwd=cwd, input=stdin, stdin=None if stdin is not None else subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=seconds, env=e)
    except FileNotFoundError:
        raise No("%s is not on this phone." % args[0])
    except subprocess.TimeoutExpired:
        raise No("%s did not end within %d minutes." % (os.path.basename(args[0]), seconds // 60))
    return p.returncode, p.stdout.decode("utf-8", "replace")


def git(cwd, *a, **k):
    code, out = run(["git", *a], cwd, **k)
    if code:
        raise No("git said: " + out.strip()[-600:])
    return out


# ---- what is known of a repair

def path(*p):
    return os.path.join(BASE, *p)


def load():
    try:
        with open(path("now.json"), encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        raise No("No repair is going on. Begin with: start APP")


def save(s):
    os.makedirs(BASE, exist_ok=True)
    with open(path("now.json.new"), "w", encoding="utf-8") as f:
        json.dump(s, f, indent=1, ensure_ascii=False)
    os.replace(path("now.json.new"), path("now.json"))


def need(s, step):
    i = STEPS.index(step)
    for before in STEPS[:i]:
        if before not in s["steps"]:
            raise No("Not yet: the step “%s” comes first." % before)


def again(s, step):
    """a step begun once more: what it and the later ones proved before no longer holds, also when this try fails"""
    for later in STEPS[STEPS.index(step):]:
        s["steps"].pop(later, None)
    save(s)


def did(s, step, said, t0, **more):
    """a step done; whatever came after it is no longer true"""
    for later in STEPS[STEPS.index(step) + 1:]:
        s["steps"].pop(later, None)
    s["steps"][step] = dict(at=round(time.time()), seconds=round(time.time() - t0, 1), said=said, **more)
    s.pop("no", None)
    save(s)
    print(said)


# ---- the crash

FRAME = re.compile(r"^\s*at ([\w.$]+)\.([\w$<>]+)\(([\w$]+\.java):(\d+)\)", re.M)
PAGE = re.compile(r"\b(?:file:///android_asset/www/|https?://[\w.:-]+/)?([\w-]+\.js):(\d+)(?::\d+)?")


def crash_file(app, given):
    if given:
        f = os.path.realpath(given)
        if not os.path.isfile(f):
            raise No("There is no file " + given)
        return f
    pat = re.compile(r"meridian-%s-crash-(\d{10,16})\.txt$" % re.escape(app))
    have = sorted((int(pat.match(n).group(1)), n) for n in (os.listdir(DOWNLOAD) if os.path.isdir(DOWNLOAD) else []) if pat.match(n))
    if not have:
        raise No("%s has left no crash file in Download. Nothing is broken that this could see." % app)
    return os.path.join(DOWNLOAD, have[-1][1])


def java_at(tree, cls, name):
    """the source file of a class: its package, then the file's name"""
    end = os.path.join(*cls.split("$")[0].split(".")[:-1], name) if "." in cls else name
    for d, sub, files in os.walk(tree):
        sub[:] = [x for x in sub if x not in ("build", "node_modules", ".git", "test", "target")]
        if name in files and os.path.join(d, name).endswith(os.sep + end):
            return os.path.relpath(os.path.join(d, name), tree)
    return None


def page_at(tree, app, name):
    """where a page's script comes from: the app's own assets.json says it"""
    f = os.path.join(tree, "front", app, "web", "assets.json")
    try:
        with open(f, encoding="utf-8") as h:
            www = json.load(h).get("www", {})
    except (OSError, ValueError):
        www = {}
    src = www.get(name)
    return src if isinstance(src, str) and os.path.isfile(os.path.join(tree, src)) else None


def places(tree, app, text):
    """the lines of our own source in the trace, the innermost first; what belongs to Android or Java is left out"""
    out = []
    for m in FRAME.finditer(text):
        p = java_at(tree, m.group(1), m.group(3))
        if p and (p, int(m.group(4))) not in [(x["file"], x["line"]) for x in out]:
            out.append(dict(file=p, line=int(m.group(4)), where=m.group(1).split(".")[-1] + "." + m.group(2)))
    if not out:
        for m in PAGE.finditer(text):
            p = page_at(tree, app, m.group(1))
            if p and (p, int(m.group(2))) not in [(x["file"], x["line"]) for x in out]:
                out.append(dict(file=p, line=int(m.group(2)), where=m.group(1)))
    return out[:12]


def lines(tree, file, a, b):
    f = os.path.realpath(os.path.join(tree, file))
    if not f.startswith(os.path.realpath(tree) + os.sep) or not os.path.isfile(f):
        raise No("There is no such file in the source: " + file)
    with open(f, encoding="utf-8", errors="replace") as h:
        l = h.read().split("\n")
    a, b = max(1, a), min(len(l), max(a, b), a + 400)
    return "\n".join("%5d  %s" % (i, l[i - 1][:400]) for i in range(a, b + 1))


def start(app, given=None):
    t0 = time.time()
    if app not in APPS:
        raise No("Meridian has no app called %s." % app)
    if os.path.exists(path("now.json")):
        s = load()
        if "closed" not in s["steps"]:
            raise No("A repair of %s is still going on (show). End it first: drop" % s["app"])
        drop(quiet=True)
    f = crash_file(app, given)
    with open(f, encoding="utf-8", errors="replace") as h:
        text = h.read(200_000)
    os.makedirs(BASE, exist_ok=True)
    tree = path("tree")
    run(["git", "worktree", "remove", "--force", tree], ROOT)
    run(["git", "worktree", "prune"], ROOT)
    git(ROOT, "worktree", "add", "--detach", tree, "HEAD")
    at = places(tree, app, text)
    version = re.search(r"^Version: ([\w.]+) \((\d+)\)", text, re.M)
    with open(os.path.join(tree, "front", app, "conf", "version.properties"), encoding="utf-8") as h:
        here = re.search(r"^versionName=(\S+)", h.read(), re.M).group(1)
    first = next((l.strip() for l in text.split("\n") if l.strip() and not l.startswith("Version:")), "It stopped.")
    s = dict(app=app, crash=os.path.basename(f), when=round(os.path.getmtime(f)), what=first[:300], places=at, source=git(ROOT, "rev-parse", "HEAD").strip(), version=here, steps={})
    said = "%s fell over: %s" % (app, first[:300])
    if version and version.group(1) != here:
        said += "\nIt was %s, and the source here is %s: the line may have moved." % (version.group(1), here)
    elif not version:
        said += "\nThe file does not say which version it was; the source here is %s." % here
    if at:
        said += "\nIt happened in %s, line %d (%s):\n\n%s" % (at[0]["file"], at[0]["line"], at[0]["where"], lines(tree, at[0]["file"], at[0]["line"] - 8, at[0]["line"] + 6))
        if len(at) > 1:
            said += "\n\nOn the way there: " + ", ".join("%s:%d" % (x["file"], x["line"]) for x in at[1:])
    else:
        said += "\nNo line of Meridian's own source stands in the trace:\n" + text[:3000]
    did(s, "found", said, t0)


# ---- the proof and the repair

def station(file):
    p = file.split("/")
    if len(p) < 4 or ".." in p or file.startswith("/"):
        raise No("A test lies in its station: <area>/<station>/src/test/java/… or <area>/<station>/test/….js")
    return p[0], p[1]


def one(tree, file):
    """runs one test: (passed, words). A test that does not even build proves nothing, and that is said"""
    area, st = station(file)
    if file.endswith(".js"):
        code, out = run(["node", file], tree, seconds=30)
        if code and re.search(r"SyntaxError|Cannot find module", out) and not re.search(r"AssertionError", out):
            raise No("The test itself does not run:\n" + out.strip()[-1500:])
        return code == 0, out.strip()[-1500:]
    cls = re.sub(r"\.java$", "", file.split("/src/test/java/")[1]).replace("/", ".")
    shutil.rmtree(os.path.join(tree, area, st, "build", "test-results"), ignore_errors=True)
    code, out = run(["gradle", "--offline", "-q", ":%s:%s:test" % (area, st), "--tests", cls], tree)
    n, bad, words = results(tree, area, st)
    if n == 0:
        raise No("The test did not run:\n" + "\n".join(l for l in out.split("\n") if "error:" in l or "warning" not in l)[-1500:])
    return bad == 0 and code == 0, words or "%d tests" % n


def results(tree, area, st):
    import xml.etree.ElementTree as E
    d = os.path.join(tree, area, st, "build", "test-results", "test"); n = bad = 0; words = []
    for f in sorted(os.listdir(d)) if os.path.isdir(d) else []:
        if f.endswith(".xml"):
            r = E.parse(os.path.join(d, f)).getroot(); n += int(r.get("tests", 0))
            for c in r.iter("testcase"):
                for x in list(c.findall("failure")) + list(c.findall("error")):
                    bad += 1; words.append("%s: %s" % (c.get("name"), (x.get("message") or x.get("type") or "")[:300]))
    return n, bad, "\n".join(words[:10])


def whole(tree, area, st):
    """all tests of the station: JUnit, and the page's own"""
    said = []
    if os.path.isdir(os.path.join(tree, area, st, "src", "test", "java")):
        shutil.rmtree(os.path.join(tree, area, st, "build", "test-results"), ignore_errors=True)
        code, out = run(["gradle", "--offline", "-q", ":%s:%s:test" % (area, st)], tree)
        n, bad, words = results(tree, area, st)
        if code or bad or not n:
            raise No("The repair breaks something else in %s/%s:\n%s" % (area, st, words or out.strip()[-1500:]))
        said.append("%d Java tests" % n)
    d = os.path.join(tree, area, st, "test"); k = 0
    for f in sorted(os.listdir(d)) if os.path.isdir(d) else []:
        if f.endswith("test.js"):
            code, out = run(["node", os.path.join(area, st, "test", f)], tree, seconds=120)
            if code:
                raise No("The repair breaks something else, %s:\n%s" % (f, out.strip()[-1500:]))
            k += 1
    if k:
        said.append("%d page tests" % k)
    return " and ".join(said)


def prove(file, text):
    t0 = time.time(); s = load(); need(s, "proved"); tree = path("tree"); again(s, "proved")
    area, st = station(file)
    if not re.fullmatch(r"[\w-]+/[\w-]+/(src/test/java/[\w/]+Test\.java|test/[\w-]+test\.js)", file) or not os.path.isfile(os.path.join(tree, area, st, "station.json")):
        raise No("A test lies in its station and its name ends with Test.java or test.js.")
    git(tree, "reset", "-q", "--hard"); git(tree, "clean", "-fdq")
    if os.path.exists(os.path.join(tree, file)):
        raise No("There is a test of that name already. A proof is a new one: no old test is changed for a repair.")
    if not text.strip() or len(text) > 60_000:
        raise No("The test is empty or longer than 60,000 characters.")
    os.makedirs(os.path.dirname(os.path.join(tree, file)), exist_ok=True)
    with open(os.path.join(tree, file), "w", encoding="utf-8") as h:
        h.write(text if text.endswith("\n") else text + "\n")
    passed, words = one(tree, file)
    if passed:
        raise No("The test passes on the source as it is, so it does not show the fault. Nothing was counted.")
    with open(path("proof"), "w", encoding="utf-8") as h:
        h.write(text if text.endswith("\n") else text + "\n")
    did(s, "proved", "The fault is shown: the new test fails on the source as it is.\n" + words, t0, test=file)


def patch(diff):
    t0 = time.time(); s = load(); need(s, "repaired"); tree = path("tree"); test = s["steps"]["proved"]["test"]; again(s, "repaired")
    git(tree, "reset", "-q", "--hard"); git(tree, "clean", "-fdq")
    if not diff.strip() or len(diff) > 300_000:
        raise No("The repair is empty or longer than 300,000 characters.")
    with open(path("repair.diff"), "w", encoding="utf-8") as h:
        h.write(diff if diff.endswith("\n") else diff + "\n")
    code, out = run(["git", "apply", "--check", "--whitespace=nowarn", path("repair.diff")], tree)
    if code:
        raise No("The repair does not fit the source:\n" + out.strip()[-1200:])
    files = [l.split("\t")[2] for l in git(tree, "apply", "--numstat", path("repair.diff")).strip().split("\n") if l.count("\t") == 2]
    for f in files:
        if SHUT.match(f) or f == test or "/src/test/" in f or re.search(r"/test/[^/]+$", f) or ".." in f.split("/"):
            raise No("Not taken: a repair may not touch %s. It changes the source, never what judges it." % f)
    git(tree, "apply", "--whitespace=nowarn", path("repair.diff"))
    links = [f for f in files if os.path.islink(os.path.join(tree, f))]
    if links:
        raise No("Not taken: %s is a link." % links[0])
    os.makedirs(os.path.dirname(os.path.join(tree, test)), exist_ok=True)
    shutil.copyfile(path("proof"), os.path.join(tree, test))
    passed, words = one(tree, test)
    if not passed:
        raise No("The fault is still there:\n" + words)
    touched = sorted({tuple(f.split("/")[:2]) for f in files + [test] if os.path.isfile(os.path.join(tree, *f.split("/")[:2], "station.json"))})
    said = ["%s/%s: %s" % (a, b, whole(tree, a, b) or "no tests of its own") for a, b in touched]
    plus = sum(int(l.split("\t")[0]) for l in git(tree, "apply", "--numstat", "-R", path("repair.diff")).strip().split("\n") if l.split("\t")[0].isdigit())
    did(s, "repaired", "Repaired: the test that failed now passes, and so does everything beside it.\n" + "\n".join(said) + "\nChanged: " + ", ".join(files), t0, files=files, lines=plus)


# ---- the new app

def build():
    t0 = time.time(); s = load(); need(s, "built"); tree = path("tree"); again(s, "built"); out = os.path.join(HOME, "mapk", "repair")
    os.makedirs(out, exist_ok=True)
    apk = os.path.join(out, "meridian-%s-%s-unsigned.apk" % (s["app"], s["version"]))
    if os.path.exists(apk):
        os.remove(apk)
    code, said = run(["sh", "tools/build/phone-build.sh", "app", s["app"], out], tree, seconds=3600)
    if code or not os.path.isfile(apk) or os.path.getmtime(apk) < t0 - 2:
        raise No("The app did not build:\n" + said.strip()[-2000:])
    did(s, "built", "Built on this phone: %s, %.1f MB. Now the owner signs it, in Termux:\n  cd ~/Meridian-Code && python3 tools/repair/loop.py sign" % (os.path.basename(apk), os.path.getsize(apk) / 1e6), t0, apk=apk)


def sign():
    t0 = time.time(); s = load(); need(s, "signed")
    if not sys.stdin.isatty() and not os.environ.get("MERIDIAN_REPAIR_TEST"):
        raise No("Only the owner signs, in Termux itself.")
    try:
        code = subprocess.call(["sh", "tools/sign-app.sh", s["app"], s["steps"]["built"]["apk"]], cwd=ROOT, env=dict(os.environ, MF_DEST=DOWNLOAD))
    except FileNotFoundError:
        raise No("sh is not on this phone.")
    apk = os.path.join(DOWNLOAD, "meridian-%s-%s.apk" % (s["app"], s["version"]))
    if code or not os.path.isfile(apk):
        raise No("It was not signed.")
    did(s, "signed", "Signed by the owner: Download/%s. Next: install it, and do the same taps again." % os.path.basename(apk), t0, apk=apk, sha=hashlib.sha256(open(apk, "rb").read()).hexdigest())
    if shutil.which("termux-open"):
        subprocess.call(["termux-open", apk])


def installed(app):
    """the sha256 of the app as Android has it, or None when this phone does not say"""
    pkg = "com.meridian.shell.gaming" if app == "gaming" else "com.meridian." + app
    if not shutil.which("cmd"):
        return None
    code, out = run(["cmd", "package", "path", pkg], ROOT, seconds=30)
    m = re.search(r"^package:(\S+base\.apk)", out, re.M)
    try:
        with open(m.group(1), "rb") as h:
            return hashlib.sha256(h.read()).hexdigest()
    except (AttributeError, OSError):
        return None


def close(words):
    t0 = time.time(); s = load(); need(s, "closed"); since = s["steps"]["signed"]["at"]
    if not words.strip():
        raise No("Say what was done again in the app.")
    here = installed(s["app"])
    if here and here != s["steps"]["signed"]["sha"]:
        raise No("The %s on this phone is not the repaired one yet. Install Download/%s first." % (s["app"], os.path.basename(s["steps"]["signed"]["apk"])))
    try:
        f = crash_file(s["app"], None)
    except No:
        f = None
    if f and os.path.getmtime(f) > since:
        raise No("It fell over again: %s. The repair is not one yet." % os.path.basename(f))
    did(s, "closed", "Closed. Done again: %s. %s has left no crash file since it was signed.%s" % (words.strip()[:300], s["app"], " The app on the phone is the repaired one." if here else " (Android did not say which build is installed.)"), t0)


def keep():
    s = load(); need(s, "closed")
    if "closed" not in s["steps"]:
        raise No("Not yet: a repair is kept when it was closed on the phone.")
    if git(ROOT, "status", "--porcelain").strip():
        raise No("~/Meridian-Code has changes of its own. Commit or remove them first.")
    test = s["steps"]["proved"]["test"]
    git(ROOT, "apply", "--check", "--whitespace=nowarn", path("repair.diff"))
    git(ROOT, "apply", "--whitespace=nowarn", path("repair.diff"))
    os.makedirs(os.path.dirname(os.path.join(ROOT, test)), exist_ok=True)
    shutil.copyfile(path("proof"), os.path.join(ROOT, test))
    git(ROOT, "add", "--", test, *s["steps"]["repaired"]["files"])
    git(ROOT, "commit", "-q", "-m", "Repair: %s\n\nFound in %s, shown by %s, repaired and tried on the phone.\n\nCo-Authored-By: Claude <noreply@anthropic.com>" % (s["what"][:90], s["crash"], test))
    print("Kept as " + git(ROOT, "log", "-1", "--format=%h %s").strip() + "\nNothing was pushed.")


def drop(quiet=False):
    run(["git", "worktree", "remove", "--force", path("tree")], ROOT)
    run(["git", "worktree", "prune"], ROOT)
    if os.path.exists(path("now.json")):
        os.replace(path("now.json"), path("last.json"))
    if not quiet:
        print("Ended. The real source was not touched.")


NAME = dict(found="The fault is found", proved="A test shows it", repaired="The repair holds", built="The new app is built", signed="The owner signed it", closed="The same taps work")


def show(as_json):
    s = load()
    if as_json:
        print(json.dumps(s, ensure_ascii=False)); return
    print("%s: %s" % (s["app"], s["what"]))
    for k in STEPS:
        d = s["steps"].get(k)
        print("%s  %-22s %s" % ("✓" if d else "·", NAME[k], "%s, %s s" % (time.strftime("%H:%M:%S", time.localtime(d["at"])), d["seconds"]) if d else ""))
    if s.get("no"):
        print("Last time: " + s["no"])


def main(a):
    what = a[0] if a else ""
    try:
        if what == "start" and len(a) in (2, 3): start(*a[1:])
        elif what == "read" and len(a) == 4 and a[2].isdigit() and a[3].isdigit(): load(); print(lines(path("tree"), a[1], int(a[2]), int(a[3])))
        elif what == "prove" and len(a) == 2: prove(a[1], sys.stdin.read())
        elif what == "patch" and len(a) == 1: patch(sys.stdin.read())
        elif what == "build" and len(a) == 1: build()
        elif what == "sign" and len(a) == 1: sign()
        elif what == "close" and len(a) >= 2: close(" ".join(a[1:]))
        elif what == "keep" and len(a) == 1: keep()
        elif what == "show" and len(a) <= 2: show("--json" in a)
        elif what == "drop" and len(a) == 1: drop()
        else: print(__doc__); return 2
        return 0
    except No as e:
        try:
            s = load(); s["no"] = str(e)[:600]; save(s)
        except No:
            pass   # nothing going on to write it to
        print("NO: " + str(e)); return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
