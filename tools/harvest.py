#!/usr/bin/env python3
"""Harvest: copy the pieces a station recognized in the old code into the station's found/ folder, untouched.

Every station.json lists what it found in the old code under "found":
    {"repo": "clean-meridian", "path": "apps/chat/web/chat.js", "symbols": ["meshScript", "portTune"]}
    {"repo": "clean-meridian", "path": "knowledge/pack/scripts/search-up.sh"}            (no symbols: the whole file)
    {"repo": "clean-meridian", "path": "docs/ports.json", "json": "models.jobs"}          (one part of a JSON file)

For each entry this writes found/<file name> with every piece in the order listed, each headed by where it came from
(repository, commit, path, lines). A piece that cannot be found fails the run: found/ never holds a guess.

Nothing in found/ runs or is connected: it is the old code set aside, read while the station is written anew.

    python3 tools/harvest.py --old /path/to/clean-meridian [--station engine/router] [--check]
"""
import argparse
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


# ---------------------------------------------------------------- C-like sources (JavaScript, Java)
def _skip_string(s, i, q):
    i += 1
    while i < len(s):
        c = s[i]
        if c == "\\":
            i += 2
            continue
        if q == "`" and c == "$" and i + 1 < len(s) and s[i + 1] == "{":
            i = _balance(s, i + 1, "{", "}")
            continue
        if c == q:
            return i + 1
        if c == "\n" and q != "`":
            return i + 1
        i += 1
    return i


def _skip_regex(s, i):
    i += 1
    cls = False
    while i < len(s):
        c = s[i]
        if c == "\\":
            i += 2
            continue
        if c == "[":
            cls = True
        elif c == "]":
            cls = False
        elif c == "/" and not cls:
            i += 1
            while i < len(s) and s[i].isalpha():
                i += 1
            return i
        elif c == "\n":
            return i
        i += 1
    return i


def _regex_allowed(s, i):
    j = i - 1
    while j >= 0 and s[j] in " \t":
        j -= 1
    if j < 0:
        return True
    if s[j] in "(,=:[!&|?{};+-*%<>~^\n":
        return True
    m = re.search(r"(return|typeof|case|in|of|void)\s*$", s[max(0, j - 8):j + 1])
    return bool(m)


def _balance(s, i, open_c, close_c):
    """from the opening bracket at s[i] to just after its closing one, skipping strings, comments and regexes"""
    depth = 0
    while i < len(s):
        c = s[i]
        if c in "'\"`":
            i = _skip_string(s, i, c)
            continue
        if c == "/" and i + 1 < len(s) and s[i + 1] == "/":
            i = s.find("\n", i)
            i = len(s) if i < 0 else i
            continue
        if c == "/" and i + 1 < len(s) and s[i + 1] == "*":
            k = s.find("*/", i + 2)
            i = len(s) if k < 0 else k + 2
            continue
        if c == "/" and _regex_allowed(s, i):
            i = _skip_regex(s, i)
            continue
        if c in "{[(":
            depth += 1
        elif c in "}])":
            depth -= 1
            if depth == 0 and c == close_c:
                return i + 1
        i += 1
    return i


def _statement_end(s, i):
    """from i to just after the ';' that ends a const/let/var statement at depth 0"""
    depth = 0
    while i < len(s):
        c = s[i]
        if c in "'\"`":
            i = _skip_string(s, i, c)
            continue
        if c == "/" and i + 1 < len(s) and s[i + 1] == "/":
            i = s.find("\n", i)
            i = len(s) if i < 0 else i
            continue
        if c == "/" and i + 1 < len(s) and s[i + 1] == "*":
            k = s.find("*/", i + 2)
            i = len(s) if k < 0 else k + 2
            continue
        if c == "/" and _regex_allowed(s, i):
            i = _skip_regex(s, i)
            continue
        if c in "{[(":
            depth += 1
        elif c in "}])":
            depth -= 1
        elif c == ";" and depth == 0:
            return i + 1
        i += 1
    return i


def _with_comment(s, start):
    """move start back over the comment block written directly above the piece"""
    lines = s[:start].split("\n")
    lines.pop()  # the part of the piece's own line before it
    keep = 0
    in_block = False
    for ln in reversed(lines):
        t = ln.strip()
        if in_block:
            keep += 1
            if t.startswith("/*") or t.startswith("/**"):
                in_block = False
            continue
        if t.endswith("*/"):
            keep += 1
            if not (t.startswith("/*") or t.startswith("/**")):
                in_block = True
            continue
        if t.startswith("//"):
            keep += 1
            continue
        break
    line_start = s.rfind("\n", 0, start) + 1
    for _ in range(keep):
        line_start = s.rfind("\n", 0, line_start - 1) + 1
    return line_start


def find_c_like(s, name, java=False):
    pats = [r"(?m)^[ \t]*(?:async\s+)?function\s+%s\s*\(" % re.escape(name),
            r"(?m)^[ \t]*(?:const|let|var)\s+%s\s*=" % re.escape(name),
            r"(?m)^[ \t]*(?:W\.|window\.)%s\s*=" % re.escape(name)]
    if java:
        pats = [r"(?m)^[ \t]*(?:(?:public|private|protected|static|final|synchronized)\s+)+(?:[\w<>\[\],.? ]+\s+)?%s\s*\([^;{]*\)\s*(?:throws[^{]*)?\{" % re.escape(name),
                r"(?m)^[ \t]*(?:(?:public|private|protected|static|final)\s+)*(?:class|interface|enum)\s+%s\b" % re.escape(name),
                r"(?m)^[ \t]*(?:(?:public|private|protected|static|final)\s+)+[\w<>\[\],.? ]+\s+%s\s*=" % re.escape(name)]
    for p in pats:
        m = re.search(p, s)
        if not m:
            continue
        head = s[m.start():m.end()]
        if java and "=" in head.split("(")[0] and not re.search(r"\b(class|interface|enum)\b", head):
            end = _statement_end(s, m.start())
        elif re.search(r"\b(const|let|var)\b", head) or re.search(r"(W\.|window\.)%s\s*=$" % re.escape(name), head.strip()):
            end = _statement_end(s, m.start())
        else:
            b = s.find("{", m.end() - 1 if head.endswith("{") else m.end())
            end = _balance(s, b, "{", "}")
        start = _with_comment(s, m.start())
        return start, end
    return None


# ---------------------------------------------------------------- Python
def find_python(s, name):
    m = re.search(r"(?m)^([ \t]*)(?:class|def)\s+%s\b" % re.escape(name), s)
    if not m:
        m = re.search(r"(?m)^()%s\s*=" % re.escape(name), s)
        if not m:
            return None
        end = s.find("\n", m.end())
        return m.start(), len(s) if end < 0 else end + 1
    indent = len(m.group(1).expandtabs())
    pos = s.find("\n", m.end()) + 1
    end = len(s)
    while pos < len(s):
        nl = s.find("\n", pos)
        line = s[pos:] if nl < 0 else s[pos:nl]
        if line.strip() and not line.strip().startswith("#") and len(line) - len(line.lstrip()) <= indent:
            end = pos
            break
        pos = len(s) if nl < 0 else nl + 1
    return _with_comment_py(s, m.start()), end


def _with_comment_py(s, start):
    line_start = s.rfind("\n", 0, start) + 1
    while line_start > 0:
        prev = s.rfind("\n", 0, line_start - 1) + 1
        if s[prev:line_start].strip().startswith("#"):
            line_start = prev
        else:
            break
    return line_start


# ---------------------------------------------------------------- one entry
def lines_of(s, a, b):
    return s.count("\n", 0, a) + 1, s.count("\n", 0, max(a, b - 1)) + 1


def harvest_entry(old, sha, e):
    path = os.path.join(old, e["path"])
    s = open(path, encoding="utf-8").read()
    ext = os.path.splitext(path)[1]
    note = "#" if ext in (".py", ".sh", ".smali", "") else "//"
    out = []
    origin = "%s@%s %s" % (e.get("repo", "clean-meridian"), sha, e["path"])
    if "json" in e:
        d = json.load(open(path, encoding="utf-8"))
        for k in e["json"].split("."):
            d = d[k]
        return json.dumps({"_from": origin + " " + e["json"], "value": d}, indent=1, ensure_ascii=False) + "\n", ".json"
    if not e.get("symbols"):
        a, b = 1, s.count("\n") + 1
        head = ("%s found: %s, whole file (lines %d-%d)\n" % (note, origin, a, b))
        if s.startswith("#!"):
            first, rest = s.split("\n", 1)
            return first + "\n" + head + rest, ext
        return head + s, ext
    for name in e["symbols"]:
        if ext == ".smali":
            ms = list(re.finditer(r"^\.method [^\n]*?\b" + re.escape(name) + r"\(.*?^\.end method$", s, re.S | re.M))
            if not ms:
                raise SystemExit("harvest: %s not found in %s" % (name, e["path"]))
            for m in ms:
                la, lb = lines_of(s, m.start(), m.end())
                out.append("%s found: %s lines %d-%d (%s)\n%s\n" % (note, origin, la, lb, name, m.group(0)))
            continue
        if ext == ".py":
            r = find_python(s, name)
        else:
            r = find_c_like(s, name, java=(ext == ".java"))
        if not r:
            raise SystemExit("harvest: %s not found in %s" % (name, e["path"]))
        a, b = r
        la, lb = lines_of(s, a, b)
        out.append("%s found: %s lines %d-%d (%s)\n%s\n" % (note, origin, la, lb, name, s[a:b].rstrip("\n")))
    return "\n".join(out), ext


def station_dirs(only):
    for area in sorted(os.listdir(ROOT)):
        a = os.path.join(ROOT, area)
        if not os.path.isdir(a) or area.startswith(".") or area == "tools":
            continue
        for st in sorted(os.listdir(a)):
            p = os.path.join(a, st)
            if os.path.isfile(os.path.join(p, "station.json")) and (not only or os.path.relpath(p, ROOT) == only.rstrip("/")):
                yield p


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--old", required=True, help="a checkout of the old repository (clean-meridian)")
    ap.add_argument("--station", default="", help="only this station, e.g. engine/router")
    ap.add_argument("--check", action="store_true", help="fail if found/ differs from what the old code gives")
    a = ap.parse_args()
    sha = subprocess.check_output(["git", "-C", a.old, "rev-parse", "--short", "HEAD"], text=True).strip()
    bad = 0
    for st in station_dirs(a.station):
        meta = json.load(open(os.path.join(st, "station.json")))
        want = {}
        for e in meta.get("found", []):
            text, ext = harvest_entry(a.old, sha, e)
            base = os.path.basename(e["path"])
            name = base if ext != ".json" or base.endswith(".json") else base + ".json"
            if "json" in e:
                name = os.path.splitext(base)[0] + "." + e["json"] + ".json"
            want[name] = want.get(name, "") + text
        fd = os.path.join(st, "found")
        if a.check:
            have = {f: open(os.path.join(fd, f), encoding="utf-8").read() for f in (os.listdir(fd) if os.path.isdir(fd) else [])}
            norm = lambda t: re.sub(r"@[0-9a-f]{7,40} ", "@ ", t)
            if {k: norm(v) for k, v in have.items()} != {k: norm(v) for k, v in want.items()}:
                print("differs: " + os.path.relpath(st, ROOT)); bad += 1
            continue
        if want:
            os.makedirs(fd, exist_ok=True)
            for f in os.listdir(fd):
                os.remove(os.path.join(fd, f))
            for f, t in want.items():
                open(os.path.join(fd, f), "w", encoding="utf-8").write(t)
        print("%-40s %d file(s)" % (os.path.relpath(st, ROOT), len(want)))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
