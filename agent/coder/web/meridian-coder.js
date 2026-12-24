/* MERIDIAN_CODER  meridian-coder.js: Parallel's Coder page (agent/coder).

   Two tabs. Write new: Code on request (fixer/code), moved here from the Fixer page; Parallel hands its card in.
   Work on a project: an agent that changes a project folder in Termux the way a coding agent works:

     1 Gather   the system, no model: the project's notes file (MERIDIAN.md, else AGENTS.md or CLAUDE.md; its
                "Check: <command>" line is the project's check), a map of the files and their definitions, the files the
                task's words point at (as Agentless localizes first), Core's knowledge cards for the task, and the check's
                result before anything changes.
     1b Reproduce  before anything changes, a program that shows the problem (Agentless's reproduction test): when the
                project's check already fails, that check is the reproduction; else the model writes meridian_repro.<ext>
                in the project folder, it runs, and it must fail now, for the right reason (it loads the code). Two tries,
                then the run goes on without it; the model may say NONE when no program can check the task. Once
                written it is the judge: the model may not edit it (one that was changed is put back), finish runs it
                before the check, and it is removed when the run ends (its text stays in the log and the card).
     1c Learned fixes  when something fails now, the family's fix engine (fixer/template-repair through the page: Core's
                tested templates and the Rust rules mined from proven cards (knowledge.find), Getafix's order; the page's own copy without
                Core) offers rewrites of the suspect files. With one Allow for the batch, each is written, the
                reproduction and the check run, and it is put back unless both pass. One that passes ends the run without
                asking a model to edit (the judge still reviews it). None passing: the model is told what was tried.
     1d Patches  still failing: the model writes 3 patches at once (no tools, temperatures 0.2, 0.7, 1.0), each as
                SEARCH/REPLACE blocks, from the task, the failing output, the ranked lines and the suspect code (Agentless's
                repair: several samples, then validation). Identical ones are one candidate that counts more (Agentless's
                majority vote), the most voted and then the smallest go first; with one Allow each is applied, judged by the
                reproduction and the check, and put back unless both pass. One that passes ends the run; none, and the
                agent loop starts, told what was tried.
     2 Plan     the model writes 2 to 6 steps; they are the task list, ticked off as it goes.
     3 Work     one tool call per turn, in a plain text form this page parses (TOOL: name, then fields; an edit is an
                Aider-style SEARCH/REPLACE block). llama.cpp's own tool templates break with some models, so the form is
                ours; on a llama.cpp port a grammar holds the reply to it (dropped at once if a server refuses it).
                Tools: map list read search find uses locate inspect decompile edit write run check tick ask finish, and the
                family's look_up (this phone's library first), read_page, run_code and calculate; all described once, in
                kernel/model-tools (form). A call may start with a WHY line, which the owner sees. Reading is free. An edit or a new
                file is shown as a diff and waits for Allow unless the owner chose otherwise; a command always waits
                unless "All automatic" is on. An edit must match one place; one that breaks the file's syntax is put back
                by itself (SWE-agent's edit guard). Every change is kept so Undo puts it back.
     4 Check    finish is accepted only when the project's check passes after the last change; otherwise the result goes
                back to the model. Old tool results are shortened when the conversation grows (no model needed).
     5 Review   a second model (the router's judge job) reads the diff and says OK or its concern; the outcome goes to
                Core (evr.outcome) so the family learns which work held.

   Live view: above the log, the run as a molecule on the knowledge tree's graph (front/shell's MeridianDeck.flow, reached
   through the page as shell.deck): the phases a chain of big balls (teal: the system, violet: a model), the active one
   with a halo, gold while it waits for you, red where a run stopped; around each, what it holds (flowSpec). A tap shows
   a ball's detail (a diff, a test's output, a ranked line). An app without the shell shows the page without it.
   Where it fails: when the check fails, each test runs alone and the lines the failing tests run are ranked with the
   family's Ochiai (MeridianStruct.ochiai). Python is traced, JavaScript and TypeScript use V8's own coverage (TypeScript
   only when this node can run it), C and C++ use gcov, Java uses the JDK debugger, shell uses bash -x, Go uses go test's
   cover profile, Ruby uses Coverage, Lua uses debug.sethook. A tool that is not installed adds no lines and is not a fault.
   The model gets the ranked lines before it reads anything, and can ask again (locate). A ranked line is where to look,
   not proof of the cause.

   Models: the router's agent job (8080, the main model, first; else 8081) plans and edits; judge (8082) reviews. Core is
   asked through meridian-jobs.js, the family's one way. A turn may answer up to what the model's context leaves, at most
   the family ceiling (MeridianEngines.ANSWER, 65536 tokens); the conversation is kept to about 60 % of that context.
   A run that passed the project's own check after a change is saved as a proven card (MeridianLearn), and every run's
   outcome goes to Core (knowledge.outcome): the same two paths Media and the Fixer use. Files are touched only by
   coder.py in Termux, only inside the project folder.

     MeridianCoder.session(opts, env) -> a session: { start(), stop(), allow(yes, always), answer(text), undo(), undoAll(), state }
       env = { job(cmd, maxMs) -> Promise<{out, code}>, ask(job, body, opts) -> Promise<{ok, text, why}>, cards(task),
               ctx(), answer(n), rank(failed, passed, totalFailed), outcome(o), learn(card) }
             (the page's own by default; tests hand in stand-ins)
     MeridianCoder.pageEnv()   the page's own env, for a caller that changes one part (Self-Test: no learning, no outcome)
     MeridianCoder.form(shared) -> the reply form of kernel/model-tools: parse(text) -> { tool, args, why } or { error }, grammar()
     MeridianCoder.html(slots), MeridianCoder.wire(root)   the page
     MeridianCoder.SCRIPT   coder.py, installed to ~/.meridian/cache/agent-coder/ when missing or changed */
(function (W) {
  "use strict";
  if (W.MeridianCoder) return;

  var DIR = "~/.meridian/cache/agent-coder", PY = DIR + "/coder.py";   /* the station's own folders: cache (this script), state (undo) */
  /* the installed copy is named by a hash of this text: any change to it is installed again on the next run */
  function hash(t) { var h = 5381, i; for (i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h.toString(16); }
  var CARD_CHARS = 3000;   /* the library's room in the task text */
  var SHARED = ["look_up", "read_page", "run_code", "calculate"];   /* the family's tools a run may use besides its own (kernel/model-tools), when this app reaches their engines */
  var SCRIPT = String.raw`#!/usr/bin/env python3
# coder.py: the Coder's hands in Termux (agent/coder). One call, one JSON answer on stdout.
#   python3 coder.py OP B64JSON     OP: notes map sources list read raw search find edit write undo run syntax locate
# Every path is inside the project folder (no "..", no link out of it). An edit must match one place; a change that
# breaks the file's syntax is put back at once. Every changed file is first copied to the undo folder of its turn.
import base64, difflib, hashlib, json, os, re, shutil, subprocess, sys, tempfile

VERSION = "1"
HOME = os.path.realpath(os.path.expanduser("~"))
SKIP = {".git", "node_modules", "build", "dist", "__pycache__", ".gradle", ".idea", "venv", ".venv", "target", ".meridian-coder"}
SRC = (".py", ".js", ".mjs", ".ts", ".java", ".kt", ".c", ".h", ".cpp", ".hpp", ".cc", ".go", ".rs", ".sh", ".rb", ".lua", ".php", ".html", ".css", ".json", ".md", ".txt", ".toml", ".yaml", ".yml", ".gradle", ".xml")
DEFS = re.compile(r"^\s*(?:export\s+)?(?:async\s+)?(?:def |class |function |func |fn |pub fn |interface |struct |enum |(?:public|private|protected|static|final|abstract|\s)+[\w<>\[\], ]+\s+\w+\s*\([^;]*$)")

def out(o):
    sys.stdout.write(json.dumps(o, ensure_ascii=False)); sys.stdout.flush(); sys.exit(0)

def fail(why, **k):
    o = {"ok": False, "why": why}; o.update(k); out(o)

def root_of(a):
    r = os.path.realpath(os.path.expanduser(str(a.get("root") or "")))
    shared = os.path.realpath("/storage/emulated/0")
    if not (r == HOME or r.startswith(HOME + os.sep) or r.startswith(shared + os.sep)) or r in (HOME, "/"):
        fail("the project folder must be a folder inside your home or shared storage, not " + r)
    if not os.path.isdir(r): fail("no such folder: " + r)
    return r

def inside(root, p):
    p = str(p or "").strip()
    if not p or p == ".": return root
    full = os.path.realpath(os.path.join(root, p))
    if full != root and not full.startswith(root + os.sep): fail("outside the project folder: " + p)
    return full

def rel(root, full): return os.path.relpath(full, root)

def utf8_or_fail(full):
    """a file in another encoding would come back with a mark in place of each of its own letters: it is not touched"""
    with open(full, "rb") as f: b = f.read()
    try: b.decode("utf-8")
    except UnicodeDecodeError: fail(os.path.basename(full) + " is not UTF-8 text: changing it here would destroy its letters. Convert it first (iconv)")

def text_of(full):
    with open(full, "rb") as f: b = f.read()
    if b"\0" in b[:4096]: fail("not a text file: " + os.path.basename(full))
    return b.decode("utf-8", errors="replace")

def undo_dir(root, turn, sid=None):
    """one folder per run (sid) and turn: a turn number of an earlier run never hides this run's copy (a stale copy
    would make Undo put back a file older than this run's start)"""
    h = hashlib.sha1(root.encode()).hexdigest()[:12]; base = os.path.join(HOME, ".meridian", "state", "agent-coder", "undo", h)
    s = re.sub(r"[^a-z0-9]", "", str(sid or "").lower())[:16]
    return os.path.join(base, s, str(int(turn or 0))) if s else os.path.join(base, str(int(turn or 0)))

def tidy_undo(root, days=3):
    """the undo folders of runs older than a few days go (a run's Undo lives only as long as its page)"""
    import time
    base = os.path.dirname(undo_dir(root, 0)); now = time.time()
    if not os.path.isdir(base): return
    for n in os.listdir(base):
        p = os.path.join(base, n)
        try:
            if os.path.isdir(p) and now - os.path.getmtime(p) > days * 86400: shutil.rmtree(p, ignore_errors=True)
        except OSError: pass

def keep(root, full, turn, sid=None):
    """the file as it was before this turn changed it (once per turn); a new file is marked so undo removes it"""
    d = undo_dir(root, turn, sid); r = rel(root, full)
    dst = os.path.join(d, "files", r); mark = os.path.join(d, "new", r)
    if os.path.exists(dst) or os.path.exists(mark): return
    if os.path.exists(full):
        os.makedirs(os.path.dirname(dst), exist_ok=True); shutil.copy2(full, dst)
    else:
        os.makedirs(os.path.dirname(mark), exist_ok=True); open(mark, "w").close()

def _bin(*names):
    for n in names:
        if shutil.which(n): return n
    return None

def _check(cmd, scratch=None):
    """the compiler's own words, or None when it accepts the file; a crash of the tool is not a fault"""
    bad = None
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=45)
        if p.returncode != 0:
            bad = ((p.stderr or p.stdout or "").strip() or "the compiler rejected the file")[-800:]
    except Exception:
        bad = None
    if scratch: shutil.rmtree(scratch, ignore_errors=True)
    return bad

def syntax(full):
    """None when the file is fine, or when this phone has no checker for it. Else the checker's own words.
    A missing compiler is not a fault: the project's check is what the model gets then. No invented parser."""
    ext = os.path.splitext(full)[1].lower()
    if ext == ".py":
        try: compile(open(full, encoding="utf-8").read(), full, "exec"); return None
        except SyntaxError as e: return "line %s: %s" % (e.lineno, e.msg)
    if ext == ".json":
        try: json.load(open(full, encoding="utf-8")); return None
        except Exception as e: return str(e)
    scratch, cmd = None, None
    if ext in (".js", ".mjs", ".cjs") and shutil.which("node"): cmd = ["node", "--check", full]
    elif ext == ".sh": cmd = ["sh", "-n", full]
    elif ext == ".bash" and shutil.which("bash"): cmd = ["bash", "-n", full]
    elif ext == ".java" and shutil.which("javac"):
        scratch = tempfile.mkdtemp(prefix="coder-javac-"); cmd = ["javac", "-encoding", "UTF-8", "-d", scratch, full]
    elif ext == ".c":
        cc = _bin("gcc", "clang")
        if cc: cmd = [cc, "-fsyntax-only", full]
    elif ext in (".cpp", ".cc", ".cxx"):
        cxx = _bin("g++", "clang++", "gcc", "clang")
        if cxx in ("gcc", "clang"): cmd = [cxx, "-fsyntax-only", "-x", "c++", full]
        elif cxx: cmd = [cxx, "-fsyntax-only", full]
    elif ext == ".go" and shutil.which("gofmt"): cmd = ["gofmt", "-e", full]
    elif ext == ".rs" and shutil.which("rustc"):
        scratch = tempfile.mkdtemp(prefix="coder-rustc-")
        cmd = ["rustc", "--edition", "2021", "--crate-type", "lib", "--emit=metadata", "--out-dir", scratch, full]
    elif ext == ".rb" and shutil.which("ruby"): cmd = ["ruby", "-c", full]
    elif ext == ".lua" and shutil.which("luac"): cmd = ["luac", "-p", full]
    elif ext == ".php" and shutil.which("php"): cmd = ["php", "-l", full]
    elif ext in (".ts", ".tsx") and shutil.which("tsc"):
        cmd = ["tsc", "--pretty", "false", "--noEmit", "--target", "ES2020", "--module", "commonjs", "--strict", "false", "--skipLibCheck", full]
    elif ext == ".kt" and shutil.which("kotlinc"):
        scratch = tempfile.mkdtemp(prefix="coder-kt-"); cmd = ["kotlinc", "-d", scratch, full]
    if not cmd:
        if scratch: shutil.rmtree(scratch, ignore_errors=True)
        return None
    return _check(cmd, scratch)

def diff(a, b, name):
    d = list(difflib.unified_diff(a.splitlines(True), b.splitlines(True), "a/" + name, "b/" + name, n=2))
    s = "".join(d)
    return s if len(s) < 6000 else s[:6000] + "\n... (diff cut)"

def walk(root, start, depth):
    base = start.count(os.sep)
    for d, dirs, files in os.walk(start):
        dirs[:] = sorted(x for x in dirs if x not in SKIP and not x.startswith("."))
        if d.count(os.sep) - base >= depth: dirs[:] = []
        yield d, dirs, sorted(files)

def op_notes(a):
    root = root_of(a); tidy_undo(root)
    for n in ("MERIDIAN.md", "AGENTS.md", "CLAUDE.md"):
        p = os.path.join(root, n)
        if os.path.isfile(p):
            t = text_of(p); m = re.search(r"^\s*(?:Check|Test)\s*:\s*\x60?([^\x60\n]+)\x60?\s*$", t, re.M | re.I)
            out({"ok": True, "file": n, "text": t[:6000], "check": m.group(1).strip() if m else ""})
    out({"ok": True, "file": "", "text": "", "check": ""})

def import_spec(s):
    """an import this line actually writes, or None. The same four shapes as media/diagram (meridian-diagram.js)."""
    s = s.strip()
    m = re.match(r"import\s+.*?from\s+['\"]([^'\"]+)['\"]", s)
    if m: return m.group(1)
    m = re.match(r"(?:const|let|var)\s+\w+\s*=\s*require\(\s*['\"]([^'\"]+)['\"]\s*\)", s)
    if m: return m.group(1)
    m = re.match(r"from\s+(\S+)\s+import\b", s)
    if m: return m.group(1)
    m = re.match(r"import\s+([A-Za-z_][\w.]*(?:\s*,\s*[A-Za-z_][\w.]*)*)\s*(?:#.*)?$", s)
    if m: return m.group(1)
    return None

def op_map(a):
    """a short map of the project: each source file and its top-level definitions (what a coding agent reads first)"""
    root = root_of(a); lines = []; n = 0
    for d, dirs, files in walk(root, root, 6):
        for f in files:
            if not f.endswith(SRC) or f.endswith((".json", ".md", ".txt", ".xml", ".yaml", ".yml", ".toml")): continue
            full = os.path.join(d, f); n += 1
            if n > 80: lines.append("... more files (list to see them)"); out({"ok": True, "map": "\n".join(lines)})
            try: t = text_of(full)
            except SystemExit: continue
            defs = []
            imps = []
            for ln, s in enumerate(t.splitlines()[:4000], 1):
                if DEFS.match(s) and len(defs) < 10: defs.append("  %d: %s" % (ln, s.strip()[:100]))
                spec = import_spec(s)
                if spec and len(imps) < 15: imps.append("  import %d: %s" % (ln, spec[:80]))
            lines.append(rel(root, full) + " (%d lines)" % (t.count("\n") + 1)); lines.extend(defs); lines.extend(imps)
    out({"ok": True, "map": "\n".join(lines) or "(no source files yet)"})

def op_sources(a):
    """the source files' text, for the family's ranked repo map (fixer/code's repoMap: PageRank over who uses whose names)"""
    root = root_of(a); rows = []; size = 0
    for d, dirs, files in walk(root, root, 6):
        for f in files:
            if not f.endswith(SRC) or f.endswith((".json", ".md", ".txt", ".xml", ".yaml", ".yml", ".toml", ".html", ".css")): continue
            full = os.path.join(d, f)
            try:
                if os.path.getsize(full) > 100000: continue
                t = text_of(full)
            except (SystemExit, OSError): continue
            if len(rows) >= 80 or size + len(t) > 600000: out({"ok": True, "files": rows, "cut": True})
            rows.append({"path": rel(root, full), "text": t}); size += len(t)
    out({"ok": True, "files": rows})

def op_list(a):
    root = root_of(a); start = inside(root, a.get("path")); rows = []
    if not os.path.isdir(start): fail("not a folder: " + str(a.get("path")))
    for d, dirs, files in walk(root, start, int(a.get("depth") or 2)):
        for x in dirs: rows.append(rel(root, os.path.join(d, x)) + "/")
        for x in files: rows.append(rel(root, os.path.join(d, x)))
        if len(rows) > 300: rows = rows[:300] + ["... (more)"]; break
    out({"ok": True, "list": "\n".join(rows) or "(empty)"})

def op_read(a):
    root = root_of(a); full = inside(root, a.get("path"))
    if not os.path.isfile(full): fail("no such file: " + str(a.get("path")))
    win = max(20, min(int(a.get("max") or 200), 200))
    ls = text_of(full).splitlines(); fr = max(1, int(a.get("from") or 1)); to = min(len(ls), int(a.get("to") or fr + win - 1), fr + win - 1)
    body = "\n".join("%5d  %s" % (i, ls[i - 1]) for i in range(fr, to + 1))
    if len(body) > 14000: body = body[:14000] + "\n... (cut: read a smaller range)"
    out({"ok": True, "path": rel(root, full), "from": fr, "to": to, "total": len(ls), "text": body})

def op_raw(a):
    """a whole text file, as it is (the learned fixes rewrite whole files); at most 300 KB"""
    root = root_of(a); full = inside(root, a.get("path"))
    if not os.path.isfile(full): fail("no such file: " + str(a.get("path")))
    if os.path.getsize(full) > 300000: fail("too big for a learned fix: " + rel(root, full))
    out({"ok": True, "path": rel(root, full), "text": text_of(full)})

def op_orig(a):
    """a file as it was before this run first changed it: the earliest copy this run (sid) kept; "" and existed false when
    the run made it. The proven fix card is the change from this to the file now (wrong -> fixed)."""
    root = root_of(a); full = inside(root, a.get("path")); r = rel(root, full)
    base = os.path.dirname(undo_dir(root, 0, a.get("sid")))
    turns = sorted(int(n) for n in os.listdir(base) if n.isdigit()) if os.path.isdir(base) else []
    for t in turns:
        d = os.path.join(base, str(t))
        if os.path.isfile(os.path.join(d, "files", r)): out({"ok": True, "path": r, "existed": True, "text": text_of(os.path.join(d, "files", r))}); return
        if os.path.exists(os.path.join(d, "new", r)): out({"ok": True, "path": r, "existed": False, "text": ""}); return
    fail("no copy of " + r + " from this run")

# ---------------------------------------------------------------- reverse engineering: what a compiled file is, and its source back
# Only files inside the project folder (the owner's own apps, or ones he may take apart). The header and the strings are
# read here without any tool; readelf, nm, objdump (binutils) and radare2 add sections, libraries, symbols and functions
# when installed (pkg install binutils radare2); jadx (github.com/skylot/jadx, checked against GitHub's own SHA-256 of the
# release) turns an APK, JAR or DEX back into Java sources in decompiled/<name>/, where the rest of the Coder reads them.
RE_TOOLS = ("readelf", "nm", "objdump", "strings", "r2", "java", "jadx")
JADX_DIR = os.path.join(HOME, ".meridian", "tools", "jadx")

def re_kind(full):
    try:
        with open(full, "rb") as f: head = f.read(8)
    except OSError: return ""
    if head[:4] == b"\x7fELF": return "elf"
    if head[:4] == b"dex\n": return "dex"
    if head[:4] == b"\xca\xfe\xba\xbe": return "class"
    if head[:2] == b"PK":
        import zipfile
        try:
            n = zipfile.ZipFile(full).namelist()
            if "AndroidManifest.xml" in n or any(x.endswith(".dex") for x in n): return "apk" if full.lower().endswith((".apk", ".aab", ".xapk", ".apkm")) or "AndroidManifest.xml" in n else "jar"
            if any(x.endswith(".class") for x in n): return "jar"
        except Exception: return ""
    return ""

def re_which():
    found = {t: shutil.which(t) or "" for t in RE_TOOLS}
    j = os.path.join(JADX_DIR, "bin", "jadx")
    if not found["jadx"] and os.path.isfile(j): found["jadx"] = j
    return found

def re_strings(full, least=6, most=150):
    out, seen = [], set()
    with open(full, "rb") as f: data = f.read(8_000_000)
    for m in re.finditer(rb"[\x20-\x7e]{%d,}" % least, data):
        w = m.group().decode("ascii", "replace")
        if w in seen: continue
        seen.add(w); out.append(w)
        if len(out) >= most: break
    return out

def re_tool(cmd, cwd, tmo=60):
    try:
        p = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, timeout=tmo, stdin=subprocess.DEVNULL)
        o = (p.stdout or "") + (p.stderr or "")
    except (OSError, subprocess.TimeoutExpired) as e: o = "did not finish: " + str(e)
    return o if len(o) <= 6000 else o[:5800] + "\n... (cut)"

def elf_head(full):
    import struct
    with open(full, "rb") as f: h = f.read(64)
    bits = 64 if h[4] == 2 else 32; end = "<" if h[5] == 1 else ">"
    typ, mach = struct.unpack(end + "HH", h[16:20])
    MACH = {3: "x86", 40: "ARM", 62: "x86-64", 183: "ARM64 (aarch64)", 243: "RISC-V"}
    TYP = {1: "relocatable object", 2: "program", 3: "shared library or position-independent program", 4: "core dump"}
    return "%s-bit %s, %s" % (bits, MACH.get(mach, "machine %d" % mach), TYP.get(typ, "type %d" % typ))

def op_compiled(a):
    """the compiled files in the project (no source to read): gather names them, inspect opens them"""
    root = root_of(a); hits = []
    for d, dirs, fs in walk(root, root, 6):
        if os.path.basename(d) == "decompiled": dirs[:] = []; continue
        for f in fs:
            full = os.path.join(d, f)
            try:
                if os.path.getsize(full) < 64 or os.path.getsize(full) > 500_000_000: continue
            except OSError: continue
            k = re_kind(full)
            if k: hits.append("%s (%s, %d KB)" % (rel(root, full), k.upper(), os.path.getsize(full) // 1024))
            if len(hits) >= 30: break
    out({"ok": True, "files": hits})

def op_inspect(a):
    root = root_of(a); full = inside(root, a.get("path")); r = rel(root, full)
    if not os.path.isfile(full): fail("no such file: " + str(a.get("path")))
    k = re_kind(full); tools = re_which(); lines = []
    if not k: fail(r + " is not a compiled program, library, APK, JAR, DEX or class file: read it instead")
    miss = []
    if k == "elf":
        lines.append(r + ": ELF, " + elf_head(full) + ", %d KB" % (os.path.getsize(full) // 1024))
        if tools["readelf"]:
            ro = re_tool(["readelf", "-d", "-S", "-W", full], root).splitlines()
            libs = [re.sub(r".*\[(.*)\].*", r"\1", l) for l in ro if "(NEEDED)" in l]; son = [re.sub(r".*\[(.*)\].*", r"\1", l) for l in ro if "(SONAME)" in l]
            secs = [m.group(1) for m in (re.search(r"^\s*\[\s*\d+\]\s+(\S+)", l) for l in ro) if m and m.group(1) != "NULL"]
            lines.append("\nLIBRARIES IT NEEDS (readelf): " + (", ".join(libs) or "none") + ((" · its own name: " + son[0]) if son else "") + "\nSECTIONS: " + ", ".join(secs[:60]))
        else: miss.append("readelf")
        if tools["nm"]:
            syms = [l for l in re_tool(["nm", "-D", "--defined-only", full], root).splitlines() if re.search(r" [TtWw] ", l)]
            if not syms: syms = [l for l in re_tool(["nm", "--defined-only", full], root).splitlines() if re.search(r" T ", l)]   # a program: its own symbols, when not stripped
            lines.append("\nFUNCTIONS IT EXPORTS (nm, %d):\n" % len(syms) + "\n".join(x.split()[-1] for x in syms[:150]))
        else: miss.append("nm")
        if tools["r2"]:
            fl = re_tool(["r2", "-q", "-e", "bin.cache=true", "-e", "scr.color=0", "-c", "aa;afl", full], root, 120).splitlines()
            lines.append("\nFUNCTIONS radare2 FOUND (%d; decompile one by name):\n" % len(fl) + "\n".join(fl[:150]))
        else: miss.append("radare2")
    else:
        import zipfile
        lines.append(r + ": " + k.upper() + ", %d KB" % (os.path.getsize(full) // 1024))
        if k in ("apk", "jar"):
            z = zipfile.ZipFile(full); n = z.namelist()
            dex = [x for x in n if x.endswith(".dex")]; so = [x for x in n if x.startswith("lib/") and x.endswith(".so")]
            lines.append("parts: %d files, %d dex, %d classes, %d native libraries%s, %d assets" % (len(n), len(dex), sum(1 for x in n if x.endswith(".class")), len(so),
                (" (" + ", ".join(sorted(set(x.split("/")[1] for x in so))) + ")") if so else "", sum(1 for x in n if x.startswith("assets/"))))
            if so: lines.append("native libraries: " + ", ".join(so[:30]))
            pk = sorted(set("/".join(x.split("/")[:-1]) for x in n if x.endswith(".class")))[:40]
            if pk: lines.append("packages: " + ", ".join(x or "(no package)" for x in pk))
        if not tools["jadx"]: miss.append("jadx")
        lines.append("decompile turns it into Java sources in decompiled/" + re.sub(r"[^\w.-]", "_", os.path.basename(full)) + "/")
    lines.append("\nTEXT INSIDE (the first readable strings):\n" + "\n".join(re_strings(full)))
    if miss: lines.append("\nNot installed: " + ", ".join(miss) + (" (TOOL: run, CMD: pkg install -y binutils radare2)" if any(m != "jadx" for m in miss) else "") + (" (decompile fetches jadx the first time)" if "jadx" in miss else ""))
    out({"ok": True, "path": r, "kind": k, "text": "\n".join(lines)[:12000], "missing": miss})

def get_jadx():
    """jadx's newest release from github.com/skylot/jadx, kept only when it matches GitHub's own SHA-256 of the file"""
    import urllib.request, zipfile
    if os.path.isfile(os.path.join(JADX_DIR, "bin", "jadx")): return ""
    if not shutil.which("java"): return "jadx needs Java: TOOL: run, CMD: pkg install -y openjdk-21"
    try:
        rel_ = json.loads(urllib.request.urlopen("https://api.github.com/repos/skylot/jadx/releases/latest", timeout=30).read())
        asset = [x for x in rel_.get("assets", []) if re.match(r"^jadx-[\d.]+\.zip$", x.get("name", ""))][0]
        want = str(asset.get("digest") or "").replace("sha256:", "")
        if not re.match(r"^[0-9a-f]{64}$", want): return "GitHub gave no checksum for " + asset["name"] + ": not downloaded"
        tmp = os.path.join(HOME, ".meridian", "tools", "jadx.zip"); os.makedirs(os.path.dirname(tmp), exist_ok=True)
        urllib.request.urlretrieve(asset["browser_download_url"], tmp)
        got = hashlib.sha256(open(tmp, "rb").read()).hexdigest()
        if got != want: os.remove(tmp); return "the download does not match GitHub's checksum: removed"
        zf = zipfile.ZipFile(tmp)
        for e in zf.infolist():
            n = e.filename
            if n.startswith("/") or ".." in n.split("/") or n.startswith("\\"):
                zf.close(); os.remove(tmp); return "the zip climbs out of the tools folder: removed"
            dest = os.path.realpath(os.path.join(JADX_DIR, n))
            if dest != JADX_DIR and not dest.startswith(JADX_DIR + os.sep):
                zf.close(); os.remove(tmp); return "the zip climbs out of the tools folder: removed"
        zf.extractall(JADX_DIR); zf.close(); os.remove(tmp)
        for b in ("jadx", "jadx-gui"):
            pth = os.path.join(JADX_DIR, "bin", b)
            if os.path.isfile(pth): os.chmod(pth, 0o755)
        return ""
    except Exception as e: return "jadx could not be fetched: " + str(e)

def op_decompile(a):
    root = root_of(a); full = inside(root, a.get("path")); r = rel(root, full); fn = str(a.get("function") or "").strip()
    if not os.path.isfile(full): fail("no such file: " + str(a.get("path")))
    k = re_kind(full)
    if k == "elf":
        if not shutil.which("r2"): fail("radare2 is not installed: TOOL: run, CMD: pkg install -y radare2")
        if not re.match(r"^[\w.@$:<>~-]{1,200}$", fn): fail("name one function (FUNCTION:), as inspect listed it")
        o = re_tool(["r2", "-q", "-e", "bin.cache=true", "-e", "scr.color=0", "-c", "aa;s " + fn + ";pdc", full], root, 180)
        out({"ok": True, "path": r, "text": "PSEUDO-C OF " + fn + " (radare2's pdc: a reading aid, not compilable source):\n" + o}); return
    if k not in ("apk", "jar", "dex", "class"): fail(r + " is not something to decompile")
    why = get_jadx()
    if why: fail(why)
    jadx = re_which()["jadx"]; name = re.sub(r"[^\w.-]", "_", os.path.basename(full)); dest = os.path.join(root, "decompiled", name)
    os.makedirs(dest, exist_ok=True)
    o = re_tool([jadx, "-d", dest, "-j", "2", full], root, 900)
    srcs = [rel(root, os.path.join(d, f)) for d, _, fs in os.walk(dest) for f in fs if f.endswith((".java", ".kt"))]
    if not srcs: fail("jadx made no sources:\n" + o[-1500:])
    tops = sorted(set("/".join(x.split("/")[:5]) for x in srcs))[:25]
    out({"ok": True, "path": r, "dest": rel(root, dest), "text": "%d Java sources in %s (jadx). Read them like any file; the main folders:\n%s%s" % (len(srcs), rel(root, dest), "\n".join(tops), ("\njadx said: " + o[-600:]) if "ERROR" in o else "")})

def op_search(a):
    """literal text, case ignored; each hit file:line: text. Few lines, as SWE-agent found small models need"""
    root = root_of(a); start = inside(root, a.get("path")); q = str(a.get("text") or "").strip().lower()
    if not q: fail("search needs text")
    hits = []; files = {}
    for d, dirs, fs in walk(root, start, 12):
        for f in fs:
            full = os.path.join(d, f)
            try:
                if os.path.getsize(full) > 2_000_000: continue
                t = text_of(full)
            except (SystemExit, OSError): continue
            for ln, s in enumerate(t.splitlines(), 1):
                if q in s.lower():
                    r = rel(root, full); files[r] = files.get(r, 0) + 1
                    if len(hits) < 40: hits.append("%s:%d: %s" % (r, ln, s.strip()[:160]))
    more = sum(files.values()) - len(hits)
    out({"ok": True, "hits": "\n".join(hits) + ("\n... %d more in %d files" % (more, len(files)) if more > 0 else "") or "no match", "files": files})

def op_find(a):
    """the files a task's words point at, best first (localization without a model, as Agentless does it first)"""
    root = root_of(a); words = [w.lower() for w in a.get("words") or [] if len(w) > 2][:12]; score = {}
    for d, dirs, fs in walk(root, root, 12):
        for f in fs:
            if not f.endswith(SRC) or f in ("MERIDIAN.md", "AGENTS.md", "CLAUDE.md"): continue
            full = os.path.join(d, f)
            try:
                if os.path.getsize(full) > 1_000_000: continue
                t = text_of(full).lower()
            except (SystemExit, OSError): continue
            r = rel(root, full); s = sum(min(t.count(w), 5) for w in words) + sum(4 for w in words if w in r.lower())
            if re.search(r"(^|/)(test_[^/]*|[^/]*_test\.py|[^/]*\.(test|spec)\.js)$", r): s = s / 2.0   # the code first, then its tests
            if s: score[r] = s
    best = sorted(score.items(), key=lambda x: -x[1])[:8]
    out({"ok": True, "files": [b[0] for b in best], "scores": dict(best)})

def find_once(t, search):
    """where SEARCH is in the file: exactly once, else once when trailing spaces and indentation are ignored (Aider's
       fallback); returns (start, end) in t or the reason"""
    n = t.count(search)
    if n == 1: i = t.index(search); return i, i + len(search)
    if n > 1: return "the SEARCH text is in the file %d times: add lines around it so it is in one place" % n
    want = [x.strip() for x in search.strip("\n").splitlines()]
    if not want or not any(want): return "the SEARCH text is empty"
    lines = t.splitlines(True); spots = []
    for i in range(len(lines) - len(want) + 1):
        if all(lines[i + j].strip() == want[j] for j in range(len(want))): spots.append(i)
    if len(spots) == 1:
        i = spots[0]; s = sum(len(x) for x in lines[:i]); e = s + sum(len(x) for x in lines[i:i + len(want)])
        return s, e
    if len(spots) > 1: return "the SEARCH text is in the file %d times: add lines around it so it is in one place" % len(spots)
    near = difflib.get_close_matches(want[0], [x.strip() for x in lines], 1, 0.6)
    return "the SEARCH text is not in the file" + (" (did you mean: " + near[0][:120] + "?)" if near else "") + ": read the file again and copy the lines exactly"

def reindent(old, new, found):
    """when the match ignored indentation, give REPLACE the file's indentation"""
    a = re.match(r"[ \t]*", found).group(0); b = re.match(r"[ \t]*", old.lstrip("\n")).group(0)
    if a == b: return new
    return "\n".join((a + l[len(b):] if l.startswith(b) else l) if l.strip() else l for l in new.split("\n"))

def by_editor(name, t, search, repl, notes=None):
    """native/edit (Core carries it; the open line to Termux names it): it also finds a place the model did not copy exactly, and
       writes only what the edit changes, never the model's slips -> the new text, or None without it. It gets a copy of the
       file; Undo and the language's own syntax check stay here."""
    b = os.environ.get("MERIDIAN_EDIT") or ""
    if not os.access(b, os.X_OK): return None
    with tempfile.TemporaryDirectory(prefix="mcode-") as d:
        p = os.path.join(d, name)
        with open(p, "wb") as f: f.write(t.encode("utf-8"))
        try:
            r = subprocess.run([b, "apply"], input=json.dumps({"root": d, "edits": [{"path": name, "search": search, "replace": repl}], "check": False}), capture_output=True, text=True, timeout=20, env=dict(os.environ, HOME=d))
            g = json.loads(r.stdout)
        except (OSError, ValueError, subprocess.SubprocessError): return None
        if not g.get("ok"):
            near = "".join("\n--- lines %s to %s ---\n%s" % (n.get("start_line"), n.get("end_line"), str(n.get("text"))[:1500]) for n in (g.get("nearest") or [])[:2])
            fail(str(g.get("why") or "the edit was refused") + (". The file has:" + near if near else ""))
        if notes is not None: notes += [str(x)[:300] for f in g.get("files") or [] for x in f.get("notes") or []][:8]
        return text_of(p)

def op_edit(a):
    root = root_of(a); full = inside(root, a.get("path")); search = str(a.get("search") or ""); repl = str(a.get("replace") or "")
    if not os.path.isfile(full): fail("no such file: " + str(a.get("path")) + " (write makes a new file)")
    utf8_or_fail(full); notes = []; t = text_of(full); new = by_editor(os.path.basename(full), t, search, repl, notes)
    if new is None:   # a Core without the editor, or no open line to Termux
        at = find_once(t, search)
        if isinstance(at, str): fail(at)
        s, e = at; found = t[s:e]
        new = t[:s] + (repl if found == search else reindent(search, repl, found)) + t[e:]
    if new == t: fail("SEARCH and REPLACE are the same: nothing would change")
    d = diff(t, new, rel(root, full)) + "".join("\n# " + x for x in notes)   # the owner's question shows it: a line went that was only alike
    if a.get("dry"): out({"ok": True, "dry": True, "path": rel(root, full), "diff": d})
    keep(root, full, a.get("turn"), a.get("sid"))
    with open(full, "w", encoding="utf-8") as f: f.write(new)
    bad = syntax(full)
    if bad:
        with open(full, "w", encoding="utf-8") as f: f.write(t)
        fail("the edit was put back: it breaks the file's syntax: " + bad, diff=d)
    out({"ok": True, "path": rel(root, full), "diff": d})

def op_write(a):
    root = root_of(a); full = inside(root, a.get("path")); text = str(a.get("text") or "")
    if os.path.isdir(full): fail("that is a folder")
    old = text_of(full) if os.path.isfile(full) else ""
    d = diff(old, text, rel(root, full))
    if a.get("dry"): out({"ok": True, "dry": True, "path": rel(root, full), "diff": d, "new": not os.path.exists(full)})
    keep(root, full, a.get("turn"), a.get("sid")); was = os.path.exists(full)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "w", encoding="utf-8") as f: f.write(text)
    bad = syntax(full)
    if bad:
        if was:
            with open(full, "w", encoding="utf-8") as f: f.write(old)
        else: os.remove(full)
        fail("the file was not written: its syntax is broken: " + bad, diff=d)
    out({"ok": True, "path": rel(root, full), "diff": d, "new": not was})

def op_undo(a):
    """put back every file a turn changed, and remove the files it made"""
    root = root_of(a); d = undo_dir(root, a.get("turn"), a.get("sid")); back = []
    if not os.path.isdir(d): out({"ok": True, "files": [], "note": "nothing to undo for this turn"})
    for base, kind in ((os.path.join(d, "files"), "back"), (os.path.join(d, "new"), "new")):
        for b, dirs, files in os.walk(base):
            for f in files:
                src = os.path.join(b, f); r = os.path.relpath(src, base); dst = inside(root, r)
                if kind == "back": os.makedirs(os.path.dirname(dst), exist_ok=True); shutil.copy2(src, dst)
                elif os.path.exists(dst): os.remove(dst)
                back.append(r)
    shutil.rmtree(d, ignore_errors=True)
    out({"ok": True, "files": back})

def op_run(a):
    root = root_of(a); cmd = str(a.get("cmd") or "").strip(); tmo = max(5, min(int(a.get("timeout") or 120), 900))
    if not cmd: fail("run needs a command")
    try:
        # no .pyc: an edit in the same second that keeps the file's size would otherwise run the old bytecode
        e = dict(os.environ, PYTHONDONTWRITEBYTECODE="1")
        p = subprocess.run(["sh", "-c", cmd], cwd=root, capture_output=True, text=True, timeout=tmo, stdin=subprocess.DEVNULL, env=e)
        o, code, late = (p.stdout or "") + (p.stderr or ""), p.returncode, False
    except subprocess.TimeoutExpired as e:
        o = ((e.stdout or b"").decode(errors="replace") if isinstance(e.stdout, bytes) else (e.stdout or "")); code, late = 124, True
    if len(o) > 9000: o = o[:4000] + "\n... (%d characters cut) ...\n" % (len(o) - 8000) + o[-4000:]
    out({"ok": True, "exit": code, "timedOut": late, "out": o})

def op_syntax(a):
    root = root_of(a); bad = {}
    for p in a.get("paths") or []:
        full = inside(root, p)
        if os.path.isfile(full):
            s = syntax(full)
            if s: bad[p] = s
    out({"ok": True, "bad": bad})

# ---------------------------------------------------------------- where the fault is: each test's lines (spectra)
# Each test runs alone and the lines it runs in the project's own files (not the test file) are recorded. The page
# ranks them with Ochiai (MeridianStruct.ochiai). Python: settrace. JavaScript and TypeScript: V8 coverage. C and C++:
# gcov. Java: the JDK debugger. Shell: bash -x. Go: go test -coverprofile. Ruby: Coverage. Lua: debug.sethook.
# A tool that is not installed is skipped. That is not a fault, and nothing is invented. A ranked line is where to look.
PY_RUN = """
import importlib.util, json, os, sys, traceback, unittest
root, path, name, cls = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
sys.path.insert(0, root); os.chdir(root)
seen = set(); testfile = os.path.realpath(path)
def tr(frame, event, arg):
    f = frame.f_code.co_filename
    if f.startswith(root) and os.path.realpath(f) != testfile and "site-packages" not in f:
        if event == "line": seen.add((os.path.relpath(f, root), frame.f_lineno))
        return tr
    return None
ok, err = True, ""
try:
    spec = importlib.util.spec_from_file_location("t_" + os.path.basename(path)[:-3], path)
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
    sys.settrace(tr)
    try:
        if cls:
            res = unittest.TestResult(); getattr(mod, cls)(name).run(res)
            bad = res.failures + res.errors
            if bad: ok, err = False, bad[0][1][-600:]
        else: getattr(mod, name)()
    finally: sys.settrace(None)
except Exception:
    sys.settrace(None); ok, err = False, traceback.format_exc()[-600:]
print("@@SPECTRA@@" + json.dumps({"ok": ok, "err": err, "lines": sorted(seen)}))
"""

def py_tests(root):
    found = []
    for d, dirs, files in walk(root, root, 8):
        for f in files:
            if not (f.endswith(".py") and (f.startswith("test_") or f.endswith("_test.py"))): continue
            full = os.path.join(d, f)
            try: t = text_of(full)
            except SystemExit: continue
            cls = ""
            for line in t.splitlines():
                if not line.strip() or line.lstrip().startswith("#"): continue
                m = re.match(r"class\s+(\w+)\s*\((.*)\)\s*:", line)
                if m: cls = m.group(1) if "TestCase" in m.group(2) else ""; continue
                if not line[0].isspace():
                    cls = ""; m = re.match(r"def\s+(test_\w+)\s*\(\s*\)", line)
                    if m: found.append((full, m.group(1), ""))
                    continue
                m = re.match(r"\s+def\s+(test_\w+)\s*\(\s*self\s*\)", line)
                if m and cls: found.append((full, m.group(1), cls))
    return found[:60]

def js_tests(root):
    found = []
    for d, dirs, files in walk(root, root, 8):
        for f in files:
            if f.endswith((".test.js", ".spec.js")) or (os.path.basename(d) in ("test", "tests") and f.endswith(".js")):
                found.append(os.path.join(d, f))
    return found[:40]

def line_starts(text):
    starts = [0]
    for i, ch in enumerate(text):
        if ch == "\n": starts.append(i + 1)
    return starts

def js_lines(root, cov_dir, testfile):
    """the lines a node run executed in the project's own files, from V8's block coverage"""
    import bisect, glob
    seen = set()
    for fp in glob.glob(os.path.join(cov_dir, "*.json")):
        try: data = json.load(open(fp))
        except Exception: continue
        for sc in data.get("result", []):
            url = sc.get("url", "")
            if not url.startswith("file://"): continue
            f = os.path.realpath(url[7:])
            if not f.startswith(root + os.sep) or f == os.path.realpath(testfile) or "node_modules" in f: continue
            try: text = open(f, encoding="utf-8").read()
            except OSError: continue
            starts = line_starts(text); hit = [0] * (len(starts) + 1)
            ranges = [r for fn in sc.get("functions", []) for r in fn.get("ranges", [])]
            ranges.sort(key=lambda r: (r["startOffset"], -r["endOffset"]))   # outer first; an inner range overrides
            for rg in ranges:
                a = bisect.bisect_right(starts, rg["startOffset"]); b = bisect.bisect_right(starts, max(rg["startOffset"], rg["endOffset"] - 1))
                for ln in range(a, b + 1): hit[ln] = rg["count"]
            r = os.path.relpath(f, root)
            for ln in range(1, len(starts) + 1):
                src = text[starts[ln - 1]:(starts[ln] if ln < len(starts) else len(text))].strip()
                if hit[ln] > 0 and src and src not in ("}", "};", "{", "})", "});"): seen.add((r, ln))
    return seen

def _parent(relp):
    relp = relp.replace("\\", "/")
    parent = relp.rsplit("/", 1)[0] if "/" in relp else ""
    return parent.rsplit("/", 1)[-1] if parent else ""

def named_test(relp, exts):
    """a file this page treats as one test: test_*, *_test.ext, or a source file under test/ or tests/"""
    relp = relp.replace("\\", "/")
    base = relp.rsplit("/", 1)[-1]
    low = base.lower()
    if not any(low.endswith(e) for e in exts): return False
    if low.startswith("test_"): return True
    for e in exts:
        if low.endswith("_test" + e): return True
    return _parent(relp) in ("test", "tests")

def file_index(root):
    out = []
    for d, dirs, files in walk(root, root, 8):
        for f in files:
            out.append(rel(root, os.path.join(d, f)).replace("\\", "/"))
    return out

def match_rel(idx, raw):
    raw = str(raw or "").replace("\\", "/").lstrip("./")
    if not raw: return None
    if raw in idx: return raw
    ends = [h for h in idx if h.endswith("/" + raw)]
    if len(ends) == 1: return ends[0]
    base = raw.rsplit("/", 1)[-1]
    bases = [h for h in idx if h.rsplit("/", 1)[-1] == base]
    return bases[0] if len(bases) == 1 else None

def cc_for(ext):
    if ext in (".cpp", ".cc", ".cxx"):
        cxx = _bin("g++", "clang++")
        if cxx: return cxx, []
        cc = _bin("gcc", "clang")
        return (cc, ["-x", "c++"]) if cc else (None, [])
    return _bin("gcc", "clang"), []

def native_tests(root):
    found, exts = [], (".c", ".cpp", ".cc", ".cxx")
    for d, dirs, files in walk(root, root, 8):
        for f in files:
            full = os.path.join(d, f)
            if named_test(rel(root, full), exts): found.append(full)
            if len(found) >= 40: return found
    return found

def native_sources(root, testfull):
    ext = os.path.splitext(testfull)[1].lower()
    exts = (".cpp", ".cc", ".cxx") if ext in (".cpp", ".cc", ".cxx") else (".c",)
    out, testreal = [], os.path.realpath(testfull)
    for d, dirs, files in walk(root, root, 8):
        for f in files:
            if not f.endswith(exts): continue
            full = os.path.join(d, f)
            if os.path.realpath(full) == testreal or named_test(rel(root, full), exts): continue
            try: t = text_of(full)
            except SystemExit: continue
            if re.search(r"\bmain\s*\(", t): continue
            out.append(full)
            if len(out) >= 30: return out
    return out

def compile_native(cc, extra, files, scratch):
    """object files are named like the source: gcov looks for bug.gcno next to bug.c's notes, not o0.gcno"""
    objs, used = [], set()
    for f in files:
        base = os.path.splitext(os.path.basename(f))[0] or "src"
        name = base
        n = 2
        while name in used:
            name = base + str(n); n += 1
        used.add(name)
        obj = os.path.join(scratch, name + ".o")
        p = subprocess.run([cc] + extra + ["-fprofile-arcs", "-ftest-coverage", "-g", "-O0", "-c", f, "-o", obj], capture_output=True, text=True, timeout=40)
        if p.returncode != 0: return None
        objs.append(obj)
    binp = os.path.join(scratch, "t")
    p = subprocess.run([cc] + objs + ["-o", binp, "-lgcov"], capture_output=True, text=True, timeout=40)
    return binp if p.returncode == 0 else None

def gcov_seen(scratch, root, sources, testfull):
    seen, testreal = set(), os.path.realpath(testfull)
    if not shutil.which("gcov"): return seen
    for src in sources:
        p = subprocess.run(["gcov", "-o", scratch, "-t", src], cwd=scratch, capture_output=True, text=True, timeout=20)
        relp = None
        for line in (p.stdout or "").splitlines():
            if re.search(r":\s*0:Source:", line):
                sp = line.split("Source:", 1)[1].strip()
                rp = os.path.realpath(sp if os.path.isabs(sp) else os.path.join(os.path.dirname(src), sp))
                relp = None if rp == testreal or not rp.startswith(root + os.sep) else os.path.relpath(rp, root).replace("\\", "/")
                continue
            m = re.match(r"\s*(\d+):\s*(\d+):", line)
            if m and relp and int(m.group(1)) > 0: seen.add((relp, int(m.group(2))))
    return seen

def run_native(root, testfull):
    """C or C++: compile with --coverage, run, read gcov. None when gcc/g++ or gcov is not installed."""
    if not shutil.which("gcov"): return None
    ext = os.path.splitext(testfull)[1].lower()
    cc, extra = cc_for(ext)
    if not cc: return None
    scratch = tempfile.mkdtemp(prefix="coder-gcov-")
    try:
        srcs = native_sources(root, testfull)
        files = [testfull] + srcs
        binp = compile_native(cc, extra, files, scratch)
        if not binp:
            binp = compile_native(cc, extra, [testfull], scratch)
            files = [testfull]
        if not binp: return None
        try: p = subprocess.run([binp], cwd=root, capture_output=True, text=True, timeout=30)
        except subprocess.TimeoutExpired: return {"ok": False, "err": "timed out", "lines": []}
        err = "" if p.returncode == 0 else ((p.stderr or p.stdout or "").strip()[-400:] or "exit %d" % p.returncode)
        return {"ok": p.returncode == 0, "err": err, "lines": sorted(gcov_seen(scratch, root, files, testfull))}
    finally:
        shutil.rmtree(scratch, ignore_errors=True)

JAVA_COV = """
import com.sun.jdi.*;
import com.sun.jdi.connect.*;
import com.sun.jdi.event.*;
import com.sun.jdi.request.*;
import java.io.*;
import java.util.*;
public class Cov {
    static void drain(final InputStream in) {
        Thread t = new Thread(new Runnable() { public void run() { try { byte[] b = new byte[4096]; while (in.read(b) >= 0) {} } catch (Exception e) {} } });
        t.setDaemon(true); t.start();
    }
    public static void main(String[] args) throws Exception {
        String cp = args[0], main = args[1];
        LaunchingConnector c = null;
        for (LaunchingConnector lc : Bootstrap.virtualMachineManager().launchingConnectors())
            if ("com.sun.jdi.CommandLineLaunch".equals(lc.name())) c = lc;
        if (c == null) { System.out.println("@@EXIT@@1"); return; }
        Map<String, Connector.Argument> ca = c.defaultArguments();
        ca.get("main").setValue(main);
        ca.get("options").setValue("-cp " + cp);
        VirtualMachine vm = null;
        int code = 1;
        try {
            vm = c.launch(ca);
            drain(vm.process().getInputStream()); drain(vm.process().getErrorStream());
            EventRequestManager erm = vm.eventRequestManager();
            ClassPrepareRequest cpr = erm.createClassPrepareRequest();
            cpr.addClassFilter(main);
            cpr.setSuspendPolicy(EventRequest.SUSPEND_EVENT_THREAD);
            cpr.enable();
            StepRequest step = null; boolean dead = false;
            /* no vm.resume() here: the VM starts suspended and its start event resumes it once, below. A second resume
               would also release the thread held at the class prepare, before the step is set (no lines on a busy phone). */
            EventQueue q = vm.eventQueue();
            while (!dead) {
                EventSet es = q.remove(12000);
                if (es == null) break;
                try {
                    for (Event e : es) {
                        if (e instanceof ClassPrepareEvent && step == null) {
                            ThreadReference th = ((ClassPrepareEvent) e).thread();
                            step = erm.createStepRequest(th, StepRequest.STEP_LINE, StepRequest.STEP_INTO);
                            step.addClassExclusionFilter("java.*"); step.addClassExclusionFilter("jdk.*");
                            step.addClassExclusionFilter("sun.*"); step.addClassExclusionFilter("com.sun.*");
                            step.setSuspendPolicy(EventRequest.SUSPEND_EVENT_THREAD); step.enable();
                        } else if (e instanceof StepEvent) {
                            Location loc = ((StepEvent) e).location();
                            String name = loc.declaringType().name();
                            if (name.startsWith("java.") || name.startsWith("jdk.") || name.startsWith("sun.")) continue;
                            String src = "";
                            try { src = loc.sourcePath(); }
                            catch (AbsentInformationException ex) { try { src = loc.sourceName(); } catch (AbsentInformationException ex2) { src = ""; } }
                            if (src.length() > 0 && loc.lineNumber() > 0) System.out.println("@@L@@" + src + ":" + loc.lineNumber());
                        } else if (e instanceof VMDeathEvent || e instanceof VMDisconnectEvent) dead = true;
                    }
                } catch (Throwable ex) { dead = true; }
                try { es.resume(); } catch (Throwable ex) { dead = true; }
            }
        } catch (Throwable ex) {
        } finally {
            if (vm != null) {
                try { code = vm.process().exitValue(); }
                catch (Throwable alive) {
                    try { vm.process().destroy(); code = vm.process().waitFor(); } catch (Throwable ex) {}
                }
                try { vm.dispose(); } catch (Throwable ex) {}
            }
            System.out.println("@@EXIT@@" + code);
        }
    }
}
"""
_JDI = {"dir": "", "no": False}

def java_tracer():
    if _JDI["no"]: return None
    if _JDI["dir"]: return _JDI["dir"]
    if not shutil.which("javac") or not shutil.which("java"):
        _JDI["no"] = True; return None
    d = tempfile.mkdtemp(prefix="coder-jdi-")
    open(os.path.join(d, "Cov.java"), "w", encoding="utf-8").write(JAVA_COV)
    p = subprocess.run(["javac", "-encoding", "UTF-8", "-d", d, os.path.join(d, "Cov.java")], capture_output=True, text=True, timeout=40)
    if p.returncode != 0:
        shutil.rmtree(d, ignore_errors=True); _JDI["no"] = True; return None
    _JDI["dir"] = d
    return d

def java_main(text, filename):
    pkg = ""
    m = re.search(r"(?m)^\s*package\s+([\w.]+)\s*;", text)
    if m: pkg = m.group(1) + "."
    stem = os.path.splitext(os.path.basename(filename))[0]
    if not re.search(r"(?m)^\s*(?:public\s+)?class\s+" + re.escape(stem) + r"\b", text): return ""
    if not re.search(r"(?m)\bvoid\s+main\s*\(", text): return ""
    return pkg + stem

def _java_named(full, root):
    f = os.path.basename(full).lower()
    dname = os.path.basename(os.path.dirname(full)).lower()
    return f.startswith("test_") or f.endswith("test.java") or f.endswith("_test.java") or dname in ("test", "tests")

def java_tests(root):
    found = []
    for d, dirs, files in walk(root, root, 8):
        for f in files:
            if not f.endswith(".java"): continue
            full = os.path.join(d, f)
            if not _java_named(full, root): continue
            try: t = text_of(full)
            except SystemExit: continue
            if java_main(t, full): found.append(full)
            if len(found) >= 30: return found
    return found

def run_java(root, testfull):
    """Java: compile and step every line with the JDK's own debugger. None when javac or java is missing, or the test does not compile."""
    tracer = java_tracer()
    if not tracer: return None
    try: text = text_of(testfull)
    except SystemExit: return None
    main = java_main(text, testfull)
    if not main: return None
    scratch = tempfile.mkdtemp(prefix="coder-javac-")
    try:
        others, testreal = [], os.path.realpath(testfull)
        for d, dirs, files in walk(root, root, 8):
            for f in files:
                if not f.endswith(".java"): continue
                full = os.path.join(d, f)
                if os.path.realpath(full) == testreal or _java_named(full, root): continue
                others.append(full)
                if len(others) >= 30: break
        def javac(files):
            p = subprocess.run(["javac", "-g", "-encoding", "UTF-8", "-d", scratch] + files, cwd=root, capture_output=True, text=True, timeout=40)
            return p.returncode == 0
        if not javac(others + [testfull]) and not javac([testfull]): return None
        try: p = subprocess.run(["java", "-cp", tracer, "Cov", scratch, main], cwd=root, capture_output=True, text=True, timeout=30)
        except subprocess.TimeoutExpired: return {"ok": False, "err": "timed out", "lines": []}
        code, lines, idx = None, [], file_index(root)
        testrel = rel(root, testfull).replace("\\", "/")
        for line in (p.stdout or "").splitlines():
            if line.startswith("@@EXIT@@"):
                try: code = int(line[8:].strip())
                except ValueError: code = 1
            elif line.startswith("@@L@@") and ":" in line[5:]:
                raw, ln = line[5:].rsplit(":", 1)
                try: n = int(ln)
                except ValueError: continue
                if os.path.isabs(raw):
                    rp = os.path.realpath(raw)
                    relp = os.path.relpath(rp, root).replace("\\", "/") if rp.startswith(root + os.sep) else None
                else:
                    relp = match_rel(idx, raw)
                if relp and relp != testrel: lines.append((relp, n))
        if code is None: return None
        return {"ok": code == 0, "err": "" if code == 0 else "exit %d" % code, "lines": lines}
    finally:
        shutil.rmtree(scratch, ignore_errors=True)

def sh_tests(root):
    found = []
    for d, dirs, files in walk(root, root, 8):
        for f in files:
            full = os.path.join(d, f)
            if named_test(rel(root, full), (".sh", ".bash")): found.append(full)
            if len(found) >= 30: return found
    return found

def run_sh(root, testfull):
    """Shell: bash -x reports every command it runs, including inside a function. None when bash is not installed."""
    if not shutil.which("bash"): return None
    scratch = tempfile.mkdtemp(prefix="coder-sh-")
    try:
        ps4 = "+COV:" + "$" + "{BASH_SOURCE}:" + "$" + "{LINENO}:"
        wrap = os.path.join(scratch, "w.sh")
        open(wrap, "w", encoding="utf-8").write("PS4='%s'\nexport PS4\nset -x\nsource \"$1\"\n" % ps4)
        try: p = subprocess.run(["bash", wrap, os.path.realpath(testfull)], cwd=root, capture_output=True, text=True, timeout=30)
        except subprocess.TimeoutExpired: return {"ok": False, "err": "timed out", "lines": []}
        seen, testreal, wrapreal = set(), os.path.realpath(testfull), os.path.realpath(wrap)
        for line in (p.stderr or "").splitlines():
            i = line.find("COV:")
            if i < 0: continue
            m = re.match(r"(.+):(\d+):", line[i + 4:])
            if not m: continue
            raw = m.group(1)
            path = raw if os.path.isabs(raw) else os.path.join(root, raw)
            try: full = os.path.realpath(path)
            except OSError: continue
            if full == testreal or full == wrapreal or not full.startswith(root + os.sep): continue
            seen.add((os.path.relpath(full, root).replace("\\", "/"), int(m.group(2))))
        err = "" if p.returncode == 0 else ((p.stdout or "").strip()[-400:] or "exit %d" % p.returncode)
        return {"ok": p.returncode == 0, "err": err, "lines": sorted(seen)}
    finally:
        shutil.rmtree(scratch, ignore_errors=True)

_TS = {"v": None}

def node_ts():
    if _TS["v"] is None:
        _TS["v"] = False
        if shutil.which("node"):
            try:
                p = subprocess.run(["node", "--experimental-strip-types", "-e", "0"], capture_output=True, text=True, timeout=15)
                _TS["v"] = p.returncode == 0
            except Exception:
                _TS["v"] = False
    return _TS["v"]

def ts_tests(root):
    found = []
    for d, dirs, files in walk(root, root, 8):
        for f in files:
            if not f.endswith(".ts") or f.endswith(".d.ts"): continue
            full = os.path.join(d, f)
            base, dname = f, os.path.basename(d)
            if base.endswith(".test.ts") or base.endswith(".spec.ts") or (dname in ("test", "tests") and base.endswith(".ts")):
                found.append(full)
            if len(found) >= 30: return found
    return found

def run_ts(root, testfull, env):
    """TypeScript: this node runs the file (its own type strip) and V8 records the lines. None when node cannot do that."""
    if not node_ts(): return None
    d = tempfile.mkdtemp(prefix="coder-ts-")
    try:
        try: p = subprocess.run(["node", "--experimental-strip-types", testfull], cwd=root, capture_output=True, text=True, timeout=30, env=dict(env, NODE_V8_COVERAGE=d), stdin=subprocess.DEVNULL)
        except subprocess.TimeoutExpired: return {"ok": False, "err": "timed out", "lines": []}
        err = "" if p.returncode == 0 else ((p.stderr or p.stdout or "").strip()[-400:] or "exit %d" % p.returncode)
        return {"ok": p.returncode == 0, "err": err, "lines": sorted(js_lines(root, d, testfull))}
    finally:
        shutil.rmtree(d, ignore_errors=True)

def go_tests(root):
    found = []
    for d, dirs, files in walk(root, root, 8):
        for f in files:
            if not f.endswith("_test.go"): continue
            full = os.path.join(d, f)
            try: t = text_of(full)
            except SystemExit: continue
            for m in re.finditer(r"(?m)^func\s+(Test\w+)\s*\(", t):
                found.append((full, m.group(1)))
                if len(found) >= 30: return found
    return found

def go_lines(profile, root):
    seen = set()
    if not os.path.isfile(profile): return seen
    idx = [h for h in file_index(root) if h.endswith(".go") and not h.endswith("_test.go")]
    for line in open(profile, encoding="utf-8", errors="replace"):
        m = re.match(r"(.+):(\d+)\.\d+,(\d+)\.\d+\s+\d+\s+(\d+)\s*$", line.strip())
        if not m or int(m.group(4)) <= 0: continue
        raw, a, b = m.group(1).replace("\\", "/"), int(m.group(2)), int(m.group(3))
        relp = None
        if os.path.isabs(raw):
            rp = os.path.realpath(raw)
            if rp.startswith(root + os.sep): relp = os.path.relpath(rp, root).replace("\\", "/")
        else:
            relp = match_rel(idx, raw)
        if not relp or relp.endswith("_test.go"): continue
        for n in range(a, b + 1): seen.add((relp, n))
    return seen

def run_go(root, testfull, name):
    """Go: one Test function, its cover profile. None when go is missing, or the folder is not a module go can test."""
    if not shutil.which("go"): return None
    scratch = tempfile.mkdtemp(prefix="coder-go-")
    cov = os.path.join(scratch, "c.out")
    try:
        try: p = subprocess.run(["go", "test", "-count=1", "-coverprofile", cov, "-run", "^" + name + "$", "."], cwd=os.path.dirname(testfull), capture_output=True, text=True, timeout=40)
        except subprocess.TimeoutExpired: return {"ok": False, "err": "timed out", "lines": []}
        errt = (p.stderr or "") + (p.stdout or "")
        if not os.path.isfile(cov): return None
        if "go.mod file not found" in errt or "cannot find main module" in errt: return None
        return {"ok": p.returncode == 0, "err": "" if p.returncode == 0 else errt.strip()[-400:], "lines": sorted(go_lines(cov, root))}
    finally:
        shutil.rmtree(scratch, ignore_errors=True)

RUBY_RUN = r'''
require "coverage"
require "json"
Coverage.start(lines: true)
ok = true
err = ""
begin
  load ARGV[0]
rescue SystemExit => e
  st = e.status
  ok = st.nil? || st == true || st == 0
rescue Exception => e
  ok = false
  err = e.message.to_s[-400, 400].to_s
end
rows = []
Coverage.result.each do |file, data|
  lines = data.is_a?(Hash) ? (data[:lines] || data["lines"]) : data
  next unless lines.is_a?(Array)
  lines.each_with_index do |n, i|
    rows << [file, i + 1] if n.is_a?(Integer) && n > 0
  end
end
print "@@SPECTRA@@"
print({"ok" => ok, "err" => err, "lines" => rows}.to_json)
'''

def ruby_tests(root):
    found = []
    for d, dirs, files in walk(root, root, 8):
        for f in files:
            full = os.path.join(d, f)
            low, dname = f.lower(), os.path.basename(d)
            if low.startswith("test_") and low.endswith(".rb") or low.endswith("_test.rb") or low.endswith("_spec.rb") or (dname in ("test", "tests", "spec") and low.endswith(".rb")):
                found.append(full)
            if len(found) >= 30: return found
    return found

def _kept(root, raw, testfull):
    try: full = os.path.realpath(raw if os.path.isabs(raw) else os.path.join(root, raw))
    except OSError: return None
    if full == os.path.realpath(testfull) or not full.startswith(root + os.sep): return None
    return os.path.relpath(full, root).replace("\\", "/")

def run_ruby(root, testfull):
    if not shutil.which("ruby"): return None
    scratch = tempfile.mkdtemp(prefix="coder-rb-")
    try:
        script = os.path.join(scratch, "cov.rb")
        open(script, "w", encoding="utf-8").write(RUBY_RUN)
        try: p = subprocess.run(["ruby", script, os.path.realpath(testfull)], cwd=root, capture_output=True, text=True, timeout=30)
        except subprocess.TimeoutExpired: return {"ok": False, "err": "timed out", "lines": []}
        o = p.stdout or ""; i = o.rfind("@@SPECTRA@@")
        if i < 0: return None
        try: r = json.loads(o[i + 11:])
        except Exception: return None
        lines = []
        for pair in r.get("lines") or []:
            if isinstance(pair, list) and len(pair) >= 2:
                relp = _kept(root, str(pair[0]), testfull)
                if relp: lines.append((relp, int(pair[1])))
        return {"ok": bool(r.get("ok")), "err": str(r.get("err") or "")[-400:], "lines": lines}
    finally:
        shutil.rmtree(scratch, ignore_errors=True)

LUA_RUN = r'''
local root, testf = arg[1], arg[2]
local seen, code = {}, nil
os.exit = function(c)
  if c == true or c == nil then code = 0 elseif c == false then code = 1 else code = tonumber(c) or 1 end
  error("@@EXIT@@", 0)
end
debug.sethook(function()
  local i = debug.getinfo(2, "Sl")
  if not i or not i.currentline or i.currentline < 1 then return end
  local s = i.source or ""
  if s:sub(1, 1) ~= "@" then return end
  seen[s:sub(2) .. "\t" .. tostring(i.currentline)] = true
end, "l")
local ok, err = pcall(dofile, testf)
debug.sethook()
if code ~= nil then ok = (code == 0); err = "" end
io.write(ok and "@@OK@@1\n" or "@@OK@@0\n")
if not ok and err and code == nil then io.write("@@E@@" .. tostring(err):sub(-300) .. "\n") end
local keys = {}
for k in pairs(seen) do keys[#keys + 1] = k end
table.sort(keys)
for _, k in ipairs(keys) do io.write("@@L@@" .. k .. "\n") end
'''

def lua_tests(root):
    found = []
    for d, dirs, files in walk(root, root, 8):
        for f in files:
            full = os.path.join(d, f)
            if named_test(rel(root, full), (".lua",)): found.append(full)
            if len(found) >= 30: return found
    return found

def run_lua(root, testfull):
    lua = _bin("lua", "lua5.4", "lua5.3", "lua54", "lua53")
    if not lua: return None
    scratch = tempfile.mkdtemp(prefix="coder-lua-")
    try:
        script = os.path.join(scratch, "cov.lua")
        open(script, "w", encoding="utf-8").write(LUA_RUN)
        try: p = subprocess.run([lua, script, root, os.path.realpath(testfull)], cwd=root, capture_output=True, text=True, timeout=30)
        except subprocess.TimeoutExpired: return {"ok": False, "err": "timed out", "lines": []}
        ok, err, lines = None, "", []
        for line in (p.stdout or "").splitlines():
            if line.startswith("@@OK@@"): ok = line[6:].strip() == "1"
            elif line.startswith("@@E@@"): err = line[5:][-400:]
            elif line.startswith("@@L@@") and "\t" in line[5:]:
                raw, ln = line[5:].rsplit("\t", 1)
                relp = _kept(root, raw, testfull)
                try: n = int(ln)
                except ValueError: continue
                if relp: lines.append((relp, n))
        if ok is None: return None
        return {"ok": ok, "err": err, "lines": lines}
    finally:
        shutil.rmtree(scratch, ignore_errors=True)
def op_locate(a):
    root = root_of(a); runs = []; budget = int(a.get("seconds") or 120); import time, tempfile
    t0 = time.time(); env = dict(os.environ, PYTHONDONTWRITEBYTECODE="1")
    for full, name, cls in py_tests(root):
        if time.time() - t0 > budget: break
        try:
            p = subprocess.run([sys.executable, "-c", PY_RUN, root, full, name, cls], capture_output=True, text=True, timeout=30, env=env, stdin=subprocess.DEVNULL)
            o = p.stdout; i = o.rfind("@@SPECTRA@@")
            r = json.loads(o[i + 11:]) if i >= 0 else {"ok": False, "err": (p.stderr or o)[-400:], "lines": []}
        except subprocess.TimeoutExpired: r = {"ok": False, "err": "timed out", "lines": []}
        runs.append({"test": rel(root, full) + "::" + (cls + "." if cls else "") + name, "ok": r["ok"], "err": r.get("err", ""), "lines": [tuple(x) for x in r["lines"]]})
    if shutil.which("node"):
        for full in js_tests(root):
            if time.time() - t0 > budget: break
            d = tempfile.mkdtemp(prefix="cov-")
            try:
                p = subprocess.run(["node", full], cwd=root, capture_output=True, text=True, timeout=30, env=dict(env, NODE_V8_COVERAGE=d), stdin=subprocess.DEVNULL)
                runs.append({"test": rel(root, full), "ok": p.returncode == 0, "err": (p.stderr or p.stdout)[-400:] if p.returncode else "", "lines": sorted(js_lines(root, d, full))})
            except subprocess.TimeoutExpired: runs.append({"test": rel(root, full), "ok": False, "err": "timed out", "lines": []})
            finally: shutil.rmtree(d, ignore_errors=True)
    def take(name, r):
        if not r: return
        runs.append({"test": name, "ok": bool(r.get("ok")), "err": r.get("err", ""), "lines": [tuple(x) for x in r.get("lines") or []]})
    def attempt(fn):
        try: return fn()
        except SystemExit: return None
        except Exception as e: return {"ok": False, "err": type(e).__name__ + ": " + str(e)[:300], "lines": []}
    for full in native_tests(root):
        if time.time() - t0 > budget: break
        take(rel(root, full), attempt(lambda full=full: run_native(root, full)))
    for full in java_tests(root):
        if time.time() - t0 > budget: break
        take(rel(root, full), attempt(lambda full=full: run_java(root, full)))
    for full in sh_tests(root):
        if time.time() - t0 > budget: break
        take(rel(root, full), attempt(lambda full=full: run_sh(root, full)))
    for full in ts_tests(root):
        if time.time() - t0 > budget: break
        take(rel(root, full), attempt(lambda full=full: run_ts(root, full, env)))
    for full, name in go_tests(root):
        if time.time() - t0 > budget: break
        take(rel(root, full) + "::" + name, attempt(lambda full=full, name=name: run_go(root, full, name)))
    for full in ruby_tests(root):
        if time.time() - t0 > budget: break
        take(rel(root, full), attempt(lambda full=full: run_ruby(root, full)))
    for full in lua_tests(root):
        if time.time() - t0 > budget: break
        take(rel(root, full), attempt(lambda full=full: run_lua(root, full)))
    failed = [r for r in runs if not r["ok"]]
    spec = {}
    for r in runs:
        for f, ln in r["lines"]:
            k = "%s:%d" % (f, ln); e = spec.setdefault(k, [0, 0])
            e[0 if not r["ok"] else 1] += 1
    lines = {}
    for k, (fl, pa) in spec.items():
        if fl:
            f, ln = k.rsplit(":", 1); full = os.path.join(root, f)
            try: code = text_of(full).splitlines()[int(ln) - 1].strip()[:120]
            except (SystemExit, IndexError, OSError): code = ""
            lines[k] = {"failed": fl, "passed": pa, "code": code}
    out({"ok": True, "tests": len(runs), "failed": len(failed), "passed": len(runs) - len(failed), "lines": lines,
         "failing": [{"test": r["test"], "err": r["err"][-300:]} for r in failed][:8], "seconds": round(time.time() - t0, 1)})

OPS = {"notes": op_notes, "map": op_map, "list": op_list, "read": op_read, "search": op_search, "find": op_find,
       "raw": op_raw, "orig": op_orig, "sources": op_sources, "compiled": op_compiled, "inspect": op_inspect, "decompile": op_decompile, "edit": op_edit, "write": op_write, "undo": op_undo, "run": op_run, "syntax": op_syntax, "locate": op_locate}

if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "version": out({"ok": True, "version": VERSION})
    if len(sys.argv) < 3 or sys.argv[1] not in OPS: fail("usage: coder.py OP B64JSON (or @FILE holding it)")
    raw = sys.argv[2]
    if raw.startswith("@"):   # a long argument (a whole file to write) comes in a file, in parts
        try:
            with open(os.path.expanduser(raw[1:])) as f: raw = f.read().strip()
            os.remove(os.path.expanduser(sys.argv[2][1:]))
        except OSError as e: fail("argument file: " + str(e))
    try: args = json.loads(base64.b64decode(raw).decode("utf-8"))
    except Exception as e: fail("bad arguments: " + str(e))
    try: OPS[sys.argv[1]](args)
    except SystemExit: raise
    except Exception as e: fail(type(e).__name__ + ": " + str(e))
`;

  /* ---------------------------------------------------------------- the reply form */

  /* The tools, what the model reads about them, how its reply is read and the grammar come from the family's one list
     (kernel/model-tools meridian-tools.js form); here is only what a coding run adds */
  function form(shared) { return W.MeridianTools.form({ shared: shared || SHARED }); }
  function rules(F, view) {
    var has = function (n) { return F.names.indexOf(n) >= 0; };
    return [
      "You are Meridian's Coder. You change a project on the owner's phone (Termux) the way a careful engineer does:",
      "look before you change, change one small thing at a time, and check your work.",
      "",
      "Reply with exactly ONE tool call and nothing else. The form:",
      "WHY: <one short sentence: what you want to learn or change, and why now>",
      "TOOL: <name>",
      "<FIELD>: <value>",
      "",
      "Tools:",
      F.text.replace("(at most 200 at once)", "(a window of at most " + (view || 200) + " at once)"),
      "",
      "Rules: read a file before you edit it, and copy the SEARCH lines exactly as read (without the line numbers).",
      "Keep each edit small. After changing code, use check. Never invent a file's content: read it.",
      has("look_up") ? "Do not guess how a library or a command works: look_up asks this phone's library first" + (has("run_code") ? ", and run_code tries a small program outside the project" : "") + "." : "",
      "A REPRODUCTION, when given, is the judge: finish runs it and then the check. Change the code it checks, never the reproduction."
    ].filter(function (l, k) { return l || k < 12; }).join("\n");
  }

  /* the reproduction (step 1b): one program that fails now and passes when the task is done */
  var REPRO_RULES = [
    "You write ONE small program that reproduces a coding task before anyone changes the code.",
    "It must FAIL (exit with a non-zero code, e.g. a failed assert) while the task is not done, and PASS (exit 0) once it is done.",
    "It runs from the project folder itself, so it can import or require the project's files directly.",
    "Use only the project's code and the language's own library. Print one line saying what it checks. Keep it short.",
    "",
    "Reply exactly in this form and nothing else:",
    "PATH: meridian_repro.<ext>     (in the project's language: .py .js .mjs .sh .rb .lua; any other needs RUN)",
    "RUN: <command>                 (only when the extension alone does not say how to run it)",
    "<<<<<<< CONTENT",
    "<the program>",
    ">>>>>>> END",
    "",
    "If no program can check this task (wording, looks, documents), reply: NONE: <why>"
  ].join("\n");
  var REPRO_RUN = { ".py": "python3", ".js": "node", ".mjs": "node", ".cjs": "node", ".sh": "sh", ".rb": "ruby", ".lua": "lua" };
  /* the wrong reason: the program could not load or run the code. A load or code error that no file of the project
     takes part in (only the reproduction is named: a wrong import, its own typo) shows nothing yet; the same error
     raised inside the project's code (its traceback or stack names a project file) is the bug itself (a NameError, a
     JSON.parse SyntaxError), and reproduces it. */
  var REPRO_LOAD = /ModuleNotFoundError|ImportError|SyntaxError|IndentationError|NameError|ReferenceError|TypeError: \S+ is not a function|Cannot find module|ERR_MODULE_NOT_FOUND|command not found|cannot load such file|module '[^']+' not found/;
  function wrongReason(out, projectFiles) {
    var t = String(out || "");
    if (!REPRO_LOAD.test(t)) return false;
    return !(projectFiles || []).some(function (f) {
      var b = String(f).split("/").pop(); if (!b || /^meridian_repro\./i.test(b)) return false;
      return new RegExp("(^|[\\s\"'(/])" + b.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "([\"':),\\s]|$)", "m").test(t);
    });
  }
  function parseRepro(text, defExt) {
    var t = String(text || "").replace(/<think>[\s\S]*?<\/think>/g, "").replace(/^```.*$/gm, "");
    var none = /^[^\S\n]*NONE:[^\S\n]*(.+)$/m.exec(t), path = /^[^\S\n]*PATH:[^\S\n]*(\S+)/m.exec(t), run = /^[^\S\n]*RUN:[^\S\n]*(.+)$/m.exec(t), body = /<<<<<<< CONTENT\n([\s\S]*?)\n?>>>>>>> END/.exec(t);
    if (!body) return none ? { none: none[1].trim() } : { error: "there is no <<<<<<< CONTENT ... >>>>>>> END block" };
    var p = path ? path[1].replace(/^\.\//, "") : "meridian_repro" + (defExt || ".py"), ext = ((/\.[a-z0-9]+$/i.exec(p) || [""])[0]).toLowerCase();
    if (!/^meridian_repro\.[a-z0-9]+$/i.test(p)) return { error: "the file must be named meridian_repro.<ext>, in the project folder itself (not " + p + ")" };
    var cmd = run ? run[1].trim() : (REPRO_RUN[ext] ? REPRO_RUN[ext] + " " + p : "");
    if (!cmd) return { error: "say how to run " + p + ": RUN: <command>" };
    return { path: p, cmd: cmd, text: body[1].replace(/\n?$/, "\n") };
  }
  /* the map the model reads: coder.py's map (files, definitions, imports: the Diagram and Classes read it whole) in the order
     of the family's repo map (MeridianCodeEngine.repoMap, fixer/code: PageRank over who uses whose names, personalised
     toward the files the task points at; one PageRank in the family), cut to a budget. Files of another language than
     the project's main one keep their place after the ranked ones. */
  var MAP_EXT = { ".py": "python", ".js": "javascript", ".mjs": "javascript", ".ts": "typescript", ".c": "c", ".h": "c", ".cpp": "cpp", ".hpp": "cpp", ".cc": "cpp", ".go": "go", ".rs": "rust",
    ".rb": "ruby", ".lua": "lua", ".sh": "bash", ".php": "php", ".java": "java", ".kt": "kotlin" };
  function rankedMap(map, sources, focus, budget) {
    var E = W.MeridianCodeEngine, blocks = [], cur = null;
    String(map || "").split("\n").forEach(function (l) { if (!/^\s/.test(l) || !cur) { cur = { head: l, path: l.replace(/ \(\d+ lines\)$/, ""), lines: [l] }; blocks.push(cur); } else cur.lines.push(l); });
    var rank = {}, lang = "";
    if (E && typeof E.repoMap === "function" && sources && sources.length) {
      var count = {}; sources.forEach(function (f) { var m = /\.[a-z0-9]+$/i.exec(f.path), g = m && MAP_EXT[m[0].toLowerCase()]; if (g) count[g] = (count[g] || 0) + 1; });
      Object.keys(count).forEach(function (g) { if (!lang || count[g] > count[lang]) lang = g; });
      /* half the whole project's PageRank, half the one toward the task's files: a task file that uses nothing does not
         zero every other file (a fully personalised PageRank on an isolated file would) */
      var mine = sources.filter(function (f) { var m = /\.[a-z0-9]+$/i.exec(f.path); return m && MAP_EXT[m[0].toLowerCase()] === lang; });
      var fo = (focus || []).filter(function (p) { return mine.some(function (f) { return f.path === p; }); });
      try {
        var all = E.repoMap(lang, mine, { budget: 1 }).rank || {}, toward = fo.length ? E.repoMap(lang, mine, { focus: fo, budget: 1 }).rank || {} : all;
        Object.keys(all).forEach(function (p) { rank[p] = 0.5 * all[p] + 0.5 * (toward[p] || 0); });
      } catch (e) { rank = {}; }
    }
    var order = blocks.map(function (b, i) { return { b: b, i: i, r: rank[b.path] }; });
    order.sort(function (a, b) { var x = a.r == null ? -1 : a.r, y = b.r == null ? -1 : b.r; return y - x || a.i - b.i; });
    var text = "", ranked = Object.keys(rank).length > 0;
    order.forEach(function (o) {
      var block = (o.r != null ? o.b.lines[0] + " (rank " + o.r.toFixed(3) + ")" : o.b.lines[0]) + (o.b.lines.length > 1 ? "\n" + o.b.lines.slice(1).join("\n") : "") + "\n";
      if (text.length + block.length <= budget) text += block;
      else if (text.length + o.b.lines[0].length + 1 <= budget) text += o.b.lines[0] + "\n";   /* no room for its definitions: its name still */
    });
    return { text: text.trim() || "(empty)", ranked: ranked, lang: lang };
  }
  /* 1d: the model's patch, one or more edit blocks, each after its PATH: line */
  var PATCH_RULES = [
    "You fix code. Reply with the change as one or more edit blocks and nothing else. Each block:",
    "PATH: <file>",
    "<<<<<<< SEARCH",
    "<the exact lines now in the file>",
    "=======",
    "<the new lines>",
    ">>>>>>> REPLACE",
    "Copy the SEARCH lines exactly as shown (without the line numbers). Change as little as you can. Never change a test or meridian_repro."
  ].join("\n");
  function parsePatch(text) {
    var t = String(text || "").replace(/<think>[\s\S]*?<\/think>/g, "").replace(/^```.*$/gm, ""), out = [], rx = /PATH:\s*(\S+)\s*\n<<<<<<< SEARCH\n([\s\S]*?)\n=======\n([\s\S]*?)\n?>>>>>>> REPLACE/g, m;
    while ((m = rx.exec(t)) && out.length < 6) out.push({ path: m[1].replace(/^\.\//, ""), search: m[2], replace: m[3] });
    return out;
  }
  function patchKey(blocks) { return blocks.map(function (b) { return b.path + "\u0000" + b.search.replace(/\s+/g, " ").trim() + "\u0000" + b.replace.replace(/\s+/g, " ").trim(); }).join("\u0001"); }
  function tail(s, n) { s = String(s == null ? "" : s); n = n || 1200; return s.length > n ? "..." + s.slice(-n) : s; }

  /* ---------------------------------------------------------------- the page's own hands */

  function b64(s) {
    var u = unescape(encodeURIComponent(String(s)));
    return W.btoa(u);   /* the page's own; node (the tests) has it too */
  }
  function q(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; }
  /* what a run proved goes to the library (knowledge.keep, with its trust rules) -> its answer { id, merged }, or null */
  function kept(what) { return W.MeridianEngines.ask("knowledge", "keep", what, { from: "coder" }).then(function (r) { return r.output; }); }
  function pageEnv() {
    return {
      job: function (cmd, maxMs, cancelled) {
        /* the page's job channel closes every output with a line "exit N" (phone/termux-jobs MeridianJobs.out); the code is
           given beside it, and what is read here as JSON must end where the JSON ends */
        var ac = new AbortController(), t = cancelled ? W.MeridianClock.every(1, function () { if (cancelled()) ac.abort(); }, { name: "coder.stop", hidden: true }) : null;
        return W.MeridianEngines.script(cmd, (maxMs || 60000) / 1000, { from: "coder", quiet: true, signal: ac.signal }).then(function (r) {
          if (t) t.stop();
          if (!r.ok) throw new Error(r.why);
          return { out: r.out.replace(/\n?exit -?\d+\s*$/, ""), code: r.code };
        });
      },
      /* a model job through Core (run.model): the answer's words without any thinking; the owner's Stop ends it there too */
      ask: function (job, body, opts) {
        var o = opts || {}, ac = new AbortController(), t = o.cancel ? W.MeridianClock.every(1, function () { if (o.cancel.now()) ac.abort(); }, { name: "coder.cancel" }) : null;
        return W.MeridianEngines.model(job, body, (o.timeoutMs || 900000) / 1000, { from: "coder", prefix: "cd", signal: ac.signal }).then(function (r) {
          if (t) t.stop();
          if (!r.ok) return { ok: false, why: r.err || "the model did not answer", code: r.code, route: r.route };
          return r.words ? { ok: true, text: r.words, route: r.route, ms: r.ms } : { ok: false, why: "the model sent an empty answer", route: r.route };
        });
      },
      /* the context of the model the agent job starts on (Chat's engine record: the main seat), at most the family ceiling */
      ctx: function () {
        var cap = W.MeridianEngines.ANSWER;
        try { var e = W.MeridianBus && W.MeridianBus.read("prm.engine"), n = e && e.data && Number(e.data.ctx); if (n > 0) return Math.min(n, cap); } catch (x) { }
        return 8192;
      },
      answer: W.MeridianEngines.cap,
      /* the engines behind the family's tools (kernel/model-tools session) */
      engine: function (e, a, input, seconds, signal) { return W.MeridianEngines.ask(e, a, input, { from: "coder", seconds: seconds || 60, signal: signal }); },
      rank: function (fl, pa, total) { return W.MeridianStruct && W.MeridianStruct.ochiai ? W.MeridianStruct.ochiai(fl, pa, total) : null; },
      /* the library's cards, the learned ones and the Career Library's competencies: the Knowledge engine finds and sizes them
         -> { text, used }: the ids are exactly what the text holds (a plain text is taken too: the bench has no library) */
      cards: function (task) {
        return W.MeridianEngines.ask("knowledge", "find", { q: task, modelB: 8, app: "parallel", career: 3, chars: CARD_CHARS }, { from: "coder" }).then(function (r) { return { text: r.output ? r.output.text : "", used: r.used }; });
      },
      /* the whole proven fixes and the failed changes for this error, for the fix engine's rules */
      proven: function (lang, failing, task) {
        return W.MeridianEngines.ask("knowledge", "find", { proven: { lang: lang, error: { text: failing, signature: task }, cards: 12, lessons: 20 } }, { from: "coder" }).then(function (r) { return r.output; });
      },
      /* the same two paths Media and the Fixer use: an outcome for Core's learning, and a learned card */
      /* the order to try settings in, learned for this model on this phone; the defaults without Core */
      choose: function (what, options, ctx) { return W.MeridianEngines.ask("knowledge", "choose", { what: what, options: options, ctx: ctx }, { from: "coder" }).then(function (r) { return r.output; }); },
      /* the model the agent job runs on, by its engine record; another port by its number */
      modelName: function (route) {
        var e = null; try { e = W.MeridianBus && W.MeridianBus.read("prm.engine"); } catch (x) { } e = e && e.data || {};
        if (route && route.model) return String(route.model).slice(0, 60);   /* Core says which model answered */
        var port = route && Number(route.port), own = Number((/:(\d+)/.exec(String(e.url || "")) || [])[1]);
        return port && own && port !== own ? "port " + port : String(e.name || (port ? "port " + port : "unknown")).slice(0, 60);
      },
      outcome: function (o) { W.MeridianEngines.ask("knowledge", "outcome", o, { from: "coder" }); },
      /* the check's verdict on the model that did the run, for which model gets the next one */
      modelOutcome: function (o) { W.MeridianEngines.ask("models", "outcome", o, { from: "coder" }); },
      learn: function (card) { return kept({ card: card, evidence: card.evidence }); },
      /* the proven fix (wrong -> fixed, its test) on the shelf the Fixer, Code on request and the feed use: Core's Library,
         where Rust mines rules from proven fixes and the Fixer finds them (the learned card above is text for a model) */
      fix: function (card, proof) { return kept({ fix: card, evidence: proof }).then(function (r) { return r && r.id || null; }); },
      change: function (before, after) { var R = W.MeridianPage && MeridianPage.need ? MeridianPage.need("repair") : null; return R && typeof R.change === "function" ? R.change(before, after) : null; }
    };
  }

  /* ---------------------------------------------------------------- the live view (front/shell's flow, the knowledge tree's graph)
     A run's state as the view's spec: the phases in order (teal: the system decided, no model; violet: a model did), and
     what each holds: the notes, the check, the files and the cards; the reproduction; the ranked lines (hotter, more
     suspect); the plan's steps; the changed files and what waits for Allow; the check's verdict; the review and the card,
     whose link back to the cards is the learning. Only what the run really has; nothing is drawn that did not happen. */
  var FLOW_PHASES = [["gather", "Gather", "system"], ["reproduce", "Reproduce", "model"], ["locate", "Locate", "system"], ["rules", "Learned fixes", "system"], ["patches", "Patches", "model"], ["plan", "Plan", "model"],
    ["work", "Work", "model"], ["check", "Check", "system"], ["review", "Review", "model"]];
  function flowSpec(st) {
    if (!st) return { phases: [], items: [], links: [] };
    var cur = st.phase === "done" ? st.endedIn : st.phase, at = -1, items = [], links = [];
    FLOW_PHASES.forEach(function (p, i) { if (p[0] === cur) at = i; });
    var ended = st.phase === "done", bad = ended && st.status !== "done";
    var phases = FLOW_PHASES.map(function (p, i) {
      var seen = !!(st.visited && st.visited[p[0]]), state = "idle";
      if (p[0] === cur && !ended) state = st.status === "waiting" || st.status === "asking" ? "waiting" : "active";
      else if (p[0] === cur && bad) state = "failed";
      else if (seen && (i < at || ended)) state = "done";
      return { id: p[0], label: p[1], kind: p[2], state: state };
    });
    function add(phase, id, label, state, info) { items.push({ id: id, phase: phase, label: String(label).slice(0, 40), state: state || "plain", info: String(info || "").slice(0, 1500) }); }
    if (st.notes && st.notes.file) add("gather", "notes", st.notes.file, "plain", "The project's notes" + (st.check ? "; its check: " + st.check : ""));
    (st.files || []).slice(0, 5).forEach(function (f) { add("gather", "f:" + f, f, "plain", "A file the task's words point at"); });
    if (st.cards) add("gather", "cards", "cards", "ok", "Knowledge cards proven on this phone, for this task");
    var rp = st.repro;
    if (rp && (rp.path || rp.by)) add("reproduce", "repro", rp.by === "check" ? "the check" : rp.path, rp.state === "passes" ? "ok" : rp.state === "fails" ? "bad" : "wait",
      (rp.cmd || "") + (rp.before ? "\nBefore the change:\n" + rp.before : "") + (rp.after ? "\nAfter:\n" + rp.after : ""));
    else if (rp && rp.none) add("reproduce", "repro", "none", "plain", rp.none);
    (st.ranked || []).forEach(function (r) { add("locate", "l:" + r.at, r.at, r.score >= 0.8 ? "hot" : r.score >= 0.4 ? "warm" : "plain", "Ochiai " + Number(r.score).toFixed(2) + ": " + r.code); });
    (st.tries || []).forEach(function (t, i) { add("rules", "t:" + i, t.desc, t.ok ? "ok" : t.ok === false ? "bad" : "wait", t.pattern + " · " + t.file + ":" + t.line + (t.why ? "\n" + t.why : "")); });
    (st.patches || []).forEach(function (t, i) { add("patches", "p:" + i, "patch " + (i + 1) + (t.votes > 1 ? " ×" + t.votes : ""), t.ok ? "ok" : t.ok === false ? "bad" : "wait", (t.why ? t.why + "\n" : "") + t.diff); });
    (st.plan || []).forEach(function (p, i) { add("plan", "s:" + i, (i + 1) + ". " + p.text, p.done ? "ok" : "plain", p.text); });
    Object.keys(st.changed || {}).forEach(function (f) { add("work", "c:" + f, f, "warm", st.changed[f]); });
    (st.asked || []).forEach(function (a, i) { add("work", "a:" + i, a.title, a.ok ? "ok" : "bad", "from the " + a.from + ": " + a.said + "\n" + a.text); });
    if (st.diagnosis) add("locate", "diag", "Fixer's diagnosis", "warm", st.diagnosis);
    if (st.doing) add("work", "doing", st.doing, "wait", st.why || "");
    if (st.pending) add(st.pending.kind === "run" && /check|reproduction/i.test(st.pending.title) ? "check" : "work", "wait", "waits for you", "wait", st.pending.title);
    if (st.lastCheck && st.visited && (st.visited.work || st.visited.check)) add("check", "verdict", st.lastCheck.ok ? "check passes" : "check fails", st.lastCheck.ok ? "ok" : "bad", tail(st.lastCheck.out, 1200));
    if (st.review) add("review", "review", /^CONCERN/i.test(st.review) ? "concern" : "OK", /^CONCERN/i.test(st.review) ? "bad" : "ok", st.review);
    if (st.card) { add("review", "card", "card " + st.card, "ok", "Saved as a proven card: the next run finds it in Gather"); if (st.cards) links.push({ from: "card", to: "cards" }); else links.push({ from: "card", to: "gather" }); }
    return { phases: phases, items: items, links: links };
  }

  /* ---------------------------------------------------------------- a session */

  function session(opts, env) {
    opts = opts || {}; env = env || pageEnv();
    var S = {
      status: "idle", root: String(opts.root || "").trim(), task: String(opts.task || "").trim(), mode: opts.mode || "ask", cardsOff: opts.cards === false,
      plan: [], log: [], pending: null, question: "", turn: 0, turns: [], changed: {}, check: "", notes: null, map: "",
      lastCheck: null, dirty: false, review: "", note: "", grammar: opts.grammar !== false, steps: 0,
      sid: Date.now().toString(36) + Math.floor(Math.random() * 1679616).toString(36), phase: "", visited: {}, endedIn: "", files: [], ranked: [], cards: false, cardIds: [], read: false, judged: null, repro: null, tries: [], patches: []   /* phase: gather reproduce locate plan work check review done (the live view reads it) */
    };
    var ctxTok = env.ctx ? env.ctx() : 8192, VIEW = ctxTok <= 16384 ? 100 : 200;
    var cut = typeof AbortController === "undefined" ? null : new AbortController();   /* Stop ends an engine's work too */
    /* the family's own tools, for as long as this run lives: the library first, the web only by the owner's switches */
    var F = form(env.engine ? W.MeridianTools.here(opts.shared || SHARED) : []);
    var answers = env.engine ? W.MeridianTools.session({ ask: function (e, a, input, seconds) { return env.engine(e, a, input, seconds, cut && cut.signal); }, room: VIEW === 100 ? 3000 : 8000, again: true }) : null;
    var maxTurns = Number(opts.maxTurns) || 40, budget = Number(opts.budget) || Math.floor(ctxTok * 0.6 * 3), stopped = false, waiter = null, installed = false, msgs = [];
    var onChange = opts.onChange || function () { };
    function changed() { try { onChange(S); } catch (e) { } }
    function phase(x) { S.phase = x; S.visited[x] = true; }
    /* the run in the family's steps sheet (MeridianSteps): every line of the log is one of its steps */
    var steps = null, STEP_KIND = { why: "note", read: "file", edit: "file", write: "file", undo: "file", list: "file", map: "search", search: "search", find: "search", uses: "search", locate: "search",
      run: "tool", check: "check", repro: "check", review: "check", tick: "note", plan: "note", ask: "note", finish: "check", end: "check", note: "note" };
    /* more: what the diagram of the run draws besides the words (front/steps): diff, judged, undone, cards, by */
    function say(kind, title, body, ok, more) {
      S.log.push({ kind: kind, title: title, body: body == null ? "" : String(body), ok: ok !== false, at: Date.now() }); if (S.log.length > 200) S.log.shift(); changed();
      if (steps && kind !== "end") { try { steps.note(title, body == null ? "" : String(body), ok !== false, STEP_KIND[kind] || "tool", more); } catch (e) { } }
    }

    /* every Termux job of this run carries the owner's Stop: a stopped run cancels the job in Termux, not only its wait.
       Putting files back (undo: the owner's Undo, the reproduction's removal at the end) is never cut off by Stop. */
    function termux(cmd, maxMs, always) { return env.job(cmd, maxMs, always ? null : function () { return stopped; }); }
    function install(always) {
      if (installed) return Promise.resolve();
      return termux("cat " + DIR + "/version 2>/dev/null; test -f " + PY + " && echo HAVE", 30000, always).then(function (r) {
        var o = String(r && r.out || "");
        if (o.indexOf(VERSION) >= 0 && o.indexOf("HAVE") >= 0) { installed = true; return; }
        return termux("mkdir -p " + DIR + " && printf %s " + q(b64(SCRIPT)) + " | base64 -d > " + PY + ".part && mv " + PY + ".part " + PY + " && python3 " + PY + " version && echo " + VERSION + " > " + DIR + "/version", 60000, always).then(function (w) {
          if (String(w && w.out || "").indexOf('"ok": true') < 0) throw new Error("coder.py could not be installed in Termux (is python3 there? Setup installs it): " + String(w && w.out || "no answer").slice(-300));
          installed = true;
        });
      });
    }
    /** one coder.py call; a long argument (a whole file) goes to a file first, in parts the runner accepts */
    function op(name, args, maxMs) {
      args.root = S.root; args.sid = S.sid;   /* this run's own undo folders */
      var always = name === "undo";
      var a = b64(JSON.stringify(args)), first = Promise.resolve(), ref = a;
      if (a.length > 60000) {
        var f = DIR + "/arg-" + Date.now().toString(36);
        ref = "@" + f; first = termux("mkdir -p " + DIR + " && : > " + f, 20000, always);
        for (var i = 0; i < a.length; i += 60000) (function (part) { first = first.then(function () { return termux("printf %s " + q(part) + " >> " + f, 30000, always); }); })(a.slice(i, i + 60000));
      }
      return install(always).then(function () { return first; }).then(function () { return termux("python3 " + PY + " " + name + " " + q(ref) + " 2>&1", maxMs || 60000, always); }).then(function (r) {
        var o = String(r && r.out || ""), j = o.lastIndexOf("{\"ok\"");
        try { return JSON.parse(o.slice(j)); } catch (e) { return { ok: false, why: "coder.py gave no answer: " + o.slice(-300) }; }
      });
    }
    function ask(job, body, opts2) {
      var o = opts2 || {}; o.cancel = { now: function () { return stopped; } };
      return env.ask(job, body, o).then(function (r) { if (job === "agent" && r && r.route) S.route = r.route; return r; });
    }
    /* the answer may be as long as the model's context leaves, at most the family ceiling (a whole file can come back) */
    function answer() { var left = ctxTok - Math.ceil(msgs.reduce(function (n, m) { return n + m.content.length; }, 0) / 3) - 64; return env.answer ? env.answer(Math.max(512, left)) : Math.max(512, left); }
    function wait(kind) { return new Promise(function (resolve) { waiter = { kind: kind, resolve: resolve }; }); }

    /* the conversation the model sees: rules, what was gathered, then its tool calls and their results */
    function fit() {
      var size = function () { return msgs.reduce(function (n, m) { return n + m.content.length; }, 0); };
      for (var i = 2; i < msgs.length - 4 && size() > budget; i++) {
        var m = msgs[i];
        if (m.role === "user" && !m.short && m.content.length > 300) { m.content = m.content.split("\n")[0].slice(0, 200) + "\n(shortened to keep the conversation small; read it again if you need it)"; m.short = true; }
      }
    }
    function model() {
      fit();
      var body = { messages: msgs.map(function (m) { return { role: m.role, content: m.content }; }), temperature: 0.2, max_tokens: answer() };
      /* the thought is the WHY line: thinking inside <think> cannot stand before a grammar */
      if (S.grammar) { body.grammar = F.grammar(); body.chat_template_kwargs = { enable_thinking: false }; }
      return ask("agent", body, { timeoutMs: opts.timeoutMs }).then(function (r) {
        if (!r.ok && S.grammar && !r.cancelled && /grammar|400|invalid/i.test(String(r.why))) { S.grammar = false; say("note", "The server took no grammar; going on without it", r.why); return model(); }
        return r;
      });
    }

    /* the project reader (build.look, agent/look): null when this Core has none, so coder.py answers as far as it can */
    function look(name, q) {
      var E = W.MeridianEngines; if (!E || !E.has || !E.has("build", "look")) return Promise.resolve(null);
      return E.ask("build", "look", Object.assign({ op: name, root: S.root }, q), { from: "coder", signal: opts.signal }).then(function (r) { return r.verdict === "found" ? r.output : null; });
    }
    function usesText(L) {
      if (!L) return "nothing in the project defines or uses it (or this Core has no project reader: search finds the text)";
      var d = L.definitions || [], u = L.uses || [];
      return (d.length ? "defined:\n" + d.slice(0, 8).map(function (x) { return "  " + x.file + ":" + x.line + ": " + String(x.sig || "").trim().slice(0, 160); }).join("\n") : "not defined in this project") + "\nused in " + u.length + " places:\n"
        + u.slice(0, 30).map(function (x) { return "  " + x.file + ":" + x.line + ": " + String(x.text || "").trim().slice(0, 140); }).join("\n") + (u.length > 30 ? "\n  ... " + (u.length - 30) + " more" : "");
    }
    function gather() {
      S.status = "gathering"; phase("gather"); say("step", "Gathering: notes, map, files, cards");
      var words = (S.task.toLowerCase().match(/[a-z_][a-z0-9_]{2,}/g) || []).filter(function (w) { return ["the", "and", "for", "that", "with", "this", "from", "make", "fix", "when", "into", "should", "so", "it", "returns"].indexOf(w) < 0; });
      return op("notes", {}).then(function (n) {
        if (!n.ok) throw new Error(n.why);
        S.notes = n; S.check = n.check || "";
        return Promise.all([op("map", {}), op("find", { words: words }), env.cards(S.task).catch(function () { return ""; }),
          W.MeridianCodeEngine ? op("sources", {}, 90000).catch(function () { return { ok: false }; }) : Promise.resolve({ ok: false }),
          op("compiled", {}, 60000).catch(function () { return { ok: false }; })]);
      }).then(function (got) {
        /* the whole project, however big (build.look); coder.py's own map holds 80 files and stays for a Core without the reader */
        return look("map", { focus: got[1].ok ? got[1].files.slice(0, 5) : [], budget: 5000 }).then(function (L) { return got.concat([L]); });
      }).then(function (got) {
        var map = got[0].ok ? got[0].map : "", files = got[1].ok ? got[1].files : [], kn = got[2] || "", cards = String(typeof kn === "string" ? kn : kn.text || "").slice(0, CARD_CHARS);
        S.cardIds = cards && kn.used || [];
        S.map = map; S.files = files.slice(0, 8); S.cards = !!cards;
        say("gather", "Gathered", (S.notes.file ? "notes: " + S.notes.file + (S.check ? " · check: " + S.check : "") + "\n" : "no notes file (MERIDIAN.md)\n") + "files the task points at: " + (files.join(", ") || "none") + (cards ? "\ncards: found" : "\ncards: none"));
        var ctx = "TASK: " + S.task + "\n\nPROJECT FOLDER: " + S.root;
        if (S.notes.text) ctx += "\n\nPROJECT NOTES (" + S.notes.file + "):\n" + S.notes.text;
        var rm = got[5] ? { ranked: true, text: got[5].map } : rankedMap(map, got[3] && got[3].ok ? got[3].files : null, files, 5000);
        S.mapRanked = rm.ranked;
        ctx += "\n\nMAP" + (rm.ranked ? " (most used first: PageRank over who uses whose names, toward the files the task points at)" : "") + ":\n" + rm.text;
        if (files.length) ctx += "\n\nFILES THE TASK POINTS AT: " + files.join(", ");
        S.compiled = got[4] && got[4].ok ? got[4].files : [];
        if (S.compiled.length) ctx += "\n\nCOMPILED FILES (no source to read; inspect opens them, decompile gives source back): " + S.compiled.join(", ");
        if (cards) ctx += "\n\nKNOWLEDGE CARDS (from Meridian's library; each says how far it was tested):\n" + cards;
        ctx += "\n\nCHECK: " + (S.check || "none (the notes file has no Check: line; syntax is still checked on every change)");
        return ctx;
      });
    }
    /* the Fixer's reading of a failure (repair.diagnose: no model, nothing changed): what kind it is, its cause, what to do. Asked once per failure */
    var diagnosed = {};
    function diagnosis(out) {
      var key = String(out || "").replace(/0x[0-9a-f]+|\d+(\.\d+)?\s*m?s\b/gi, "").slice(-3000); if (!env.engine || !key.trim()) return Promise.resolve("");
      if (diagnosed[key] !== undefined) return Promise.resolve(diagnosed[key]);
      var lang = langOf(suspects()[0]), q = { error: { text: String(out).slice(-6000), exit: 1 } }; if (lang) q.lang = lang;
      return Promise.resolve(env.engine("repair", "diagnose", q, 25, cut && cut.signal)).then(function (r) {
        var o = r && r.output, L = [];
        if (o) { if (o.summary) L.push(String(o.summary)); (o.causes || []).slice(0, 2).forEach(function (c) { if (c && c.text) L.push("- cause: " + c.text); }); (o.fixes || []).slice(0, 2).forEach(function (f) { if (f && f.title && !f.manual) L.push("- to do: " + f.title); }); }
        return (diagnosed[key] = L.join("\n").slice(0, 1200));
      }).catch(function () { return ""; });
    }
    function runCheck(why) {
      if (!S.check) return Promise.resolve({ none: true });
      return permit("run", { cmd: S.check }, "Run the project's check" + (why ? " (" + why + ")" : "") + ": " + S.check).then(function (yes) {
        if (!yes) return { denied: true };
        S.status = "checking"; changed();
        return op("run", { cmd: S.check, timeout: 300 }, 330000).then(function (r) {
          var pass = r.ok && r.exit === 0;
          S.lastCheck = { ok: pass, exit: r.exit, out: r.out || r.why || "" }; if (pass) S.dirty = false; if (S.turns.length) S.judged = pass; if (!pass && !S.firstFail) S.firstFail = String(r.out || r.why || "").slice(-2000);
          say("check", pass ? "Check passes" : "Check fails (exit " + r.exit + ")", r.out || r.why, pass, { judged: pass, out: r.out });
          /* what the project itself says about the failure, before any model reads it: who defines the missing name, or the nearest one */
          return pass ? S.lastCheck : look("error", { error: String(r.out || "") }).then(function (L) {
            var said = S.lastCheck.out;
            if (L && L.text) { S.lastCheck.out += "\n\nWHAT THE PROJECT SAYS ABOUT IT:\n" + L.text; say("note", "The project says", L.text); }
            return diagnosis(said).then(function (d) {
              if (d) { S.lastCheck.out += "\n\nTHE FIXER'S DIAGNOSIS:\n" + d; S.diagnosis = d; say("note", "The Fixer's diagnosis", d, true, { by: "fixer" }); }
              return S.lastCheck;
            });
          });
        });
      });
    }
    /* where the failing tests point: each test runs alone (coder.py), the lines are ranked with the family's Ochiai */
    function locate() {
      return permit("run", {}, "Run each test alone to find where the fault is").then(function (yes) {
        if (!yes) return { text: "the owner did not allow running the tests now" };
        S.status = "checking"; phase("locate"); changed();
        return op("locate", { seconds: 120 }, 200000).then(function (r) {
          if (!r.ok) { say("locate", "Fault localization did not run", r.why, false); return { text: "locate failed: " + r.why }; }
          if (!r.tests) { say("locate", "No tests to localize with", "Python test_* functions; JavaScript *.test.js; TypeScript *.test.ts; C and C++ test_*.c / test_*.cpp; Java *Test.java with a main; shell test_*.sh; Go Test* in *_test.go; Ruby test_*.rb; Lua test_*.lua. A tool that is not installed is skipped.", false); return { text: "no tests found, so nothing can be ranked" }; }
          S.testFiles = (r.failing || []).concat(r.passing || []).map(function (f) { return String(f.test || f).split("::")[0]; }).filter(Boolean);
          if (!r.failed) { say("locate", "All " + r.tests + " tests pass: nothing to rank", ""); return { text: "all " + r.tests + " tests pass; nothing to rank" }; }
          var rows = Object.keys(r.lines).map(function (k) { var x = r.lines[k]; return { at: k, score: env.rank ? env.rank(x.failed, x.passed, r.failed) : null, code: x.code, f: x.failed, p: x.passed }; });
          if (rows.length && rows[0].score == null) { say("locate", "Lines found, but no ranking", "meridian-struct.js (the family's Ochiai) is not on this page.", false); return { text: "the failing tests ran these lines (not ranked): " + rows.slice(0, 12).map(function (x) { return x.at; }).join(", ") }; }
          rows.sort(function (a, b) { return b.score - a.score || b.f - a.f; });
          S.ranked = rows.slice(0, 6).map(function (x) { return { at: x.at, score: x.score, code: String(x.code || "").slice(0, 160) }; });
          var text = "Ochiai, from " + r.failed + " failing and " + r.passed + " passing tests (" + r.seconds + " s). Where to look, not proof of the cause:\n"
            + rows.slice(0, 10).map(function (x) { return x.at + "  " + x.score.toFixed(2) + "  " + x.code; }).join("\n")
            + "\nFailing: " + r.failing.map(function (f) { return f.test; }).join(", ");
          say("locate", "Fault localized: " + rows[0].at + " first", text); return { text: text, top: rows[0] };
        });
      });
    }
    /* ---- 1b Reproduce: a program that fails now and passes when the task is done (Agentless). Its own turn, 0: Undo of
       the owner's changes never touches it, and the run removes it at the end with coder.py's undo of turn 0. */
    function runRepro(why) {
      var cmd = S.repro.cmd;
      return permit("run", { cmd: cmd }, "Run the reproduction" + (why ? " (" + why + ")" : "") + ": " + cmd).then(function (yes) {
        if (!yes) return { denied: true };
        S.status = "checking"; changed();
        return op("run", { cmd: cmd, timeout: 120 }, 150000).then(function (r) {
          return { ok: !!r.ok && r.exit === 0, exit: r.exit, out: r.out || r.why || "", timedOut: !!r.timedOut };
        });
      });
    }
    function dropRepro() {
      if (!S.repro || !S.repro.path || S.repro.removed) return Promise.resolve();
      var x = S.repro;
      return op("undo", { turn: 0 }).then(function (r) { x.removed = !!(r && r.ok); }, function () { });
    }
    /* the reproduction as it was written: one the model changed some other way (run, sed) is put back before it judges */
    function guardRepro() {
      var x = S.repro;
      return op("write", { path: x.path, text: x.text, dry: true }).then(function (d) {
        if (!d.ok || !d.diff) return;
        return op("write", { path: x.path, text: x.text, turn: 0 }).then(function () { say("repro", "The reproduction had been changed; it is put back", d.diff, false); });
      });
    }
    /* the same file however it is named: ./x, a/../x, and any case (shared storage ignores case) */
    function norm(p) {
      var out = [];
      String(p || "").trim().replace(/\\/g, "/").split("/").forEach(function (x) { if (x === "..") out.pop(); else if (x && x !== ".") out.push(x); });
      return out.join("/").toLowerCase();
    }
    function mapFiles() { return String(S.map || "").split("\n").filter(function (l) { return l && !/^\s/.test(l) && !/^\.\.\. /.test(l); }).map(function (l) { return l.replace(/ \(\d+ lines\)$/, ""); }); }
    function mainExt() {
      var n = {}, best = ".py";
      mapFiles().forEach(function (f) { var m = /\.[a-z0-9]+$/i.exec(f), x = m && m[0].toLowerCase(); if (x && REPRO_RUN[x]) n[x] = (n[x] || 0) + 1; });
      Object.keys(n).forEach(function (x) { if (!n[best] || n[x] > n[best]) best = x; });
      return best;
    }
    /* the judge of a run is more than the reproduction: the files the check names, the tests locate ran, and any test
       file. A learned fix or a sampled patch never touches them; the model may only when the task itself is about tests
       or names the file (finding 0 of the second Claude's review: a learned fix that turned || into && in test.sh) */
    var TESTNAME = /(^|\/)(tests?|specs?|__tests__)\/|(^|\/)(test_[^/]*|tests?\.[a-z0-9]+|check\.[a-z0-9]+|[^/]*_test\.[a-z0-9]+|[^/]*[._]test\.[a-z0-9]+|[^/]*\.spec\.[a-z0-9]+|[^/]*tests?\.(java|kt))$/;
    /* the check's own files: a script it runs directly (sh test.sh, python3 checker.py, ./run_tests) and any test-named
       file on its line. A file it only compiles (cc -o t test_lib.c lib.c: lib.c) is the code under test, not the judge
       (finding 7 of the review: every C project was locked) */
    var RUNS = /^(sh|bash|zsh|dash|python3?|node|ruby|lua\d*|php|perl|deno|bun|tsx|ts-node)$/;
    function judgeSet() {
      var set = {}, files = mapFiles(), named = [];
      String(S.check || S.checkBroken || "").split(/;|&&|\|\||\||\(|\)/).forEach(function (seg) {
        var w = seg.trim().split(/\s+/).filter(Boolean).map(function (x) { return x.replace(/^["'`]|["'`]$/g, ""); });
        if (!w.length) return;
        if (/^\.\//.test(w[0])) named.push(w[0]);
        else if (RUNS.test(w[0].split("/").pop())) { var x = w.slice(1).filter(function (t) { return !/^-/.test(t); })[0]; if (x && /[./]/.test(x)) named.push(x); }
        w.forEach(function (t) { if (/[./]/.test(t) && TESTNAME.test(norm(t))) named.push(t); });
      });
      named.forEach(function (t) {
        var n = norm(t);
        files.forEach(function (f) { var g = norm(f); if (g === n || g.split("/").pop() === n.split("/").pop()) set[g] = 1; });
      });
      (S.testFiles || []).forEach(function (f) { set[norm(f)] = 1; });
      return set;
    }
    function isJudge(p) { var n = norm(p); return isRepro(p) || !!judgeSet()[n] || TESTNAME.test(n) || /\/?\.meridian-(expected|check\.sh)$/.test(n); }
    /* a judge file may change only when the task names that very file (finding 6: the word "test" alone let the model
       turn an assert into assertTrue(True)); and a run that changed one proves nothing, so it gets no card */
    function taskAllows(p) { var b = norm(p).split("/").pop(); return !!(b && b.indexOf(".") > 0 && S.task.toLowerCase().indexOf(b) >= 0); }
    function isRepro(p) { return !!(S.repro && S.repro.path && !S.repro.removed && norm(p) === norm(S.repro.path)); }
    function readFiles() {
      var out = [], left = 6000, p = Promise.resolve();
      S.files.slice(0, 2).forEach(function (f) {
        p = p.then(function () {
          if (left <= 0) return;
          return op("read", { path: f, from: 1, to: 120 }).then(function (r) {
            if (!r.ok) return;
            var t = r.path + " lines " + r.from + "-" + r.to + " of " + r.total + ":\n" + r.text; out.push(t.slice(0, left)); left -= t.length;
          });
        });
      });
      return p.then(function () { return out.join("\n\n"); }, function () { return out.join("\n\n"); });
    }
    function reproduce(ctx, c) {
      if (opts.repro === false || stopped) return Promise.resolve(ctx);
      if (c && !c.none && !c.denied && !c.ok) {
        S.repro = { by: "check", cmd: S.check, state: "fails" };
        say("repro", "Reproduced: the project's check fails now", "The change is done when it passes.", true);
        return Promise.resolve(ctx);
      }
      phase("reproduce"); S.status = "reproducing"; changed();
      var tries = 0, feedback = "";
      function give(why) { S.repro = { none: why }; return ctx; }
      function again(why) {
        return dropRepro().then(function () {
          S.repro = null;
          if (tries >= 2) { say("repro", "Not reproduced after two tries; going on without it", why, false); return give("two tries did not reproduce it"); }
          feedback = why; say("note", "Reproduction try " + tries + " is not usable", why, false); return attempt();
        });
      }
      function attempt() {
        tries++;
        return readFiles().then(function (code) {
          var body = { messages: [{ role: "system", content: REPRO_RULES }, { role: "user", content: ctx + (code ? "\n\nCODE:\n" + code : "") + (feedback ? "\n\nYOUR LAST TRY DID NOT WORK: " + feedback : "") }],
            temperature: 0.2, max_tokens: Math.min(2048, answer()) };
          return ask("agent", body, { timeoutMs: opts.timeoutMs });
        }).then(function (r) {
          if (stopped) return ctx;
          if (!r.ok) { say("repro", "No reproduction: the model did not answer", r.why, false); return give("the model did not answer: " + String(r.why || "no reason given").slice(0, 200)); }
          var x = parseRepro(r.text, mainExt());
          if (x.none) { say("repro", "No reproduction: a program cannot check this task", x.none, true); return give(x.none); }
          if (x.error) return again(x.error);
          var args = { path: x.path, text: x.text, dry: true };
          return op("write", args).then(function (d) {
            if (!d.ok) return again("the file was refused: " + d.why);
            return permit("edit", args, "Write a reproduction: " + d.path + " (removed when the run ends)", d.diff).then(function (yes) {
              if (!yes) { say("repro", "No reproduction: the owner said no", "", true); return give("the owner said no"); }
              return op("write", { path: x.path, text: x.text, turn: 0 }).then(function (w) {
                if (!w.ok) return again("the file was refused: " + w.why);
                S.repro = { path: w.path, cmd: x.cmd, text: x.text, state: "written" };
                say("repro", "Wrote the reproduction " + w.path, x.text);
                return runRepro("it must fail now").then(function (rr) {
                  if (rr.denied) return dropRepro().then(function () { say("repro", "No reproduction: the owner did not allow it to run", "", true); return give("not allowed to run"); });
                  if (rr.ok) return again("it passed already (exit 0), so it does not show the problem:\n" + tail(rr.out, 800));
                  if (rr.timedOut || wrongReason(rr.out, mapFiles())) return again("it failed for the wrong reason (" + (rr.timedOut ? "it timed out" : "it could not load or run the code") + "):\n" + tail(rr.out, 800));
                  S.repro.state = "fails"; S.repro.before = tail(rr.out, 1500); phase("reproduce"); changed();
                  say("repro", "Reproduced: " + x.cmd + " fails now (exit " + rr.exit + ")", tail(rr.out), true);
                  return ctx + "\n\nREPRODUCTION (" + w.path + "): `" + x.cmd + "` fails now (exit " + rr.exit + "):\n" + tail(rr.out, 1500)
                    + "\nThe task is done when it passes. Do not edit " + w.path + ": change the code it checks. finish runs it, then the check.";
                });
              });
            });
          });
        });
      }
      return attempt();
    }
    /* ---- 1c Learned fixes: the family's fix engine before any model edits (Getafix: learned rules first, the run judges) */
    var LANG = { ".py": "python", ".rb": "ruby", ".lua": "lua", ".sh": "bash", ".c": "c", ".cpp": "cpp", ".cc": "cpp", ".js": "javascript", ".mjs": "javascript", ".ts": "typescript", ".go": "go", ".rs": "rust" };
    function langOf(p) { var m = /\.[a-z0-9]+$/i.exec(String(p || "")); return m ? LANG[m[0].toLowerCase()] || "" : ""; }
    function suspects() {
      var seen = {}, out = [];
      (S.ranked || []).map(function (r) { return String(r.at).replace(/:\d+$/, ""); }).concat(S.files || []).forEach(function (f) {
        if (!f || seen[f] || !langOf(f) || isJudge(f)) return;
        seen[f] = 1; out.push(f);
      });
      return out.slice(0, 3);
    }
    /* what fails now, in words: the reproduction's output, or the check's when the check is the reproduction (finding 4) */
    function cantRun(c) {
      var o = String(c.out || ""), m = /No module named '?([\w.]+)/.exec(o);
      if (c.exit === 126 || c.exit === 127) return true;
      if (/command not found|: not found\s*$|cannot execute|Permission denied|can't open file|Could not find or load main class/m.test(o)) return true;
      return !!(m && String(S.check).indexOf(m[1]) >= 0);   /* the module the check itself names (python3 -m pytest without pytest) */
    }
    function failingNow() {
      if (S.repro && S.repro.state === "fails" && S.repro.path) return S.repro.before || "";
      if (S.lastCheck && !S.lastCheck.ok) return S.lastCheck.out || "";
      return null;
    }
    /* one Allow for a batch that changes files: in "ask" and "edits" alike it shows what each would change (finding 2) */
    function permitBatch(title, preview) {
      if (S.mode === "all") return Promise.resolve(true);
      S.pending = { kind: "edit", title: title, preview: String(preview || "").slice(0, 6000) }; S.status = "waiting"; changed();
      return wait("allow").then(function (a) { S.pending = null; S.status = "working"; changed(); return !!(a && a.yes); });
    }
    function judgeWords() { return S.repro && S.repro.path && S.check ? "the reproduction and the check pass" : S.repro && S.repro.path ? "the reproduction passes" : "the check passes"; }
    function lineDiff(a, b, path) {
      var A = String(a).split("\n"), B = String(b).split("\n"), i = 0, j = 0;
      while (i < A.length && i < B.length && A[i] === B[i]) i++;
      while (j < A.length - i && j < B.length - i && A[A.length - 1 - j] === B[B.length - 1 - j]) j++;
      return path + ":" + (i + 1) + "\n" + A.slice(i, A.length - j).slice(0, 4).map(function (l) { return "-" + l; }).concat(B.slice(i, B.length - j).slice(0, 4).map(function (l) { return "+" + l; })).join("\n");
    }
    function judge(maxMs) {
      var p = S.repro && S.repro.path && !S.repro.removed ? op("run", { cmd: S.repro.cmd, timeout: 120 }, 150000) : Promise.resolve(null);
      return p.then(function (r) {
        if (r && !(r.ok && r.exit === 0)) return { ok: false, why: "the reproduction still fails: " + tail(r.out || r.why, 300) };
        if (!S.check) return { ok: !!r, why: r ? "" : "nothing to judge it with" };
        return op("run", { cmd: S.check, timeout: 300 }, 330000).then(function (c) {
          var pass = c.ok && c.exit === 0; if (pass) S.lastCheck = { ok: true, exit: 0, out: c.out || "" };
          return { ok: pass, why: pass ? "" : "the check fails: " + tail(c.out || c.why, 300) };
        });
      });
    }
    function learned(ctx) {
      var R = W.MeridianPage && MeridianPage.need ? MeridianPage.need("repair") : null;
      var failing = failingNow();
      if (opts.learned === false || stopped || !R || typeof R.candidates !== "function" || failing == null || (!S.check && !(S.repro && S.repro.path))) return Promise.resolve({ ctx: ctx });
      var files = suspects(); if (!files.length) return Promise.resolve({ ctx: ctx });
      var lang = langOf(files[0]), prog = [], t0 = Date.now(), budget = Number(opts.learnedMs) || 180000;
      return Promise.all(files.map(function (f) { return op("raw", { path: f }); })).then(function (got) {
        got.forEach(function (g) { if (g.ok && langOf(g.path) === lang) prog.push({ path: g.path, text: g.text }); });
        if (!prog.length) return [];
        return (env.proven ? env.proven(lang, String(failing), S.task.slice(0, 200)) : Promise.resolve(null)).then(function (k) {
          try { return (R.candidates({ lang: lang, files: prog, cards: k && k.fixes || [], lessons: k && k.lessons || [] }, { text: String(failing), exit: 1 }) || []).slice(0, Number(opts.learnedMax) || 8); } catch (e) { return []; }
        });
      }).then(function (cands) {
        if (!cands.length || stopped) return { ctx: ctx };
        phase("rules"); changed();
        var before0 = {}; prog.forEach(function (f) { before0[f.path] = f.text; });
        var shown = cands.map(function (c, n) {
          return (n + 1) + ". " + c.pattern + ": " + c.desc + "\n" + (c.files || []).filter(function (f) { return before0[f.path] != null && f.text !== before0[f.path]; }).map(function (f) { return lineDiff(before0[f.path], f.text, f.path); }).join("\n");
        }).join("\n\n");
        return permitBatch("Try " + cands.length + " learned fixes (rules and templates, no model). They change files; each is put back unless " + judgeWords(), shown).then(function (yes) {
          if (!yes) { say("rules", "Learned fixes: the owner said not now", "", true); return { ctx: ctx }; }
          say("rules", "Trying " + cands.length + " learned fixes", cands.map(function (c) { return c.pattern + ": " + c.desc + " (" + c.file + ":" + c.line + ")"; }).join("\n"));
          var i = 0, win = null;
          function next() {
            if (win || stopped || i >= cands.length || Date.now() - t0 > budget) return Promise.resolve();
            var c = cands[i++], t = { desc: String(c.desc || c.pattern || "fix").slice(0, 60), pattern: String(c.pattern || ""), file: c.file, line: c.line, ok: null };
            S.tries.push(t); changed();
            var before = {}; prog.forEach(function (f) { before[f.path] = f.text; });
            var change = (c.files || []).filter(function (f) { return before[f.path] != null && f.text !== before[f.path]; });
            if (!change.length) { t.ok = false; t.why = "changes nothing"; return next(); }
            if (change.some(function (f) { return isJudge(f.path); })) { t.ok = false; t.why = "it would change the check's own files"; return next(); }
            var turn = ++S.turn, wrote = [], w = Promise.resolve(true);
            change.forEach(function (f) { w = w.then(function (go) { if (!go) return false; return op("write", { path: f.path, text: f.text, turn: turn }).then(function (r) { if (r.ok) wrote.push(r); else t.why = r.why; return !!r.ok; }); }); });
            return w.then(function (allWritten) {
              if (!allWritten) return { ok: false, why: t.why || "not written" };
              return judge();
            }).then(function (v) {
              t.ok = !!v.ok; if (!v.ok) t.why = v.why; changed();
              if (v.ok) {
                win = c; S.turns.push({ turn: turn, path: wrote.map(function (x) { return x.path; }).join(", ") });
                wrote.forEach(function (x) { S.changed[x.path] = (S.changed[x.path] || "") + x.diff; });
                S.dirty = false; say("rules", "A learned fix passes: " + t.desc, wrote.map(function (x) { return x.diff; }).join("\n"), true, { lane: "Learned fixes", judged: true, diff: wrote.map(function (x) { return x.diff; }).join("\n") });
                return;
              }
              return op("undo", { turn: turn }).then(function () { S.turn--; say("rules", "Put back: " + t.desc, v.why, false, { lane: "Learned fixes", judged: false, undone: true, diff: wrote.map(function (x) { return x.diff; }).join("\n") }); return next(); });
            });
          }
          return next().then(function () {
            if (win) return { ctx: ctx, fixed: win };
            var tried = S.tries.map(function (t) { return "- " + t.desc + " (" + t.file + ":" + t.line + "): " + (t.why || "failed"); }).join("\n");
            return { ctx: ctx + "\n\nLEARNED FIXES TRIED (none passed, each was put back; do not repeat them):\n" + tried };
          });
        });
      });
    }
    /* ---- 1d Patches: several samples at once, the run judges them (Agentless's repair and validation) */
    function patches(ctx) {
      var failing = failingNow();
      var k = opts.samples == null ? 3 : Number(opts.samples);
      if (!(k > 0) || stopped || failing == null || (!S.check && !(S.repro && S.repro.path))) return Promise.resolve({ ctx: ctx });
      var files = suspects().slice(0, 2); if (!files.length) return Promise.resolve({ ctx: ctx });
      return Promise.all(files.map(function (f) { return op("raw", { path: f }); })).then(function (got) {
        var code = got.filter(function (g) { return g.ok; }).map(function (g) {
          var L = g.text.split("\n"), hot = (S.ranked || []).filter(function (r) { return norm(String(r.at).replace(/:\d+$/, "")) === norm(g.path); }).map(function (r) { return Number(/:(\d+)$/.exec(r.at)[1]); });
          var a = 1, b = L.length;
          if (L.length > 300) { var c = hot.length ? hot[0] : 1; a = Math.max(1, c - 80); b = Math.min(L.length, c + 80); }
          return g.path + " lines " + a + "-" + b + " of " + L.length + ":\n" + L.slice(a - 1, b).map(function (l, i) { return (a + i) + "  " + l; }).join("\n");
        }).join("\n\n").slice(0, Math.max(2000, ctxTok * 3 - 6000));
        var tried = (S.tries || []).filter(function (t) { return t.ok === false; }).map(function (t) { return "- " + t.desc; }).join("\n");
        var user = "TASK: " + S.task + "\n\nWHAT FAILS NOW:\n" + tail(failing, 1500) + ((S.ranked || []).length ? "\n\nMOST SUSPECT LINES (Ochiai):\n" + S.ranked.map(function (r) { return r.at + "  " + r.code; }).join("\n") : "")
          + "\n\nCODE:\n" + code + (tried ? "\n\nALREADY TRIED, DID NOT WORK:\n" + tried : "");
        /* which temperatures: these, until it is known what passes with this model */
        var TRY = ["0.2", "0.7", "1", "0.4", "0.85"], seen = {}, list = [], who = env.modelName ? "coder|" + env.modelName(S.route) : "coder";
        var tell = function (tp, pass) { if (env.outcome && env.choose) env.outcome({ action: "patch:" + tp, ctx: who, reward: pass ? 1 : 0, evidence: "the run judged it" }); };
        phase("patches"); changed();
        var asks = (env.choose ? env.choose("patch", TRY, who) : Promise.resolve(null)).then(function (c) {
          if (c && c.verdict === "learned") say("patches", "Temperatures in the order that worked with this model: " + c.order.slice(0, k).join(", "), c.evidence, true);
          return (c && c.order || TRY).slice(0, k);
        });
        asks = asks.then(function (temps) { return temps.reduce(function (asks, tp) {
          return asks.then(function () {
            if (stopped) return;
            return ask("agent", { messages: [{ role: "system", content: PATCH_RULES }, { role: "user", content: user }], temperature: Number(tp), max_tokens: Math.min(4096, answer()) }, { timeoutMs: opts.timeoutMs }).then(function (r) {
              var bl = r.ok ? parsePatch(r.text).filter(function (b) { return !isJudge(b.path); }) : [];
              if (!bl.length) { if (r.ok) tell(tp, false); return; }
              var key = patchKey(bl);
              if (seen[key]) { seen[key].votes++; seen[key].by.push(tp); return; }
              seen[key] = { blocks: bl, votes: 1, by: [tp], size: bl.reduce(function (n, b) { return n + b.search.length + b.replace.length; }, 0) }; list.push(seen[key]);
            });
          });
        }, Promise.resolve()); });
        return asks.then(function () {
          if (!list.length || stopped) { if (!stopped) say("patches", "The model wrote no usable patch", "", false); return { ctx: ctx }; }
          list.sort(function (x, y) { return y.votes - x.votes || x.size - y.size; });
          var shownP = list.map(function (c, n) { return (n + 1) + "." + (c.votes > 1 ? " (written " + c.votes + " times)" : "") + "\n" + c.blocks.map(function (b) { return b.path + "\n-" + b.search.split("\n").join("\n-") + "\n+" + b.replace.split("\n").join("\n+"); }).join("\n"); }).join("\n\n");
          return permitBatch("Try " + list.length + " patches the model wrote. They change files; each is put back unless " + judgeWords(), shownP).then(function (yes) {
            if (!yes) { say("patches", "Patches: the owner said not now", "", true); return { ctx: ctx }; }
            S.patches = list.map(function (c) { return { votes: c.votes, ok: null, why: "", diff: c.blocks.map(function (b) { return b.path + "\n-" + b.search.split("\n").join("\n-") + "\n+" + b.replace.split("\n").join("\n+"); }).join("\n").slice(0, 1500) }; });
            changed();
            var i = 0, win = null;
            function next() {
              if (win || stopped || i >= list.length) return Promise.resolve();
              var c = list[i], t = S.patches[i]; i++;
              var turn = ++S.turn, wrote = [], w = Promise.resolve(true);
              c.blocks.forEach(function (b) { w = w.then(function (go) { if (!go) return false; return op("edit", { path: b.path, search: b.search, replace: b.replace, turn: turn }).then(function (r) { if (r.ok) wrote.push(r); else t.why = "not applied: " + r.why; return !!r.ok; }); }); });
              return w.then(function (all) { return all ? judge() : { ok: false, why: t.why }; }).then(function (v) {
                t.ok = !!v.ok; if (!v.ok) t.why = v.why || t.why; changed();
                c.by.forEach(function (tp) { tell(tp, v.ok); });
                if (v.ok) {
                  win = c; S.sampled = true; S.turns.push({ turn: turn, path: wrote.map(function (x) { return x.path; }).join(", ") });
                  wrote.forEach(function (x) { S.changed[x.path] = (S.changed[x.path] || "") + x.diff; });
                  S.dirty = false; say("patches", "Patch " + i + " passes" + (c.votes > 1 ? " (written " + c.votes + " times)" : ""), wrote.map(function (x) { return x.diff; }).join("\n"), true, { lane: "Patches", judged: true, by: S.route && S.route.model, diff: wrote.map(function (x) { return x.diff; }).join("\n") });
                  return;
                }
                return op("undo", { turn: turn }).then(function () { S.turn--; say("patches", "Put back patch " + i, t.why, false, { lane: "Patches", judged: false, undone: true, by: S.route && S.route.model, diff: wrote.map(function (x) { return x.diff; }).join("\n") }); return next(); });
              });
            }
            return next().then(function () {
              if (win) return { ctx: ctx, fixed: win };
              return { ctx: ctx + "\n\nPATCHES TRIED (none passed, each was put back):\n" + S.patches.map(function (t, j) { return "patch " + (j + 1) + ": " + t.why.slice(0, 200) + "\n" + t.diff.slice(0, 400); }).join("\n") };
            });
          });
        });
      });
    }
    function planIt(ctx) {
      S.status = "planning"; phase("plan"); changed();
      return ask("agent", { messages: [{ role: "system", content: "You plan coding work. Reply with 2 to 6 numbered steps, one short line each, and nothing else." }, { role: "user", content: ctx }], temperature: 0.2, max_tokens: 300, chat_template_kwargs: { enable_thinking: false } }, { timeoutMs: opts.timeoutMs }).then(function (r) {
        if (!r.ok) throw new Error("the model did not answer: " + r.why);
        S.read = true;   /* from here on the model that changes the project has read the cards (1c and 1d never show them) */
        var steps = String(r.text).split("\n").map(function (l) { var m = /^\s*(\d+)[.)]\s+(.+)$/.exec(l); return m ? m[2].trim() : ""; }).filter(Boolean).slice(0, 6);
        S.plan = (steps.length ? steps : [S.task]).map(function (t) { return { text: t, done: false }; });
        say("plan", "Plan", S.plan.map(function (p, i) { return (i + 1) + ". " + p.text; }).join("\n"));
      });
    }
    /** an action that needs the owner: edits unless edits are automatic, commands unless everything is */
    function permit(kind, args, title, preview) {
      var auto = S.mode === "all" || (S.mode === "edits" && kind !== "run"), foreign = false;
      /* a web page's words are in the conversation: a command the model thought of after them waits for the owner, whatever he
         chose before. The project's own check and the reproduction are not the model's words */
      if (kind === "run" && args && args.model && answers && answers.tainted()) { foreign = auto; auto = false; }
      if (auto) return Promise.resolve(true);
      S.pending = { kind: kind, title: title, preview: preview || "", why: args && args.model || kind === "edit" ? S.why || "" : "", foreign: foreign }; S.status = "waiting"; changed();
      return wait("allow").then(function (a) { S.pending = null; S.status = "working"; if (a && a.always) S.mode = kind === "run" ? "all" : (S.mode === "ask" ? "edits" : S.mode); changed(); return !!(a && a.yes); });
    }

    function act(call) {
      var t = call.tool, a = call.args;
      if (t === "map") return look("map", { focus: S.files || [], budget: 6000 }).then(function (L) { return L ? L.map : op("map", {}).then(function (r) { return r.ok ? r.map : r.why; }); });
      if (t === "uses") return look("uses", { name: String(a.name || a.text || "") }).then(usesText);
      if (t === "list") return op("list", { path: a.path || ".", depth: Number(a.depth) || 2 }).then(function (r) { return r.ok ? r.list : r.why; });
      if (t === "read") {
        /* SWE-agent's viewer: a window (100 lines for a small model's context, 200 for a large one), what lies above and
           below said in numbers; with no FROM, a file with a ranked line opens around its most suspect line */
        var from = Number(a.from) || 0, hot = null;
        if (!from) (S.ranked || []).some(function (x) { var m = /^(.*):(\d+)$/.exec(String(x.at)); if (m && norm(m[1]) === norm(a.path)) { hot = Number(m[2]); return true; } return false; });
        if (!from && hot) from = Math.max(1, hot - Math.floor(VIEW / 3));
        return op("read", { path: a.path, from: from || 1, to: Number(a.to) || 0, max: VIEW }).then(function (r) {
          if (!r.ok) return r.why;
          var above = r.from - 1, below = r.total - r.to;
          return r.path + " lines " + r.from + "-" + r.to + " of " + r.total + (hot && !Number(a.from) ? " (opened at the most suspect line, " + hot + ")" : "") + ":\n"
            + (above ? "(" + above + " lines above)\n" : "") + r.text + (below ? "\n(" + below + " lines below: read FROM: " + (r.to + 1) + ")" : "");
        });
      }
      if (t === "search") return op("search", { text: a.text, path: a.path || "." }).then(function (r) { return r.ok ? r.hits : r.why; });
      if (t === "locate") return locate().then(function (l) { return l.text; });
      if (t === "find") return op("find", { words: String(a.words || a.text || "").split(/[\s,]+/) }).then(function (r) { return r.ok ? (r.files.join("\n") || "nothing") : r.why; });
      if ((t === "edit" || t === "write") && isRepro(a.path)) return Promise.resolve((t === "edit" ? "edit refused: " : "write refused: ") + S.repro.path + " is the reproduction, the judge of this task: change the code it checks, not the reproduction");
      if ((t === "edit" || t === "write") && isJudge(a.path) && !taskAllows(a.path)) return Promise.resolve((t === "edit" ? "edit refused: " : "write refused: ") + a.path + " is part of the check (a test, or a file the check runs): change the code it checks; a test may change only when the task is about it");
      if (t === "edit" || t === "write") {
        var args = t === "edit" ? { path: a.path, search: a.search, replace: a.replace } : { path: a.path, text: a.text };
        args.dry = true;
        return op(t, args).then(function (d) {
          if (!d.ok) return (t === "edit" ? "edit refused: " : "write refused: ") + d.why;
          return permit("edit", args, (t === "edit" ? "Change " : d.new ? "Make " : "Rewrite ") + d.path, d.diff).then(function (yes) {
            if (!yes) return "the owner said no to this change";
            var turn = ++S.turn; args.dry = false; args.turn = turn;
            return op(t, args).then(function (r) {
              if (!r.ok) { S.turn--; say("edit", "Not changed: " + a.path, r.why, false); return (t === "edit" ? "edit refused: " : "write refused: ") + r.why; }
              S.turns.push({ turn: turn, path: r.path }); S.changed[r.path] = (S.changed[r.path] || "") + r.diff; S.dirty = true;
              if (isJudge(r.path)) { S.judgeTouched = (S.judgeTouched || []).concat([r.path]); say("note", "The check's own file changed: " + r.path, "The task names it, so the change is allowed; a run that changes its own judge proves nothing, so it will not be a proven card.", false); }
              say("edit", (t === "edit" ? "Changed " : "Wrote ") + r.path, r.diff, true, { diff: r.diff, by: S.route && S.route.model });
              return "done: " + r.path + " changed\n" + r.diff;
            });
          });
        });
      }
      if (t === "inspect") return op("inspect", { path: a.path }, 200000).then(function (r) { if (r.ok) say("inspect", "Inspected " + r.path + " (" + r.kind + ")", r.text.slice(0, 1500), true); return r.ok ? r.text : r.why; });
      if (t === "decompile") return permit("run", Object.assign({ model: true }, a), "Decompile " + a.path + (a.function ? ", function " + a.function : " into decompiled/ (the first time it fetches jadx from github.com/skylot/jadx, checked against GitHub's checksum)")).then(function (yes) {
        if (!yes) return "the owner said no to decompiling";
        return op("decompile", { path: a.path, "function": a.function || "" }, 960000).then(function (r) { say("decompile", r.ok ? "Decompiled " + r.path : "Could not decompile " + a.path, r.ok ? r.text.slice(0, 1500) : r.why, !!r.ok); return r.ok ? r.text : r.why; });
      });
      if (t === "run") return permit("run", Object.assign({ model: true }, a), "Run: " + a.cmd).then(function (yes) {
        if (!yes) return "the owner said no to this command";
        return op("run", { cmd: a.cmd, timeout: 180 }, 200000).then(function (r) { say("run", "Ran: " + a.cmd + " (exit " + r.exit + ")", r.out || r.why, r.exit === 0); return r.ok ? "exit " + r.exit + (r.timedOut ? " (timed out)" : "") + "\n" + r.out : r.why; });
      });
      if (t === "check") return runCheck().then(function (c) { return c.none ? "this project has no check command; syntax was checked on every change" : c.denied ? "the owner did not allow the check now" : (c.ok ? "the check passes" : "the check fails, exit " + c.exit) + "\n" + c.out; });
      if (t === "tick") { var n = Number(a.step) - 1; if (S.plan[n]) { S.plan[n].done = true; changed(); return "step " + (n + 1) + " ticked"; } return "there is no step " + a.step; }
      if (t === "ask") { S.question = a.question; S.status = "asking"; changed(); return wait("answer").then(function (x) { S.question = ""; S.status = "working"; changed(); return "the owner answered: " + (x && x.text || "(nothing)"); }); }
      if (SHARED.indexOf(t) >= 0) {
        if (!answers) return Promise.resolve("this app has no " + t);
        var fc = F.call(call), ft = W.MeridianTools.title(fc);
        S.doing = ft; changed();
        return answers.run(fc).then(function (r) { S.doing = ""; S.asked = (S.asked || []).concat([{ title: ft, ok: r.ok, from: r.from, said: r.said, text: r.text.slice(0, 1200) }]).slice(-6); say("ask", ft, (S.why ? "Why: " + S.why + "\n" : "") + (r.from === "web" ? "web: " : "phone: ") + r.said + "\n\n" + r.text.slice(0, 1500), r.ok, { by: r.from }); return r.text; });
      }
      if (t === "finish") {
        phase("check"); changed();
        var rg = S.repro && S.repro.path && !S.repro.removed ? guardRepro().then(function () { return runRepro("before finishing"); }) : Promise.resolve(null);
        return rg.then(function (rr) {
          if (rr && rr.denied) return "finish waits: the owner did not allow the reproduction to run";
          if (rr && !rr.ok) { S.repro.state = "fails"; if (S.turns.length) S.judged = false; say("repro", "The reproduction still fails (exit " + rr.exit + ")", tail(rr.out), false, { judged: false }); return "finish refused: the reproduction " + S.repro.cmd + " still fails (exit " + rr.exit + "):\n" + tail(rr.out, 2500); }
          if (rr) { S.repro.state = "passes"; S.repro.after = tail(rr.out, 800); say("repro", "The reproduction passes", tail(rr.out), true, { judged: true }); }
          return gateCheck();
        });
      }
      return Promise.resolve("unknown tool");
    }
    /* finish's second gate: the project's check after the last change */
    function gateCheck() {
      var gate = S.dirty && S.check ? runCheck("before finishing") : Promise.resolve(S.lastCheck && !S.dirty ? S.lastCheck : { none: !S.check, ok: !S.check });
      return gate.then(function (c) {
        if (c.denied) return "finish waits: the owner did not allow the check";
        if (S.check && !c.ok) return "finish refused: the check fails (exit " + c.exit + "):\n" + String(c.out).slice(-2500);
        S.done = true; S.summary = S.finishSummary || ""; return "finished";
      });
    }

    function loop() {
      if (stopped) return end("stopped", "Stopped");
      if (S.steps >= maxTurns) return end("failed", "Stopped after " + maxTurns + " turns without finishing");
      S.status = "working"; phase("work"); S.steps++; changed();
      return model().then(function (r) {
        if (stopped) return end("stopped", "Stopped");
        if (!r.ok) return end("failed", "The model did not answer: " + r.why);
        var call = F.parse(r.text), key; S.why = call.why || "";
        msgs.push({ role: "assistant", content: String(r.text).replace(/<think>[\s\S]*?<\/think>/g, "").trim().slice(0, 8000) });
        if (call.error) {
          S.bad = (S.bad || 0) + 1; say("note", "Not a tool call (" + call.error + ")", r.text, false);
          if (S.bad >= 3) return end("failed", "The model gave three replies that were not a tool call");
          msgs.push({ role: "user", content: "RESULT: that was not a tool call (" + call.error + "). Reply with exactly one tool call in the form, nothing else." });
          return loop();
        }
        S.bad = 0; key = call.tool + JSON.stringify(call.args); if (call.tool === "finish") S.finishSummary = call.args.summary || "";
        S.same = key === S.lastKey ? (S.same || 0) + 1 : 0; S.lastKey = key;
        if (S.same >= 4) return end("failed", "The model asked for the same thing five times");
        if (S.same >= 2) { msgs.push({ role: "user", content: "RESULT: you asked for exactly this three times. Do something else, or finish." }); return loop(); }
        if (["map", "list", "read", "search", "find", "uses"].indexOf(call.tool) >= 0) say("look", call.tool + " " + (call.args.path || call.args.text || call.args.words || call.args.name || ""), S.why); else if (S.why && SHARED.indexOf(call.tool) < 0) say("why", S.why, "");
        return Promise.resolve(act(call)).then(function (res) {
          msgs.push({ role: "user", content: "RESULT of " + call.tool + (call.args.path ? " " + call.args.path : "") + ":\n" + String(res).slice(0, 12000) });
          if (S.done) return review().then(function () { return stopped ? end("stopped", "Stopped during review") : end("done", "Done" + (S.summary ? ": " + S.summary : "")); });
          return loop();
        });
      });
    }
    function review() {
      var diffs = Object.keys(S.changed).map(function (p) { return S.changed[p]; }).join("\n").slice(0, 7000);
      if (!diffs) return Promise.resolve();
      S.status = "reviewing"; phase("review"); changed();
      return ask("judge", { messages: [{ role: "system", content: "You review a code change for a task. Reply in one line: OK, or CONCERN: what is wrong." }, { role: "user", content: "TASK: " + S.task + "\n\nCHANGE:\n" + diffs }], temperature: 0, max_tokens: 120, chat_template_kwargs: { enable_thinking: false } }, { timeoutMs: 120000 }).then(function (r) {
        S.review = r.ok ? String(r.text).split("\n")[0].slice(0, 300) : "no review: " + r.why;
        say("review", "Second model's review", S.review, !/^CONCERN/i.test(S.review));
      });
    }
    /* the proven fix for Core's Library, in the shape the Fixer, Code on request and the feed write (kind fix, tier proven):
       the smallest changed span of the first changed file (MeridianRepair.change), the failure it fixed and the test that
       proves it. The reproduction and the check's own files are not the fix. */
    function fixCard(proof, reproOk) {
      if (!env.fix || !env.change) return Promise.resolve(null);
      var paths = Object.keys(S.changed).filter(function (p) { return !isJudge(p) && !(S.repro && S.repro.path && norm(p) === norm(S.repro.path)); }).reverse(); /* last changed first, so the real fix is preferred over an early comment */
      if (!paths.length) return Promise.resolve(null);
      return Promise.all(paths.map(function (p) { return Promise.all([op("orig", { path: p, sid: S.sid }), op("raw", { path: p })]); })).then(function (got) {
        var before = [], after = [];
        got.forEach(function (g) { if (g[0] && g[0].ok && g[1] && g[1].ok) { before.push({ path: g[1].path, text: g[0].text }); after.push({ path: g[1].path, text: g[1].text }); } });
        /* skip created files for the change card (empty wrong); record them separately if needed */
var existed = before.filter(function (f) { return String(f.text || "").trim(); });
var r = existed.length ? env.change(existed, after) : null;
        if (!r || !String(r.wrong || r.fixed || "").trim()) return null;
        var fail = String((reproOk && S.repro && S.repro.before) || S.firstFail || ""), sig = (fail.split("\n").filter(function (l) { return /error|exception|fail|assert/i.test(l); }).pop() || fail.split("\n").filter(Boolean).pop() || S.task).trim().slice(0, 200);
        var test = reproOk ? S.repro.cmd : S.check, lang = langOf(r.file);
        return env.fix({ kind: "fix", tier: "proven", lang: lang, error: { signature: sig, text: fail.slice(-1200) }, wrong: r.wrong.slice(0, 4000), fixed: r.fixed.slice(0, 4000),
          file: r.file, line: r.line, lines: r.lines, test: { cmd: test, hash: hash(test + "\n" + S.task) }, source: "coder", app: "parallel", at: new Date().toISOString(),
          icm: { intent: S.task.slice(0, 300), skills: lang, context: lang + "; the fault at " + r.file + ":" + r.line + "; " + proof.slice(0, 200),
                 method: "rewrite " + r.file + " lines " + r.lines[0] + "-" + r.lines[1] + "; proven when " + test + " passes" } }, proof).then(function (id) {
          S.fixId = id || "";
          say("card", id ? "Saved the fix to Core's Library " + id : "The fix was not saved to Core's Library (it did not answer)", id ? r.file + ":" + r.line + ", the change the Fixer's rules can learn from" : "", !!id);
          return id;
        });
      }, function () { return null; });
    }
    function end(status, note) {
      if (S.repro && S.repro.path && !S.repro.removed) return dropRepro().then(function () {
        say("repro", S.repro.removed ? "Removed the reproduction " + S.repro.path : "The reproduction " + S.repro.path + " could not be removed", S.repro.removed ? "Its text is in this log" + (S.repro.state === "passes" ? " and in the card." : ".") : "", !!S.repro.removed);
        S.repro.removed = true; return end(status, note);
      });
      S.status = status; S.endedIn = S.phase; phase("done"); S.note = note; S.pending = null; S.question = "";
      if (steps) { try { steps.end(status === "done", note); } catch (e) { } steps = null; }
      /* proof: the project's check passed after the change; without a check, the reproduction passed */
      var checkOk = !!S.check && !!(S.lastCheck && S.lastCheck.ok), reproOk = !!(S.repro && S.repro.state === "passes" && S.repro.path);
      var proof = (reproOk ? "reproduction passed: " + S.repro.cmd + (checkOk ? "; " : "") : "") + (checkOk ? "check passed: " + S.check : "");
      var proven = status === "done" && S.turns.length > 0 && (checkOk || (reproOk && !S.check)) && !(S.judgeTouched && S.judgeTouched.length) && (!S.check || S.firstFail || (S.repro && S.repro.before));
      if (status === "done" || status === "failed") {
        /* Core's bandit learns a success only from a proven run: "done" alone (no check, no reproduction, or a run that
           touched its own judge) is 0, with the evidence saying why (engineering/intelligence-system-architecture) */
        env.outcome({ action: "coder:run", ctx: "agent", reward: proven ? 1 : 0,
          evidence: ((S.judgeTouched && S.judgeTouched.length ? "not proven, the run changed its own check (" + S.judgeTouched.join(", ") + "); " : "")
            + (proof || (S.check ? "check not passed: " + S.check : "no check and no reproduction: syntax checked only"))).slice(0, 200) });
      }
      /* did the cards help: told once, for exactly the cards the model had read, and only when the check or the reproduction
         judged its change. A run won by a rule or a sampled patch read none; one that changed its judge was not judged. */
      if ((status === "done" || status === "failed") && S.read && S.cardIds.length && !(S.judgeTouched && S.judgeTouched.length) && (proven || S.judged === false))
        env.outcome({ cards: S.cardIds, ctx: "coder", reward: proven ? 1 : 0, evidence: (proven ? proof : "the check still fails").slice(0, 200) });
      /* the same rule for the model: only a run it changed something in (not one a rule fixed) and a check
         or a reproduction judged */
      if ((status === "done" || status === "failed") && (S.read || S.sampled) && S.route && S.route.model && env.modelOutcome && !(S.judgeTouched && S.judgeTouched.length) && (proven || S.judged === false))
        env.modelOutcome({ route: S.route, pass: !!proven, evidence: (proven ? proof : "the check still fails").slice(0, 200) });
      /* a proven card only when the project's own check passed after the change: what was asked, the change, the proof */
      /* cards: false: the caller keeps the card itself (the overnight feed, after its Sandbox's own verdict) */
      if (proven && env.learn && !S.cardsOff) {
        var diffs = Object.keys(S.changed).map(function (p) { return S.changed[p]; }).join("\n");
        var method = (S.summary ? S.summary + "\n\n" : "") + diffs + (reproOk ? "\n\nReproduction (" + S.repro.cmd + "), failed before, passes after:\n" + S.repro.text : "");
        var lr = env.learn({ title: S.task.replace(/\s+/g, " ").slice(0, 120), intent: S.task.slice(0, 600), method: method.slice(0, 6000),
          context: "coder", category: "code", from: "model", confirm: true, evidence: proof.slice(0, 200), review: S.review || "" });
        return Promise.resolve(lr).then(function (r) {   /* the run is over when its card is stored; the fix for the rules may follow */
          S.card = r && (r.id || r.card && r.card.id) || "";
          say("card", S.card ? "Saved as a proven card " + S.card : "No card was saved (the card store did not answer)", S.card ? "After the change: " + proof + "." : "", !!S.card);
          S.fixing = fixCard(proof, reproOk);
          say("end", note, "", status === "done"); return S;
        });
      } else if (status === "done" && proven && S.cardsOff) say("card", "Proven; the caller keeps the card (the overnight feed, after its own Sandbox check)", "", true);
      else if (status === "done") say("card", "No card: " + (S.judgeTouched && S.judgeTouched.length ? "the check's own file changed (" + S.judgeTouched.join(", ") + "), so nothing independent proves the change" : !S.check && !reproOk ? "the project has no check and no reproduction passed, so nothing proves the change" : !S.turns.length ? "nothing was changed" : "the check did not pass"), "", true);
      say("end", note, "", status === "done"); return S;
    }

    var api = {
      state: S,
      start: function () {
        if (!S.root || !S.task) { S.status = "failed"; S.note = !S.root ? "Name the project folder" : "Say what to do"; changed(); return Promise.resolve(S); }
        stopped = false;
        try { steps = W.MeridianPage && MeridianPage.need("steps.sheet") ? MeridianPage.need("steps.sheet").begin("Coder", S.task) : null; } catch (e) { steps = null; }
        if (steps && steps.onStop) steps.onStop(function () { api.stop(); });
        if (steps && steps.flow) steps.flow(function () { return flowSpec(S); });   /* the sheet draws the Coder's own molecule */   /* Stop in the notification (front/steps) is the Coder's own */
        return gather().then(function (ctx) {
          return runCheck("before any change").then(function (c) {
            /* a check that cannot run here (a runner that is not installed, a missing file) is no reproduction: it can
               never pass (finding 3). The run goes on without it, and writes its own reproduction. */
            if (c && !c.none && !c.denied && !c.ok && cantRun(c)) {
              S.checkBroken = S.check; S.check = ""; S.lastCheck = null;
              say("check", "The check cannot run here; the run goes on without it", S.checkBroken + "\n" + tail(c.out, 600), false);
              ctx += "\nTHE NOTES' CHECK CANNOT RUN HERE (" + S.checkBroken + "): " + tail(c.out, 400) + "\nThere is no check for this run.";
              c = { none: true };
            }
            if (c && !c.none && !c.denied) ctx += "\nCHECK NOW (before your changes): " + (c.ok ? "passes" : "fails, exit " + c.exit + "\n" + String(c.out).slice(-2000));
            return reproduce(ctx, c).then(function (ctx2) { ctx = ctx2; })
            /* a failing check: find where the fault is before the model reads anything (no model needed) */
            .then(function () { return (c && !c.none && !c.denied && !c.ok ? locate().then(function (l) { ctx += "\n\nWHERE THE FAILING TESTS POINT:\n" + l.text; }) : Promise.resolve()); })
            .then(function () { return learned(ctx); }).then(function (lr) {
              ctx = lr.ctx;
              if (lr.fixed) { S.done = true; S.summary = "a learned fix, no model edit: " + (lr.fixed.desc || lr.fixed.pattern); S.repro && S.repro.path && (S.repro.state = "passes"); return review().then(function () { return end("done", "Done: " + S.summary); }); }
              return patches(ctx);
            }).then(function (pr) {
              if (!pr || !pr.ctx) return pr;   /* the run already ended (a learned fix) */
              ctx = pr.ctx;
              if (pr.fixed) { S.done = true; S.summary = "a patch the model wrote, chosen by the reproduction and the check" + (pr.fixed.votes > 1 ? " (written " + pr.fixed.votes + " times)" : ""); S.repro && S.repro.path && (S.repro.state = "passes"); return review().then(function () { return end("done", "Done: " + S.summary); }); }
              return planIt(ctx).then(function () {
                msgs = [{ role: "system", content: rules(F, VIEW) }, { role: "user", content: ctx + "\n\nPLAN:\n" + S.plan.map(function (p, i) { return (i + 1) + ". " + p.text; }).join("\n") + "\n\nStart with the first step." }];
                return loop();
              });
            });
          });
        }).catch(function (e) { return end(stopped ? "stopped" : "failed", stopped ? "Stopped" : String(e && e.message || e)); });
      },
      stop: function () { stopped = true; if (cut) cut.abort(); if (waiter) { var w = waiter; waiter = null; w.resolve({ yes: false }); } changed(); },
      allow: function (yes, always) { if (waiter && waiter.kind === "allow") { var w = waiter; waiter = null; w.resolve({ yes: !!yes, always: !!always }); } },
      answer: function (text) { if (waiter && waiter.kind === "answer") { var w = waiter; waiter = null; w.resolve({ text: String(text || "") }); } },
      /** put back the last change (one turn), or every change of this run */
      undo: function () {
        var last = S.turns.pop(); if (!last) return Promise.resolve({ ok: true, files: [] });
        return op("undo", { turn: last.turn }).then(function (r) { say("undo", r.ok ? "Put back: " + (r.files || []).join(", ") : "Not put back", r.why || "", r.ok, { undone: r.ok }); S.dirty = true; return r; });
      },
      undoAll: function () { var p = Promise.resolve(), n = S.turns.length; for (var i = 0; i < n; i++) p = p.then(function () { return api.undo(); }); return p; },
      _msgs: function () { return msgs; }
    };
    return api;
  }

  /* ---------------------------------------------------------------- the page */

  var P = { tab: "project", root: "~/projects/", task: "", mode: "ask", s: null, answer: "" };
  try { var was = JSON.parse(localStorage.getItem("m-coder") || "{}"); if (was.root) P.root = was.root; if (was.mode) P.mode = was.mode; if (was.tab) P.tab = was.tab; } catch (e) { }
  function keep() { try { localStorage.setItem("m-coder", JSON.stringify({ root: P.root, mode: P.mode, tab: P.tab })); } catch (e) { } }
  function E(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var WORD = { idle: "Ready", gathering: "Gathering", reproducing: "Reproducing the problem", planning: "Planning", working: "Working", waiting: "Waiting for you", asking: "A question for you", checking: "Checking", reviewing: "Second model reviewing", done: "Done", failed: "Stopped", stopped: "Stopped" };
  var PRE = ' style="white-space:pre-wrap;max-height:260px;overflow:auto;font-size:12px;margin:6px 0 0"';
  function busy(s) { return s && ["gathering", "reproducing", "planning", "working", "waiting", "asking", "checking", "reviewing"].indexOf(s.state.status) >= 0; }

  /* While it works, what counts comes first: what it does now, what it asks of you, the plan. The form is there before and after */
  function body() {
    var s = P.s, st = s && s.state, run = busy(s), h = "";
    var modes = '<div class="tools" role="group" aria-label="Asks before">' + [["ask", "Ask before every change"], ["edits", "Edits automatic"], ["all", "All automatic"]].map(function (m) { return '<button type="button" class="' + (P.mode === m[0] ? "btn" : "ghost") + '" data-cd-mode="' + m[0] + '">' + m[1] + "</button>"; }).join("") + "</div>";
    var tools = '<div class="tools">' + (run ? '<button type="button" class="ghost" data-cd-stop="1">Stop</button>' : '<button type="button" class="btn" data-cd-start="1">Start</button>')
      + '<button type="button" class="ghost" data-cd-diagram="1">Diagram</button>'
      + '<button type="button" class="ghost" data-cd-classes="1">Classes</button>'
      + (st && st.turns.length && !run ? '<button type="button" class="ghost" data-cd-undo="1">Undo last change</button><button type="button" class="ghost" data-cd-undoall="1">Undo all (' + st.turns.length + ")</button>" : "") + "</div>";
    if (!run) {
      h += '<p class="muted">Like a coding agent: it gathers the project by itself (notes, map, files, cards, the check), plans, edits one step at a time, checks every change and asks before it changes a file. The main model plans and edits; a second model reviews. Put a <b>MERIDIAN.md</b> in the project with a line <b>Check: your test command</b>.</p>';
      h += '<label class="muted" for="cdroot">Project folder (in Termux)</label><input id="cdroot" data-cd-in="root" autocomplete="off" spellcheck="false" value="' + E(P.root) + '">';
      h += '<label class="muted" for="cdtask">What to do</label><textarea id="cdtask" data-cd-in="task" rows="3" spellcheck="false" placeholder="e.g. add a --json option to the report command and a test for it">' + E(P.task) + "</textarea>";
      h += modes + tools;
    }
    if (!st) return h;
    h += '<p data-cd-now="1"><b>' + E(WORD[st.status] || st.status) + "</b>" + (st.doing ? " · " + E(st.doing) : "") + (st.note ? " · " + E(st.note) : "") + "</p>";
    if (run) h += '<p class="muted">' + E(st.task || P.task) + " · " + E(st.root || P.root) + "</p>";
    if (st.pending) h += '<div class="plate stack"><b>' + E(st.pending.title) + "</b>" + (st.pending.why ? '<p class="muted">Why: ' + E(st.pending.why) + "</p>" : "") + (st.pending.foreign ? '<p class="muted">A web page was read in this run, so this command waits for you.</p>' : "") + (st.pending.preview ? "<pre" + PRE + ">" + E(st.pending.preview) + "</pre>" : "")
      + '<div class="tools"><button type="button" class="btn" data-cd-allow="1">Allow</button>' + (st.pending.foreign ? "" : '<button type="button" class="ghost" data-cd-allow="always">Allow all ' + (st.pending.kind === "run" ? "from now on" : "edits") + "</button>") + '<button type="button" class="ghost" data-cd-allow="0">No</button></div></div>';
    if (st.question) h += '<div class="plate stack"><b>' + E(st.question) + '</b><textarea data-cd-in="answer" rows="2">' + E(P.answer) + '</textarea><div class="tools"><button type="button" class="btn" data-cd-answer="1">Answer</button></div></div>';
    if (run && st.why && !st.pending) h += '<p class="muted">Why: ' + E(st.why) + "</p>";
    var rp = st.repro;   /* the judge of the run, in one line */
    if (rp && (rp.path || rp.by)) h += '<p class="muted" data-cd-repro="' + E(rp.state || "") + '">Reproduction: ' + (rp.by === "check" ? "the project's check (it failed before the change)"
      : E(rp.cmd) + " · " + ({ written: "written", fails: "fails now (the problem is shown)", passes: "passes (the problem is gone)" }[rp.state] || E(rp.state)) + (rp.removed ? " · removed" : "")) + "</p>";
    else if (rp && rp.none) h += '<p class="muted">Reproduction: none (' + E(rp.none) + ")</p>";
    if (st.plan.length) h += '<ol class="cdplan">' + st.plan.map(function (p) { return "<li>" + (p.done ? "✓ " : "") + E(p.text) + "</li>"; }).join("") + "</ol>";
    if (st.review) h += '<p class="muted">Review: ' + E(st.review) + "</p>";
    if (run) h += tools + modes;
    h += '<div class="stack">' + st.log.slice().reverse().slice(0, 60).map(function (l) {
      return l.body ? '<details><summary>' + (l.ok ? "" : "✗ ") + E(l.title) + "</summary><pre" + PRE + ">" + E(l.body.slice(0, 8000)) + "</pre></details>" : "<div>" + (l.ok ? "" : "✗ ") + E(l.title) + "</div>";
    }).join("") + "</div>";
    return h;
  }
  function html(slots) {
    slots = slots || {};
    var h = '<article class="plate stack" id="coderroot"><b>Coder</b>';
    h += '<div class="tools" role="tablist"><button type="button" role="tab" class="' + (P.tab === "project" ? "btn" : "ghost") + '" data-cd-tab="project">Work on a project</button><button type="button" role="tab" class="' + (P.tab === "new" ? "btn" : "ghost") + '" data-cd-tab="new">Write new</button></div>';
    h += '<section id="cdproject"' + (P.tab === "project" ? "" : " hidden") + '><div id="cdflow" hidden style="height:300px;border-radius:12px;background:#0b0f1a;overflow:hidden;position:relative" aria-label="The run, live: its phases and what each holds"></div>'
      + '<div id="cdflowinfo" class="muted" hidden></div><div id="cdbody" class="stack">' + body() + "</div></section>";
    h += '<section id="cdnew"' + (P.tab === "new" ? "" : " hidden") + ">" + (slots.writeNew || '<p class="muted">Code on request is not in this build.</p>') + "</section>";
    return h + "</article>";
  }
  function paint() {
    if (typeof document === "undefined") return;
    var b = document.getElementById("cdbody"); if (!b) return;
    var a = document.activeElement, id = a && a.getAttribute && a.getAttribute("data-cd-in");
    var t = document.createElement("div"); t.innerHTML = body();
    if (b.innerHTML !== t.innerHTML) b.innerHTML = t.innerHTML;
    if (id) { var back = b.querySelector('[data-cd-in="' + id + '"]'); if (back) { back.focus(); try { back.selectionStart = back.selectionEnd = back.value.length; } catch (e) { } } }
    paintFlow();
  }
  /* the molecule: made once per run on the shell's flow (when this app has the shell), then only updated */
  function paintFlow() {
    var host = document.getElementById("cdflow"), info = document.getElementById("cdflowinfo"); if (!host) return;
    var Dk = W.MeridianPage && MeridianPage.need ? MeridianPage.need("shell.deck") : null, st = P.s && P.s.state;
    if (!st || !Dk || typeof Dk.flow !== "function") { host.hidden = true; return; }
    host.hidden = false;
    var spec = flowSpec(st), sig = JSON.stringify(spec);
    if (P.flowFor !== P.s || !P.flow || !host.firstChild) {
      host.innerHTML = ""; if (info) info.hidden = true;
      P.flow = Dk.flow(host, spec, { onPick: function (n) {
        if (!info) return;
        if (!n) { info.hidden = true; return; }
        info.hidden = false; info.innerHTML = "<b>" + E(n.label) + "</b>" + (n.info ? "<pre" + PRE + ">" + E(n.info) + "</pre>" : "");
      } });
      P.flowFor = P.s; P.flowSig = sig; return;
    }
    if (sig !== P.flowSig) { P.flowSig = sig; P.flow.update(spec); }
  }
  function startRun() {
    if (busy(P.s)) return;
    P.s = session({ root: P.root, task: P.task, mode: P.mode, onChange: paint });
    paint(); P.s.start().then(paint);
  }
  function wire(root) {
    if (!root || !root.querySelector || !root.querySelector("#coderroot")) return;
    paintFlow();   /* the page is made anew each time it opens: a run that waits meanwhile changes nothing by itself */
    if (root.__coder) return;
    root.__coder = true;
    root.addEventListener("input", function (ev) {
      var k = ev.target && ev.target.getAttribute && ev.target.getAttribute("data-cd-in"); if (!k) return;
      P[k] = ev.target.value; if (k === "root") keep();
    });
    root.addEventListener("click", function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest("button") : null; if (!b || !root.querySelector("#coderroot")) return;
      var g = function (n) { return b.getAttribute(n); };
      if (g("data-cd-tab")) { P.tab = g("data-cd-tab"); keep(); var pj = root.querySelector("#cdproject"), nw = root.querySelector("#cdnew"); if (pj) pj.hidden = P.tab !== "project"; if (nw) nw.hidden = P.tab !== "new"; Array.prototype.forEach.call(root.querySelectorAll("[data-cd-tab]"), function (x) { x.className = x.getAttribute("data-cd-tab") === P.tab ? "btn" : "ghost"; }); return; }
      if (g("data-cd-mode")) { P.mode = g("data-cd-mode"); if (P.s && busy(P.s)) P.s.state.mode = P.mode; keep(); paint(); return; }
      if (g("data-cd-start")) { startRun(); return; }
      if (g("data-cd-diagram")) {
        var Dg = W.MeridianDiagram;
        if (!Dg || !Dg.open) return;
        var mp = P.s && P.s.state && P.s.state.map;
        /* the whole project, by the reader; the session's own small map where there is none */
        W.MeridianEngines.ask("media", "diagram", { project: P.root || "", show: true }, { from: "coder" }).then(function (r) { if (r.state !== "done") Dg.open(mp ? Dg.fromMap(mp) : null); });
        return;
      }
      if (g("data-cd-classes")) {
        var Dc = W.MeridianDiagram;
        if (!Dc || !Dc.open) return;
        var mc = P.s && P.s.state && P.s.state.map;
        Dc.open(mc && Dc.classesFromMap ? Dc.classesFromMap(mc) : null);
        return;
      }
      if (g("data-cd-stop")) { if (P.s) P.s.stop(); paint(); return; }
      if (g("data-cd-allow") && P.s) { var v = g("data-cd-allow"); P.s.allow(v !== "0", v === "always"); return; }
      if (g("data-cd-answer") && P.s) { P.s.answer(P.answer); P.answer = ""; return; }
      if (g("data-cd-undo") && P.s) { P.s.undo().then(paint); return; }
      if (g("data-cd-undoall") && P.s) { P.s.undoAll().then(paint); return; }
    });
  }

  var VERSION = hash(SCRIPT);
  /* ---------- build.project: the Coder for another engine or, through Core, another app (MeridianEngines, meridian-page.js) ----------
     in  { root, task, mode ("ask" | "edits" | "all"), keep (false: the caller stores what was proven) }
     out { verdict "pass" (the project's check or the reproduction proved the change) | "fail" | "" (nothing could judge it),
           status, endedIn, note, summary, changes, changed { file: diff }, check, review, card, evidence, used }
     The run is the Coder page's own run, so the owner sees it there, with its Allow buttons, its Stop and its Undo, and in the
     steps sheet. Who allows what does not change: every change waits for the owner, unless the project is a scratch copy of the
     Sandbox's (~/meridian-sandbox/coder/, the overnight feed's), where "all" stands as it always did. A mode an asker names for
     the owner's own folders counts only as far as the owner chose it on this page, and never for an ask of another app. */
  var SCRATCH = /^~\/meridian-sandbox\/coder\/[A-Za-z0-9_-]{1,64}$/, FREE = { ask: 0, edits: 1, all: 2 };
  function modeFor(i, far) {
    var want = FREE.hasOwnProperty(i.mode) ? i.mode : "ask"; if (SCRATCH.test(String(i.root || ""))) return want;
    return far ? "ask" : FREE[want] <= FREE[P.mode] ? want : P.mode;
  }
  /* on a page without a screen (Parallel's engine page, when Parallel is closed) the owner is asked by a notification: the same
     question, the same Allow. What it asked before is taken back as soon as the Coder no longer waits for it */
  function askOwner(s, ow) {
    var last = "";
    return function () {
      var st = s().state, p = st.pending, q = p ? { kind: "allow", title: p.title, text: (p.why ? "Why: " + p.why + "\n" : "") + (p.foreign ? "A web page was read in this run, so this command waits for you.\n" : "") + (p.preview || "") } : st.question ? { kind: "answer", title: "The Coder asks", text: st.question } : null, k = q ? q.kind + "|" + q.title + "|" + q.text + "|" + st.steps : "";
      if (k === last) return; last = k;
      if (!q) { ow.drop(); return; }
      ow.ask(q, function (a) { if (k !== last) return; if (q.kind === "allow") s().allow(a.yes === true, false); else s().answer(a.text); });
    };
  }
  function projectAsk(i, ctx) {
    var scratch = SCRATCH.test(String(i.root || "")), root = String(i.root || "").trim(), task = String(i.task || "").trim();
    if (!root || !task) throw new Error(!root ? "Name the project folder in Termux" : "Say what to do in the project");
    if (!scratch && busy(P.s)) throw new Error("The Coder is working on " + P.s.state.root + " now. Wait for it to end, or stop it on the Coder page");
    var mode = modeFor(i, ctx.far), ow = MeridianPage.need("owner.ask");
    if (ow && !scratch && !ow.can()) throw new Error("The Coder asks you before every change, and Parallel may not show notifications. Open Parallel, or allow its notifications, then ask again");
    var s = W.MeridianCoder.session({ root: root, task: task, mode: mode, cards: i.keep === false ? false : undefined,
      shared: scratch ? ["run_code", "calculate"] : undefined,   /* nobody is there to answer when a page's words would hold a command back */
      onChange: scratch ? undefined : ow ? askOwner(function () { return s; }, ow) : paint });
    if (!scratch) { P.s = s; P.root = root; P.task = task; P.tab = "project"; if (!ow) paint(); }
    if (ctx.signal) ctx.signal.addEventListener("abort", function () { s.stop(); });
    return s.start().then(function (st) {
      if (!scratch) { if (ow) ow.drop(); else paint(); }
      if (st.status === "failed" && !st.turns.length && !st.steps) throw new Error(st.note);
      var judged = st.lastCheck && !st.dirty ? st.lastCheck.ok : st.repro && st.repro.state === "passes" ? true : st.repro && st.repro.state === "fails" ? false : null;
      var own = !(st.judgeTouched && st.judgeTouched.length), pass = st.status === "done" && judged === true && own;
      return { verdict: pass ? "pass" : judged === false || st.status !== "done" ? "fail" : "", status: st.status, endedIn: st.endedIn, note: st.note, summary: st.summary || "", changes: st.turns.length, changed: st.changed, check: st.check || "", review: st.review || "", card: st.card || "",
        evidence: judged === null ? "nothing could check it: the project has no check" : (st.lastCheck && !st.dirty ? "the project's check " + st.check : "the reproduction " + st.repro.cmd) + (judged ? " passes" : " fails"), used: st.read ? st.cardIds : [] };
    });
  }
  if (W.MeridianEngines) W.MeridianEngines.answer("build", "project", projectAsk);

  /* a request routed here (Aurora's front door, through Parallel's page): the tab, and the task filled in; the owner starts it */
  function prefill(tab, text, root) {
    P.tab = tab === "new" ? "new" : "project"; if (root) P.root = root; if (text) P.task = String(text).slice(0, 8000); keep();
    if (typeof document !== "undefined") { var r = document.getElementById("coderroot"); if (r) { var pj = r.querySelector("#cdproject"), nw = r.querySelector("#cdnew"); if (pj) pj.hidden = P.tab !== "project"; if (nw) nw.hidden = P.tab !== "new"; } paint(); }
  }
  /* the overnight feed hands generated broken projects to a session (fixer/autofeed, coder: true) */
  if (W.MeridianPage && MeridianPage.provide) MeridianPage.provide("coder", function () { return W.MeridianCoder; });
  W.MeridianCoder = { prefill: prefill, pageEnv: pageEnv, _parseRepro: parseRepro, _wrongReason: wrongReason, _parsePatch: parsePatch, _rankedMap: rankedMap, flowSpec: flowSpec, session: session, form: form, html: html, wire: wire, SCRIPT: SCRIPT, VERSION: VERSION, rules: rules, _page: P };
})(typeof window === "undefined" ? globalThis : window);
