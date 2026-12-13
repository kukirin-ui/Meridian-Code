#!/usr/bin/env python3
"""library/learn-merge: the daily merge of what the family learned in use, on the phone, from Meridian's own place.

Core writes the verified work to Download/meridian-train every day (library/learn-export: train_<slot>_<date>.jsonl, one
chat-format row per episode) and then starts this script through Termux. It needs no clone of any repository.

  python3 ~/.meridian/engine/learn-merge/script/merge.py [--from DIR] [--out DIR] [--min N] [--rules FILE]

  --from   the exports (default ~/storage/downloads/meridian-train)
  --out    the training data (default ~/.meridian/data/library-learn-merge/train): <slot>_vN.jsonl, one new version per
           slot only when it gained at least --min new rows (default 100); the rows short of that wait in the exports
  --rules  the family's secret shapes (default the copy Core ships beside this script, from core/secrets)

Only passed work trains (outcome pass or teacher, or trust VERIFIED); a row that looks like it holds a key, token or
password is left out; a row already in the slot's newest version is not added twice. Nothing is deleted.
Lines: "ready <slot> <rows>" for each new version (Core turns them into one quiet notice), "<slot> ..." notes,
then LEARN-OK, or LEARN-FAILED <why> (exit 1).
"""
import argparse
import glob
import json
import os
import re
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))


def jl(path):
    out = []
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                try:
                    out.append(json.loads(line))
                except ValueError:
                    pass
    return out


def versions(d, slot):
    vs = []
    for f in glob.glob(os.path.join(d, "%s_v*.jsonl" % slot)):
        m = re.search(r"_v(\d+)\.jsonl$", f)
        if m:
            vs.append(int(m.group(1)))
    return sorted(vs)


def secret_shapes(path):
    """the family's one list (core/secrets/conf/secret-rules.json); its patterns are written for JavaScript and Java"""
    r = json.load(open(path, encoding="utf-8"))
    out = [re.compile(r["key_begin"])]
    for rule in r.get("rules", []):
        flags = re.I if "i" in rule.get("flags", "") else 0
        out.append(re.compile(rule["re"], flags))
    return out


def passed(r):
    return r.get("outcome") in ("pass", "teacher") or r.get("trust") == "VERIFIED"


def key(r):
    m = r["messages"]
    return (str(m[-2].get("content", "")).strip().lower()[:400], str(m[-1].get("content", "")).strip()[:400])


def main():
    ap = argparse.ArgumentParser(description="the daily merge of what the family learned in use")
    ap.add_argument("--from", dest="src", default=os.path.expanduser("~/storage/downloads/meridian-train"))
    ap.add_argument("--out", default=os.path.expanduser("~/.meridian/data/library-learn-merge/train"))
    ap.add_argument("--min", type=int, default=100)
    ap.add_argument("--rules", default=os.path.join(os.path.dirname(HERE), "conf", "secret-rules.json"))
    a = ap.parse_args()
    try:
        shapes = secret_shapes(a.rules)
    except Exception as e:
        print("LEARN-FAILED the secret shapes could not be read (%s): run Core's setup again" % e)
        return 1
    files = sorted(glob.glob(os.path.join(a.src, "train_*_*.jsonl")))
    if not files:
        print("no exports in %s yet" % a.src)
        print("LEARN-OK")
        return 0
    by, secret = {}, 0
    for f in files:
        m = re.match(r"train_([a-z][a-z-]*)_\d+\.jsonl$", os.path.basename(f))
        if not m:
            continue
        for r in jl(f):
            msgs = r.get("messages")
            if not (isinstance(msgs, list) and len(msgs) >= 2 and str(msgs[-1].get("content", "")).strip()) or not passed(r):
                continue
            text = json.dumps(msgs, ensure_ascii=False)
            if any(s.search(text) for s in shapes):
                secret += 1
                continue
            slot = str(r.get("slot") or r.get("role") or m.group(1))
            if not re.match(r"^[a-z][a-z-]{1,31}$", slot):
                continue
            by.setdefault(slot, []).append(r)
    if secret:
        print("left out %d rows that look like they hold a key, token or password" % secret)
    try:
        os.makedirs(a.out, exist_ok=True)
    except OSError as e:
        print("LEARN-FAILED %s could not be made (%s)" % (a.out, e))
        return 1
    least = max(1, a.min)
    for slot, rows in sorted(by.items()):
        vs = versions(a.out, slot)
        mine = jl(os.path.join(a.out, "%s_v%d.jsonl" % (slot, vs[-1]))) if vs else []
        have = set(key(r) for r in mine if isinstance(r.get("messages"), list) and len(r["messages"]) >= 2)
        add = []
        for r in rows:
            k = key(r)
            if k in have:
                continue
            have.add(k)
            add.append({"messages": [x for x in r["messages"] if x.get("role") in ("system", "user", "assistant")], "slot": slot,
                        "id": r.get("id") or "", "source": "export:" + str(r.get("app") or "chat"), "outcome": r.get("outcome") or "pass"})
        if not add:
            print("%s nothing new" % slot)
            continue
        if len(add) < least:
            print("%s %d new rows waiting (a new version at %d)" % (slot, len(add), least))
            continue
        p = os.path.join(a.out, "%s_v%d.jsonl" % (slot, (vs[-1] if vs else 0) + 1))
        tmp = p + ".part"
        try:
            with open(tmp, "w", encoding="utf-8") as f:
                for r in mine + add:
                    f.write(json.dumps(r, ensure_ascii=False) + "\n")
            os.replace(tmp, p)
            json.dump({"slot": slot, "rows": len(mine) + len(add), "added": len(add), "built": time.strftime("%Y-%m-%d")},
                      open(os.path.join(a.out, "knowledge_%s.json" % slot), "w", encoding="utf-8"), ensure_ascii=False)
        except OSError as e:
            print("LEARN-FAILED %s could not be written (%s)" % (p, e))
            return 1
        print("%s %d rows + %d learned in use -> %s" % (slot, len(mine), len(add), os.path.basename(p)))
        print("ready %s %d" % (slot, len(add)))
    print("LEARN-OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
