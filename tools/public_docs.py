#!/usr/bin/env python3
"""tools/public_docs.py: what the family says about itself in public agrees with the code and with the newest release.

The version, the sizes, the checksums and the counts stood by hand in the README, the releases README, the website and the
repositories' descriptions, and each release left some of them behind (4.0.7 was still in thirteen places after 4.0.8 was
out). Now nothing of it is written by hand:

  the newest release   docs/public/release.json (version, date, each APK's size and SHA-256), read from GitHub after a release
  the counts           facts(): counted from this repository (stations, knowledge cards, languages, kinds of errors, ..)
  the words            docs/public/words.json: the descriptions, and what must not be said any more ("stale")

    python3 tools/public_docs.py --check            README.md and docs/public agree (tools/check/check.py runs this)
    python3 tools/public_docs.py --write            puts them right here
    python3 tools/public_docs.py --release v4.0.8   reads that release from GitHub into docs/public/release.json
    python3 tools/public_docs.py --releases DIR     the clone of meridian-releases (the old place): its README
    python3 tools/public_docs.py --site DIR         the clone of meridian-site: its pages
    python3 tools/public_docs.py --about            prints each repository's description, one "repo<TAB>text" a line

Exit 1 when something does not agree (--check), or when a public page says something that is no longer true: those are words,
so they are named with their place and are for a person to put right."""
import html, json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUB = os.path.join(ROOT, "docs", "public")
RELEASES = "kukirin-ui/Meridian-Code"
# the releases' old place (until 4.2.3). Its engines and models stay there, for the apps that download them from it
MOVED = re.compile(r"kukirin-ui/meridian-releases(?!/releases/(?:download|tag)/(?:engines|own-models|14Qwen))")
MOVED_README = """# Meridian Family: the releases have moved

**Everything is in one place now: [kukirin-ui/Meridian-Code](https://github.com/kukirin-ui/Meridian-Code)**

- [Download the newest release](https://github.com/kukirin-ui/Meridian-Code/releases/latest) (five signed APKs and `SHA256SUMS.txt`)
- [Report a problem](https://github.com/kukirin-ui/Meridian-Code/issues)
- [The website](https://kukirin-ui.github.io/meridian-site/)

Nothing new is published here after 4.2.3. If you have an older version, update once from within the app: 4.2.3 already looks in
the new place. The certificate is the same, so your data stays.

The model engines and Meridian's own models stay here, because apps that are already installed download them from this address.
"""
APPS = ["core", "parallel", "chat", "gaming", "nullcloud"]
WORDS = json.load(open(os.path.join(PUB, "words.json"), encoding="utf-8"))
# the pages that tell the history: old versions are right there
HISTORY = {"whatsnew.html", "history.html"}


def read(p):
    return open(p, encoding="utf-8").read()


def facts():
    """counted now, from the code itself"""
    st = [os.path.join(d, "station.json") for d, dn, fn in walk(ROOT) if "station.json" in fn]
    pack = json.load(open(os.path.join(ROOT, "library/pack/src/main/resources/knowledge-pack.json"), encoding="utf-8"))
    js = r"""
      const r = require("./tools/check/pageload.js").load("parallel"), vm = require("vm"), at = (c) => vm.runInContext(c, r.ctx);
      const src = require("fs").readFileSync("front/parallel/web/index.html", "utf8"), i = src.indexOf("var FIX_RULES = [");
      const o = { families: at("MeridianDiag.families().length"), adapters: at("Object.keys(MeridianAdapters.SLOTS).length"), areas: at("[].concat(typeof MeridianDoctor.areas === 'function' ? MeridianDoctor.areas() : Array.isArray(MeridianDoctor.areas) ? MeridianDoctor.areas : Object.keys(MeridianDoctor.areas)).length"),
        fixes: (src.slice(i, src.indexOf("\n  ];", i)).match(/^    \{/gm) || []).length };
      process.stdout.write(JSON.stringify(o)); process.exit(0);"""
    p = subprocess.run(["node", "-e", js], cwd=ROOT, capture_output=True, text=True, stdin=subprocess.DEVNULL)
    if p.returncode:
        sys.exit("public_docs: Parallel's page could not be counted: " + p.stderr[-400:])
    f = json.loads(p.stdout)
    lang = re.search(r'String\[\] f = \{([^}]*)\}', read(os.path.join(ROOT, "fixer/program/src/main/java/meridian/fixer/program/Program.java"))).group(1)
    f["languages"] = len(re.findall(r'"\w+"', lang)) // 2
    f["stations"] = len(st)
    f["cards"] = "{:,}".format(len(pack["cards"]) // 100 * 100)
    return f


def walk(root):
    for d, dn, fn in os.walk(root):
        dn[:] = [x for x in dn if x not in (".git", "node_modules", "target", "build", "found", ".gradle")]
        yield d, dn, fn


def release():
    return json.load(open(os.path.join(PUB, "release.json"), encoding="utf-8"))


def family_versions():
    """every version the family had: only these are taken for ours (Alpine Linux 3.25.0 is not)"""
    v = {f[:-3] for f in os.listdir(os.path.join(ROOT, "docs", "highlights")) if f.endswith(".md")}
    v |= {f[1:-3] for f in os.listdir(os.path.join(ROOT, "docs", "release-notes")) if f.endswith(".md")}
    v |= set(re.findall(r"\d+\.\d+\.\d+", read(os.path.join(ROOT, "CHANGELOG.md"))))
    # the builds before 3.0 (their notes are in git's history)
    v |= {"2.5.%d" % n for n in range(1, 10)} | {"2.6.%d" % n for n in range(59)}
    # a version whose release had no notes of its own lies between two that had
    v |= {"4.0.%d" % n for n in range(int(release()["version"].split(".")[2]) + 1 if release()["version"].startswith("4.0.") else 100)}
    return {x for x in v if re.fullmatch(r"\d+\.\d+\.\d+", x)}


def mb(n):
    return "%.2f MB" % (n / 1048576)


def numbers(t, f, version, ours):
    """every number about the family in a text, put right"""
    t = re.sub(r"(?<![\d.\-])(v?)(\d+\.\d+\.\d+)(?!\.?\d)", lambda m: m.group(1) + version if m.group(2) in ours else m.group(0), t)
    for pat, key in [(r"\b(\d+)(?=[ -][Ss]tations?\b)", "stations"), (r"\b(\d,\d{3})(?=\+? (?:built-in )?knowledge cards)", "cards"),
                     (r"\b(\d+)(?=[ -](?:programming )?languages?\b)", "languages"), (r"(?<=one of )(\d+)(?= kinds\b)", "families"),
                     (r"\b(\d+)(?= Qwen3\.5-4B (?:LoRA )?adapters)", "adapters")]:
        t = re.sub(pat, lambda m: str(f[key]), t)
    return t


def block(t, name, body):
    """the text between <!-- name --> and <!-- /name -->"""
    out, n = re.subn(r"(<!-- %s -->\n)[\s\S]*?(<!-- /%s -->)" % (name, name), lambda m: m.group(1) + body.rstrip("\n") + "\n" + m.group(2), t)
    if n != 1:
        raise SystemExit("public_docs: the part <!-- %s --> is there %d times, not once" % (name, n))
    return out


def sums(r):
    return "```text\n" + "\n".join("%s  meridian-%s.apk" % (r["apks"][a]["sha256"], a) for a in APPS) + "\n```"


def sizes(t, r):
    """the size cell of a table row that links the app's APK"""
    for a in APPS:
        t = re.sub(r"(?m)^(\|(?=[^\n]*meridian-%s\.apk)[^\n]*?\| )\d+\.\d\d MB( \|)" % a, lambda m: m.group(1) + mb(r["apks"][a]["size"]) + m.group(2), t)
    return t


def readme(t, f, r, ours):
    return MOVED.sub(RELEASES, block(sizes(numbers(t, f, r["version"], ours), r), "sums", sums(r)))


def releases_readme(t, f, r, ours):
    if tuple(int(x) for x in r["version"].split(".")) >= (4, 2, 3): return MOVED_README
    new = [l.rstrip() for l in read(os.path.join(ROOT, "docs", "highlights", r["version"] + ".md")).splitlines() if l.startswith("- ")]
    return block(readme(t, f, r, ours), "new", "\n".join(new))


def profile(f, r):
    a = WORDS["about"]["kukirin-ui/Meridian-Code"].format(version=r["version"], **f)
    return a


def page(t, name, f, r, ours):
    """a page of the website. Scripts and pictures are left alone; only the words a reader or a search engine sees change"""
    t = MOVED.sub(RELEASES, t)
    if name in HISTORY:
        return t
    parts = re.split(r"(<style[\s\S]*?</style>|<script(?![^>]*ld\+json)[\s\S]*?</script>|data:[a-z/+\-]+;base64,[A-Za-z0-9+/=]+|https?://[^\s\"'<>]+)", t)
    for i in range(0, len(parts), 2):
        parts[i] = numbers(parts[i], f, r["version"], ours)
    t = "".join(parts)
    for label, key in [("known errors fixed automatically", "fixes"), ("areas Meridian Doctor checks", "areas")]:
        t = re.sub(r'<b data-count="\d+">\d+</b>(<span>%s</span>)' % re.escape(label), lambda m: '<b data-count="%d">%d</b>%s' % (f[key], f[key], m.group(1)), t)
    return t


def stale(t, name):
    """words that are no longer true, with their line"""
    out = []
    t = re.sub(r"<style[\s\S]*?</style>|<script(?![^>]*ld\+json)[\s\S]*?</script>|data:[a-z/+\-]+;base64,[A-Za-z0-9+/=]+", lambda m: "\n" * m.group(0).count("\n"), t)
    for pat, why in WORDS["stale"]:
        for m in re.finditer(pat, t):
            out.append("%s:%d says \"%s\": %s" % (name, t.count("\n", 0, m.start()) + 1, m.group(0), why))
    return out


def fetch(tag):
    p = subprocess.run(["gh", "api", "repos/%s/releases/tags/%s" % (RELEASES, tag)], capture_output=True, text=True)
    if p.returncode:
        raise SystemExit("public_docs: release %s could not be read: %s" % (tag, p.stderr.strip()[-300:]))
    d = json.loads(p.stdout)
    r = {"version": re.sub(r"^v", "", d["tag_name"]), "tag": d["tag_name"], "date": (d.get("published_at") or "")[:10], "apks": {}}
    for x in d["assets"]:
        m = re.fullmatch(r"meridian-(\w+)\.apk", x["name"])
        if m:
            r["apks"][m.group(1)] = {"size": x["size"], "sha256": re.sub(r"^sha256:", "", x.get("digest") or "")}
    if sorted(r["apks"]) != sorted(APPS) or not all(re.fullmatch(r"[0-9a-f]{64}", a["sha256"]) for a in r["apks"].values()):
        raise SystemExit("public_docs: release %s has not all five APKs with their SHA-256 yet" % tag)
    return r


def save(p, old, new, name):
    if old == new:
        return False
    open(p, "w", encoding="utf-8").write(new)
    print("public_docs: " + name + " put right")
    return True


def main(a):
    if not a or a[0] not in ("--check", "--write", "--release", "--releases", "--site", "--about"):
        print(__doc__.split("\n\n")[2]); return 2
    if a[0] == "--release":
        r = fetch(a[1])
        open(os.path.join(PUB, "release.json"), "w", encoding="utf-8").write(json.dumps(r, indent=1) + "\n")
        print("public_docs: %s, %s, five APKs" % (r["tag"], r["date"])); return 0
    f, r, ours = facts(), release(), family_versions()
    if a[0] == "--about":
        for repo, t in WORDS["about"].items():
            t = t.format(version=r["version"], **f)
            if len(t) > 350: raise SystemExit("public_docs: %s's description is %d characters; GitHub takes 350" % (repo, len(t)))
            print(repo + "\t" + t)
        return 0
    bad = []
    if a[0] in ("--check", "--write"):
        p, q = os.path.join(ROOT, "README.md"), os.path.join(PUB, "PROFILE.md")
        old, was = read(p), read(q)
        new, now = readme(old, f, r, ours), re.sub(r"(## About\n\n)[^\n]+", lambda m: m.group(1) + profile(f, r), was)
        if a[0] == "--write":
            save(p, old, new, "README.md"); save(q, was, now, "docs/public/PROFILE.md")
        else:
            bad += [n + " does not agree with the code or the newest release (run python3 tools/public_docs.py --write)" for n, x, y in (("README.md", old, new), ("docs/public/PROFILE.md", was, now)) if x != y]
        bad += stale(new, "README.md")
    elif a[0] == "--releases":
        p = os.path.join(a[1], "README.md"); old = read(p); new = releases_readme(old, f, r, ours)
        save(p, old, new, "the releases README"); bad += stale(new, "meridian-releases README.md")
    else:
        n = 0
        for name in sorted(os.listdir(a[1])):
            if not name.endswith(".html"): continue
            p = os.path.join(a[1], name); old = read(p); new = page(old, name, f, r, ours); n += 1
            save(p, old, new, name)
            if name not in HISTORY: bad += stale(new, name)
        if not n: raise SystemExit("public_docs: no pages in " + a[1])
    for b in bad: print("error: " + b)
    if not bad: print("public ok: %s, %d stations, %s cards" % (r["version"], f["stations"], f["cards"]))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
