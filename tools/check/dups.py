#!/usr/bin/env python3
"""The same function written twice: the guard that keeps one engine for each job.

    python3 tools/check/dups.py           list every function whose body is written in more than one file
    python3 tools/check/dups.py --check   the same, exit 1 when there is one (tools/check/check.py runs it)

Looked at: the Java of every station (src/main/java, src/android/java) and the pages' scripts (web/*.js), not tests,
not third-party code, not tools. A function counts from 5 lines and 200 characters of body; comments and spacing are
ignored when bodies are compared. Two files with the same body are one job done twice: keep one owner and let the
other call it (docs/DUPLICATES.md records each decision).
"""
import collections, hashlib, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
FN = re.compile(r'(?:function\s+([A-Za-z_$][\w$]*)\s*\(|(?:public|private|protected|static|final|\s)+[\w<>\[\], ?]+\s+([A-Za-z_]\w*)\s*\([^;{)]*\)\s*(?:throws [\w., ]+)?\s*)\{')

SKIP = {".git", "node_modules", "build", "found", "test", "docs", "third", "tools", ".github", ".gradle"}

def files():
    """every station's code on disk (not only what git tracks: a new file counts before it is committed)"""
    for dp, dn, fn in os.walk(ROOT):
        dn[:] = [d for d in dn if d not in SKIP]
        rel = os.path.relpath(dp, ROOT).replace(os.sep, "/")
        for n in fn:
            f = (rel + "/" + n) if rel != "." else n
            if n.endswith(".java") and ("/src/main/java/" in f or "/src/android/java/" in f): yield f
            elif n.endswith(".js") and "/web/" in "/" + f: yield f

def groups():
    g = collections.defaultdict(list)
    for f in files():
        try: s = open(os.path.join(ROOT, f), encoding="utf-8").read()
        except (OSError, UnicodeDecodeError): continue
        if len(s) > 400000: continue   # generated data (the knowledge tree), not code
        for m in FN.finditer(s):
            i, d, j = m.end(), 1, m.end()
            while j < len(s) and d > 0:
                d += {"{": 1, "}": -1}.get(s[j], 0); j += 1
            body = re.sub(r"//[^\n]*", "", re.sub(r"/\*.*?\*/", "", s[i:j - 1], flags=re.S))
            norm = re.sub(r"\s+", "", body)
            if len([l for l in body.split("\n") if l.strip()]) < 5 or len(norm) < 200: continue
            g[hashlib.sha1(norm.encode()).hexdigest()].append((f, m.group(1) or m.group(2), s[:m.start()].count("\n") + 1))
    return [v for v in g.values() if len({x[0] for x in v}) > 1]

def main():
    dup = groups()
    for v in dup: print("written twice: %s in %s" % (v[0][1], ", ".join("%s:%d" % (x[0], x[2]) for x in v)))
    print("duplicates: %d" % len(dup) if dup else "duplicates: none")
    if "--check" in sys.argv and dup: sys.exit(1)

if __name__ == "__main__": main()
