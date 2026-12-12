#!/usr/bin/env python3
"""Import the Meridian Career Library (30 profession families) into the Knowledge Tree Meridian already has.

    python3 tools/career_library_import.py PACKAGE_DIR            dry run: read, report, write nothing
    python3 tools/career_library_import.py PACKAGE_DIR --apply    write, then read back and compare

There is no second store (the package's own manifest asks for the same: "extends the existing knowledge tree; no parallel
database"). Each family becomes one card P-01..P-30 in SKILL_CARDS (library/pack/web/skill-cards.js), linked into the
ONE_TREE slot of its field, and its workflows and questions become sub-cards in KT_QA (library/pack/web/kt-qa.js, loaded on
first need and searched by Chat like the other Knowledge Tree questions).

Only what is the family's own is kept. About 85 % of the package is one template repeated in all 30 families (the same
preconditions, outputs, validation, recovery, runbook, rubric, learning path and scenario answers); a line that appears in
5 or more families (with the family's name taken out) is that template and is left out; a short list item ("- Excel")
stays, because a family's own list may name what others name too. The family's master.md is read
for the card (it holds every section once), the workflow cards for their procedure, qa/ for the questions. A question whose
text is a statement ("... must follow local protocol.?") is kept as the family's boundary, not as a question.

Rules kept: the package is only read; a rerun on the same package changes nothing; a card is never VERIFIED (Evidence U:
unassessed, and the body says it is a reference, not a licence or proof of skill); nothing else in the registries is
changed or deleted.
"""
import collections
import glob
import hashlib
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from knowledge_tree_import import CARDS_JS, TREE_JS, QA_JS, LOCKS, read_registry, write_registry, git_hash  # noqa: E402

SRC = "career-"            # every card of this package has src "career-<package id>/<card id>"
TEMPLATE_AT = 5            # a line in this many families or more is the package's template
# the ONE_TREE slot of each family (by its number in the package)
SLOT = {1: "5.3", 2: "8.1", 3: "5.3", 4: "5.1", 5: "5.2", 6: "5.9", 7: "5.1", 8: "5.10", 9: "8.4", 10: "8.3", 11: "8.2",
        12: "8.4", 13: "8.1", 14: "4.5", 15: "4.1", 16: "4.4", 17: "4.6", 18: "6.3", 19: "9.1", 20: "9.2", 21: "9.2",
        22: "9.2", 23: "7.4", 24: "6.5", 25: "3.4", 26: "1.3", 27: "11.2", 28: "11.1", 29: "4.3", 30: "10.1"}
# master.md section -> the card's part. Sections not named here are template only (checked: nothing of them is kept).
PARTS = [("Why it exists", ["Mission"]),
         ("How it is made", ["End-to-end lifecycle", "Core responsibilities", "Technical depth"]),
         ("What you can change", ["Specializations", "Tools and platforms"]),
         ("How it is learned", ["Required knowledge and capabilities"]),
         ("Proof of mastery", ["Expected deliverables", "Quality and acceptance criteria", "Performance and outcome metrics", "Advanced quality gates"]),
         ("Risks and limits", ["Principal risk register", "Standards and constraints", "Boundary"])]


ACRONYMS = {"sql", "api", "ui", "ux", "ai", "ml", "3d", "ci", "cd", "it", "seo", "crm", "erp", "cad", "bim", "plc", "gis"}


def readable(cid):
    """a capability id (sql-data-modeling) as words (SQL data modeling)"""
    w = [x.upper() if x in ACRONYMS else x for x in cid.split("-")]
    return " ".join(w)[:1].upper() + " ".join(w)[1:]


def sections(text):
    """'## X' and '### X' headings -> their lines (headings themselves, empty lines and HTML comments left out)"""
    out, cur = collections.OrderedDict(), None
    for l in text.splitlines():
        m = re.match(r"#{2,3}\s+(.*)", l)
        if m:
            cur = m.group(1).strip(); out.setdefault(cur, []); continue
        if cur is not None and l.strip():
            out[cur].append(l.strip())
    return out


def qa_pairs(text):
    """the **Q: ..** / A: .. pairs of qa.md and master.md, and the '## question' / answer pairs of advanced-qa.md"""
    pairs = []
    for m in re.finditer(r"\*\*Q:\s*(.+?)\*\*\s*(?:\\n|\s)*A:\s*(.+?)(?=\n\s*\*\*Q:|\n#|\Z)", text, re.S):
        pairs.append((m.group(1).strip(), " ".join(m.group(2).split())))
    if not pairs:
        for h, body in sections(text).items():
            if body: pairs.append((h, " ".join(" ".join(body).split())))
    return pairs


def read_package(pkg):
    fams = sorted(d for d in os.listdir(os.path.join(pkg, "professions")) if re.match(r"\d\d-", d))
    raw = {}
    for f in fams:
        d = os.path.join(pkg, "professions", f)
        master = open(os.path.join(d, "master.md"), encoding="utf-8").read()
        name = master.splitlines()[0].lstrip("# ").split(" — ")[0].strip()
        wf = []
        for p in sorted(glob.glob(os.path.join(d, "workflows", "0[0-9]-*.md"))):
            t = open(p, encoding="utf-8").read()
            proc = " ".join(re.sub(r"^\d+\.\s*", "", x) for x in sections(t).get("Procedure", []))
            wf.append((t.splitlines()[0].lstrip("# ").strip(), proc))
        qa = qa_pairs(open(os.path.join(d, "qa", "qa.md"), encoding="utf-8").read())
        adv = qa_pairs(open(os.path.join(d, "qa", "advanced-qa.md"), encoding="utf-8").read())
        roles = re.search(r"Related role examples:\s*(.+)", master)
        raw[f] = {"name": name, "sec": sections(master), "wf": wf, "qa": qa, "adv": adv, "roles": roles.group(1).strip() if roles else ""}
    # the template: a line (the family's name taken out) in TEMPLATE_AT families or more
    seen = collections.defaultdict(set)
    norm = lambda f, s: s.replace(raw[f]["name"], "{F}")
    for f, r in raw.items():
        for h, ls in r["sec"].items():
            for l in ls: seen[norm(f, l)].add(f)
        for q, a in r["qa"] + r["adv"]:
            seen[norm(f, q)].add(f); seen[norm(f, a)].add(f)
        for t, p in r["wf"]: seen[norm(f, p)].add(f)
    own = lambda f, s: len(seen[norm(f, s)]) < TEMPLATE_AT
    return fams, raw, own


def build(pkg):
    fams, raw, own = read_package(pkg)
    pid = re.sub(r"[^a-z0-9.]+", "-", "career library " + json.load(open(os.path.join(pkg, "PACKAGE_MANIFEST.json"), encoding="utf-8"))["version"]).strip("-")
    cards, qa, report = {}, {}, []
    for f in fams:
        r, n = raw[f], int(f[:2]); cid = "P-%02d" % n
        # a short list item ("- Excel", "- capability:git") is the family's own even when other families list it too
        item = lambda l: l.startswith("-") and len(l) < 60
        sec = collections.OrderedDict((h, [l for l in ls if own(f, l) or item(l)]) for h, ls in r["sec"].items())
        statements = [q.rstrip("?").rstrip(".") + "." for q, a in r["qa"] if q.endswith(".?")]
        sec["Boundary"] = [s for s in statements if own(f, s)]
        used = {h for _, hs in PARTS for h in hs}
        left = {h: ls for h, ls in sec.items() if ls and h not in used and h not in ("Q&A", "Typical workflows")}
        body = ["# %s %s: profession family" % (cid, r["name"]), "",
                "**Evidence U: unassessed** · Career Library %s · a reference for the work, not a licence, a job description or proof of skill" % pid.split("-")[-1], ""]
        if r["roles"] and own(f, "- Related role examples: " + r["roles"]):
            body += ["Roles: " + r["roles"].rstrip(".") + ".", ""]
        for part, hs in PARTS:
            ls = []
            for h in hs:
                items = [re.sub(r"^(-|\d+\.)\s*", "", l) for l in sec.get(h, [])]
                items = [readable(x[len("capability:"):]) if x.startswith("capability:") else x for x in items]
                if not items: continue
                ls.append("- " + items[0] if len(hs) == 1 and len(items) == 1 else "- **" + h + ":** " + "; ".join(x.rstrip(".;") for x in items) + ".")
            if ls: body += ["## " + part] + ls + [""]
        wfs = [(t, p) for t, p in r["wf"] if p and own(f, p)]
        if wfs: body += ["## Workflows"] + ["- " + t for t, _ in wfs] + ["(each one's steps are sub-card %s.1)" % cid, ""]
        cards[cid] = {"title": r["name"] + ": profession family", "body": "\n".join(body).rstrip() + "\n", "slot": SLOT[n]}
        subs = []
        if wfs: subs.append([cid + ".1", "Workflows", [["How is '" + t + "' done?", p] for t, p in wfs]])
        qs = [[q, a] for q, a in r["qa"] if not q.endswith(".?") and own(f, a) and own(f, q)]
        if qs: subs.append([cid + ".2", "Questions", qs])
        adv = [[q, a] for q, a in r["adv"] if own(f, a) and own(f, q)]
        if adv: subs.append([cid + ".3", "Scenarios", adv])
        if subs: qa[cid] = subs
        report.append("%s %-40s %5d chars, %d workflows, %d questions, %d scenarios; template sections left out: %s" % (
            cid, r["name"], len(cards[cid]["body"]), len(wfs), len(qs), len(adv), ", ".join(sorted(left)) or "-"))
    return pid, cards, qa, report


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    apply = "--apply" in sys.argv
    if len(args) != 1:
        print(__doc__); return 2
    pkg = args[0]
    inner = glob.glob(os.path.join(pkg, "*", "PACKAGE_MANIFEST.json"))
    if not os.path.isfile(os.path.join(pkg, "PACKAGE_MANIFEST.json")) and inner: pkg = os.path.dirname(inner[0])
    pid, cards, qa, rep = build(pkg)
    errors = []
    if len(cards) != 30: errors.append("the package does not hold 30 families (%d)" % len(cards))
    chead, sk, ctail = read_registry(CARDS_JS, "SKILL_CARDS")
    thead, tree, ttail = read_registry(TREE_JS, "ONE_TREE")
    qhead, kq, qtail = read_registry(QA_JS, "KT_QA")
    subs = {s["id"]: s for b in tree["branches"] for s in b["subs"]}
    entries, new, ch, same = {}, 0, 0, 0
    for cid, c in cards.items():
        if c["slot"] not in subs: errors.append(cid + ": slot " + c["slot"] + " is not in ONE_TREE")
        if cid in sk and not sk[cid].get("src", "").startswith(SRC): errors.append(cid + ": an existing card with this id is not from this package")
        h = hashlib.sha256((pid + "|" + cid + "|" + c["body"] + json.dumps(qa.get(cid), ensure_ascii=False)).encode("utf-8")).hexdigest()[:16]
        entries[cid] = {"t": "knowledge", "title": c["title"], "body": c["body"], "src": SRC + pid + "/" + cid, "ev": "U", "h": h}
        old = sk.get(cid)
        if old is None: new += 1
        elif old.get("h") == h: same += 1
        else: ch += 1
    nq = sum(len(s[2]) for v in qa.values() for s in v)
    rep.append("package %s: %d cards (%d new, %d changed, %d unchanged), %d questions in kt-qa.js; %d KB of cards, %d KB of questions" % (
        pid, len(cards), new, ch, same, nq, sum(len(e["body"].encode()) for e in entries.values()) // 1024, len(json.dumps(qa, ensure_ascii=False).encode()) // 1024))
    status = "FAILED" if errors else "SUCCESS"
    if errors:
        rep += ["  ERROR " + e for e in errors]
    elif apply and (new or ch or any(kq.get(c) != v for c, v in qa.items())):
        for cid, e in entries.items(): sk[cid] = e
        for cid, c in cards.items():
            s = subs[c["slot"]]
            if cid not in s["cards"]: s["cards"].append(cid)
            tree.setdefault("titles", {})[cid] = c["title"]
        for cid, v in qa.items(): kq[cid] = v
        write_registry(CARDS_JS, chead, sk, ctail)
        write_registry(TREE_JS, thead, tree, ttail)
        write_registry(QA_JS, qhead, kq, qtail)
        for lk in LOCKS:
            d = json.load(open(lk, encoding="utf-8"))
            for name, p in (("skill-cards.js", CARDS_JS), ("one-tree.js", TREE_JS), ("kt-qa.js", QA_JS)):
                if name in d: d[name] = git_hash(p)
            open(lk, "w", encoding="utf-8").write(json.dumps(d, indent=1, ensure_ascii=False) + "\n")
        _, sk2, _ = read_registry(CARDS_JS, "SKILL_CARDS")
        _, tr2, _ = read_registry(TREE_JS, "ONE_TREE")
        _, kq2, _ = read_registry(QA_JS, "KT_QA")
        subs2 = {s["id"]: s for b in tr2["branches"] for s in b["subs"]}
        bad = [c for c in cards if sk2.get(c, {}).get("h") != entries[c]["h"] or c not in subs2[cards[c]["slot"]]["cards"] or kq2.get(c) != qa.get(c)]
        rep.append("read back: %d of %d cards present with the same key, linked into the tree, their questions equal" % (len(cards) - len(bad), len(cards)))
        if bad: status = "FAILED"; rep.append("  MISMATCH " + ", ".join(bad))
    rep.append("mode: " + ("apply" if apply else "dry run (nothing written)"))
    rep.append("STATUS " + status)
    print("\n".join(rep))
    return 0 if status == "SUCCESS" else 1


if __name__ == "__main__":
    sys.exit(main())
