#!/usr/bin/env python3
"""The whole old system taken apart: every file, every function, and where each one stands.

    python3 tools/inventory.py --old <clean-meridian checkout> [--out atlas/inventory]

Reads, never writes, the old repository (only files git tracks). Writes:

    files.jsonl     one row per file: path, bytes, lines, sha256, language, group, app, old map node(s)
    units.jsonl     one row per function, method or class: file, name, kind, lines a-b, parent, and its standing:
                      built     taken by a Meridian-Code station that is built
                      found     taken by a station that is not built yet
                      mapped    only its file is named by the old map (Clean-Meridian system/), nothing taken yet
                      none      nobody has it
    SUMMARY.md      the counts, by group, language, app and standing; the biggest units nobody has

Generated; never edited by hand. Same input, same output (sorted, no clock).
Needs: pip install tree-sitter tree-sitter-javascript tree-sitter-java tree-sitter-kotlin tree-sitter-python tree-sitter-bash tree-sitter-c tree-sitter-cpp
"""
import argparse, collections, hashlib, json, os, re, subprocess, sys

import tree_sitter as ts
import tree_sitter_bash, tree_sitter_c, tree_sitter_cpp, tree_sitter_java, tree_sitter_javascript, tree_sitter_kotlin, tree_sitter_python

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GRAMMARS = {"javascript": tree_sitter_javascript, "java": tree_sitter_java, "kotlin": tree_sitter_kotlin, "python": tree_sitter_python,
            "bash": tree_sitter_bash, "c": tree_sitter_c, "cpp": tree_sitter_cpp}
PARSERS = {k: ts.Parser(ts.Language(m.language())) for k, m in GRAMMARS.items()}
EXT = {".js": "javascript", ".mjs": "javascript", ".cjs": "javascript", ".java": "java", ".kt": "kotlin", ".kts": "kotlin", ".py": "python",
       ".sh": "bash", ".bash": "bash", ".c": "c", ".h": "c", ".cpp": "cpp", ".cc": "cpp", ".hpp": "cpp", ".smali": "smali", ".html": "html",
       ".htm": "html", ".css": "css", ".json": "json", ".jsonl": "jsonl", ".md": "markdown", ".txt": "text", ".xml": "xml", ".yml": "yaml",
       ".yaml": "yaml", ".gradle": "gradle", ".properties": "properties", ".tsv": "tsv", ".csv": "csv"}
CODE = {"javascript", "java", "kotlin", "python", "bash", "c", "cpp", "smali", "html"}


def git(old, *a):
    return subprocess.run(["git", "-C", old, *a], check=True, capture_output=True).stdout


def language(path, head):
    ext = os.path.splitext(path)[1].lower()
    if ext in EXT: return EXT[ext]
    if head.startswith(b"#!"):
        first = head.split(b"\n", 1)[0]
        if b"python" in first: return "python"
        if b"node" in first: return "javascript"
        if b"sh" in first: return "bash"
    return ext[1:] if ext else "none"


def group(path, lang):
    p = path
    if p.startswith("tests/") or "/src/test/" in p or "/tests/" in p: return "test"
    if lang in CODE and lang != "html" or (lang == "html" and not p.startswith(("knowledge/", "system/"))):
        return "smali" if lang == "smali" else "code"
    if p.startswith("knowledge/"): return "knowledge"
    if p.startswith("system/"): return "old-map"
    if p.startswith("third_party/"): return "third-party"
    if p.startswith("brand/") or lang in ("png", "webp", "jpg", "jpeg", "svg", "ico", "ttf", "otf", "woff", "woff2", "mp3", "ogg", "wav"): return "asset"
    if p.startswith("docs/") or lang == "markdown": return "doc"
    if p.startswith(".github/") or lang in ("gradle", "properties") or "/build-java/" in p or p.endswith((".SF", ".RSA", ".MF")) or p in ("version.properties", ".gitignore"):
        return "build"
    if lang == "smali": return "smali"
    if lang in CODE or lang == "css": return "code"
    return "data"


def app_of(path):
    m = re.match(r"apps/([^/]+)/", path)
    if m: return m.group(1)
    if path.startswith("shared/"): return "shared"
    return path.split("/", 1)[0] if "/" in path else "(top)"


# ------------------------------------------------------------------------------------------------ units: what is named
FUNC_JS = {"function_expression", "function", "arrow_function", "generator_function"}


def _text(n, src):
    return src[n.start_byte:n.end_byte].decode("utf-8", "replace")


def _js_name(n, src):
    t = n.type
    if t in ("function_declaration", "generator_function_declaration", "class_declaration"):
        k = n.child_by_field_name("name"); return (_text(k, src), "class" if t == "class_declaration" else "function") if k else None
    if t == "method_definition":
        k = n.child_by_field_name("name"); return (_text(k, src), "method") if k else None
    if t == "variable_declarator":
        v, k = n.child_by_field_name("value"), n.child_by_field_name("name")
        if v is not None and k is not None and k.type == "identifier" and (v.type in FUNC_JS or v.type == "class"): return (_text(k, src), "function" if v.type != "class" else "class")
    if t == "assignment_expression":
        v, k = n.child_by_field_name("right"), n.child_by_field_name("left")
        if v is not None and k is not None and v.type in FUNC_JS:
            name = _text(k, src).split(".")[-1].strip()
            if re.fullmatch(r"[A-Za-z_$][\w$]*", name): return (name, "function")
    if t == "pair":
        v, k = n.child_by_field_name("value"), n.child_by_field_name("key")
        if v is not None and k is not None and v.type in FUNC_JS:
            name = _text(k, src).strip("'\"")
            if re.fullmatch(r"[A-Za-z_$][\w$]*", name): return (name, "method")
    return None


def _decl_name(n, src):
    k = n.child_by_field_name("name")
    return _text(k, src) if k is not None else None


def _c_name(n, src):
    d = n.child_by_field_name("declarator")
    while d is not None and d.type not in ("identifier", "field_identifier", "qualified_identifier", "destructor_name", "operator_name"):
        nxt = d.child_by_field_name("declarator")
        if nxt is None: break
        d = nxt
    return _text(d, src) if d is not None else None


def value_of(lang, n, src):
    """a named value outside any function: a constant, a table, a setting"""
    t = n.type
    if lang == "javascript" and t == "variable_declarator":
        k, v = n.child_by_field_name("name"), n.child_by_field_name("value")
        if k is not None and k.type == "identifier" and (v is None or (v.type not in FUNC_JS and v.type != "class")): return _text(k, src)
    if lang == "java" and t == "field_declaration":
        for c in n.children:
            if c.type == "variable_declarator": return _decl_name(c, src)
    if lang == "kotlin" and t == "property_declaration":
        for c in n.children:
            if c.type == "variable_declaration":
                for d in c.children:
                    if d.type in ("simple_identifier", "identifier"): return _text(d, src)
    if lang == "python" and t == "expression_statement" and n.parent is not None and n.parent.type == "module":
        c = n.children[0] if n.children else None
        if c is not None and c.type == "assignment":
            k = c.child_by_field_name("left")
            if k is not None and k.type == "identifier": return _text(k, src)
    return None


def name_of(lang, n, src):
    t = n.type
    if lang == "javascript": return _js_name(n, src)
    if lang == "java":
        if t in ("class_declaration", "interface_declaration", "enum_declaration", "record_declaration", "annotation_type_declaration"): return (_decl_name(n, src), "class")
        if t in ("method_declaration", "constructor_declaration", "compact_constructor_declaration"): return (_decl_name(n, src), "method")
    if lang == "kotlin":
        if t in ("class_declaration", "object_declaration"):
            for c in n.children:
                if c.type in ("type_identifier", "simple_identifier", "identifier"): return (_text(c, src), "class")
        if t == "function_declaration":
            for c in n.children:
                if c.type in ("simple_identifier", "identifier"): return (_text(c, src), "function")
    if lang == "python":
        if t == "function_definition": return (_decl_name(n, src), "function")
        if t == "class_definition": return (_decl_name(n, src), "class")
    if lang == "bash" and t == "function_definition": return (_decl_name(n, src), "function")
    if lang in ("c", "cpp"):
        if t == "function_definition": return (_c_name(n, src), "function")
        if t in ("struct_specifier", "class_specifier") and n.child_by_field_name("body") is not None: return (_decl_name(n, src), "class")
    return None


def units_tree(lang, src, line0=0):
    """every named unit with its parent; nested functions are kept, with the unit that holds them as parent"""
    out = []
    tree = PARSERS[lang].parse(src)
    stack = [(tree.root_node, None, False)]
    while stack:
        n, parent, inside = stack.pop()
        got = name_of(lang, n, src)
        here, inner = parent, inside
        if not got and not inside:
            v = value_of(lang, n, src)
            if v: out.append({"name": v, "kind": "value", "a": n.start_point[0] + 1 + line0, "b": n.end_point[0] + 1 + line0, "parent": parent, "top": True})
        if got and got[0]:
            body = n
            if lang == "javascript" and n.type in ("variable_declarator", "assignment_expression", "pair"):
                body = n.child_by_field_name("value") or n.child_by_field_name("right") or n
            a, b = n.start_point[0] + 1 + line0, body.end_point[0] + 1 + line0
            out.append({"name": got[0], "kind": got[1], "a": a, "b": b, "parent": parent, "top": got[1] != "class" and not inside})
            here = got[0] if parent is None else parent + "." + got[0]
            inner = inside or got[1] != "class"
        for c in reversed(n.children): stack.append((c, here, inner))
    return out, tree.root_node.has_error


SMALI_CLASS = re.compile(r"^\.class\b.*?(L[^;]+;)", re.M)
SMALI_METHOD = re.compile(r"^\.method\b[^\n]*?([\w$<>]+)\(", re.M)


def units_smali(text):
    out = []; cls = SMALI_CLASS.search(text); cname = cls.group(1)[1:-1].split("/")[-1] if cls else None
    lines = text.split("\n")
    start = None; name = None
    for i, l in enumerate(lines, 1):
        if l.startswith(".method"):
            m = SMALI_METHOD.match(l); start, name = i, m.group(1) if m else "?"
        elif l.startswith(".end method") and start:
            out.append({"name": name, "kind": "method", "a": start, "b": i, "parent": cname, "top": True}); start = None
    if cname: out.insert(0, {"name": cname, "kind": "class", "a": 1, "b": len(lines), "parent": None, "top": not out})
    return out, False


def units_html(src):
    out = []; err = False; text = src.decode("utf-8", "replace")
    for m in re.finditer(r"<script\b[^>]*>(.*?)</script>", text, re.S):
        if not m.group(1).strip(): continue
        line0 = text.count("\n", 0, m.start(1))
        u, e = units_tree("javascript", m.group(1).encode("utf-8"), line0); out += u; err = err or e
    return out, err


# ------------------------------------------------------------------------------------------------ who has what
def stations():
    """Meridian-Code: (path -> {symbol or '*': [(station, built)]})"""
    claims = collections.defaultdict(lambda: collections.defaultdict(list))
    for area in sorted(os.listdir(HERE)):
        ad = os.path.join(HERE, area)
        if not os.path.isdir(ad) or area.startswith(".") or area in ("tools", "build", "atlas"): continue
        for sid in sorted(os.listdir(ad)):
            f = os.path.join(ad, sid, "station.json")
            if not os.path.isfile(f): continue
            st = json.load(open(f)); built = st.get("state") == "built"
            for e in st.get("found", []) or []:
                if e.get("repo", "clean-meridian") != "clean-meridian": continue
                for s in (e.get("symbols") or ["*"]): claims[e["path"]][s].append((area + "/" + sid, built))
    return claims


def old_map(old):
    """Clean-Meridian system/: path -> [area/node] (file level, from node-manifest source_paths)"""
    out = collections.defaultdict(list); base = os.path.join(old, "system")
    for area in sorted(os.listdir(base)):
        ad = os.path.join(base, area)
        if not os.path.isdir(ad): continue
        for node in sorted(os.listdir(ad)):
            f = os.path.join(ad, node, "node-manifest.json")
            if not os.path.isfile(f): continue
            for sp in json.load(open(f)).get("source_paths", []):
                if sp.get("repo", "clean-meridian") == "clean-meridian" and sp.get("path"): out[sp["path"].rstrip("/")].append(area + "/" + node)
    return out


def map_nodes(path, om):
    hit = list(om.get(path, []))
    for p, nodes in om.items():
        if p != path and path.startswith(p + "/"): hit += nodes
    return sorted(set(hit))


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--old", required=True); ap.add_argument("--out", default=os.path.join(HERE, "atlas", "inventory"))
    a = ap.parse_args(); old = os.path.abspath(a.old); os.makedirs(a.out, exist_ok=True)
    head = git(old, "rev-parse", "HEAD").decode().strip()
    paths = sorted(p for p in git(old, "ls-files", "-z").decode().split("\0") if p)
    claims, om = stations(), old_map(old)
    files, units, parse_errors = [], [], []
    for p in paths:
        full = os.path.join(old, p)
        if os.path.islink(full) or not os.path.isfile(full): continue
        b = open(full, "rb").read()
        lang = language(p, b[:200]); grp = group(p, lang)
        text_like = b"\0" not in b[:8192]
        nl = b.count(b"\n") + (1 if b and not b.endswith(b"\n") else 0) if text_like else 0
        row = {"path": p, "bytes": len(b), "lines": nl, "sha256": hashlib.sha256(b).hexdigest(), "lang": lang, "group": grp, "app": app_of(p), "home": p.split("/", 1)[0] if "/" in p else "(top)",
               "map": map_nodes(p, om)}
        fc = claims.get(p, {})
        if "*" in fc: row["stations"] = sorted({s for s, _ in fc["*"]})
        files.append(row)
        if grp not in ("code", "smali", "test") or lang not in CODE: continue
        try:
            if lang == "smali": us, err = units_smali(b.decode("utf-8", "replace"))
            elif lang == "html": us, err = units_html(b)
            else: us, err = units_tree(lang, b)
        except Exception as e:  # a file the parser cannot take is reported, never skipped silently
            us, err = [], True
        if err: parse_errors.append(p)
        holders = {u["parent"].split(".")[0] for u in us if u.get("top") and u["parent"]}
        for u in us:
            if u["kind"] == "class" and u["parent"] is None and u["name"] not in holders: u["top"] = True   # a class with no functions of its own: counted whole
            got = fc.get(u["name"], []) + fc.get("*", [])
            if any(bt for _, bt in got): stand = "built"
            elif got: stand = "found"
            elif row["map"]: stand = "mapped"
            else: stand = "none"
            u.update({"file": p, "lines": u["b"] - u["a"] + 1, "standing": stand, "stations": sorted({s for s, _ in got})})
            units.append(u)
    units.sort(key=lambda u: (u["file"], u["a"], u["name"]))
    with open(os.path.join(a.out, "files.jsonl"), "w") as f:
        for r in files: f.write(json.dumps(r, sort_keys=True, ensure_ascii=False) + "\n")
    with open(os.path.join(a.out, "units.jsonl"), "w") as f:
        for u in units: f.write(json.dumps({k: u[k] for k in ("file", "name", "kind", "a", "b", "lines", "parent", "top", "standing", "stations")}, ensure_ascii=False) + "\n")
    summary(a.out, old, head, files, units, parse_errors)


def table(head, rows):
    o = ["| " + " | ".join(head) + " |", "|" + "---|" * len(head)]
    for r in rows: o.append("| " + " | ".join(str(x) for x in r) + " |")
    return "\n".join(o)


def summary(out, old, head, files, units, parse_errors):
    S = ("built", "found", "mapped", "none")
    o = ["# The old system, taken apart", "", "Clean-Meridian at " + head[:12] + ". Generated by tools/inventory.py; do not edit.", ""]
    tb, tl = sum(f["bytes"] for f in files), sum(f["lines"] for f in files)
    o += ["%d files, %d bytes, %d lines. %d named units (functions, methods, classes, named values) in code, smali and tests." % (len(files), tb, tl, len(units)), ""]
    o += ["## Files by group", ""]
    g = collections.OrderedDict()
    for f in files:
        x = g.setdefault(f["group"], [0, 0, 0]); x[0] += 1; x[1] += f["bytes"]; x[2] += f["lines"]
    o += [table(["group", "files", "bytes", "lines"], sorted(([k] + v for k, v in g.items()), key=lambda r: -r[2])), ""]
    def standing_rows(key):
        c = collections.defaultdict(lambda: collections.Counter()); ln = collections.defaultdict(lambda: collections.Counter())
        top = [u for u in units if u["top"]]
        for u in top:
            k = key(u); c[k][u["standing"]] += 1; ln[k][u["standing"]] += u["lines"]
        rows = []
        for k in sorted(c, key=lambda k: -sum(ln[k].values())):
            rows.append([k] + ["%d (%d lines)" % (c[k][s], ln[k][s]) for s in S])
        return rows
    lang_of = {f["path"]: f["lang"] for f in files}; grp_of = {f["path"]: f["group"] for f in files}; app = {f["path"]: f["app"] for f in files}
    o += ["## Units and where they stand", "",
          "Counted: the outermost functions and methods (one nested in another counts with its holder; a class with no functions counts whole). built = in a built",
          "Meridian-Code station; found = in a station not built yet; mapped = only its file is named by the old map; none = nobody.", ""]
    o += ["### By group", "", table(["group"] + list(S), standing_rows(lambda u: grp_of[u["file"]])), ""]
    o += ["### By language", "", table(["language"] + list(S), standing_rows(lambda u: lang_of[u["file"]])), ""]
    o += ["### By app", "", table(["app"] + list(S), standing_rows(lambda u: app[u["file"]])), ""]
    code = [u for u in units if grp_of[u["file"]] in ("code", "smali") and u["standing"] == "none" and u["top"]]
    o += ["## The 60 biggest units nobody has (code and smali)", "", table(["file", "unit", "lines"], [[u["file"], u["name"], "%d-%d" % (u["a"], u["b"])] for u in sorted(code, key=lambda u: -u["lines"])[:60]]), ""]
    nf = collections.Counter(); nl = collections.Counter()
    for u in code: nf[u["file"]] += 1; nl[u["file"]] += u["lines"]
    o += ["## The 40 files with the most unclaimed lines", "", table(["file", "units", "lines"], [[k, nf[k], nl[k]] for k in sorted(nl, key=lambda k: -nl[k])[:40]]), ""]
    same = collections.defaultdict(list)
    for f in files:
        if f["bytes"] > 0: same[f["sha256"]].append(f)
    dup = [v for v in same.values() if len(v) > 1]
    wasted = sum(v[0]["bytes"] * (len(v) - 1) for v in dup)
    o += ["## The same bytes in more than one place", "", "%d sets of identical files; %d bytes are copies of another file." % (len(dup), wasted), "",
          table(["copies", "bytes each", "files"], [[len(v), v[0]["bytes"], "<br>".join(x["path"] for x in v[:6]) + ("<br>..." if len(v) > 6 else "")]
                                                    for v in sorted(dup, key=lambda v: -v[0]["bytes"] * (len(v) - 1))[:40]]), ""]
    o += ["## Parsed with errors (%d)" % len(parse_errors), "", "The units of these files may be incomplete; each must be read by hand.", ""] + ["- " + p for p in parse_errors] + [""]
    open(os.path.join(out, "SUMMARY.md"), "w").write("\n".join(o))
    print("files %d  units %d  parse errors %d" % (len(files), len(units), len(parse_errors)))


if __name__ == "__main__":
    sys.exit(main())
