#!/usr/bin/env python3
"""Meridian offline diagnostics: analyzer runner and minimal LSP client.

Runs every analyser that is installed (on PATH) against a project folder,
read-only, with timeouts, and normalises the results into OBSERVATIONS:

  {"source", "component", "kind", "ok", "severity", "file", "line", "col",
   "code", "message", "evidence", "ts"}

kind is "diagnostic" (ok=false, a problem was found) or "probe" (ok=true,
a tool checked a part of the project and found nothing wrong).

Usage:
  python3 fixer/diag-tools/script/analyze.py <folder> [--json] [--timeout N]
                                [--only tool,tool] [--valgrind BINARY [ARGS...]]

Python 3 standard library only. Designed for Termux on Android (aarch64),
offline. Nothing in the analysed folder is modified: compiler outputs,
caches and copies go to a temporary directory that is removed at the end.
"""

import argparse
import difflib
import json
import os
import queue
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import xml.etree.ElementTree as ET

EVIDENCE_MAX = 300
DEFAULT_TIMEOUT = 60
MAX_WALK_FILES = 3000
MAX_FILE_BYTES = 1024 * 1024
LSP_MAX_FILES = 25

LANGS = ("c", "cpp", "python", "js", "ts", "rust", "go", "java", "shell", "other")

EXT_LANG = {
    ".c": "c", ".h": "c",
    ".cc": "cpp", ".cpp": "cpp", ".cxx": "cpp", ".c++": "cpp",
    ".hh": "cpp", ".hpp": "cpp", ".hxx": "cpp",
    ".py": "python", ".pyi": "python",
    ".js": "js", ".mjs": "js", ".cjs": "js", ".jsx": "js",
    ".ts": "ts", ".tsx": "ts", ".mts": "ts", ".cts": "ts",
    ".rs": "rust",
    ".go": "go",
    ".java": "java",
    ".sh": "shell", ".bash": "shell",
    ".kt": "other", ".kts": "other", ".swift": "other", ".rb": "other",
    ".lua": "other", ".php": "other", ".zig": "other",
}

HEADER_EXTS = {".h", ".hh", ".hpp", ".hxx"}

SKIP_DIRS = {
    "node_modules", "target", "build", "dist", "out", "__pycache__",
    "venv", "env", "intermediates", "bin", "obj", "vendor",
}

# Termux package that provides a toolchain for each language. Used for
# pkg.<name> observations when nothing at all can analyse a language.
LANG_PKG = {
    "c": "clang", "cpp": "clang", "python": "python", "js": "node",
    "ts": "node", "rust": "rust", "go": "go", "java": "java",
    "shell": "bash",
}

LSP_LANGUAGE_ID = {
    ".c": "c", ".h": "c", ".cc": "cpp", ".cpp": "cpp", ".cxx": "cpp",
    ".c++": "cpp", ".hh": "cpp", ".hpp": "cpp", ".hxx": "cpp",
    ".py": "python", ".pyi": "python",
    ".js": "javascript", ".mjs": "javascript", ".cjs": "javascript",
    ".jsx": "javascriptreact", ".ts": "typescript", ".mts": "typescript",
    ".cts": "typescript", ".tsx": "typescriptreact",
    ".rs": "rust", ".go": "go", ".java": "java",
}

# Common libc / POSIX names, used to suggest the intended function for
# "implicit declaration of function 'prinft'" style errors.
KNOWN_C_FUNCS = [
    "printf", "fprintf", "sprintf", "snprintf", "vprintf", "puts", "putchar",
    "fputs", "fputc", "scanf", "fscanf", "sscanf", "getchar", "fgets",
    "fopen", "fclose", "fread", "fwrite", "fseek", "ftell", "fflush",
    "malloc", "calloc", "realloc", "free", "memcpy", "memmove", "memset",
    "memcmp", "strlen", "strcpy", "strncpy", "strcat", "strncat", "strcmp",
    "strncmp", "strchr", "strrchr", "strstr", "strdup", "strtok", "strtol",
    "strtoul", "strtod", "atoi", "atol", "atof", "exit", "abort", "qsort",
    "bsearch", "abs", "labs", "rand", "srand", "time", "clock", "sleep",
    "usleep", "open", "close", "read", "write", "lseek", "fork", "execvp",
    "waitpid", "pipe", "dup2", "getenv", "setenv", "perror", "strerror",
    "sqrt", "pow", "floor", "ceil", "fabs", "sin", "cos", "tan", "log",
    "exp", "isdigit", "isalpha", "isspace", "toupper", "tolower",
    "pthread_create", "pthread_join", "pthread_mutex_lock",
    "pthread_mutex_unlock", "socket", "bind", "listen", "accept", "connect",
    "send", "recv", "select", "poll", "mmap", "munmap", "stat", "fstat",
]

TOOL_IDS = [
    "clangd", "pyright", "tsserver", "rust-analyzer", "gopls", "jdtls",
    "clang", "gcc", "clang-analyze", "py-compile", "py-imports", "ruff",
    "node-check", "js-imports", "tsc", "eslint", "bash-n", "shellcheck",
    "go-vet", "cargo-check", "javac", "semgrep", "valgrind",
]


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------

def now_ts():
    return int(time.time())


def clip(text, limit=EVIDENCE_MAX):
    text = (text or "").strip()
    if len(text) > limit:
        return text[: limit - 3] + "..."
    return text


def make_obs(source, component, severity, message, file=None, line=None,
             col=None, code=None, evidence=""):
    if severity not in ("error", "warning", "info"):
        severity = "warning"
    return {
        "source": source,
        "component": component,
        "kind": "diagnostic",
        "ok": False,
        "severity": severity,
        "file": file,
        "line": int(line) if line is not None else None,
        "col": int(col) if col is not None else None,
        "code": str(code) if code not in (None, "") else None,
        "message": clip(message, 1000),
        "evidence": clip(evidence),
        "ts": now_ts(),
    }


def make_probe(source, component, message):
    return {
        "source": source,
        "component": component,
        "kind": "probe",
        "ok": True,
        "severity": "info",
        "file": None,
        "line": None,
        "col": None,
        "code": None,
        "message": clip(message, 1000),
        "evidence": "",
        "ts": now_ts(),
    }


def lang_of_path(path):
    return EXT_LANG.get(os.path.splitext(path)[1].lower())


def rel_to(folder, path):
    """Return path relative to folder, or None if it lies outside it."""
    if not path:
        return None
    try:
        absp = os.path.realpath(path if os.path.isabs(path)
                                else os.path.join(folder, path))
        root = os.path.realpath(folder)
        if absp == root or absp.startswith(root + os.sep):
            return os.path.relpath(absp, root)
    except (OSError, ValueError):
        pass
    return None


def tool_env(tmpdir):
    env = dict(os.environ)
    env.update({
        "PYTHONDONTWRITEBYTECODE": "1",
        "PYTHONPYCACHEPREFIX": os.path.join(tmpdir, "pycache"),
        "CARGO_NET_OFFLINE": "true",
        "GOPROXY": "off",
        "GOFLAGS": "-mod=readonly",
        "GOTOOLCHAIN": "local",
        "GOTELEMETRY": "off",
        "SEMGREP_SEND_METRICS": "off",
        "SEMGREP_ENABLE_VERSION_CHECK": "0",
        "NO_COLOR": "1",
        "TERM": "dumb",
        "LC_ALL": "C",
        "LANG": "C",
    })
    return env


def run_cmd(cmd, cwd, timeout, env, stdin_data=None):
    """Run a command; never raises. Returns a dict with rc/out/err/status."""
    res = {"rc": None, "out": "", "err": "", "status": "ok"}
    try:
        proc = subprocess.Popen(
            cmd, cwd=cwd, env=env,
            stdin=subprocess.PIPE if stdin_data is not None else subprocess.DEVNULL,
            stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            start_new_session=True)
    except FileNotFoundError:
        res["status"] = "notfound"
        return res
    except OSError as exc:
        res["status"] = "error"
        res["err"] = str(exc)
        return res
    try:
        out, err = proc.communicate(
            input=stdin_data.encode() if stdin_data is not None else None,
            timeout=max(1, timeout))
        res["rc"] = proc.returncode
    except subprocess.TimeoutExpired:
        kill_tree(proc)
        try:
            out, err = proc.communicate(timeout=5)
        except subprocess.TimeoutExpired as exc:
            # A child that left the group still holds the pipes: take what came, do not wait for it.
            out, err = exc.stdout or b"", exc.stderr or b""
            for pipe in (proc.stdin, proc.stdout, proc.stderr):
                try:
                    if pipe:
                        pipe.close()
                except OSError:
                    pass
        res["status"] = "timeout"
        res["rc"] = proc.poll()
    res["out"] = out.decode("utf-8", "replace")
    res["err"] = err.decode("utf-8", "replace")
    return res


def kill_tree(proc):
    try:
        os.killpg(proc.pid, signal.SIGKILL)
    except (OSError, ProcessLookupError):
        try:
            proc.kill()
        except OSError:
            pass


MISSING_TOOL_PATTERNS = [
    re.compile(r"(?:^|\s)([\w.+-]+): (?:command )?not found"),
    re.compile(r"env: '?([\w.+-]+)'?: No such file or directory"),
    re.compile(r"Unknown binary '([\w.+-]+)'"),
    re.compile(r"linker `([\w.+-]+)` not found"),
    re.compile(r"error: unable to (?:find|execute) (?:command )?'?([\w.+-]+)'?"),
    re.compile(r"cannot find '?(ld|as)'?"),
]

PKG_ALIASES = {"cc": "clang", "c++": "clang", "ld": "clang", "as": "clang",
               "nodejs": "node", "python3": "python", "rustc": "rust",
               "javac": "java"}


def detect_missing_toolchain(text):
    """Return names of toolchain programs a tool says are missing."""
    found = []
    for pat in MISSING_TOOL_PATTERNS:
        for m in pat.finditer(text or ""):
            name = m.group(1)
            name = PKG_ALIASES.get(name, name)
            if name not in found:
                found.append(name)
    return found


# ---------------------------------------------------------------------------
# Classification of messages into components
# ---------------------------------------------------------------------------

IMPORT_RE = re.compile(
    r"(No such file or directory|file not found|ModuleNotFoundError|"
    r"No module named|Import \"[^\"]+\" could not be resolved|"
    r"could not be resolved|Cannot find module|unresolved import|"
    r"could not import|no required module provides|cannot find package|"
    r"package [\w.]+ does not exist|can't find crate|failed to resolve|"
    r"is not in std|module not found|cannot import name)", re.I)
MEMORY_RE = re.compile(
    r"(leak|use[- ]after[- ]free|after it is (?:freed|released)|double free|"
    r"null (?:pointer )?dereference|Dereference of (?:a )?null|"
    r"Invalid (?:read|write|free)|out[- ]of[- ]bound|buffer overflow|"
    r"uninitiali[sz]ed|stack address|Mismatched free)", re.I)
SECURITY_RE = re.compile(
    r"(insecure|injection|CWE-\d+|hard-?coded (?:password|secret|credential)|"
    r"\bunsafe (?:deserial|yaml|pickle)|shell=True|eval\()", re.I)
SYNTAX_RE = re.compile(
    r"(SyntaxError|syntax error|IndentationError|TabError|parse error|"
    r"\bexpected\b|unexpected (?:token|end|EOF|indent)|unterminated|"
    r"unclosed|unmatched|mismatched closing|"
    r"implicit declaration of function|call to undeclared function|"
    r"use of undeclared identifier|undeclared \(first use|"
    r"invalid syntax|missing terminating|was not closed|"
    r"must be separated by newlines)", re.I)
TYPE_RE = re.compile(
    r"(incompatible|mismatched types|is not assignable|cannot assign|"
    r"has no attribute|has no member|no member named|not callable|"
    r"cannot be (?:called|used)|wrong type|type mismatch|"
    r"too (?:many|few) arguments|undefined:|not defined|is not a function|"
    r"cannot convert|invalid operands|argument of type|reportGeneralTypeIssues|"
    r"cannot find value|no method named)", re.I)


def classify(lang, message, code=None, default="lint"):
    """Map a tool message to a component suffix."""
    text = "%s %s" % (code or "", message or "")
    c = str(code or "")
    if c.startswith(("reportMissingImports", "reportMissingModuleSource")) or \
            c in ("E0432", "E0433", "E0463", "F401x"):
        return "import"
    if IMPORT_RE.search(text):
        return "import"
    if MEMORY_RE.search(text):
        return "memory"
    if SECURITY_RE.search(text) or re.match(r"^S\d{3}$", c) or c.startswith("B6"):
        return "security"
    if SYNTAX_RE.search(text):
        return "syntax"
    if c.startswith("report") or TYPE_RE.search(text):
        return "type"
    return default


def suggest_c_name(message):
    m = re.search(r"(?:implicit declaration of function|call to undeclared "
                  r"function|use of undeclared identifier) '([A-Za-z_]\w*)'",
                  message)
    if not m or "did you mean" in message:
        return message
    close = difflib.get_close_matches(m.group(1), KNOWN_C_FUNCS, n=1, cutoff=0.75)
    if close and close[0] != m.group(1):
        return "%s (did you mean '%s'?)" % (message, close[0])
    return message


# ---------------------------------------------------------------------------
# Project scanning
# ---------------------------------------------------------------------------

class Project:
    def __init__(self, folder):
        self.folder = os.path.realpath(folder)
        self.files = {lang: [] for lang in LANGS}
        self.headers = []
        self.markers = {}
        self.truncated = False
        self._scan()

    def _scan(self):
        count = 0
        for root, dirs, names in os.walk(self.folder):
            dirs[:] = sorted(d for d in dirs
                             if not d.startswith(".") and d not in SKIP_DIRS)
            for name in sorted(names):
                path = os.path.join(root, name)
                rel = os.path.relpath(path, self.folder)
                if name in ("package.json", "Cargo.toml", "go.mod",
                            "pyproject.toml", "requirements.txt", "setup.py",
                            "CMakeLists.txt", "Makefile", "makefile",
                            "pom.xml", "build.gradle", "build.gradle.kts",
                            "tsconfig.json", "compile_commands.json",
                            "AndroidManifest.xml", ".classpath"):
                    self.markers.setdefault(name, []).append(rel)
                if os.path.islink(path):
                    continue
                ext = os.path.splitext(name)[1].lower()
                lang = EXT_LANG.get(ext)
                if lang is None and not ext:
                    lang = self._shebang_lang(path)
                if lang is None:
                    continue
                count += 1
                if count > MAX_WALK_FILES:
                    self.truncated = True
                    return
                if ext in HEADER_EXTS:
                    self.headers.append(path)
                    continue
                self.files[lang].append(path)
        # A project with only headers still counts as C/C++.
        if self.headers and not self.files["c"] and not self.files["cpp"]:
            pass

    @staticmethod
    def _shebang_lang(path):
        try:
            if os.path.getsize(path) > MAX_FILE_BYTES:
                return None
            with open(path, "rb") as fh:
                first = fh.readline(200)
        except OSError:
            return None
        if not first.startswith(b"#!"):
            return None
        if re.search(rb"\b(ba|da|k)?sh\b", first):
            return "shell"
        if b"python" in first:
            return "python"
        if b"node" in first:
            return "js"
        return None

    def languages(self):
        langs = {lang for lang, fl in self.files.items() if fl}
        if self.headers and not (langs & {"c", "cpp"}):
            langs.add("cpp" if any(h.endswith((".hpp", ".hh", ".hxx"))
                                   for h in self.headers) else "c")
        m = self.markers
        if "package.json" in m:
            langs.add("ts" if "tsconfig.json" in m else "js")
        if "Cargo.toml" in m:
            langs.add("rust")
        if "go.mod" in m:
            langs.add("go")
        if {"pyproject.toml", "requirements.txt", "setup.py"} & set(m):
            langs.add("python")
        if {"pom.xml", "build.gradle", "build.gradle.kts"} & set(m) and \
                not self.files["other"]:
            langs.add("java")
        if "CMakeLists.txt" in m and not (langs & {"c", "cpp"}):
            langs.add("c")
        return sorted(langs, key=LANGS.index)

    def file_counts(self):
        counts = {lang: len(fl) for lang, fl in self.files.items() if fl}
        if self.headers:
            counts["headers"] = len(self.headers)
        return counts

    def rel(self, path):
        return rel_to(self.folder, path)

    def include_dirs(self):
        dirs = []
        for cand in (self.folder, os.path.join(self.folder, "include"),
                     os.path.join(self.folder, "src")):
            if os.path.isdir(cand) and cand not in dirs:
                dirs.append(cand)
        for h in self.headers:
            d = os.path.dirname(h)
            if d not in dirs:
                dirs.append(d)
            if len(dirs) >= 30:
                break
        return dirs


# ---------------------------------------------------------------------------
# Tool run bookkeeping
# ---------------------------------------------------------------------------

class Context:
    def __init__(self, project, timeout, only, tmpdir, args):
        self.project = project
        self.timeout = timeout
        self.only = only
        self.tmpdir = tmpdir
        self.env = tool_env(tmpdir)
        self.args = args
        self.observations = []
        self.details = []
        self.ran = []
        self.missing = []
        self.lsp_overrides = {}

    def wanted(self, tool_id):
        return not self.only or tool_id in self.only

    def which(self, name):
        return shutil.which(name, path=self.env.get("PATH"))

    def add(self, obs):
        self.observations.append(obs)

    def record(self, tool_id, source, langs, status, files=0, seconds=0.0,
               note=""):
        self.details.append({
            "tool": tool_id, "source": source, "languages": list(langs),
            "status": status, "files": files,
            "seconds": round(seconds, 2), "note": note,
        })
        if status in ("missing",):
            if tool_id not in self.missing:
                self.missing.append(tool_id)
        elif status not in ("skipped",):
            if tool_id not in self.ran:
                self.ran.append(tool_id)

    def missing_tool(self, tool_id, langs, note):
        self.record(tool_id, "", langs, "missing", note=note)

    def report_toolchain(self, source, text, lang):
        """Emit pkg.<name> observations for toolchains a tool says are missing."""
        for name in detect_missing_toolchain(text):
            self.add(make_obs(source, "pkg.%s" % name, "error",
                              "%s reports that '%s' is not installed" % (source, name),
                              evidence=text))
        return bool(detect_missing_toolchain(text))

    def finish_tool(self, tool_id, source, lang, covers, diags, status,
                    files, started, note=""):
        """Add diagnostics, a probe per covered component that stayed clean,
        and the bookkeeping record. Only "ok" gives probes: "partial" (some
        files were not looked at) and "error" (the tool failed) say nothing
        about the files that gave no message."""
        for d in diags:
            self.add(d)
        if status == "ok" and self.project.truncated:
            status = "partial"
            note = (note + "; " if note else "") + "the project has more files than are read"
        if status == "ok":
            hit = {d["component"] for d in diags}
            for comp in covers:
                component = "code.%s.%s" % (lang, comp)
                if component not in hit:
                    self.add(make_probe(
                        source, component,
                        "%s checked %d %s file(s): no %s problems found"
                        % (tool_id, files, lang, comp)))
        self.record(tool_id, source, [lang], status, files,
                    time.time() - started, note)


# ---------------------------------------------------------------------------
# C / C++
# ---------------------------------------------------------------------------

ANDROID_NATIVE_INCLUDE_RE = re.compile(
    r"^\s*#\s*include\s*[<\"](?:jni\.h|android/[^>]+)[>\"]", re.M)


def android_native_context_available(ctx):
    """Host clang is not an Android compiler unless target/sysroot are explicit."""
    flags = " ".join((ctx.env.get("CFLAGS", ""), ctx.env.get("CXXFLAGS", "")))
    return "--target" in flags and "--sysroot" in flags


def needs_android_native_context(path):
    try:
        if os.path.getsize(path) > MAX_FILE_BYTES:
            return False
        with open(path, encoding="utf-8", errors="replace") as fh:
            return bool(ANDROID_NATIVE_INCLUDE_RE.search(fh.read(MAX_FILE_BYTES)))
    except OSError:
        return False


GCC_LINE_RE = re.compile(
    r"^(?P<file>[^:\n]+):(?P<line>\d+):(?:(?P<col>\d+):)? "
    r"(?P<sev>fatal error|error|warning|note): (?P<msg>.*?)"
    r"(?: \[(?P<code>[^\]]+)\])?$")


def parse_gcc_style(text, project, lang, source, default_err="type"):
    diags = []
    lines = text.splitlines()
    fatal = False
    for i, raw in enumerate(lines):
        m = GCC_LINE_RE.match(raw)
        if not m or m.group("sev") == "note":
            continue
        sev = m.group("sev")
        msg = m.group("msg")
        if sev == "fatal error":
            fatal = True
        severity = "error" if "error" in sev else "warning"
        code = m.group("code")
        if code and code.startswith("-W") and severity == "error":
            # -Werror=foo: keep the flag as the code
            pass
        msg2 = suggest_c_name(msg)
        default = default_err if severity == "error" else "lint"
        comp = classify(lang, msg, code, default)
        if lang in ("c", "cpp") and comp == "security":
            comp = "lint" if severity == "warning" else comp
        evidence = "\n".join(lines[i:i + 3])
        diags.append(make_obs(source, "code.%s.%s" % (lang, comp), severity,
                              msg2, project.rel(m.group("file")),
                              m.group("line"), m.group("col"), code, evidence))
    return diags, fatal


def run_c_family(ctx):
    proj = ctx.project
    incs = []
    for d in proj.include_dirs():
        incs += ["-I", d]
    clang = ctx.which("clang")
    gcc = ctx.which("gcc")
    android_target_ok = android_native_context_available(ctx)
    for lang in ("c", "cpp"):
        files = proj.files[lang]
        if not files:
            continue
        android_native_files = [f for f in files if needs_android_native_context(f)]
        skipped_native = android_native_files if not android_target_ok else []
        analysis_files = [f for f in files if f not in skipped_native]
        skip_note = ("Skipped %d Android JNI/native file(s): no explicit --target and --sysroot "
                     "were supplied, so host clang cannot validate Android native code." % len(skipped_native)) if skipped_native else ""
        if skipped_native:
            ctx.missing_tool("android-ndk-context", [lang],
                             "Android JNI/native sources need NDK target and sysroot flags; "
                             "this analyzer does not infer them from a build file.")
        if not analysis_files:
            if clang and ctx.wanted("clang"):
                ctx.record("clang", "compiler:clang", [lang], "skipped", len(skipped_native), note=skip_note)
            elif gcc and ctx.wanted("gcc"):
                ctx.record("gcc", "compiler:gcc", [lang], "skipped", len(skipped_native), note=skip_note)
            if ctx.wanted("clang-analyze"):
                ctx.record("clang-analyze", "analyzer:clang", [lang], "skipped", len(skipped_native), note=skip_note)
            continue
        compiler = None
        if clang and ctx.wanted("clang"):
            compiler = ("clang", clang)
        elif gcc and ctx.wanted("gcc") and (not clang or not ctx.wanted("clang")):
            compiler = ("gcc", gcc)
        if compiler is None:
            if not clang and not gcc and (ctx.wanted("clang") or ctx.wanted("gcc")):
                ctx.missing_tool("clang", [lang], "no C/C++ compiler (clang or gcc) on PATH")
        else:
            tool_id, exe = compiler
            source = "compiler:%s" % tool_id
            started = time.time()
            deadline = started + ctx.timeout
            diags, status, done, aborted = [], "ok", 0, False
            for f in analysis_files:
                if time.time() > deadline:
                    status = "timeout"
                    break
                cmd = [exe, "-fsyntax-only", "-Wall", "-Wextra",
                       "-fno-color-diagnostics" if tool_id == "clang" else
                       "-fdiagnostics-color=never",
                       "-x", "c" if lang == "c" else "c++"] + incs + [f]
                r = run_cmd(cmd, proj.folder, max(1, deadline - time.time()), ctx.env)
                if r["status"] != "ok":
                    status = r["status"]
                    break
                done += 1
                text = r["err"] + r["out"]
                d, fatal = parse_gcc_style(text, proj, lang, source)
                if fatal:
                    aborted = True
                if r["rc"] not in (0, None) and not any(x["severity"] == "error" for x in d):
                    if ctx.report_toolchain(source, text, lang):
                        aborted = True
                    else:
                        d.append(make_obs(source, "code.%s.syntax" % lang, "error",
                                          "compiler failed: " + clip(text, 200),
                                          proj.rel(f), evidence=text))
                diags += d
            note = "fatal error stopped at least one file early" if aborted else ""
            if skip_note:
                note = (note + "; " if note else "") + skip_note
            ctx.finish_tool(tool_id, source, lang,
                            [] if aborted else ["syntax", "type", "import"],
                            diags, status, done, started, note)

        # Static analyser (memory errors) - clang only.
        if not ctx.wanted("clang-analyze"):
            continue
        if not clang:
            ctx.missing_tool("clang-analyze", [lang],
                             "clang --analyze needs clang (scan-build also absent)"
                             if not ctx.which("scan-build") else
                             "clang not on PATH")
            continue
        source = "analyzer:clang"
        started = time.time()
        deadline = started + ctx.timeout
        outdir = tempfile.mkdtemp(prefix="analyze-", dir=ctx.tmpdir)
        diags, status, done, unread = [], "ok", 0, 0
        for idx, f in enumerate(analysis_files):
            if time.time() > deadline:
                status = "timeout"
                break
            cmd = [clang, "--analyze", "-Xanalyzer", "-analyzer-output=text",
                   "-fno-color-diagnostics", "-x", "c" if lang == "c" else "c++",
                   "-o", os.path.join(outdir, "%d.plist" % idx)] + incs + [f]
            r = run_cmd(cmd, outdir, max(1, deadline - time.time()), ctx.env)
            if r["status"] != "ok":
                status = r["status"]
                break
            done += 1
            d, fatal = parse_gcc_style(r["err"], proj, lang, source, "lint")
            # Compile errors are already reported by the syntax pass; keep
            # only analyser findings (warnings with a checker code). A file
            # that does not compile was not analysed: not a clean one.
            if r["rc"] not in (0, None) or fatal or any(x["severity"] == "error" for x in d):
                unread += 1
            diags += [x for x in d if x["severity"] == "warning" and x["code"]
                      and not x["code"].startswith("-W")]
        if unread:
            skip_note = (skip_note + "; " if skip_note else "") + \
                "%d file(s) do not compile, so they were not analysed" % unread
            if status == "ok":
                status = "partial"
        ctx.finish_tool("clang-analyze", source, lang, ["memory"], diags,
                        status, done - unread, started, skip_note)


# ---------------------------------------------------------------------------
# Python
# ---------------------------------------------------------------------------

PY_HELPER = r'''
import ast, json, sys, importlib.util, os
req = json.load(sys.stdin)
local = set(req["local"])
out = []
for path in req["files"]:
    try:
        with open(path, "rb") as fh:
            src = fh.read()
    except OSError as e:
        out.append({"file": path, "kind": "read", "msg": str(e)})
        continue
    try:
        compile(src, path, "exec", dont_inherit=True)
    except SyntaxError as e:
        out.append({"file": path, "kind": "syntax", "cls": type(e).__name__,
                    "msg": e.msg, "line": e.lineno, "col": e.offset,
                    "text": (e.text or "").rstrip()})
        continue
    except Exception as e:
        out.append({"file": path, "kind": "syntax", "cls": type(e).__name__,
                    "msg": str(e), "line": None, "col": None, "text": ""})
        continue
    if not req["imports"]:
        continue
    try:
        tree = ast.parse(src, path)
    except Exception:
        continue
    guarded = set()
    CATCH = {"ImportError", "ModuleNotFoundError", "Exception", "BaseException"}
    def catches(h):
        kinds = h.type.elts if isinstance(h.type, ast.Tuple) else [h.type]
        return any(k is None or getattr(k, "id", getattr(k, "attr", "")) in CATCH for k in kinds)
    for node in ast.walk(tree):
        if isinstance(node, ast.Try) and any(catches(h) for h in node.handlers):
            for sub in node.body:
                for n in ast.walk(sub):
                    guarded.add(id(n))
    seen = set()
    for node in ast.walk(tree):
        names = []
        if isinstance(node, ast.Import):
            names = [a.name for a in node.names]
        elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
            names = [node.module]
        for name in names:
            top = name.split(".")[0]
            if top in local or (top, node.lineno) in seen:
                continue
            seen.add((top, node.lineno))
            if top in getattr(sys, "stdlib_module_names", ()):
                continue
            try:
                found = importlib.util.find_spec(top) is not None
            except Exception:
                found = False
            if not found:
                out.append({"file": path, "kind": "import", "module": top,
                            "line": node.lineno, "col": node.col_offset + 1,
                            "guarded": id(node) in guarded})
json.dump(out, sys.stdout)
'''


def python_local_modules(proj):
    names = set()
    for f in proj.files["python"]:
        names.add(os.path.splitext(os.path.basename(f))[0])
        d = os.path.dirname(f)
        while d.startswith(proj.folder) and d != proj.folder:
            names.add(os.path.basename(d))
            d = os.path.dirname(d)
    return sorted(names)


def run_python(ctx):
    proj = ctx.project
    files = proj.files["python"]
    if not files:
        return
    py = ctx.which("python3") or ctx.which("python")
    do_compile = ctx.wanted("py-compile")
    do_imports = ctx.wanted("py-imports")
    if do_compile or do_imports:
        if not py:
            for t in ("py-compile", "py-imports"):
                if ctx.wanted(t):
                    ctx.missing_tool(t, ["python"], "python3 not on PATH")
        else:
            started = time.time()
            req = json.dumps({"files": files, "local": python_local_modules(proj),
                              "imports": do_imports})
            r = run_cmd([py, "-I", "-c", PY_HELPER], ctx.tmpdir, ctx.timeout,
                        ctx.env, stdin_data=req)
            status = r["status"]
            results = []
            if status == "ok":
                try:
                    results = json.loads(r["out"] or "[]")
                except ValueError:
                    status = "error"
            syn, imp = [], []
            if status == "ok" and r["rc"] not in (0, None):
                status = "error"
            unread = [proj.rel(i["file"]) for i in results if i["kind"] == "read"]
            if unread and status == "ok":
                status = "partial"
            unread_note = "%d file(s) could not be read: %s" % (len(unread), ", ".join(map(str, unread[:3]))) if unread else ""
            broken = any(i["kind"] == "syntax" for i in results)
            for item in results:
                rel = proj.rel(item["file"])
                if item["kind"] == "syntax":
                    msg = "%s: %s" % (item["cls"], item["msg"])
                    ev = "%s:%s: %s\n%s" % (rel, item.get("line"), msg,
                                            item.get("text", ""))
                    syn.append(make_obs("compiler:python3", "code.python.syntax",
                                        "error", msg, rel, item.get("line"),
                                        item.get("col"), item["cls"], ev))
                elif item["kind"] == "import":
                    msg = "ModuleNotFoundError: No module named '%s'" % item["module"]
                    sev = "warning" if item.get("guarded") else "error"
                    if item.get("guarded"):
                        msg += " (import is inside try/except)"
                    imp.append(make_obs("import-check:python3",
                                        "code.python.import", sev, msg, rel,
                                        item["line"], item["col"],
                                        "ModuleNotFoundError",
                                        "%s:%s: import %s" % (rel, item["line"],
                                                              item["module"])))
            if do_compile:
                ctx.finish_tool("py-compile", "compiler:python3", "python",
                                ["syntax"], syn, status, len(files) - len(unread), started, unread_note)
            if do_imports:
                ctx.finish_tool("py-imports", "import-check:python3", "python",
                                ["import"], imp, "partial" if broken and status == "ok" else status,
                                len(files) - len(unread), started,
                                (unread_note + "; " if unread_note else "") +
                                "files with syntax errors are not import-checked")

    if ctx.wanted("ruff"):
        ruff = ctx.which("ruff")
        if not ruff:
            ctx.missing_tool("ruff", ["python"], "ruff not on PATH")
        else:
            started = time.time()
            r = run_cmd([ruff, "check", "--no-cache", "--no-fix",
                         "--output-format=json", "--exit-zero"] + files,
                        proj.folder, ctx.timeout, ctx.env)
            diags, status = [], r["status"]
            if status == "ok" and r["rc"] not in (0, 1):
                status = "error"
            if status == "ok":
                try:
                    items = json.loads(r["out"] or "[]")
                except ValueError:
                    items, status = [], "error"
                for it in items:
                    code = it.get("code")
                    msg = it.get("message", "")
                    loc = it.get("location") or {}
                    if code in (None, "invalid-syntax", "syntax-error") or \
                            code.startswith("E9") or it.get("name") == \
                            "invalid-syntax" or msg.startswith("SyntaxError"):
                        comp = "syntax"
                        sev = "error"
                    else:
                        if code.startswith("S"):
                            comp = "security"
                        elif code in ("F821", "F822", "F823"):
                            comp = "type"
                        else:
                            comp = "lint"
                        sev = "warning"
                    rel = proj.rel(it.get("filename"))
                    diags.append(make_obs("lint:ruff", "code.python.%s" % comp,
                                          sev, msg, rel, loc.get("row"),
                                          loc.get("column"), code,
                                          "%s:%s: %s %s" % (rel, loc.get("row"),
                                                            code or "", msg)))
            ctx.finish_tool("ruff", "lint:ruff", "python", ["lint"], diags,
                            status, len(files), started,
                            "" if status == "ok" else clip(r["err"], 200))


# ---------------------------------------------------------------------------
# JavaScript / TypeScript
# ---------------------------------------------------------------------------

NODE_LOC_RE = re.compile(r"^(?P<file>.+?):(?P<line>\d+)$")
NODE_ERR_RE = re.compile(r"^(?P<cls>\w*Error): (?P<msg>.*)$", re.M)


def parse_node_check(text, proj, f):
    lines = text.strip("\n").splitlines()
    line = col = None
    if lines:
        m = NODE_LOC_RE.match(lines[0].strip())
        if m:
            line = int(m.group("line"))
        for ln in lines[1:4]:
            if "^" in ln and ln.strip().strip("^") == "":
                col = ln.index("^") + 1
                break
    m = NODE_ERR_RE.search(text)
    cls = m.group("cls") if m else "SyntaxError"
    msg = "%s: %s" % (cls, m.group("msg")) if m else clip(text, 200)
    return make_obs("compiler:node", "code.js.syntax", "error", msg,
                    proj.rel(f), line, col, cls, text)


def extract_js_imports(src):
    """Extract only static/literal module specifiers from JS/TS source.

    This deliberately ignores computed require/import expressions and text inside
    comments, strings, template literals and regex literals. It is a lightweight
    lexer, not a full ECMAScript parser; diagnostics must never invent a module
    name from string concatenation in program text.
    """
    tokens = []
    i, line, prev = 0, 1, None
    n = len(src)
    parens = []     # for every open "(": does a statement head (if, while ...) own it
    # after these words a "/" starts a regular expression, not a division
    before_value = {"return", "typeof", "case", "in", "of", "delete", "void", "throw", "new",
                    "instanceof", "do", "else", "yield", "await"}

    def add(kind, value, ln):
        nonlocal prev
        t = (kind, value, ln)
        tokens.append(t)
        prev = t

    def skip_string(quote):
        nonlocal i, line
        i += 1
        raw = []
        while i < n:
            c = src[i]
            if c == quote:
                i += 1
                break
            if c == "\\" and i + 1 < n:
                raw.append(c); raw.append(src[i + 1])
                if src[i + 1] == "\n": line += 1
                i += 2
                continue
            if c == "\n": break   # not closed on its line: broken source, go on after it
            raw.append(c); i += 1
        value = "".join(raw)
        # Module paths rarely use escapes; decode common JS string escapes safely.
        value = (value.replace("\\\\", "\\").replace("\\'", "'")
                    .replace('\\"', '"').replace("\\n", "\n")
                    .replace("\\r", "\r").replace("\\t", "\t"))
        return value

    def skip_template(depth):
        """`text ${ code } text`: the code between is lexed like any other."""
        nonlocal i, line
        i += 1
        while i < n:
            c = src[i]
            if c == "\\" and i + 1 < n:
                if src[i + 1] == "\n": line += 1
                i += 2; continue
            if c == "`":
                i += 1; return
            if c == "$" and i + 1 < n and src[i + 1] == "{" and depth < 50:
                i += 2; add("punct", "{", line); lex(depth + 1); continue
            if c == "\n": line += 1
            i += 1

    def skip_regex():
        nonlocal i, line
        i += 1
        in_class = False
        while i < n:
            c = src[i]
            if c == "\\" and i + 1 < n:
                i += 2; continue
            if c == "[": in_class = True
            elif c == "]": in_class = False
            elif c == "/" and not in_class:
                i += 1
                while i < n and src[i].isalpha(): i += 1
                return
            if c == "\n": line += 1
            i += 1

    def lex(depth):
        nonlocal i, line, prev
        braces = 0
        while i < n:
            c = src[i]
            if c in " \t\r\f": i += 1; continue
            if c == "\n": line += 1; i += 1; continue
            if c == "/" and i + 1 < n and src[i + 1] == "/":
                i += 2
                while i < n and src[i] != "\n": i += 1
                continue
            if c == "/" and i + 1 < n and src[i + 1] == "*":
                i += 2
                while i < n:
                    if src[i] == "*" and i + 1 < n and src[i + 1] == "/": i += 2; break
                    if src[i] == "\n": line += 1
                    i += 1
                continue
            if c in ("'", '"'):
                ln = line; value = skip_string(c); add("string", value, ln); continue
            if c == "`": ln = line; skip_template(depth); add("template", "", ln); continue
            if c == "/":
                word = prev and prev[0] == "identifier" and prev[1] in before_value and \
                    not (len(tokens) > 1 and tokens[-2][1] in (".", "?."))
                prev_can_end = prev and not word and (prev[0] in ("identifier", "string", "number", "template") or
                                                      prev[1] in ("]", ")", "}", "++", "--"))
                if not prev_can_end: skip_regex(); continue
            if c.isalpha() or c in "_$":
                ln = line; start = i; i += 1
                while i < n and (src[i].isalnum() or src[i] in "_$"): i += 1
                add("identifier", src[start:i], ln); continue
            if c.isdigit():
                ln = line; start = i; i += 1
                while i < n and (src[i].isalnum() or src[i] in "._"): i += 1
                add("number", src[start:i], ln); continue
            # Multi-character punctuators matter only for regex/division context.
            ln = line
            punct = next((x for x in ("=>", "?.", "&&", "||", "??", "++", "--", "...", "===", "!==", "==", "!=") if src.startswith(x, i)), c)
            i += len(punct)
            if punct == "(":
                parens.append(bool(prev) and prev[0] == "identifier" and prev[1] in ("if", "while", "for", "with"))
            elif punct == ")" and parens and parens.pop():
                add("punct", ")", ln); prev = ("punct", "", ln); continue   # if (x) /re/.test(y)
            elif punct == "{": braces += 1
            elif punct == "}":
                if depth and braces == 0: add("punct", "}", ln); return
                braces -= 1
            add("punct", punct, ln)

    lex(0)

    found = []
    seen = set()
    def record(spec, ln):
        spec = spec.strip()
        if spec and spec not in seen:
            seen.add(spec); found.append((spec, ln))

    for idx, tok in enumerate(tokens):
        kind, value, ln = tok
        if kind != "identifier": continue
        if value == "require" and idx + 3 < len(tokens):
            if tokens[idx + 1][1] == "(" and tokens[idx + 2][0] == "string" and tokens[idx + 3][1] == ")":
                record(tokens[idx + 2][1], tokens[idx + 2][2])
        elif value == "import" and idx + 1 < len(tokens):
            if tokens[idx + 1][0] == "string":
                record(tokens[idx + 1][1], tokens[idx + 1][2]); continue
            if idx + 3 < len(tokens) and tokens[idx + 1][1] == "(" and tokens[idx + 2][0] == "string" and tokens[idx + 3][1] == ")":
                record(tokens[idx + 2][1], tokens[idx + 2][2]); continue
        if value in ("import", "export"):
            depth = 0
            start_line = ln
            for j in range(idx + 1, min(len(tokens), idx + 80)):
                tk = tokens[j]
                if tk[1] == ";" and depth == 0: break
                if tk[2] > start_line and depth == 0 and tk[1] != "from": break
                if tk[1] in ("{", "[", "("): depth += 1
                elif tk[1] in ("}", "]", ")"): depth = max(0, depth - 1)
                if tk[1] == "from" and j + 1 < len(tokens) and tokens[j + 1][0] == "string":
                    record(tokens[j + 1][1], tokens[j + 1][2]); break
    return found

JS_EXTS = ("", ".js", ".mjs", ".cjs", ".jsx", ".ts", ".tsx", ".json", ".node")


def node_builtins(ctx):
    node = ctx.which("node")
    if node:
        r = run_cmd([node, "-p", "require('module').builtinModules.join(' ')"],
                    ctx.tmpdir, 15, ctx.env)
        if r["status"] == "ok" and r["rc"] == 0:
            return set(r["out"].split())
    return {"fs", "path", "os", "http", "https", "url", "util", "events",
            "stream", "child_process", "crypto", "net", "zlib", "assert",
            "buffer", "readline", "process", "dns", "tls", "querystring"}


def js_resolves(spec, from_file, folder):
    base = os.path.dirname(from_file)
    if spec.startswith((".", "/")):
        target = os.path.normpath(os.path.join(base, spec))
        for ext in JS_EXTS:
            if os.path.isfile(target + ext):
                return True
        if os.path.isdir(target):
            for idx in ("index.js", "index.mjs", "index.cjs", "index.ts",
                        "package.json"):
                if os.path.isfile(os.path.join(target, idx)):
                    return True
        if spec.endswith(".js"):  # TS sources imported as .js
            stem = target[:-3]
            if os.path.isfile(stem + ".ts") or os.path.isfile(stem + ".tsx"):
                return True
        return False
    parts = spec.split("/")
    pkg = "/".join(parts[:2]) if spec.startswith("@") else parts[0]
    d = base
    while True:
        if os.path.isdir(os.path.join(d, "node_modules", pkg)):
            return True
        if d == folder or len(d) <= len(folder):
            break
        d = os.path.dirname(d)
    return os.path.isdir(os.path.join(folder, "node_modules", pkg))


def run_js(ctx):
    proj = ctx.project
    js_files = proj.files["js"]
    ts_files = proj.files["ts"]
    node = ctx.which("node")
    if js_files and ctx.wanted("node-check"):
        checkable = [f for f in js_files if not f.endswith(".jsx")]
        if not node:
            ctx.missing_tool("node-check", ["js"], "node not on PATH")
        elif checkable:
            started = time.time()
            deadline = started + ctx.timeout
            diags, status, done = [], "ok", 0
            for f in checkable:
                if time.time() > deadline:
                    status = "timeout"
                    break
                r = run_cmd([node, "--check", f], proj.folder,
                            max(1, deadline - time.time()), ctx.env)
                if r["status"] != "ok":
                    status = r["status"]
                    break
                done += 1
                if r["rc"] != 0:
                    diags.append(parse_node_check(r["err"], proj, f))
            ctx.finish_tool("node-check", "compiler:node", "js", ["syntax"],
                            diags, status, done, started)

    for lang, files in (("js", js_files), ("ts", ts_files)):
        if not files or not ctx.wanted("js-imports"):
            continue
        started = time.time()
        builtins = node_builtins(ctx)
        diags, unread = [], 0
        for f in files:
            try:
                if os.path.getsize(f) > MAX_FILE_BYTES:
                    unread += 1   # read up to the limit, never called clean
                with open(f, encoding="utf-8", errors="replace") as fh:
                    src = fh.read(MAX_FILE_BYTES)
            except OSError:
                unread += 1
                continue
            for spec, line in extract_js_imports(src):
                bare = spec[5:] if spec.startswith("node:") else spec
                if spec.startswith("node:") or bare.split("/")[0] in builtins:
                    continue
                if js_resolves(spec, f, proj.folder):
                    continue
                rel = proj.rel(f)
                relative = spec.startswith((".", "/"))
                diags.append(make_obs(
                    "resolver:node-imports", "code.%s.import" % lang,
                    "error" if relative else "warning",
                    "Cannot find module '%s'%s" % (
                        spec, "" if relative else
                        " (not in node_modules; run npm install?)"),
                    rel, line, None, "MODULE_NOT_FOUND",
                    "%s:%d: module %s" % (rel, line, spec)))
        ctx.finish_tool("js-imports", "resolver:node-imports", lang, ["import"],
                        diags, "partial" if unread else "ok", len(files) - unread, started,
                        "%d file(s) could not be read whole" % unread if unread else "")

    if ts_files and ctx.wanted("tsc"):
        tsc = ctx.which("tsc")
        if not tsc:
            ctx.missing_tool("tsc", ["ts"], "tsc (typescript) not on PATH")
        else:
            started = time.time()
            has_cfg = "tsconfig.json" in proj.markers
            cmd = [tsc, "--noEmit", "--pretty", "false", "--incremental", "false"]
            if has_cfg:
                cmd += ["-p", proj.folder]
            else:
                cmd += ["--skipLibCheck", "--allowJs", "false"] + ts_files
            r = run_cmd(cmd, proj.folder, ctx.timeout, ctx.env)
            diags = []
            for line in (r["out"] + r["err"]).splitlines():
                m = re.match(r"^(.+?)\((\d+),(\d+)\): (error|warning) (TS\d+): (.*)$", line)
                if not m:
                    continue
                code, msg = m.group(5), m.group(6)
                comp = "import" if code in ("TS2307", "TS2792") else \
                    "syntax" if code.startswith("TS1") else "type"
                diags.append(make_obs("compiler:tsc", "code.ts.%s" % comp,
                                      m.group(4), msg, proj.rel(m.group(1)),
                                      m.group(2), m.group(3), code, line))
            status, note = r["status"], ""
            if status == "ok" and (ctx.report_toolchain("compiler:tsc", r["err"], "ts") or
                                   r["rc"] not in (0, None) and not any(d["severity"] == "error" for d in diags)):
                # a wrong option, no memory, no input: a failure without one placed error is not a clean project
                status, note = "error", "tsc failed (exit %s): %s" % (r["rc"], clip((r["out"] + r["err"]).strip(), 200))
            ctx.finish_tool("tsc", "compiler:tsc", "ts",
                            ["syntax", "type", "import"], diags, status,
                            len(ts_files), started, note)

    if (js_files or ts_files) and ctx.wanted("eslint"):
        eslint = ctx.which("eslint")
        if not eslint:
            ctx.missing_tool("eslint", ["js"], "eslint not on PATH")
            return
        has_cfg = any(os.path.exists(os.path.join(proj.folder, n)) for n in (
            "eslint.config.js", "eslint.config.mjs", "eslint.config.cjs",
            ".eslintrc", ".eslintrc.js", ".eslintrc.json", ".eslintrc.cjs",
            ".eslintrc.yml", ".eslintrc.yaml"))
        targets = js_files if not has_cfg else js_files + ts_files
        if not targets:
            return
        started = time.time()
        cmd = [eslint, "--format", "json", "--no-error-on-unmatched-pattern"]
        if not has_cfg:
            # No project config: run a small set of core rules only. ESLint 9
            # turns config lookup off with --no-config-lookup, ESLint 8 with
            # --no-eslintrc; the wrong one gives no report, which would read as
            # a clean file, so ask the installed CLI its version first.
            ver = run_cmd([eslint, "--version"], proj.folder, 10, ctx.env)
            vm = re.search(r"\bv?(\d+)\.", (ver["out"] or "") + (ver["err"] or ""))
            no_config = "--no-config-lookup" if not vm or int(vm.group(1)) >= 9 else "--no-eslintrc"
            cmd += [no_config,
                    "--rule", "no-unused-vars:warn",
                    "--rule", "no-unreachable:warn",
                    "--rule", "no-dupe-keys:error",
                    "--rule", "no-dupe-args:error",
                    "--rule", "no-func-assign:error",
                    "--rule", "no-const-assign:error",
                    "--rule", "valid-typeof:error"]
        r = run_cmd(cmd + targets, proj.folder, ctx.timeout, ctx.env)
        diags, status = [], r["status"]
        if status == "ok" and (r["rc"] not in (0, 1) or not r["out"].strip()):
            status = "error"
        checked = set()
        if status == "ok":
            try:
                reports = json.loads(r["out"] or "[]")
            except ValueError:
                reports, status = [], "error"
            for rep in reports:
                rel = proj.rel(rep.get("filePath"))
                lang = lang_of_path(rep.get("filePath", "")) or "js"
                if any(str(m.get("message", "")).startswith("File ignored") for m in rep.get("messages", [])):
                    continue   # the project's own ignore list, not an error in the file
                checked.add(os.path.realpath(rep.get("filePath") or ""))
                for msg in rep.get("messages", []):
                    code = msg.get("ruleId")
                    fatal = msg.get("fatal") or code is None
                    comp = "syntax" if fatal else (
                        "security" if code and "security" in code else "lint")
                    sev = "error" if msg.get("severity") == 2 or fatal else "warning"
                    diags.append(make_obs("lint:eslint", "code.%s.%s" % (lang, comp),
                                          sev, msg.get("message", ""), rel,
                                          msg.get("line"), msg.get("column"), code,
                                          "%s:%s: %s" % (rel, msg.get("line"),
                                                         msg.get("message", ""))))
        note = "" if status == "ok" else clip(r["err"] or r["out"], 200)
        js_done = [f for f in js_files if os.path.realpath(f) in checked]
        if status == "ok" and len(js_done) < len(js_files):
            status, note = "partial", "%d of %d js file(s) were checked" % (len(js_done), len(js_files))
        ctx.finish_tool("eslint", "lint:eslint", "js", ["lint"] if js_done else [],
                        [d for d in diags if d["component"].startswith("code.js")],
                        status, len(checked) if status in ("ok", "partial") else len(targets), started, note)
        if has_cfg and ts_files:
            for d in diags:
                if d["component"].startswith("code.ts"):
                    ctx.add(d)


# ---------------------------------------------------------------------------
# Shell
# ---------------------------------------------------------------------------

BASH_N_RE = re.compile(r"^(?P<file>.+?): line (?P<line>\d+): (?P<msg>.*)$")


def run_shell(ctx):
    proj = ctx.project
    files = proj.files["shell"]
    if not files:
        return
    if ctx.wanted("bash-n"):
        bash = ctx.which("bash")
        if not bash:
            ctx.missing_tool("bash-n", ["shell"], "bash not on PATH")
        else:
            started = time.time()
            deadline = started + ctx.timeout
            diags, status, done = [], "ok", 0
            for f in files:
                if time.time() > deadline:
                    status = "timeout"
                    break
                r = run_cmd([bash, "-n", f], proj.folder,
                            max(1, deadline - time.time()), ctx.env)
                if r["status"] != "ok":
                    status = r["status"]
                    break
                done += 1
                if r["rc"] == 0:
                    continue
                lines = [ln for ln in r["err"].splitlines() if ln.strip()]
                got = False
                for i, ln in enumerate(lines):
                    m = BASH_N_RE.match(ln)
                    if not m:
                        continue
                    got = True
                    diags.append(make_obs("compiler:bash", "code.shell.syntax",
                                          "error", m.group("msg"), proj.rel(f),
                                          m.group("line"), None, "bash-n",
                                          "\n".join(lines[i:i + 2])))
                if not got:
                    diags.append(make_obs("compiler:bash", "code.shell.syntax",
                                          "error", clip(r["err"], 200) or
                                          "bash -n failed", proj.rel(f),
                                          code="bash-n", evidence=r["err"]))
            ctx.finish_tool("bash-n", "compiler:bash", "shell", ["syntax"],
                            diags, status, done, started)

    if ctx.wanted("shellcheck"):
        sc = ctx.which("shellcheck")
        if not sc:
            ctx.missing_tool("shellcheck", ["shell"], "shellcheck not on PATH")
            return
        started = time.time()
        r = run_cmd([sc, "-f", "json1", "-x"] + files, proj.folder,
                    ctx.timeout, ctx.env)
        diags, status = [], r["status"]
        if status == "ok" and r["rc"] not in (0, 1):
            status = "error"   # 2: a file could not be read, 3 and 4: called wrongly
        if status in ("ok", "error"):
            try:
                data = json.loads(r["out"] or "{}")
            except ValueError:
                data, status = {}, "error"
            for c in data.get("comments", []):
                code = "SC%s" % c.get("code")
                level = c.get("level", "warning")
                sev = {"error": "error", "warning": "warning"}.get(level, "info")
                comp = "syntax" if str(c.get("code", "")).startswith("1") and \
                    sev == "error" else "lint"
                rel = proj.rel(c.get("file"))
                diags.append(make_obs("lint:shellcheck", "code.shell.%s" % comp,
                                      sev, c.get("message", ""), rel,
                                      c.get("line"), c.get("column"), code,
                                      "%s:%s: %s %s" % (rel, c.get("line"), code,
                                                        c.get("message", ""))))
        ctx.finish_tool("shellcheck", "lint:shellcheck", "shell", ["lint"],
                        diags, status, len(files), started)


# ---------------------------------------------------------------------------
# Go
# ---------------------------------------------------------------------------

GO_LINE_RE = re.compile(r"^(?:vet: )?(?P<file>[^\s:][^:]*\.go):(?P<line>\d+):"
                        r"(?:(?P<col>\d+):)? (?P<msg>.*)$")


def run_go(ctx):
    proj = ctx.project
    files = proj.files["go"]
    if not files or not ctx.wanted("go-vet"):
        return
    go = ctx.which("go")
    if not go:
        ctx.missing_tool("go-vet", ["go"], "go not on PATH")
        return
    started = time.time()
    deadline = started + ctx.timeout
    mod_dirs = sorted({os.path.join(proj.folder, os.path.dirname(m))
                       for m in proj.markers.get("go.mod", [])})[:5]
    jobs = [(d, ["./..."]) for d in mod_dirs]
    if not jobs:
        by_dir = {}
        for f in files:
            by_dir.setdefault(os.path.dirname(f), []).append(f)
        jobs = [(d, fl) for d, fl in sorted(by_dir.items())[:10]]
    seen_dirs = [d for d, _ in jobs]
    beyond = [f for f in files if not any(
        f.startswith(d + os.sep) if mod_dirs else os.path.dirname(f) == d for d in seen_dirs)]
    diags, status, note = [], "ok", ""
    for cwd, targets in jobs:
        if time.time() > deadline:
            status = "timeout"
            break
        r = run_cmd([go, "vet"] + targets, cwd, max(1, deadline - time.time()),
                    ctx.env)
        if r["status"] != "ok":
            status = r["status"]
            break
        text = r["err"] + r["out"]
        lines = text.splitlines()
        before = len(diags)
        for i, ln in enumerate(lines):
            m = GO_LINE_RE.match(ln.strip())
            if m:
                msg = m.group("msg")
                comp = classify("go", msg, None, "lint")
                sev = "warning" if comp == "lint" else "error"
                fpath = m.group("file")
                if not os.path.isabs(fpath):
                    fpath = os.path.join(cwd, fpath)
                diags.append(make_obs("lint:go-vet", "code.go.%s" % comp, sev,
                                      msg, proj.rel(fpath), m.group("line"),
                                      m.group("col"), None, ln))
            elif re.search(r"(no required module provides|cannot find package|"
                           r"missing go.sum entry|module lookup disabled)", ln):
                diags.append(make_obs("lint:go-vet", "code.go.import", "error",
                                      ln.strip(), None, evidence="\n".join(lines[i:i + 2])))
        if r["rc"] not in (0, None) and len(diags) == before:
            if ctx.report_toolchain("lint:go-vet", text, "go"):
                status = "error"
            else:
                diags.append(make_obs("lint:go-vet", "code.go.type", "error",
                                      "go vet failed: " + clip(text, 200),
                                      evidence=text))
    if beyond and status == "ok":
        status, note = "partial", "%d file(s) in other folders or outside a module were not checked" % len(beyond)
    ctx.finish_tool("go-vet", "lint:go-vet", "go", ["syntax", "type", "import", "lint"],
                    diags, status, len(files) - len(beyond), started, note)


# ---------------------------------------------------------------------------
# Rust
# ---------------------------------------------------------------------------

def copy_tree(src, dst):
    def ignore(d, names):
        return [n for n in names if n in ("target", ".git", "node_modules")]

    def take(a, b, **_):
        # models, archives and other big files are only pointed at: a copy of them can fill the phone
        if os.path.isfile(a) and not os.path.islink(a) and os.path.getsize(a) > MAX_FILE_BYTES:
            os.symlink(os.path.realpath(a), b)
            return b
        return shutil.copy2(a, b, follow_symlinks=False)
    shutil.copytree(src, dst, ignore=ignore, symlinks=True, copy_function=take)


def run_rust(ctx):
    proj = ctx.project
    files = proj.files["rust"]
    if not files or not ctx.wanted("cargo-check"):
        return
    manifests = sorted(proj.markers.get("Cargo.toml", []), key=len)
    roots = []
    for m in manifests:
        d = os.path.dirname(m)
        if not any(d == r or d.startswith(r + os.sep) for r in roots if r) and \
                ("" not in roots):
            roots.append(d)
    if not roots:
        ctx.record("cargo-check", "compiler:cargo", ["rust"], "skipped",
                   note="no Cargo.toml; rustc on loose files is not run")
        return
    cargo = ctx.which("cargo")
    if not cargo:
        ctx.missing_tool("cargo-check", ["rust"], "cargo not on PATH")
        return
    started = time.time()
    deadline = started + ctx.timeout
    diags, status = [], "ok"
    for rel_root in roots[:3]:
        real_root = os.path.join(proj.folder, rel_root)
        run_root = real_root
        cmd = [cargo, "check", "--message-format=json", "--offline",
               "--target-dir", os.path.join(ctx.tmpdir, "cargo-target")]
        if os.path.exists(os.path.join(real_root, "Cargo.lock")):
            cmd.append("--locked")
        else:
            # cargo would write Cargo.lock into the project: work on a copy.
            run_root = os.path.join(tempfile.mkdtemp(prefix="cargo-", dir=ctx.tmpdir),
                                    "src")
            copy_tree(real_root, run_root)
        if time.time() > deadline:
            status = "timeout"
            break
        r = run_cmd(cmd, run_root, max(1, deadline - time.time()), ctx.env)
        if r["status"] != "ok":
            status = r["status"]
            break
        got = 0
        for line in r["out"].splitlines():
            try:
                msg = json.loads(line)
            except ValueError:
                continue
            if msg.get("reason") != "compiler-message":
                continue
            m = msg.get("message") or {}
            level = m.get("level")
            if level not in ("error", "warning"):
                continue
            text = m.get("message", "")
            spans = m.get("spans") or []
            if not spans and re.match(r"(aborting due to|could not compile|"
                                      r"\d+ warnings? emitted)", text):
                continue
            code = (m.get("code") or {}).get("code")
            primary = next((s for s in spans if s.get("is_primary")),
                           spans[0] if spans else {})
            fpath = primary.get("file_name")
            absf = os.path.join(real_root, fpath) if fpath and \
                not os.path.isabs(fpath) else fpath
            if code in ("E0432", "E0433", "E0463", "E0583"):
                comp = "import"
            elif level == "warning":
                comp = "lint"
            elif not code:
                comp = classify("rust", text, None, "syntax")
                if comp in ("lint", "security"):
                    comp = "syntax"
            else:
                comp = classify("rust", text, code, "type")
                if comp in ("lint", "security"):
                    comp = "type"
            got += level == "error"
            diags.append(make_obs("compiler:cargo", "code.rust.%s" % comp, level,
                                  text, proj.rel(absf) if absf else None,
                                  primary.get("line_start"),
                                  primary.get("column_start"), code,
                                  m.get("rendered") or text))
        if r["rc"] not in (0, None) and not got:
            err = r["err"]
            if ctx.report_toolchain("compiler:cargo", err, "rust"):
                status = "error"
            else:
                comp = "import" if re.search(r"(no matching package|failed to "
                                             r"(?:get|load|select)|offline|"
                                             r"lock file)", err) else "type"
                diags.append(make_obs("compiler:cargo", "code.rust.%s" % comp,
                                      "error", "cargo check failed: " +
                                      clip(err.strip().splitlines()[-1]
                                           if err.strip() else "", 200),
                                      evidence=err[-EVIDENCE_MAX:]))
    done_roots = [os.path.join(proj.folder, d) if d else proj.folder for d in roots[:3]]
    beyond = [f for f in files if not any(f.startswith(d + os.sep) for d in done_roots)]
    note = "%d file(s) outside the first crates were not checked" % len(beyond) if beyond else ""
    if beyond and status == "ok":
        status = "partial"
    ctx.finish_tool("cargo-check", "compiler:cargo", "rust",
                    ["syntax", "type", "import"], diags, status, len(files) - len(beyond), started, note)


# ---------------------------------------------------------------------------
# Java
# ---------------------------------------------------------------------------

JAVAC_RE = re.compile(r"^(?P<file>.+?\.java):(?P<line>\d+): (?P<sev>error|warning): (?P<msg>.*)$")


ANDROID_JAVA_IMPORT_RE = re.compile(
    r"^\s*import\s+(?:android|androidx)\.", re.M)


def has_android_java_import(files):
    for path in files[:500]:
        try:
            if os.path.getsize(path) > MAX_FILE_BYTES:
                continue
            with open(path, encoding="utf-8", errors="replace") as fh:
                if ANDROID_JAVA_IMPORT_RE.search(fh.read(MAX_FILE_BYTES)):
                    return True
        except OSError:
            continue
    return False


def run_java(ctx):
    proj = ctx.project
    files = proj.files["java"]
    if not files or not ctx.wanted("javac"):
        return
    if has_android_java_import(files):
        note = ("Android framework imports are present. Standalone javac has no Android SDK/Gradle "
                "classpath, so this run is skipped rather than reporting missing Android classes as code errors.")
        ctx.missing_tool("android-build-context", ["java"],
                         "Android source needs a Gradle/Android SDK-aware build or a supplied classpath.")
        ctx.record("javac", "compiler:javac", ["java"], "skipped", len(files), 0.0, note)
        return
    javac = ctx.which("javac")
    if not javac:
        ctx.missing_tool("javac", ["java"], "javac (JDK) not on PATH")
        return
    started = time.time()
    outdir = tempfile.mkdtemp(prefix="javac-", dir=ctx.tmpdir)
    r = run_cmd([javac, "-d", outdir, "-proc:none", "-Xlint:all",
                 "-Xmaxerrs", "200", "-implicit:none"] + files[:500],
                proj.folder, ctx.timeout, ctx.env)
    diags = []
    lines = r["err"].splitlines()
    for i, ln in enumerate(lines):
        m = JAVAC_RE.match(ln)
        if not m:
            continue
        msg = m.group("msg")
        sev = m.group("sev")
        comp = classify("java", msg, None, "type" if sev == "error" else "lint")
        if comp == "security":
            comp = "lint"
        diags.append(make_obs("compiler:javac", "code.java.%s" % comp, sev, msg,
                              proj.rel(m.group("file")), m.group("line"), None,
                              None, "\n".join(lines[i:i + 3])))
    status, note = r["status"], "missing third-party jars show up as import errors"
    if status == "ok" and (ctx.report_toolchain("compiler:javac", r["err"], "java") or
                           r["rc"] not in (0, None) and not any(d["severity"] == "error" for d in diags)):
        status, note = "error", "javac failed (exit %s): %s" % (r["rc"], clip(r["err"].strip(), 200))
    elif status == "ok" and len(files) > 500:
        status, note = "partial", "only the first 500 of %d files were compiled" % len(files)
    ctx.finish_tool("javac", "compiler:javac", "java", ["syntax", "type", "import"],
                    diags, status, min(len(files), 500), started, note)


# ---------------------------------------------------------------------------
# Semgrep (local rules only)
# ---------------------------------------------------------------------------

def find_semgrep_rules(ctx):
    cands = []
    if ctx.args.semgrep_rules:
        cands.append(ctx.args.semgrep_rules)
    for n in (".semgrep.yml", ".semgrep.yaml", ".semgrep"):
        cands.append(os.path.join(ctx.project.folder, n))
    cands.append(os.path.join(os.path.dirname(os.path.abspath(__file__)),
                              "semgrep-rules"))
    for c in cands:
        # Only real local paths: never registry names such as "auto" or "p/x".
        if c and os.path.exists(c):
            return os.path.abspath(c)
    return None


def run_semgrep(ctx):
    if not ctx.wanted("semgrep"):
        return
    proj = ctx.project
    langs = [lang for lang in proj.languages() if proj.files.get(lang)]
    if not langs:
        return
    sg = ctx.which("semgrep")
    if not sg:
        ctx.missing_tool("semgrep", langs, "semgrep not on PATH")
        return
    rules = find_semgrep_rules(ctx)
    if not rules:
        ctx.record("semgrep", "semgrep", langs, "skipped",
                   note="no local rules (.semgrep.yml, .semgrep/ or --semgrep-rules); "
                        "the online registry is never used")
        return
    started = time.time()
    r = run_cmd([sg, "scan", "--config", rules, "--metrics=off", "--json",
                 "--disable-version-check", "--quiet", proj.folder],
                proj.folder, ctx.timeout, ctx.env)
    diags, status, troubles = [], r["status"], []
    if status == "ok":
        try:
            data = json.loads(r["out"] or "{}")
        except ValueError:
            data, status = {}, "error"
        troubles = [str(e.get("message") or e.get("type") or e) for e in data.get("errors") or [] if isinstance(e, dict)]
        if status == "ok" and r["rc"] not in (0, 1):
            status = "error"
        elif status == "ok" and troubles:
            status = "partial"   # a rule or a file it could not read: what it did not report is not clean
        for res in data.get("results", []):
            path = res.get("path", "")
            lang = lang_of_path(path) or "other"
            extra = res.get("extra") or {}
            sev = {"ERROR": "error", "WARNING": "warning"}.get(
                str(extra.get("severity", "")).upper(), "info")
            start = res.get("start") or {}
            diags.append(make_obs("semgrep", "code.%s.security" % lang, sev,
                                  extra.get("message", res.get("check_id", "")),
                                  proj.rel(path), start.get("line"),
                                  start.get("col"), res.get("check_id"),
                                  extra.get("lines", "")))
    started_t = started
    for d in diags:
        ctx.add(d)
    if status == "ok":
        hit = {d["component"] for d in diags}
        for lang in langs:
            comp = "code.%s.security" % lang
            if comp not in hit:
                ctx.add(make_probe("semgrep", comp,
                                   "semgrep (local rules %s): no findings for %s"
                                   % (os.path.basename(rules), lang)))
    ctx.record("semgrep", "semgrep", langs, status,
               sum(len(proj.files[x]) for x in langs), time.time() - started_t,
               "rules: %s" % rules + ("; semgrep could not read everything: " + clip("; ".join(troubles), 200) if troubles else ""))


# ---------------------------------------------------------------------------
# Valgrind (explicit binary only)
# ---------------------------------------------------------------------------

def run_valgrind(ctx):
    target = ctx.args.valgrind
    if not target:
        return
    proj = ctx.project
    vg = ctx.which("valgrind")
    if not vg:
        ctx.missing_tool("valgrind", ["c", "cpp"], "valgrind not on PATH")
        return
    started = time.time()
    xml_path = os.path.join(ctx.tmpdir, "valgrind.xml")
    cmd = [vg, "--leak-check=full", "--show-leak-kinds=definite,possible",
           "--xml=yes", "--xml-file=" + xml_path, "--error-exitcode=99",
           os.path.abspath(target)] + list(ctx.args.valgrind_args or [])
    r = run_cmd(cmd, ctx.tmpdir, ctx.timeout, ctx.env)
    default_lang = "cpp" if proj.files["cpp"] and not proj.files["c"] else "c"
    diags, status = [], r["status"]
    try:
        tree = ET.parse(xml_path)
    except (ET.ParseError, OSError):
        tree = None
        if status == "ok":
            status = "error"
    if tree is not None:
        for err in tree.getroot().iter("error"):
            kind = err.findtext("kind") or ""
            what = err.findtext("what") or err.findtext("xwhat/text") or kind
            file_rel = line = None
            lang = default_lang
            frames = err.findall("stack/frame")
            ev = []
            for fr in frames:
                fn = fr.findtext("fn") or "?"
                fname = fr.findtext("file")
                fdir = fr.findtext("dir")
                fline = fr.findtext("line")
                ev.append("%s (%s:%s)" % (fn, fname or "?", fline or "?"))
                if file_rel is None and fname and fdir:
                    rel = proj.rel(os.path.join(fdir, fname))
                    if rel:
                        file_rel, line = rel, fline
                        lang = lang_of_path(fname) or default_lang
                        if lang not in ("c", "cpp"):
                            lang = default_lang
            if kind == "Leak_StillReachable":
                sev = "info"
            elif kind.startswith("Leak_Possibly") or kind.startswith("Leak_Indirectly"):
                sev = "warning"
            else:
                sev = "error"
            diags.append(make_obs("valgrind", "code.%s.memory" % lang, sev, what,
                                  file_rel, line, None, kind,
                                  what + " | " + " <- ".join(ev[:4])))
    note = "binary: %s" % target
    if r["status"] == "notfound":
        status, note = "error", "could not start valgrind"
    for d in diags:
        ctx.add(d)
    if status == "ok" and not diags:
        ctx.add(make_probe("valgrind", "code.%s.memory" % default_lang,
                           "valgrind ran %s: no memory errors or leaks"
                           % os.path.basename(target)))
    ctx.record("valgrind", "valgrind", [default_lang], status, 1,
               time.time() - started, note)


# ---------------------------------------------------------------------------
# Minimal LSP client
# ---------------------------------------------------------------------------

def path_to_uri(path):
    from urllib.parse import quote
    return "file://" + quote(os.path.abspath(path))


def uri_to_path(uri):
    from urllib.parse import unquote, urlparse
    if not uri.startswith("file:"):
        return uri
    return unquote(urlparse(uri).path)


class LspClient:
    """JSON-RPC 2.0 over stdio with Content-Length framing."""

    def __init__(self, cmd, cwd, env, settings=None, root=None):
        self.settings = settings or {}
        self.root = root or cwd
        self.messages = queue.Queue()
        self.diagnostics = {}
        self.last_publish = None
        self.quiescent = None
        self.next_id = 0
        self.dead = False
        self.stderr_tail = b""
        self.protocol_errors = 0
        self.proc = subprocess.Popen(
            cmd, cwd=cwd, env=env, stdin=subprocess.PIPE,
            stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            start_new_session=True)
        self._lock = threading.Lock()
        threading.Thread(target=self._read_stdout, daemon=True).start()
        threading.Thread(target=self._read_stderr, daemon=True).start()

    # -- transport ---------------------------------------------------------
    def _read_stdout(self):
        stream = self.proc.stdout
        try:
            while True:
                length = None
                while True:
                    line = stream.readline()
                    if not line:
                        raise EOFError
                    line = line.strip()
                    if not line:
                        if length is not None:
                            break
                        continue
                    name, _, value = line.partition(b":")
                    if name.strip().lower() == b"content-length":
                        try:
                            length = int(value.strip())
                        except ValueError:
                            self.protocol_errors += 1
                            length = None
                    elif not _:
                        self.protocol_errors += 1  # garbage line
                body = b""
                while len(body) < length:
                    chunk = stream.read(length - len(body))
                    if not chunk:
                        raise EOFError
                    body += chunk
                try:
                    self.messages.put(json.loads(body.decode("utf-8", "replace")))
                except ValueError:
                    self.protocol_errors += 1
        except (EOFError, OSError, ValueError):
            pass
        self.messages.put(None)

    def _read_stderr(self):
        try:
            for chunk in iter(lambda: self.proc.stderr.read(4096), b""):
                self.stderr_tail = (self.stderr_tail + chunk)[-8192:]
        except (OSError, ValueError):
            pass

    def send(self, msg):
        if self.dead:
            return False
        body = json.dumps(msg).encode("utf-8")
        data = b"Content-Length: %d\r\n\r\n" % len(body) + body
        try:
            with self._lock:
                self.proc.stdin.write(data)
                self.proc.stdin.flush()
            return True
        except (OSError, ValueError):
            self.dead = True
            return False

    def request(self, method, params):
        self.next_id += 1
        self.send({"jsonrpc": "2.0", "id": self.next_id, "method": method,
                   "params": params})
        return self.next_id

    def notify(self, method, params):
        self.send({"jsonrpc": "2.0", "method": method, "params": params})

    # -- dispatch ----------------------------------------------------------
    def _config_for(self, section):
        if not section:
            return self.settings
        node = self.settings
        for part in section.split("."):
            if isinstance(node, dict) and part in node:
                node = node[part]
            else:
                return {}
        return node

    def _handle(self, msg):
        method = msg.get("method")
        if method and "id" in msg:
            # Request from server: always answer so it never blocks on us.
            result = None
            if method == "workspace/configuration":
                items = (msg.get("params") or {}).get("items") or []
                result = [self._config_for(i.get("section")) for i in items]
            elif method == "workspace/workspaceFolders":
                result = [{"uri": path_to_uri(self.root),
                           "name": os.path.basename(self.root)}]
            self.send({"jsonrpc": "2.0", "id": msg["id"], "result": result})
        elif method == "textDocument/publishDiagnostics":
            p = msg.get("params") or {}
            uri = p.get("uri")
            if uri:
                self.diagnostics[uri] = p.get("diagnostics") or []
                self.last_publish = time.time()
        elif method == "experimental/serverStatus":
            self.quiescent = bool((msg.get("params") or {}).get("quiescent"))

    def pump(self, until, want_id=None):
        """Process messages until deadline; return the response for want_id."""
        while True:
            left = until - time.time()
            if left <= 0:
                return None
            try:
                msg = self.messages.get(timeout=min(left, 0.2))
            except queue.Empty:
                if want_id is None:
                    return None
                continue
            if msg is None:
                self.dead = True
                self.messages.put(None)  # keep EOF visible
                return None
            if want_id is not None and msg.get("id") == want_id and \
                    "method" not in msg:
                return msg
            self._handle(msg)

    def close(self):
        try:
            if not self.dead and self.proc.poll() is None:
                rid = self.request("shutdown", None)
                self.pump(time.time() + 2.0, want_id=rid)
                self.notify("exit", None)
                try:
                    self.proc.wait(timeout=2.0)
                except subprocess.TimeoutExpired:
                    pass
        finally:
            if self.proc.poll() is None:
                kill_tree(self.proc)
                try:
                    self.proc.wait(timeout=2.0)
                except subprocess.TimeoutExpired:
                    pass
            for s in (self.proc.stdin, self.proc.stdout, self.proc.stderr):
                try:
                    s.close()
                except (OSError, ValueError):
                    pass


def run_lsp(cmd, root, files, timeout, env, quiet=2.0, init_options=None,
            settings=None, wait_quiescent=False):
    """Open files in an LSP server and collect publishDiagnostics.

    Returns {"status", "diagnostics": {path: [lsp diagnostic]}, "note",
    "stderr", "opened"}. status is one of ok, partial, timeout, no-response,
    crashed, notfound.
    """
    result = {"status": "ok", "diagnostics": {}, "note": "", "stderr": "",
              "opened": 0}
    start = time.time()
    deadline = start + timeout
    try:
        client = LspClient(cmd, root, env, settings=settings, root=root)
    except (FileNotFoundError, PermissionError):
        result["status"] = "notfound"
        return result
    except OSError as exc:
        result["status"] = "crashed"
        result["note"] = str(exc)
        return result
    try:
        rid = client.request("initialize", {
            "processId": os.getpid(),
            "clientInfo": {"name": "meridian-diag", "version": "1"},
            "rootUri": path_to_uri(root),
            "rootPath": root,
            "workspaceFolders": [{"uri": path_to_uri(root),
                                  "name": os.path.basename(root)}],
            "initializationOptions": init_options or {},
            "capabilities": {
                "textDocument": {
                    "publishDiagnostics": {"relatedInformation": False,
                                           "versionSupport": False},
                    "synchronization": {"didSave": False},
                },
                "workspace": {"configuration": True, "workspaceFolders": True},
                "window": {"workDoneProgress": True},
                "experimental": {"serverStatusNotification": True},
            },
        })
        resp = client.pump(deadline, want_id=rid)
        if resp is None:
            result["status"] = "crashed" if client.dead else "no-response"
            result["note"] = "server did not answer initialize"
            return result
        if "error" in resp:
            result["status"] = "crashed"
            result["note"] = "initialize error: %s" % clip(json.dumps(resp["error"]), 200)
            return result
        client.notify("initialized", {})
        opened = []
        for f in files:
            lid = LSP_LANGUAGE_ID.get(os.path.splitext(f)[1].lower())
            if not lid:
                continue
            try:
                if os.path.getsize(f) > MAX_FILE_BYTES:
                    continue
                with open(f, encoding="utf-8", errors="replace") as fh:
                    text = fh.read()
            except OSError:
                continue
            client.notify("textDocument/didOpen", {"textDocument": {
                "uri": path_to_uri(f), "languageId": lid, "version": 1,
                "text": text}})
            opened.append(path_to_uri(f))
        result["opened"] = len(opened)
        opened_at = time.time()
        while time.time() < deadline and not client.dead:
            client.pump(min(deadline, time.time() + 0.25))
            last = client.last_publish
            all_in = all(u in client.diagnostics for u in opened)
            quiet_ok = last is not None and time.time() - last >= quiet
            if wait_quiescent and client.quiescent is False:
                continue
            # some servers send nothing for a clean file: do not wait out the whole time for them, and do not call it clean either
            if not all_in and last is not None and time.time() - last >= quiet * 8:
                break
            if all_in and (quiet_ok or not opened) and \
                    time.time() - opened_at >= min(quiet, 0.5):
                break
        got = {u for u in opened if u in client.diagnostics}
        if client.dead and len(got) < len(opened):
            result["status"] = "crashed"
            result["note"] = "server exited before publishing all diagnostics"
        elif len(got) < len(opened):
            result["status"] = "partial" if got else "timeout"
            result["note"] = "diagnostics received for %d of %d files" % (
                len(got), len(opened))
        result["diagnostics"] = {uri_to_path(u): d
                                 for u, d in client.diagnostics.items()}
        if client.protocol_errors:
            result["note"] = (result["note"] + " protocol errors: %d"
                              % client.protocol_errors).strip()
        return result
    finally:
        client.close()
        result["stderr"] = client.stderr_tail.decode("utf-8", "replace")


LSP_SEV = {1: "error", 2: "warning", 3: "info", 4: "info"}


def lsp_servers(ctx):
    """Server table: id -> (languages, command, kwargs)."""
    proj = ctx.project
    lsp_tmp = os.path.join(ctx.tmpdir, "lsp")
    fallback = ["-I" + d for d in proj.include_dirs()]
    ra_settings = {
        "checkOnSave": False,
        "check": {"command": "check"},
        "cargo": {"buildScripts": {"enable": False},
                  "targetDir": os.path.join(lsp_tmp, "ra-target")},
        "procMacro": {"enable": False},
        "cachePriming": {"enable": False},
    }
    return {
        "clangd": (("c", "cpp"), ["clangd", "--background-index=false",
                                  "--log=error", "--pch-storage=memory"],
                   {"init_options": {"fallbackFlags": fallback}}),
        "pyright": (("python",), ["pyright-langserver", "--stdio"],
                    {"settings": {"python": {"analysis": {
                        "diagnosticMode": "openFilesOnly"}}}}),
        "tsserver": (("js", "ts"), ["typescript-language-server", "--stdio"], {}),
        "rust-analyzer": (("rust",), ["rust-analyzer"],
                          {"init_options": ra_settings,
                           "settings": {"rust-analyzer": ra_settings},
                           "wait_quiescent": True, "quiet": 3.0}),
        "gopls": (("go",), ["gopls", "serve"], {}),
        "jdtls": (("java",), ["jdtls", "-data", os.path.join(lsp_tmp, "jdtls")],
                  {"quiet": 4.0}),
    }


def run_lsp_servers(ctx):
    proj = ctx.project
    servers = lsp_servers(ctx)
    servers.update(ctx.lsp_overrides)
    for sid, (langs, cmd, kw) in servers.items():
        langs_here = [lang for lang in langs if proj.files.get(lang)]
        if not langs_here or not ctx.wanted(sid):
            continue
        skipped_files = []
        skip_note = ""
        if sid == "clangd" and "compile_commands.json" not in proj.markers:
            # clangd's host fallback flags are not a valid Android NDK build
            # context. Do not flood users with cascading JNI type errors.
            all_files = []
            for lang in langs_here:
                all_files.extend(proj.files[lang])
            skipped_files = [f for f in all_files if needs_android_native_context(f)]
            if skipped_files:
                files_remaining = [f for f in all_files if f not in skipped_files]
                if not files_remaining:
                    if "android-ndk-context" not in ctx.missing:
                        ctx.missing_tool("android-ndk-context", langs_here,
                                         "clangd needs Android compile commands for JNI/native source files.")
                    ctx.record(sid, "lsp:%s" % sid, langs_here, "skipped",
                              len(skipped_files), note="Android JNI/native files skipped: "
                              "no compile_commands.json to supply target/sysroot flags.")
                    continue
                skip_note = ("Skipped %d Android JNI/native file(s): no compile_commands.json "
                             "was available to provide target/sysroot flags." % len(skipped_files))
                langs_here = [lang for lang in langs_here
                             if any(f in files_remaining for f in proj.files[lang])]
        if sid == "jdtls" and has_android_java_import(proj.files["java"]):
            android_build_markers = ("build.gradle", "build.gradle.kts", "pom.xml", ".classpath")
            if not any(m in proj.markers for m in android_build_markers):
                if "android-build-context" not in ctx.missing:
                    ctx.missing_tool("android-build-context", ["java"],
                                     "JDTLS needs Android SDK/project classpath metadata; none was found.")
                ctx.record(sid, "lsp:%s" % sid, langs_here, "skipped",
                          len(proj.files["java"]), note="Android Java files skipped: no build/classpath metadata.")
                continue
        exe = ctx.which(cmd[0]) if not os.path.isabs(cmd[0]) else (
            cmd[0] if os.access(cmd[0], os.X_OK) else None)
        if not exe:
            ctx.missing_tool(sid, langs_here, "%s not on PATH" % cmd[0])
            continue
        files = []
        for lang in langs_here:
            files += proj.files[lang]
        if skipped_files:
            files = [f for f in files if f not in skipped_files]
        all_n = len(files)
        files = files[:ctx.args.lsp_max_files]
        source = "lsp:%s" % sid
        started = time.time()
        os.makedirs(os.path.join(ctx.tmpdir, "lsp"), exist_ok=True)
        res = run_lsp([exe] + cmd[1:], proj.folder, files, ctx.timeout, ctx.env,
                      **kw)
        diags = []
        for path, items in res["diagnostics"].items():
            rel = proj.rel(path)
            lang = lang_of_path(path) or langs_here[0]
            if lang in ("c",) and "cpp" in langs_here and path.endswith(".h"):
                lang = "cpp"
            for d in items:
                sev = LSP_SEV.get(d.get("severity") or 1, "warning")
                code = d.get("code")
                if isinstance(code, dict):
                    code = code.get("value")
                msg = d.get("message", "")
                if lang in ("c", "cpp"):
                    msg = suggest_c_name(msg)
                if sid == "pyright" and code is None and sev == "error":
                    # Pyright reports parse errors without a rule code.
                    comp = "import" if IMPORT_RE.search(msg) else "syntax"
                else:
                    comp = classify(lang, msg, code,
                                    "type" if sev == "error" else "lint")
                rng = (d.get("range") or {}).get("start") or {}
                line = rng.get("line")
                col = rng.get("character")
                diags.append(make_obs(
                    source, "code.%s.%s" % (lang, comp), sev, msg, rel,
                    line + 1 if isinstance(line, int) else None,
                    col + 1 if isinstance(col, int) else None,
                    code, "%s:%s: [%s] %s" % (rel, (line or 0) + 1,
                                              d.get("source") or sid, msg)))
        toolchain = ctx.report_toolchain(source, res["stderr"], langs_here[0])
        status = res["status"]
        if toolchain and status == "ok":
            status = "error"
        if status == "ok" and res["opened"] < all_n:
            status = "partial"
            res["note"] = (res["note"] + " %d of %d files were opened" % (res["opened"], all_n)).strip()
        for d in diags:
            ctx.add(d)
        if status == "ok":
            hit = {d["component"] for d in diags}
            for lang in langs_here:
                for comp in ("syntax", "type", "import"):
                    c = "code.%s.%s" % (lang, comp)
                    if c not in hit:
                        ctx.add(make_probe(source, c, "%s checked %d file(s): "
                                           "no %s problems reported"
                                           % (sid, res["opened"], comp)))
        note = res["note"]
        if skip_note:
            note = (note + "; " if note else "") + skip_note
        if status != "ok" and res["stderr"].strip():
            note = (note + " | stderr: " + clip(res["stderr"].strip()
                                                .splitlines()[-1], 160)).strip(" |")
        ctx.record(sid, source, langs_here, status, res["opened"],
                   time.time() - started, note)


# ---------------------------------------------------------------------------
# Orchestration
# ---------------------------------------------------------------------------

def analyze(folder, timeout=DEFAULT_TIMEOUT, only=None, valgrind=None,
            valgrind_args=None, semgrep_rules=None, lsp_max_files=LSP_MAX_FILES,
            lsp_overrides=None):
    """Run all available analysers on folder and return the result dict."""
    args = argparse.Namespace(valgrind=valgrind, valgrind_args=valgrind_args or [],
                              semgrep_rules=semgrep_rules,
                              lsp_max_files=lsp_max_files)
    if not os.path.isdir(folder):
        raise NotADirectoryError(folder)
    proj = Project(folder)
    only_set = set(only) if only else None
    tmpdir = tempfile.mkdtemp(prefix="meridian-diag-")
    try:
        ctx = Context(proj, timeout, only_set, tmpdir, args)
        ctx.lsp_overrides = lsp_overrides or {}
        for step in (run_c_family, run_python, run_js, run_shell, run_go,
                     run_rust, run_java, run_semgrep, run_valgrind,
                     run_lsp_servers):
            try:
                step(ctx)
            except Exception as exc:  # one broken runner must not stop the rest
                ctx.record(step.__name__, "", [], "error",
                           note="internal error: %s: %s" % (type(exc).__name__, exc))
        # Languages that nothing could analyse at all: report the toolchain.
        langs = proj.languages()
        covered = set()
        for d in ctx.details:
            # A skipped analyzer still represents an attempted capability with
            # an explicit reason (e.g. Android sources need SDK/NDK context).
            # Do not convert that into a misleading "no analyser installed"
            # warning; only completely missing coverage earns that warning.
            if d["status"] != "missing":
                covered.update(d["languages"])
        if not only_set:
            for lang in langs:
                if lang in LANG_PKG and lang not in covered and proj.files.get(lang):
                    pkg = LANG_PKG[lang]
                    ctx.add(make_obs(
                        "diag:coverage", "pkg.%s" % pkg, "warning",
                        "No analyser for %s is installed; install it in Termux "
                        "with: pkg install %s" % (lang, {
                            "node": "nodejs", "go": "golang",
                            "java": "openjdk-17"}.get(pkg, pkg)),
                        evidence="%d %s file(s) not checked"
                        % (len(proj.files[lang]), lang)))
        return {
            "folder": proj.folder,
            "languages": langs,
            "file_counts": proj.file_counts(),
            "files_truncated": proj.truncated,
            "tools_ran": ctx.ran,
            "tools_missing": ctx.missing,
            "tool_details": ctx.details,
            "observations": ctx.observations,
        }
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)


def summary_text(res):
    obs = res["observations"]
    diags = [o for o in obs if o["kind"] == "diagnostic"]
    probes = [o for o in obs if o["kind"] == "probe"]
    out = ["Folder: %s" % res["folder"],
           "Languages: %s" % (", ".join(res["languages"]) or "none detected"),
           "Tools ran: %s" % (", ".join(res["tools_ran"]) or "none"),
           "Tools missing: %s" % (", ".join(res["tools_missing"]) or "none")]
    bad = [d for d in res["tool_details"] if d["status"] not in ("ok", "missing")]
    for d in bad:
        out.append("  note: %s %s %s" % (d["tool"], d["status"], d["note"]))
    counts = {}
    for d in diags:
        counts[d["severity"]] = counts.get(d["severity"], 0) + 1
    out.append("Problems: %d error, %d warning, %d info; %d clean checks"
               % (counts.get("error", 0), counts.get("warning", 0),
                  counts.get("info", 0), len(probes)))
    order = {"error": 0, "warning": 1, "info": 2}
    shown = sorted(diags, key=lambda d: (order[d["severity"]], d["file"] or "",
                                         d["line"] or 0))
    for d in shown[:25]:
        loc = d["file"] or "-"
        if d["line"]:
            loc += ":%d" % d["line"]
        out.append("  %-7s %-22s %s  %s  [%s]" % (
            d["severity"], d["component"], loc, d["message"][:140], d["source"]))
    if len(shown) > 25:
        out.append("  ... %d more (use --json)" % (len(shown) - 25))
    return "\n".join(out)


def main(argv=None):
    p = argparse.ArgumentParser(
        description="Run installed analysers read-only on a project folder.")
    p.add_argument("folder")
    p.add_argument("--json", action="store_true", help="print JSON result")
    p.add_argument("--timeout", type=int, default=DEFAULT_TIMEOUT,
                   help="seconds per tool (default %d)" % DEFAULT_TIMEOUT)
    p.add_argument("--only", default="",
                   help="comma list of tool ids: " + ",".join(TOOL_IDS))
    p.add_argument("--valgrind", metavar="BINARY",
                   help="run this binary under valgrind (never done by default)")
    p.add_argument("--valgrind-args", nargs=argparse.REMAINDER, default=[],
                   help="arguments for the valgrind target (must be last)")
    p.add_argument("--semgrep-rules", metavar="PATH",
                   help="local semgrep rules file or folder")
    p.add_argument("--lsp-max-files", type=int, default=LSP_MAX_FILES)
    a = p.parse_args(argv)
    only = [t.strip() for t in a.only.split(",") if t.strip()]
    unknown = [t for t in only if t not in TOOL_IDS]
    if unknown:
        p.error("unknown tool id(s): %s" % ", ".join(unknown))
    if a.semgrep_rules and not os.path.exists(a.semgrep_rules):
        p.error("--semgrep-rules must be an existing local path")
    if a.valgrind and not os.path.isfile(a.valgrind):
        p.error("--valgrind binary not found: %s" % a.valgrind)
    if not os.path.isdir(a.folder):
        p.error("not a folder: %s" % a.folder)
    res = analyze(a.folder, timeout=a.timeout, only=only, valgrind=a.valgrind,
                  valgrind_args=a.valgrind_args, semgrep_rules=a.semgrep_rules,
                  lsp_max_files=a.lsp_max_files)
    if a.json:
        json.dump(res, sys.stdout, indent=1)
        sys.stdout.write("\n")
    else:
        print(summary_text(res))
    return 0


if __name__ == "__main__":
    sys.exit(main())
