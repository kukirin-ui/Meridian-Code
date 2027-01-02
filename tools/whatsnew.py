#!/usr/bin/env python3
"""The website's What's New page (meridian-site/whatsnew.html), made from the releases' own notes.

    python3 tools/whatsnew.py PAGE RELEASES.json     PAGE is changed in place

RELEASES.json: [{"tag", "version", "date", "body", "highlights"?}, ...], newest first (the release notes as published in
Meridian-Code).

The rule (3.0.1.4, permanent): What's New shows exactly the newest three published releases, each with its first three
highlights (put the most important first in docs/highlights/<version>.md); all of them are in the Release history. When a
new release comes in, the oldest of the three drops off by itself, and it is never lost: every release, those three
included, is in Documentation > Release history (history.html, filled by tools/site_history.py), a page of its
own that loads its list and each version lazily. What's New links there; nothing of the history is put on this page, the
home page or Showcase. Each release shows its highlights (what matters to someone using the apps), and nothing else: no change list, no bug fixes.
Notes written as commit messages (feat: / fix: / chore: ...) keep only features and fixes; chore, test, docs and
refactor lines are for developers and never reach the page. Running it again with the same input changes nothing.
tools/update-website.sh runs it on every release (tools/release.sh calls that).
"""
import json
import re
import sys
from datetime import datetime
from html import escape

KEEP = 3
HIGHLIGHTS = 3
COMMIT = re.compile(r"^(feat|fix|perf|chore|test|tests|docs|refactor|build|ci|style|cleanup|polish)(\([^)]*\))?!?:\s*(.+)$", re.I)
DEV = {"chore", "test", "tests", "docs", "refactor", "build", "ci", "style", "cleanup"}


def groups(body):
    """[(heading, [bullet, ...])] from the notes' "## What's new" part ("" heading for bullets before any ###)"""
    m = re.search(r"(?ms)^## What's new\s*\n(.*?)(?=^## |\Z)", body or "")
    out, head = [], ""
    for line in (m.group(1) if m else "").splitlines():
        s = line.strip()
        if s.startswith("### "):
            head = s[4:].strip(); continue
        if s.startswith("- "):
            if not out or out[-1][0] != head: out.append((head, []))
            out[-1][1].append(s[2:].strip())
    return out


def clean(item):
    """(text, kind): a commit-style line loses its prefix; kind is feat, fix or dev (left out) or "" (plain notes)"""
    m = COMMIT.match(item)
    if not m: return item, ""
    kind = m.group(1).lower(); text = m.group(3).strip()
    text = text[:1].upper() + text[1:]
    return text, "dev" if kind in DEV else ("fix" if kind == "fix" else "feat")


def html(item):
    return re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", escape(item))


def first_sentence(text):
    """the bold lead and its first sentence: a highlight is one line"""
    m = re.match(r"(\*\*.+?\*\*)\s*(.*)", text)
    lead, rest = (m.group(1), m.group(2)) if m else ("", text)
    cut = re.search(r"(?<=[.!?])\s", rest)
    rest = rest[:cut.start()].strip() if cut and cut.start() > 20 else rest
    if len(rest) > 180: rest = rest[:177].rsplit(" ", 1)[0] + "…"
    return (lead + " " + rest).strip()


def release(rel, latest):
    version = rel["version"]; gs = groups(rel.get("body", ""))
    items = [(h, [clean(i) for i in its]) for h, its in gs]
    items = [(h, [(t, k) for t, k in its if k != "dev"]) for h, its in items]
    items = [(h, its) for h, its in items if its]
    flat = [t for _, its in items for t, _ in its]
    bold = [t for t in flat if t.startswith("**")]
    commit = any(k for _, its in items for _, k in its)
    if rel.get("highlights"): hl = rel["highlights"][:HIGHLIGHTS]   # written for the website: docs/highlights/<version>.md
    elif commit: hl = [t for _, its in items for t, k in its if k == "feat"][:HIGHLIGHTS] or flat[:HIGHLIGHTS]
    else: hl = [first_sentence(t) for t in (bold or flat)][:HIGHLIGHTS]
    sid = "v" + re.sub(r"[^0-9A-Za-z]", "", version)
    date = rel.get("date", "")
    try: when = datetime.strptime(date[:10], "%Y-%m-%d").strftime("%-d %B %Y")
    except ValueError: when = ""
    h = [f'    <section class="doc rv" id="{sid}"><h2><span class="n">{escape(version)}</span>Meridian Family'
         + (' <em class="wn-latest">Latest</em>' if latest else "") + "</h2>"]
    if when: h.append(f'      <p class="wn-date">{escape(when)}</p>')
    if hl:
        h.append('      <p class="wn-k">Highlights</p>\n      <ul class="dots wn-hl">')
        h += [f"        <li><span>{html(t)}</span></li>" for t in hl]
        h.append("      </ul>")
    # only what is new for the people who use the apps: never a full change list, never bug fixes (3.0.40 rule)
    h.append(f'      <p class="wn-dl"><a href="history.html#{sid}">Everything new in {escape(version)}</a> · <a href="https://github.com/kukirin-ui/Meridian-Code/releases/tag/{escape(rel["tag"])}" target="_blank" rel="noopener noreferrer">Download {escape(version)} and its checksums</a></p>')
    h.append("    </section>")
    return sid, version, "\n".join(h)


STYLE = """<style id="wn-gen">
.wn-latest{font:700 11px/1 var(--display);letter-spacing:.16em;text-transform:uppercase;font-style:normal;color:#0b0d14;background:var(--violet,#b48cff);padding:4px 8px;border-radius:999px;vertical-align:middle;margin-left:8px}
.wn-date{margin:-4px 0 12px;color:var(--mute)}.wn-k{margin:14px 0 4px;font:700 12px/1.2 var(--display);letter-spacing:.16em;text-transform:uppercase;color:var(--mute)}
.wn-all{margin:12px 0;border:1px solid var(--line);border-radius:14px;padding:10px 14px}.wn-all summary{cursor:pointer;font-weight:600}.wn-g{margin:12px 0 2px;font-weight:700}
.wn-latestline{font-size:1.05em}.wn-older{margin:28px 0 8px;text-align:center}
</style>"""


def build(page, rels):
    rels = [r for r in rels if r.get("version")][:KEEP]
    if not rels: raise SystemExit("whatsnew: no releases")
    parts = [release(r, i == 0) for i, r in enumerate(rels)]
    main_open = page.index("<main>"); main_close = page.index("</main>", main_open)
    body = page[main_open:main_close]
    first = body.find('    <section class="doc')
    if first < 0: raise SystemExit("whatsnew: no release sections found")
    older = ('    <p class="wn-older"><a href="history.html">Every earlier release is in Documentation: Release history</a>'
             ' · <a href="https://github.com/kukirin-ui/Meridian-Code/releases" target="_blank" rel="noopener noreferrer">downloads on GitHub</a></p>\n')
    body = body[:first].rstrip() + "\n\n" + "\n\n".join(p[2] for p in parts) + "\n\n" + older
    page = page[:main_open] + body + page[main_close:]
    # the version tabs: the releases on the page
    page = re.sub(r'(?s)(<nav class="toc" id="toc" aria-label="Releases">).*?(</nav>)',
                  lambda m: m.group(1) + "\n    " + "".join(f'<a href="#{sid}">{escape(v)}</a>' for sid, v, _ in parts) + "\n  " + m.group(2), page, count=1)
    # the first line says which release is the latest (3.0.11: also once it has its class, or it stayed on the first one)
    latest = rels[0]["version"]
    page = re.sub(r'(?s)(<header class="hero">.*?<h1>What\'s new</h1>\s*)<p(?: class="wn-latestline")?>.*?</p>',
                  lambda m: m.group(1) + f'<p class="wn-latestline">Latest: <b>Meridian Family {escape(latest)}</b>. All five apps are updated together and signed by one certificate. <a href="https://github.com/kukirin-ui/Meridian-Code/releases/latest" target="_blank" rel="noopener noreferrer">Download the latest release</a>.</p>',
                  page, count=1)
    # a release shows as soon as it starts to come into view (a long one could never be 8% visible on a phone)
    page = page.replace("{ threshold: .08 }", "{ threshold: 0, rootMargin: \"0px 0px -10% 0px\" }")
    # the night sky covers the whole screen when the browser's bar hides (no black strip at the bottom)
    if "height: 100lvh" not in page:
        page = page.replace("#night { position: fixed; inset: 0; width: 100%; height: 100%;", "#night { position: fixed; inset: 0; width: 100%; height: 100%; height: 100lvh;")
    page = re.sub(r'(?s)<style id="wn-gen">.*?</style>\n?', "", page)
    page = page.replace("</head>", STYLE + "\n</head>", 1)
    return page


def whole(page, least=10000):
    if len(page) < least or "</html>" not in page[-2000:]: raise SystemExit("whatsnew: the page is not whole; nothing written")
    return page


def home(page, rel):
    """the home page: its "New in" button names the newest release and opens What's New at the top (the newest is first);
    the version in the page's description (search, link previews) follows"""
    version = rel["version"]
    lead = ""
    if rel.get("highlights"):
        m = re.match(r"\*\*(.+?)\*\*", rel["highlights"][0]); lead = (m.group(1) if m else rel["highlights"][0]).rstrip(".,:;")
    page = re.sub(r'<a class="newstrip" href="[^"]*"><b>New in [^<]*</b><span>([^<]*)</span>',
                  lambda m: f'<a class="newstrip" href="whatsnew.html"><b>New in {escape(version)}</b><span>{escape(lead) if lead else m.group(1)}</span>', page, count=1)
    page = re.sub(r'(content="Meridian Family )\d+(?:\.\d+)+', lambda m: m.group(1) + version, page)   # 3.0.1.4 has four parts
    return known(page, version, (rel.get("date") or "")[:10])


SITE = "https://kukirin-ui.github.io/meridian-site/"
# what a search engine is offered: no page that says noindex (world.html)
PAGES = ["", "meridian-android-workbench.html", "whatsnew.html", "docs.html", "explore.html", "showcase.html", "history.html", "about.html", "licenses.html"]


def graph(page, version, date):
    """the page with the version and date of the program in its one schema.org graph; "" when it has none"""
    m = re.search(r'(<script[^>]*application/ld\+json[^>]*>)([^<]*"@graph"[^<]*)(</script>)', page)
    data = json.loads(m.group(2)) if m else {"@graph": []}
    apps = [x for x in data["@graph"] if "softwareVersion" in x]
    for x in apps:
        x["softwareVersion"] = version
        if date: x["dateModified"] = date
    if not apps: return ""
    return page[:m.start(2)] + "\n" + json.dumps(data, ensure_ascii=False, indent=2).replace("<", "\\u003c") + "\n" + page[m.end(2):]


def now(page, version, date):
    """the same version in the words of the page's history ("Now: Meridian 4.2.16")"""
    page = graph(page, version, date) or page
    return re.sub(r"(<small>Now</small><b>Meridian )\d+(?:\.\d+)+", lambda m: m.group(1) + version, page, count=1)


def known(page, version, date):
    """the version in a form a search engine reads (schema.org SoftwareApplication), its address, and where the list of pages is:
    without them each one kept the number it once read in the text. A page that already describes the family in one graph keeps
    that one: only its version and date follow, a second description beside it would contradict it"""
    told = graph(page, version, date)
    if told: return told
    app = {"@context": "https://schema.org", "@type": "SoftwareApplication", "name": "Meridian Family", "url": SITE, "softwareVersion": version,
           "operatingSystem": "Android", "applicationCategory": "DeveloperApplication", "license": "https://www.gnu.org/licenses/gpl-3.0.html",
           "downloadUrl": "https://github.com/kukirin-ui/Meridian-Code/releases/latest", "offers": {"@type": "Offer", "price": "0", "priceCurrency": "EUR"},
           "author": {"@type": "Person", "name": "Alen Požun"}}
    if date: app["dateModified"] = date
    block = ('<!--release--><link rel="canonical" href="%s"><link rel="sitemap" type="application/xml" href="sitemap.xml">'
             '<script type="application/ld+json">%s</script><!--/release-->' % (SITE, json.dumps(app, ensure_ascii=False).replace("<", "\\u003c")))
    if "<!--release-->" in page: return re.sub(r"<!--release-->.*?<!--/release-->", lambda m: block, page, count=1, flags=re.S)
    return page.replace("</head>", block + "\n</head>", 1)


def sitemap(date):
    return ('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
            + "".join("  <url><loc>%s%s</loc>%s</url>\n" % (SITE, p, "<lastmod>%s</lastmod>" % date if p in ("", "whatsnew.html") else "") for p in PAGES) + "</urlset>\n")


def full_screen(page):
    """a background fixed to the screen covers it when the browser's bar hides (no black strip at the bottom)"""
    return re.sub(r"(#(?:night|film|gl|fx) ?\{[^}]*?height: ?100%;)(?! ?height: ?100lvh)", r"\1 height: 100lvh;", page)


if __name__ == "__main__":
    if sys.argv[1] == "--home":   # whatsnew.py --home index.html RELEASES.json
        path, rels = sys.argv[2], json.load(open(sys.argv[3], encoding="utf-8"))
        text = full_screen(home(whole(open(path, encoding="utf-8").read()), rels[0]))   # read first, then write
        open(path, "w", encoding="utf-8").write(text)
        print("home: New in %s" % rels[0]["version"]); sys.exit(0)
    if sys.argv[1] == "--now":   # whatsnew.py --now PAGE RELEASES.json: a page that names the newest release without its button
        path, rel = sys.argv[2], json.load(open(sys.argv[3], encoding="utf-8"))[0]
        text = now(whole(open(path, encoding="utf-8").read(), 4000), rel["version"], (rel.get("date") or "")[:10])   # read first, then write
        open(path, "w", encoding="utf-8").write(text)
        print("%s: %s" % (path.rsplit("/", 1)[-1], rel["version"])); sys.exit(0)
    if sys.argv[1] == "--sitemap":   # whatsnew.py --sitemap RELEASES.json > sitemap.xml
        sys.stdout.write(sitemap((json.load(open(sys.argv[2], encoding="utf-8"))[0].get("date") or "")[:10])); sys.exit(0)
    if sys.argv[1] == "--screen":   # whatsnew.py --screen PAGE...: only the full-screen background
        for path in sys.argv[2:]:
            text = full_screen(whole(open(path, encoding="utf-8").read()))   # read first, then write
            open(path, "w", encoding="utf-8").write(text)
        sys.exit(0)
    path, rels = sys.argv[1], json.load(open(sys.argv[2], encoding="utf-8"))
    src = whole(open(path, encoding="utf-8").read())
    out = build(src, rels)
    open(path, "w", encoding="utf-8").write(out)
    print("whatsnew: %d releases on the page (%s)" % (min(KEEP, len(rels)), ", ".join(r["version"] for r in rels[:KEEP])))
