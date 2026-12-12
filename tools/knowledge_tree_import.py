#!/usr/bin/env python3
"""Import the Meridian Knowledge Tree package into the registries Meridian already has.

    python3 tools/knowledge_tree_import.py PACKAGE_DIR            dry run: validate and report, write nothing
    python3 tools/knowledge_tree_import.py PACKAGE_DIR --apply    write the N cards, then read them back and compare

There is no second store. The N cards (N-01..N-39) go into SKILL_CARDS (library/pack/web/skill-cards.js, the shape every
consumer already reads: id -> {t, title, body}) and into the empty slots of ONE_TREE (library/pack/web/one-tree.js). The
subtrees (5 sub-cards x 3 questions per parent) are parsed, checked and written to library/pack/web/kt-qa.js (window.KT_QA,
parent -> sub-cards -> questions, loaded on first need), where each question stays attached to its parent card. The 124 legacy upgrades are not imported: they would replace bodies
that exist, so they wait for a decision.

Rules kept: the package is only read; a rerun on the same package changes nothing; an imported card is never VERIFIED
(its evidence letter is kept as the package gave it, and the body shows it); a record that does not fit is listed with its
reason and the status is PARTIAL or FAILED, never a false SUCCESS; nothing is ever deleted from the registries.
"""
import glob
import hashlib
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CARDS_JS = os.path.join(ROOT, "library", "pack", "web", "skill-cards.js")
TREE_JS = os.path.join(ROOT, "library", "pack", "web", "one-tree.js")
QA_JS = os.path.join(ROOT, "library", "pack", "web", "kt-qa.js")
LOCKS = sorted(glob.glob(os.path.join(ROOT, "front", "*", "web", "shared.lock.json")))

# the evidence letters a card may carry; "U" is "unassessed". An unknown letter is refused, never guessed.
EVIDENCE = {"U", "D", "C", "B", "A", "V"}
# the five fields a card must have, as they are named in the package -> as the existing cards name them
FIELDS = [("Why it exists", "Why it exists"), ("How it is made", "How it is made"), ("What you can change", "What you can change"),
          ("How it is learned", "How it is learned"), ("Proof", "Proof of mastery")]
# which ONE_TREE slot each N card fills (ONE_TREE_EXTENDED.md names the topic; the slot id is checked against the tree)
SLOT = {1: "2.5", 2: "2.6", 3: "3.2", 4: "3.3", 5: "3.4", 6: "3.6", 7: "4.1", 8: "4.2", 9: "4.3", 10: "4.4", 11: "4.5", 12: "4.6",
        13: "4.7", 14: "5.2", 15: "5.5", 16: "5.6", 17: "5.8", 18: "5.10", 19: "6.2", 20: "6.4", 21: "6.5", 22: "6.6", 23: "6.7",
        24: "7.2", 25: "7.3", 26: "7.5", 27: "8.2", 28: "8.3", 29: "8.5", 30: "9.1", 31: "10.1", 32: "10.2", 33: "10.3",
        34: "11.1", 35: "11.2", 36: "11.3", 37: "12.1", 38: "12.2", 39: "13.1"}


# ---------- reading the registries (the files are `window.X=<json>;` and round-trip byte for byte) ----------

def read_registry(path, name):
    text = open(path, encoding="utf-8").read()
    head = "window." + name + "="
    i = text.index(head) + len(head)
    value, end = json.JSONDecoder().raw_decode(text, i)
    return text[:i], value, text[end:]


def write_registry(path, head, value, tail):
    open(path, "w", encoding="utf-8").write(head + json.dumps(value, ensure_ascii=False, separators=(",", ":")) + tail)


# ---------- the package ----------

def package_id(pkg):
    m = json.load(open(os.path.join(pkg, "RELEASE_MANIFEST.json"), encoding="utf-8"))
    return re.sub(r"[^a-z0-9.]+", "-", (m["package"] + " " + m["version"]).lower()).strip("-")


def sections(text):
    """the '## ' sections of a card: {heading: text}"""
    out, cur = {}, None
    for line in text.split("\n"):
        if line.startswith("## "):
            cur = line[3:].strip(); out[cur] = []
        elif cur is not None:
            out[cur].append(line)
    return {k: "\n".join(v).strip() for k, v in out.items()}


def parse_card(path):
    """-> (card dict, problems list) for one cards/N-xx.md"""
    text = open(path, encoding="utf-8").read()
    problems = []
    m = re.match(r"# (N-\d{2}) (.+)", text)
    if not m:
        return None, ["no '# N-xx Title' first line"]
    cid, title = m.group(1), m.group(2).strip()
    ev = re.search(r"\*\*Evidence ([A-Z]):\s*([^*]+)\*\*", text)
    if not ev:
        problems.append("no evidence line")
    elif ev.group(1) not in EVIDENCE:
        problems.append("unknown evidence letter " + ev.group(1))
    sec = sections(text)
    body = ["# " + cid + " " + title, ""]
    if ev:
        header = re.search(r"\*\*Evidence [A-Z]:.*", text).group(0)
        body += [header, ""]
    for key, name in FIELDS:
        found = [v for k, v in sec.items() if k.startswith(key)]
        if not found or not found[0].strip():
            problems.append("empty or missing field: " + key)
        else:
            body += ["## " + name, found[0].strip(), ""]
    src = [v for k, v in sec.items() if k == "Sources"]
    rows = [r for r in (src[0].split("\n") if src else []) if r.startswith("|") and "](" in r]
    if not rows:
        problems.append("no source with a direct link")
    else:
        body += ["## Sources"] + ["- " + r.split("|")[1].strip() for r in rows]
    return {"id": cid, "title": title, "body": "\n".join(body).strip(), "ev": ev.group(1) if ev else "", "sources": len(rows)}, problems


# ---------- the subtrees: four layouts across the batches, one reader ----------

Q_PATTERNS = [re.compile(p) for p in (r"^\*\*Q\d*[.:]\s*(.+?)(?:\*\*)?\s*$", r"^#{3} Q\d+[.:]\s*(.+?)\s*$", r"^\d+\.\s+\*\*Q:\s*(.+?)\*\*\s*$",
                                                                 r"^\*\*Question \d+:\*\*\s*(.+?)\s*$")]
CHILD = re.compile(r"^#{2,3} ([A-Z]-\d{2}\.[\w.-]+|\d+\.)\s*[—.-]?\s*(.+)$")
STOP = re.compile(r"^(#{2,3} (?!Q\d)|\*\*(Evidence boundary|Practice evidence|Source|Operating method|Diagnosis|Mastery|Purpose)|---)")


def parse_subtree(path):
    """-> {children: [{title, qa: [(q, a)]}]}"""
    kids, cur, qa = [], None, None
    for line in open(path, encoding="utf-8").read().split("\n"):
        h = CHILD.match(line)
        if h and not re.match(r"^#{2,3} (Parent|Operating model|Source|Subtree|Branches|Evidence|Inputs)", line):
            cur = {"id": h.group(1), "title": h.group(2).strip(), "qa": []}; kids.append(cur); qa = None; continue
        q = next((p.match(line) for p in Q_PATTERNS if p.match(line)), None)
        if q and cur is not None:
            qa = [q.group(1).strip(), ""]; cur["qa"].append(qa); continue
        if qa is not None:
            if STOP.match(line): qa = None
            else: qa[1] = (qa[1] + " " + re.sub(r"^\s*(\*\*(?:A|Answer):\*\*|A:)\s*", "", line).strip()).strip()
    return {"children": kids}


ADDITIONS = os.path.join(ROOT, "library", "pack", "data", "kt-subtree-additions.md")


def load_additions():
    """the questions added where the package had too few: {sub-card id: [(q, a)]}"""
    if not os.path.isfile(ADDITIONS): return {}
    return {k["id"]: k["qa"] for k in parse_subtree(ADDITIONS)["children"]}


def check_subtrees(pkg, known):
    """every subtree: its parent exists, it has children, every child has questions with answers"""
    rows, problems = [], []
    extra = load_additions()
    used = set()
    for f in sorted(glob.glob(os.path.join(pkg, "subtrees", "*_SUBTREE.md"))):
        pid = os.path.basename(f).split("_")[0]
        t = parse_subtree(f)
        kids = t["children"]
        for k in kids:
            if k["id"] in extra and k["id"] not in used:
                k["qa"] += extra[k["id"]]; used.add(k["id"])
        qn = sum(len(k["qa"]) for k in kids)
        rows.append((pid, len(kids), qn))
        if pid not in known: problems.append((pid, "parent card is not in the registries"))
        if not kids: problems.append((pid, "no sub-cards found"))
        for k in kids:
            if not k["qa"]: problems.append((pid, "sub-card without questions: " + k["title"][:50]))
            for q, a in k["qa"]:
                if not a: problems.append((pid, "question without an answer: " + q[:50]))
    for k in sorted(set(extra) - used): problems.append((k, "an added question set has no sub-card with this id"))
    return rows, problems


def build_qa(pkg):
    """every parent's sub-cards with their questions: {parent: [[sub id, title, [[q, a] or [q, a, tail]]]]}. The answer is the
    text itself; a tail the package appended (evidence lineage, retrieval cues) is kept as the third item, not thrown away."""
    extra, out = load_additions(), {}
    for f in sorted(glob.glob(os.path.join(pkg, "subtrees", "*_SUBTREE.md"))):
        pid = os.path.basename(f).split("_")[0]
        subs = []
        for k in parse_subtree(f)["children"]:
            items = []
            for q, a in k["qa"] + extra.get(k["id"], []):
                head, sep, tail = a.partition("**Evidence lineage:**")
                items.append([q, head.strip()] + ([("Evidence lineage:" + tail).strip()] if sep else []))
            subs.append([k["id"], k["title"], items])
        out[pid] = subs
    return out


def qa_text(qa, pid):
    return ("/* Knowledge Tree questions and answers of " + pid + ": parent -> sub-cards -> questions. Generated by tools/knowledge_tree_import.py. */\n"
            "window.KT_QA=" + json.dumps(qa, ensure_ascii=False, separators=(",", ":")) + ";\n")


# ---------- the run ----------

def git_hash(path):
    return subprocess.run(["git", "hash-object", path], capture_output=True, text=True, cwd=ROOT).stdout.strip()


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    apply = "--apply" in sys.argv
    if len(args) != 1:
        print(__doc__); return 2
    pkg = args[0]
    if os.path.isdir(os.path.join(pkg, "Meridian_Knowledge_Tree_FINAL_RELEASE")): pkg = os.path.join(pkg, "Meridian_Knowledge_Tree_FINAL_RELEASE")
    pid = package_id(pkg)
    rep, errors = [], []

    # 1. read the package
    cards, rejected = {}, []
    for f in sorted(glob.glob(os.path.join(pkg, "cards", "N-*.md"))):
        c, probs = parse_card(f)
        if probs or c is None:
            rejected.append((os.path.basename(f), probs))
        elif c["id"] in cards:
            rejected.append((os.path.basename(f), ["duplicate id " + c["id"]]))
        else:
            cards[c["id"]] = c
    rep.append("package %s: %d N cards read, %d accepted, %d rejected" % (pid, len(cards) + len(rejected), len(cards), len(rejected)))
    for name, probs in rejected: rep.append("  REJECTED " + name + ": " + "; ".join(probs))
    want = {"N-%02d" % i for i in SLOT}
    if set(cards) | {r[0][:-3] for r in rejected} != want: errors.append("the package does not hold exactly N-01..N-39")

    # 2. the registries and the slots
    chead, sk, ctail = read_registry(CARDS_JS, "SKILL_CARDS")
    thead, tree, ttail = read_registry(TREE_JS, "ONE_TREE")
    subs = {s["id"]: s for b in tree["branches"] for s in b["subs"]}
    for cid in cards:
        slot = SLOT[int(cid[2:])]
        if slot not in subs: errors.append(cid + ": slot " + slot + " is not in ONE_TREE")
        elif cid in sk and not sk[cid].get("src", "").startswith("mkt-"): errors.append(cid + ": an existing card with this id is not from this package")
    legacy = {k for k in sk if not k.startswith("N-")}
    if any(c in {x for s in subs.values() for x in s["cards"]} and c not in sk for c in cards): pass

    # 3. what a run would do
    new = ch = same = 0
    entries = {}
    for cid, c in sorted(cards.items()):
        key = hashlib.sha256((pid + "|" + cid + "|" + c["body"]).encode("utf-8")).hexdigest()[:16]
        entries[cid] = {"t": "knowledge", "title": c["title"], "body": c["body"], "src": "mkt-" + pid + "/" + cid, "ev": c["ev"], "h": key}
        old = sk.get(cid)
        if old is None: new += 1
        elif old.get("h") == key: same += 1
        else: ch += 1
    rep.append("registry: %d new, %d changed, %d unchanged" % (new, ch, same))

    # 4. subtrees (checked, reported, not stored in this phase)
    rows, sub_problems = check_subtrees(pkg, legacy | set(cards))
    qa = sum(r[2] for r in rows)
    odd = [r for r in rows if r[1] != 5 or r[2] != 15]
    rep.append("subtrees: %d files, %d sub-cards, %d Q&A; %d do not have the stated 5 x 3" % (len(rows), sum(r[1] for r in rows), qa, len(odd)))
    for pidn, why in sub_problems[:40]: rep.append("  SUBTREE " + pidn + ": " + why)
    if len(sub_problems) > 40: rep.append("  ... %d more" % (len(sub_problems) - 40))
    for r in odd[:12]: rep.append("  not 5x3: %s has %d sub-cards, %d Q&A" % r)
    if len(odd) > 12: rep.append("  ... %d more" % (len(odd) - 12))
    qa_all = build_qa(pkg)
    # questions another package imported (tools/career_library_import.py: cards whose src is not this package's) stay;
    # this package rewrites only its own parents
    if os.path.isfile(QA_JS):
        _, have_qa, _ = read_registry(QA_JS, "KT_QA")
        for k, v in have_qa.items():
            src = sk.get(k, {}).get("src", "")
            if k not in qa_all and src and not src.startswith("mkt-"): qa_all[k] = v
    qa_new = qa_text(qa_all, pid)
    have = open(QA_JS, encoding="utf-8").read() if os.path.isfile(QA_JS) else ""
    rep.append("kt-qa.js: %d parents, %d questions, %d KB; %s" % (len(qa_all), sum(len(i[2]) for v in qa_all.values() for i in v), len(qa_new.encode("utf-8")) // 1024, "unchanged" if have == qa_new else "would change"))
    rep.append("legacy upgrades: %d files not imported (they would replace existing bodies)" % len(glob.glob(os.path.join(pkg, "legacy-card-upgrades", "*.md"))))

    status = "FAILED" if errors else ("PARTIAL" if rejected or sub_problems or odd else "SUCCESS")
    if errors:
        rep += ["  ERROR " + e for e in errors]
    elif apply:
        for cid, e in entries.items(): sk[cid] = e
        for cid in cards:
            s = subs[SLOT[int(cid[2:])]]
            if cid not in s["cards"]: s["cards"].append(cid)
            tree.setdefault("titles", {})[cid] = cards[cid]["title"]
        open(QA_JS, "w", encoding="utf-8").write(qa_new)
        write_registry(CARDS_JS, chead, sk, ctail)
        write_registry(TREE_JS, thead, tree, ttail)
        for lk in LOCKS:
            d = json.load(open(lk, encoding="utf-8"))
            for name, p in (("skill-cards.js", CARDS_JS), ("one-tree.js", TREE_JS), ("kt-qa.js", QA_JS)):
                if name in d: d[name] = git_hash(p)
            open(lk, "w", encoding="utf-8").write(json.dumps(d, indent=1, ensure_ascii=False) + "\n")
        # read back and compare with the input
        _, sk2, _ = read_registry(CARDS_JS, "SKILL_CARDS")
        _, tr2, _ = read_registry(TREE_JS, "ONE_TREE")
        subs2 = {s["id"]: s for b in tr2["branches"] for s in b["subs"]}
        bad = [c for c in cards if sk2.get(c, {}).get("h") != entries[c]["h"] or c not in subs2[SLOT[int(c[2:])]]["cards"]]
        rep.append("read back: %d of %d N cards present with the same key and linked into the tree" % (len(cards) - len(bad), len(cards)))
        back = json.JSONDecoder().raw_decode(open(QA_JS, encoding="utf-8").read(), open(QA_JS, encoding="utf-8").read().index("window.KT_QA=") + 13)[0]
        if back != qa_all: bad.append("kt-qa.js")
        rep.append("read back: kt-qa.js holds %d questions, equal to the parsed subtrees: %s" % (sum(len(i[2]) for v in back.values() for i in v), back == qa_all))
        if bad: status = "FAILED"; rep.append("  MISMATCH " + ", ".join(bad))
    rep.append("mode: " + ("apply" if apply else "dry run (nothing written)"))
    rep.append("STATUS " + status)
    print("\n".join(rep))
    return 0 if status == "SUCCESS" else (1 if status == "FAILED" else 3)


if __name__ == "__main__":
    sys.exit(main())
