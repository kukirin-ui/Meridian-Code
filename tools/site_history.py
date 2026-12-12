#!/usr/bin/env python3
"""tools/site_history.py: the website's Release history (history/index.json and one history/<id>.json per version).

What the public sees is what each published release says is new, and nothing else: no bug fixes, no build notes, no
commit subjects, no internal names. The source is each release's own "## What's new" section on GitHub (written from
docs/highlights/<version>.md by tools/release.sh). A release with no What's new (a bug-fix build) is not listed; a
version that was never published is not listed.

    python3 tools/site_history.py RELEASES.json OUTDIR                    RELEASES.json is GitHub's release list
    python3 tools/site_history.py --publish OUTDIR REPO BRANCH MESSAGE    write OUTDIR/history/ to the site repository

OUTDIR/history/ gets index.json and the versions' files. Publishing writes only files that differ, the index last (a
version's file is up before the list names it), and removes the site's history files of versions no longer listed."""
import base64, hashlib, html, json, os, re, subprocess, sys, tempfile
from datetime import datetime


def ver(tag): return re.sub(r"-beta$", "", tag[1:] if tag.startswith("v") else tag)


def sid(version): return "v" + re.sub(r"[^0-9A-Za-z]", "", version)


def bullets(body):
    m = re.search(r"(?ms)^## What's new[^\n]*\n(.*?)(?=^## |\Z)", (body or "").replace("\r", ""))
    return [l.strip()[2:].strip() for l in (m.group(1) if m else "").splitlines() if l.strip().startswith("- ")]


def inline(t): return re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", html.escape(t))


def main(src, out):
    rels = [r for r in json.load(open(src, encoding="utf-8")) if r.get("tag_name", "").startswith("v") and not r.get("draft")]
    rels.sort(key=lambda r: r.get("published_at") or "", reverse=True)
    hist = os.path.join(out, "history"); os.makedirs(hist, exist_ok=True)
    index, keep = [], {"index.json"}
    for r in rels:
        items = bullets(r.get("body"))
        if not items: continue
        v = ver(r["tag_name"]); i = sid(v)
        try: when = datetime.strptime((r.get("published_at") or "")[:10], "%Y-%m-%d").strftime("%-d %B %Y")
        except ValueError: when = ""
        lead = re.match(r"\*\*(.+?)\*\*", items[0]); lead = (lead.group(1) if lead else items[0]).rstrip(".,:;")
        index.append({"id": i, "version": v, "title": "", "line": ".".join(v.split(".")[:2]), "date": when,
                      "channel": "beta" if r.get("prerelease") or r["tag_name"].endswith("-beta") else "stable", "lead": lead})
        page = ("<h3>What's new</h3>\n<ul class=\"dots\">" + "".join("<li><span>" + inline(t) + "</span></li>" for t in items) + "</ul>\n"
                + '<p class="dl"><a href="https://github.com/kukirin-ui/meridian-releases/releases/tag/' + html.escape(r["tag_name"]) + '" rel="noopener">'
                + html.escape(r["tag_name"]) + " on GitHub</a></p>")
        json.dump({"version": v, "html": page}, open(os.path.join(hist, i + ".json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
        keep.add(i + ".json")
    json.dump({"schema": "meridian.history.v1", "versions": index}, open(os.path.join(hist, "index.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    gone = [f for f in os.listdir(hist) if f.endswith(".json") and f not in keep]
    for f in gone: os.remove(os.path.join(hist, f))
    print("site history: %d versions, %d old files removed" % (len(index), len(gone)))


def blob_id(data): return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()


def gh(*a):
    r = subprocess.run(["gh", "api"] + list(a), capture_output=True, text=True)
    if r.returncode != 0: raise SystemExit("site history: gh api %s failed: %s" % (a[-1] if a else "", (r.stderr or r.stdout).strip()[:300]))
    return json.loads(r.stdout or "null")


def publish(out, repo, branch, message):
    have = {t["path"]: t["sha"] for t in gh("repos/%s/git/trees/%s?recursive=1" % (repo, branch)).get("tree", []) if t.get("type") == "blob"}
    files = sorted("history/" + f for f in os.listdir(os.path.join(out, "history")) if f != "index.json") + ["history/index.json"]
    n = 0
    for rel in files:
        data = open(os.path.join(out, rel), "rb").read()
        if have.get(rel) == blob_id(data): continue
        body = {"message": message, "content": base64.b64encode(data).decode("ascii"), "branch": branch}
        if rel in have: body["sha"] = have[rel]
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f: json.dump(body, f); tmp = f.name
        try: gh("-X", "PUT", "repos/%s/contents/%s" % (repo, rel), "--input", tmp)
        finally: os.remove(tmp)
        n += 1
    gone = [p for p in have if p.startswith("history/") and p.endswith(".json") and p not in files]
    for rel in gone: gh("-X", "DELETE", "repos/%s/contents/%s" % (repo, rel), "-f", "message=" + message, "-f", "sha=" + have[rel], "-f", "branch=" + branch)
    print("site history: %d file(s) written, %d removed, %d already there" % (n, len(gone), len(files) - n))


if __name__ == "__main__":
    if len(sys.argv) == 6 and sys.argv[1] == "--publish": publish(*sys.argv[2:6])
    elif len(sys.argv) == 3: main(sys.argv[1], sys.argv[2])
    else: raise SystemExit(__doc__)
