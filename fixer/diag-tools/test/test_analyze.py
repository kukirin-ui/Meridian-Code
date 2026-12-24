#!/usr/bin/env python3
"""Tests for analyze.py.

Run from the repo root:
  node tools/check/test_stations.js fixer/diag-tools

Fixture projects with real broken code are created in a temp dir and run
through the real tools that are installed. Tests for tools that are not
installed are skipped (and say so). The LSP client is exercised against
fake_lsp_server.py in this folder.
"""

import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import textwrap
import time
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
DIAG = os.path.join(os.path.dirname(HERE), "script")
sys.path.insert(0, DIAG)

import analyze  # noqa: E402

FAKE_LSP = os.path.join(HERE, "fake_lsp_server.py")
ANALYZE = os.path.join(DIAG, "analyze.py")
OBS_KEYS = {"source", "component", "kind", "ok", "severity", "file", "line",
            "col", "code", "message", "evidence", "ts"}


def write(root, rel, text, mode=None):
    path = os.path.join(root, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as fh:
        fh.write(textwrap.dedent(text).lstrip("\n"))
    if mode:
        os.chmod(path, mode)
    return path


def tree_digest(root):
    """Hash of every path, mode and content under root (detects any write)."""
    h = hashlib.sha256()
    for d, dirs, files in os.walk(root):
        dirs.sort()
        for name in sorted(dirs + files):
            p = os.path.join(d, name)
            st = os.lstat(p)
            h.update(os.path.relpath(p, root).encode())
            h.update(str(st.st_mode).encode())
            if os.path.isfile(p) and not os.path.islink(p):
                with open(p, "rb") as fh:
                    h.update(fh.read())
    return h.hexdigest()


def make_broken_project(root):
    write(root, "c/missing_header.c", """
        #include <stdio.h>
        #include "meridian_config.h"
        int main(void) { return 0; }
        """)
    write(root, "c/typo.c", """
        #include <stdio.h>
        int main(void) {
            prinft("hello\\n");
            return 0;
        }
        """)
    write(root, "py/bad_syntax.py", """
        def broken(:
            return 1
        """)
    write(root, "py/missing_import.py", """
        import os
        import meridian_not_installed_xyz
        print(os.name, meridian_not_installed_xyz)
        """)
    write(root, "py/guarded.py", """
        try:
            import another_missing_mod_xyz
        except ImportError:
            another_missing_mod_xyz = None
        """)
    write(root, "py/uses_local.py", """
        import missing_import
        """)
    write(root, "js/bad.js", """
        function a( {
          return 1;
        }
        """)
    write(root, "js/imports.js", """
        const fs = require("fs");
        const x = require("./does_not_exist");
        module.exports = { fs, x };
        """)
    write(root, "sh/bad.sh", """
        #!/bin/bash
        if [ 1 -eq 1 ]; then
          echo hi
        """)
    write(root, "sh/runme", """
        #!/bin/sh
        for x in 1 2; do
          echo $x
        """, mode=0o755)


def by(result, **kw):
    out = []
    for o in result["observations"]:
        if all((o.get(k) == v) if not callable(v) else v(o.get(k))
               for k, v in kw.items()):
            out.append(o)
    return out


class BrokenProjectTest(unittest.TestCase):
    """Runs the analyzer once on a fixture full of real errors."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp(prefix="diag-test-")
        cls.proj = os.path.join(cls.tmp, "proj")
        make_broken_project(cls.proj)
        cls.before = tree_digest(cls.proj)
        # LSP servers are skipped here (tested separately) to keep it fast.
        only = ["clang", "gcc", "clang-analyze", "py-compile", "py-imports",
                "ruff", "node-check", "js-imports", "eslint", "bash-n",
                "shellcheck"]
        cls.res = analyze.analyze(cls.proj, timeout=60, only=only)
        cls.after = tree_digest(cls.proj)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_contract_shape(self):
        res = self.res
        for key in ("folder", "languages", "tools_ran", "tools_missing",
                    "observations"):
            self.assertIn(key, res)
        self.assertTrue(res["observations"])
        for o in res["observations"]:
            self.assertEqual(set(o), OBS_KEYS, o)
            self.assertIn(o["kind"], ("diagnostic", "probe"))
            self.assertIn(o["severity"], ("error", "warning", "info"))
            self.assertEqual(o["ok"], o["kind"] == "probe")
            self.assertLessEqual(len(o["evidence"]), 300)
            self.assertIsInstance(o["ts"], int)
            self.assertTrue(o["component"].startswith(("code.", "pkg.")))
            if o["component"].startswith("code."):
                lang = o["component"].split(".")[1]
                self.assertIn(lang, analyze.LANGS)
            if o["file"] is not None:
                self.assertFalse(os.path.isabs(o["file"]), o)

    def test_languages(self):
        self.assertEqual(set(self.res["languages"]), {"c", "python", "js", "shell"})

    def test_read_only(self):
        self.assertEqual(self.before, self.after, "analyzer modified the project")

    @unittest.skipUnless(shutil.which("clang") or shutil.which("gcc"), "no C compiler")
    def test_c_missing_header(self):
        hits = by(self.res, component="code.c.import",
                  file=os.path.join("c", "missing_header.c"))
        self.assertTrue(hits, self.res["observations"])
        self.assertEqual(hits[0]["severity"], "error")
        self.assertEqual(hits[0]["line"], 2)
        self.assertIn("meridian_config.h", hits[0]["message"])

    @unittest.skipUnless(shutil.which("clang") or shutil.which("gcc"), "no C compiler")
    def test_c_misspelt_printf(self):
        hits = by(self.res, component="code.c.syntax",
                  file=os.path.join("c", "typo.c"))
        self.assertTrue(hits)
        self.assertEqual(hits[0]["line"], 3)
        self.assertIn("prinft", hits[0]["message"])
        self.assertIn("printf", hits[0]["message"].replace("prinft", ""))

    def test_python_syntax(self):
        hits = by(self.res, component="code.python.syntax",
                  source="compiler:python3")
        self.assertEqual(len(hits), 1)
        self.assertEqual(hits[0]["file"], os.path.join("py", "bad_syntax.py"))
        self.assertEqual(hits[0]["line"], 1)
        self.assertIn("SyntaxError", hits[0]["message"])

    def test_python_missing_import(self):
        hits = by(self.res, component="code.python.import",
                  source="import-check:python3")
        mods = {h["message"]: h for h in hits}
        main = [h for h in hits if "meridian_not_installed_xyz" in h["message"]]
        self.assertEqual(len(main), 1, mods)
        self.assertEqual(main[0]["severity"], "error")
        self.assertIn("ModuleNotFoundError", main[0]["message"])
        self.assertEqual(main[0]["line"], 2)
        guarded = [h for h in hits if "another_missing_mod_xyz" in h["message"]]
        self.assertEqual(guarded[0]["severity"], "warning")
        # "import missing_import" refers to a module inside the project.
        self.assertFalse([h for h in hits if "'missing_import'" in h["message"]])
        self.assertFalse([h for h in hits if "'os'" in h["message"]])

    @unittest.skipUnless(shutil.which("node"), "node not installed")
    def test_js_syntax(self):
        hits = by(self.res, component="code.js.syntax", source="compiler:node")
        self.assertEqual(len(hits), 1)
        self.assertEqual(hits[0]["file"], os.path.join("js", "bad.js"))
        self.assertIn("SyntaxError", hits[0]["message"])
        self.assertIsNotNone(hits[0]["line"])

    def test_js_missing_relative_import(self):
        hits = by(self.res, component="code.js.import")
        self.assertEqual(len(hits), 1, hits)
        self.assertIn("does_not_exist", hits[0]["message"])
        self.assertEqual(hits[0]["line"], 2)

    @unittest.skipUnless(shutil.which("bash"), "bash not installed")
    def test_shell_syntax(self):
        hits = by(self.res, component="code.shell.syntax", source="compiler:bash")
        files = sorted(h["file"] for h in hits)
        self.assertEqual(files, [os.path.join("sh", "bad.sh"),
                                 os.path.join("sh", "runme")])
        for h in hits:
            self.assertIn("syntax error", h["message"])
            self.assertIsInstance(h["line"], int)

    @unittest.skipUnless(shutil.which("ruff"), "ruff not installed")
    def test_ruff(self):
        self.assertIn("ruff", self.res["tools_ran"])
        syn = by(self.res, source="lint:ruff", component="code.python.syntax")
        self.assertTrue(syn)

    @unittest.skipUnless(shutil.which("eslint"), "eslint not installed")
    def test_eslint(self):
        self.assertIn("eslint", self.res["tools_ran"])
        self.assertTrue(by(self.res, source="lint:eslint",
                           component="code.js.syntax"))

    def test_missing_tools_listed(self):
        for tool in ("shellcheck",):
            if not shutil.which(tool):
                self.assertIn(tool, self.res["tools_missing"])

    def test_no_clean_probe_for_broken_parts(self):
        probes = by(self.res, kind="probe")
        broken = {o["component"] for o in self.res["observations"]
                  if o["kind"] == "diagnostic"}
        for p in probes:
            same_src = by(self.res, kind="diagnostic", source=p["source"],
                          component=p["component"])
            self.assertFalse(same_src, p)
        self.assertIn("code.c.syntax", broken)


class CleanProjectTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="diag-clean-")
        write(self.tmp, "ok.py", "import os\nprint(os.sep)\n")
        write(self.tmp, "ok.c", '#include <stdio.h>\nint main(void){puts("x");return 0;}\n')
        write(self.tmp, "ok.sh", "#!/bin/sh\necho ok\n")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_probes_for_clean_code(self):
        res = analyze.analyze(self.tmp, timeout=60,
                              only=["py-compile", "py-imports", "clang", "bash-n"])
        diags = by(res, kind="diagnostic")
        self.assertEqual(diags, [])
        comps = {(p["source"], p["component"]) for p in by(res, kind="probe")}
        self.assertIn(("compiler:python3", "code.python.syntax"), comps)
        self.assertIn(("import-check:python3", "code.python.import"), comps)
        self.assertIn(("compiler:bash", "code.shell.syntax"), comps)
        if shutil.which("clang"):
            self.assertIn(("compiler:clang", "code.c.syntax"), comps)
            self.assertIn(("compiler:clang", "code.c.import"), comps)
        for p in by(res, kind="probe"):
            self.assertTrue(p["ok"])

    def test_missing_toolchain_reported_as_pkg(self):
        # PATH with only python3: the C and shell files cannot be analysed.
        bindir = os.path.join(self.tmp, "_bin")
        os.makedirs(bindir)
        os.symlink(sys.executable, os.path.join(bindir, "python3"))
        old = os.environ["PATH"]
        os.environ["PATH"] = bindir
        try:
            res = analyze.analyze(self.tmp, timeout=30)
        finally:
            os.environ["PATH"] = old
        self.assertIn("clang", res["tools_missing"])
        self.assertIn("bash-n", res["tools_missing"])
        pkgs = {o["component"] for o in by(res, kind="diagnostic")}
        self.assertIn("pkg.clang", pkgs)
        self.assertIn("pkg.bash", pkgs)
        self.assertIn("py-compile", res["tools_ran"])


FAKE_ESLINT = """#!/bin/sh
# a stand-in ESLint of one major version: --version says it; the other version's no-config flag is refused the way
# the real CLI refuses it (a message on stderr, exit 2, no report); otherwise one report for the file it is given
case "$1" in --version) echo "v$ESLINT_MAJOR.0.0"; exit 0;; esac
for a in "$@"; do
  if [ "$ESLINT_MAJOR" -ge 9 ] && [ "$a" = "--no-eslintrc" ]; then echo "Invalid option '--no-eslintrc'" >&2; exit 2; fi
  if [ "$ESLINT_MAJOR" -lt 9 ] && [ "$a" = "--no-config-lookup" ]; then echo "Invalid option '--no-config-lookup'" >&2; exit 2; fi
done
for a in "$@"; do f="$a"; done
printf '[{"filePath":"%s","messages":[{"ruleId":"no-unused-vars","severity":1,"message":"x is never used","line":1,"column":5}]}]' "$PWD/$f"
exit 1
"""


class EslintVersionTest(unittest.TestCase):
    """A project with no ESLint config: ESLint 9 takes --no-config-lookup, ESLint 8 --no-eslintrc. The wrong flag
    gives no report at all, which must never read as a clean file (ported from engineering/core-audit-completion)."""

    def run_with(self, major):
        tmp = tempfile.mkdtemp(prefix="eslint-")
        try:
            write(tmp, "a.js", "var x = 1;\n")
            bindir = os.path.join(tmp, "_bin")
            write(tmp, "_bin/eslint", FAKE_ESLINT, 0o755)
            os.symlink(sys.executable, os.path.join(bindir, "python3"))
            old_path, old_major = os.environ["PATH"], os.environ.get("ESLINT_MAJOR")
            os.environ["PATH"] = bindir + os.pathsep + "/usr/bin" + os.pathsep + "/bin"
            os.environ["ESLINT_MAJOR"] = str(major)
            try:
                return analyze.analyze(tmp, timeout=30)
            finally:
                os.environ["PATH"] = old_path
                if old_major is None:
                    os.environ.pop("ESLINT_MAJOR", None)
                else:
                    os.environ["ESLINT_MAJOR"] = old_major
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    def test_eslint_8_and_9(self):
        for major in (8, 9):
            res = self.run_with(major)
            self.assertIn("eslint", res["tools_ran"], "ESLint %d ran" % major)
            self.assertTrue(by(res, source="lint:eslint", code="no-unused-vars"),
                            "ESLint %d reported the unused variable" % major)


class ToolchainDetectionTest(unittest.TestCase):
    def test_patterns(self):
        d = analyze.detect_missing_toolchain
        self.assertEqual(d("/usr/bin/env: 'node': No such file or directory"), ["node"])
        self.assertEqual(d("error: Unknown binary 'rust-analyzer' in toolchain"),
                         ["rust-analyzer"])
        self.assertEqual(d("error: linker `cc` not found"), ["clang"])
        self.assertEqual(d("sh: 1: clang: not found"), ["clang"])
        self.assertEqual(d("all good"), [])

    def test_classify(self):
        c = analyze.classify
        self.assertEqual(c("c", "fatal error: foo.h: No such file or directory"), "import")
        self.assertEqual(c("python", "ModuleNotFoundError: No module named 'x'"), "import")
        self.assertEqual(c("c", "implicit declaration of function 'prinft'"), "syntax")
        self.assertEqual(c("c", "Potential leak of memory pointed to by 'p'"), "memory")
        self.assertEqual(c("rust", "x", "E0432"), "import")
        self.assertEqual(c("python", "x", "reportAttributeAccessIssue", "lint"), "type")
        s = analyze.suggest_c_name("implicit declaration of function 'prinft'")
        self.assertIn("did you mean 'printf'", s)


class FakeLspTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="diag-lsp-")
        self.good = write(self.tmp, "good.c", "int main(void){return 0;}\n")
        self.bad = write(self.tmp, "bad.c", "int main(void){\n  return BROKEN;\n}\n")
        self.hdr = write(self.tmp, "hdr.c", '#include "nosuchheader.h"\n')
        self.log = os.path.join(self.tmp, "lsp.log")
        self.env = dict(os.environ)

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def cmd(self, mode):
        return [sys.executable, FAKE_LSP, mode, self.log]

    def logged_methods(self):
        if not os.path.exists(self.log):
            return []
        with open(self.log) as fh:
            return [json.loads(x).get("method") for x in fh]

    def test_normal_session(self):
        files = [self.good, self.bad, self.hdr]
        res = analyze.run_lsp(self.cmd("normal"), self.tmp, files, 15,
                              self.env, quiet=0.5)
        self.assertEqual(res["status"], "ok", res)
        self.assertEqual(res["opened"], 3)
        diags = {os.path.basename(k): v for k, v in res["diagnostics"].items()}
        self.assertEqual(diags["good.c"], [])
        self.assertEqual(diags["bad.c"][0]["range"]["start"]["line"], 1)
        methods = self.logged_methods()
        self.assertEqual(methods[0], "initialize")
        self.assertEqual(methods[1], "initialized")
        self.assertEqual(methods.count("textDocument/didOpen"), 3)
        self.assertIn("shutdown", methods)
        self.assertEqual(methods[-1], "exit")
        # Answers to the server's workspace/configuration requests (no method).
        self.assertEqual(methods.count(None), 3)

    def test_noisy_framing(self):
        res = analyze.run_lsp(self.cmd("noisy"), self.tmp, [self.bad], 15,
                              self.env, quiet=0.5)
        self.assertEqual(res["status"], "ok", res)
        self.assertEqual(len(next(iter(res["diagnostics"].values()))), 1)
        self.assertIn("protocol errors", res["note"])

    def test_silent_server_times_out(self):
        t0 = time.time()
        res = analyze.run_lsp(self.cmd("silent"), self.tmp, [self.bad], 2,
                              self.env, quiet=0.5)
        self.assertEqual(res["status"], "no-response")
        self.assertLess(time.time() - t0, 10)

    def test_crashing_server(self):
        t0 = time.time()
        res = analyze.run_lsp(self.cmd("crash"), self.tmp, [self.bad], 10,
                              self.env, quiet=0.5)
        self.assertEqual(res["status"], "crashed")
        self.assertLess(time.time() - t0, 8)

    def test_server_ignoring_shutdown_is_killed(self):
        t0 = time.time()
        res = analyze.run_lsp(self.cmd("noclose"), self.tmp, [self.bad], 15,
                              self.env, quiet=0.5)
        self.assertEqual(res["status"], "ok")
        self.assertLess(time.time() - t0, 12)

    def test_missing_server_binary(self):
        res = analyze.run_lsp(["/nonexistent/lsp-server"], self.tmp, [self.bad],
                              5, self.env)
        self.assertEqual(res["status"], "notfound")

    def test_integration_as_clangd(self):
        """Full analyze() with the fake server standing in for clangd."""
        override = {"clangd": (("c", "cpp"), self.cmd("normal"), {"quiet": 0.5})}
        res = analyze.analyze(self.tmp, timeout=15, only=["clangd"],
                              lsp_overrides=override)
        self.assertIn("clangd", res["tools_ran"])
        diags = by(res, kind="diagnostic", source="lsp:clangd")
        comps = {(d["file"], d["component"], d["line"], d["col"]) for d in diags}
        self.assertIn(("bad.c", "code.c.syntax", 2, 10), comps)
        self.assertIn(("hdr.c", "code.c.import", 1, 1), comps)
        codes = {d["code"] for d in diags}
        self.assertEqual(codes, {"fake-001", "pp_file_not_found"})
        probes = {p["component"] for p in by(res, kind="probe", source="lsp:clangd")}
        self.assertEqual(probes, {"code.c.type"})

    def test_integration_silent_server_recorded(self):
        override = {"clangd": (("c", "cpp"), self.cmd("silent"), {"quiet": 0.5})}
        res = analyze.analyze(self.tmp, timeout=2, only=["clangd"],
                              lsp_overrides=override)
        det = [d for d in res["tool_details"] if d["tool"] == "clangd"][0]
        self.assertEqual(det["status"], "no-response")
        self.assertFalse(by(res, kind="probe"))


class FakeSemgrepTest(unittest.TestCase):
    """semgrep is not installed here: a fake binary checks the arguments we
    pass (local config, --metrics=off) and returns semgrep-style JSON."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="diag-sg-")
        self.proj = os.path.join(self.tmp, "proj")
        write(self.proj, "app.py", "import os\nos.system(input())\n")
        self.rules = write(self.tmp, "rules.yml", "rules: []\n")
        self.bindir = os.path.join(self.tmp, "bin")
        self.argfile = os.path.join(self.tmp, "args.json")
        write(self.bindir, "semgrep", """
            #!%s
            import json, sys
            json.dump(sys.argv[1:], open(%r, "w"))
            print(json.dumps({"results": [{
                "check_id": "local.os-system", "path": %r,
                "start": {"line": 2, "col": 1},
                "extra": {"message": "os.system with user input", "severity": "ERROR",
                          "lines": "os.system(input())"}}]}))
            """ % (sys.executable, self.argfile, os.path.join(self.proj, "app.py")),
              mode=0o755)

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def run_with_fake(self, rules):
        old = os.environ["PATH"]
        os.environ["PATH"] = self.bindir + os.pathsep + old
        try:
            return analyze.analyze(self.proj, timeout=20, only=["semgrep"],
                                   semgrep_rules=rules)
        finally:
            os.environ["PATH"] = old

    def test_local_rules(self):
        res = self.run_with_fake(self.rules)
        with open(self.argfile) as fh:
            args = json.load(fh)
        self.assertIn("--metrics=off", args)
        self.assertEqual(args[args.index("--config") + 1], self.rules)
        hits = by(res, source="semgrep", component="code.python.security")
        self.assertEqual(len(hits), 1)
        self.assertEqual((hits[0]["file"], hits[0]["line"], hits[0]["severity"]),
                         ("app.py", 2, "error"))

    def test_registry_never_used(self):
        res = self.run_with_fake("p/python")  # not a local path
        self.assertFalse(os.path.exists(self.argfile))
        det = [d for d in res["tool_details"] if d["tool"] == "semgrep"][0]
        self.assertEqual(det["status"], "skipped")


@unittest.skipUnless(shutil.which("valgrind") and (shutil.which("clang") or
                                                    shutil.which("gcc")),
                     "valgrind or C compiler missing")
class ValgrindTest(unittest.TestCase):
    def test_leak_and_invalid_read(self):
        tmp = tempfile.mkdtemp(prefix="diag-vg-")
        try:
            src = write(tmp, "proj/leak.c", """
                #include <stdlib.h>
                int main(void) {
                    int *p = malloc(4 * sizeof(int));
                    p[0] = 1;
                    int x = p[5];
                    return x > 1000 ? 1 : 0;
                }
                """)
            binary = os.path.join(tmp, "leak")
            cc = shutil.which("clang") or shutil.which("gcc")
            subprocess.run([cc, "-g", "-O0", "-o", binary, src], check=True)
            res = analyze.analyze(os.path.join(tmp, "proj"), timeout=60,
                                  only=["valgrind"], valgrind=binary)
            hits = by(res, source="valgrind", component="code.c.memory")
            kinds = {h["code"] for h in hits}
            self.assertIn("InvalidRead", kinds)
            self.assertIn("Leak_DefinitelyLost", kinds)
            inv = [h for h in hits if h["code"] == "InvalidRead"][0]
            self.assertEqual((inv["file"], inv["line"]), ("leak.c", 5))
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    def test_not_run_by_default(self):
        tmp = tempfile.mkdtemp(prefix="diag-vg2-")
        try:
            write(tmp, "a.c", "int main(void){return 0;}\n")
            res = analyze.analyze(tmp, timeout=30, only=["valgrind"])
            self.assertNotIn("valgrind", res["tools_ran"])
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


class OtherRealToolsTest(unittest.TestCase):
    """Go, Rust, Java, TypeScript and pyright, when installed here."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="diag-other-")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def run_only(self, tools, timeout=180):
        before = tree_digest(self.tmp)
        res = analyze.analyze(self.tmp, timeout=timeout, only=tools)
        self.assertEqual(before, tree_digest(self.tmp), "project modified")
        return res

    @unittest.skipUnless(shutil.which("go"), "go not installed")
    def test_go_vet(self):
        write(self.tmp, "go.mod", "module example.com/demo\n\ngo 1.21\n")
        write(self.tmp, "main.go", """
            package main

            import "fmt"

            func main() {
            	fmt.Prinln("x")
            }
            """)
        res = self.run_only(["go-vet"])
        hits = by(res, source="lint:go-vet", component="code.go.type")
        self.assertTrue(hits, res)
        self.assertEqual((hits[0]["file"], hits[0]["line"]), ("main.go", 6))

    @unittest.skipUnless(shutil.which("cargo"), "cargo not installed")
    def test_cargo_check_no_lockfile_written(self):
        write(self.tmp, "Cargo.toml", '[package]\nname = "demo"\nversion = "0.1.0"\n'
                                      'edition = "2021"\n')
        write(self.tmp, "src/main.rs", """
            use std::collections::HashMapp;
            fn main() {
                let x: i32 = "s";
            }
            """)
        res = self.run_only(["cargo-check"])
        self.assertFalse(os.path.exists(os.path.join(self.tmp, "Cargo.lock")))
        self.assertFalse(os.path.exists(os.path.join(self.tmp, "target")))
        comps = {(d["component"], d["line"]) for d in by(res, source="compiler:cargo")}
        self.assertIn(("code.rust.import", 1), comps)
        self.assertIn(("code.rust.type", 3), comps)

    @unittest.skipUnless(shutil.which("javac"), "javac not installed")
    def test_javac(self):
        write(self.tmp, "A.java", "import com.nothere.Lib;\n"
                                  "public class A { void f() { int x = \"s\"; } }\n")
        res = self.run_only(["javac"])
        comps = {(d["component"], d["line"]) for d in by(res, source="compiler:javac")}
        self.assertIn(("code.java.import", 1), comps)

    @unittest.skipUnless(shutil.which("tsc"), "tsc not installed")
    def test_tsc(self):
        write(self.tmp, "a.ts", 'const n: number = "s";\nexport { n };\n')
        res = self.run_only(["tsc"])
        hits = by(res, source="compiler:tsc", component="code.ts.type")
        self.assertEqual(hits[0]["code"], "TS2322")

    @unittest.skipUnless(shutil.which("pyright-langserver"), "pyright not installed")
    def test_pyright_real_lsp(self):
        write(self.tmp, "m.py", "import meridian_nope_xyz\nx: int = 'a'\n")
        res = self.run_only(["pyright"], timeout=90)
        det = [d for d in res["tool_details"] if d["tool"] == "pyright"][0]
        self.assertEqual(det["status"], "ok", det)
        comps = {(d["component"], d["line"]) for d in by(res, source="lsp:pyright")}
        self.assertIn(("code.python.import", 1), comps)
        self.assertIn(("code.python.type", 2), comps)

    @unittest.skipUnless(shutil.which("rust-analyzer"), "rust-analyzer not on PATH")
    def test_rust_analyzer_real(self):
        """Either real diagnostics or an honest pkg/crash record."""
        write(self.tmp, "Cargo.toml", '[package]\nname = "d"\nversion = "0.1.0"\n'
                                      'edition = "2021"\n')
        write(self.tmp, "src/main.rs", "fn main() { let x: i32 = ; }\n")
        res = self.run_only(["rust-analyzer"], timeout=90)
        det = [d for d in res["tool_details"] if d["tool"] == "rust-analyzer"][0]
        if det["status"] == "ok":
            self.assertTrue(by(res, source="lsp:rust-analyzer", kind="diagnostic"))
        else:
            self.assertTrue(by(res, component="pkg.rust-analyzer") or det["note"])


class JSImportScannerTest(unittest.TestCase):
    def test_literal_commonjs_and_dynamic_imports(self):
        src = 'const a = require("express");\nconst b = import("pkg");\nconst c = require("./module");'
        self.assertEqual(analyze.extract_js_imports(src), [("express", 1), ("pkg", 2), ("./module", 3)])

    def test_computed_module_names_are_not_invented(self):
        src = 'require("./" + name);\nimport(`./${name}`);\nimport(path.join("a", "b"));'
        self.assertEqual(analyze.extract_js_imports(src), [])

    def test_static_import_export_and_side_effect_import(self):
        src = 'import "polyfill";\nimport {x} from "pkg";\nexport * from "other";\nimport type {A} from "types";'
        self.assertEqual(analyze.extract_js_imports(src), [("polyfill", 1), ("pkg", 2), ("other", 3), ("types", 4)])

    def test_comments_and_strings_do_not_create_imports(self):
        src = '// require("comment")\n/* import x from "block" */\nconst text = "require(\\\"string\\\")";'
        self.assertEqual(analyze.extract_js_imports(src), [])

    def test_template_literals_are_not_scanned_as_source(self):
        src = 'const text = `require("fake") and import("fake2")`;\nconst real = require("real");'
        self.assertEqual(analyze.extract_js_imports(src), [("real", 2)])

    def test_regex_literals_do_not_create_imports(self):
        src = 'const re = /require\\("fake"\\)/;\nconst real = require("real");'
        self.assertEqual(analyze.extract_js_imports(src), [("real", 2)])

    def test_imports_are_deduplicated_per_file(self):
        src = 'require("same");\nrequire("same");'
        self.assertEqual(analyze.extract_js_imports(src), [("same", 1)])


class CliTest(unittest.TestCase):
    def test_json_cli(self):
        tmp = tempfile.mkdtemp(prefix="diag-cli-")
        try:
            write(tmp, "x.py", "def f(:\n")
            out = subprocess.run([sys.executable, ANALYZE, tmp, "--json",
                                  "--timeout", "30", "--only", "py-compile"],
                                 capture_output=True, text=True, check=True)
            res = json.loads(out.stdout)
            self.assertEqual(res["tools_ran"], ["py-compile"])
            self.assertEqual(res["observations"][0]["component"], "code.python.syntax")
            txt = subprocess.run([sys.executable, ANALYZE, tmp, "--only",
                                  "py-compile"], capture_output=True, text=True,
                                 check=True).stdout
            self.assertIn("code.python.syntax", txt)
            self.assertIn("Tools ran: py-compile", txt)
            bad = subprocess.run([sys.executable, ANALYZE, tmp, "--only", "nope"],
                                 capture_output=True, text=True)
            self.assertEqual(bad.returncode, 2)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


class AndroidBuildContextTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="diag-android-context-")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    # the skip is decided per tool only when the tool is installed; without it there is nothing to skip or report
    @unittest.skipUnless(shutil.which("clang") and shutil.which("javac"), "needs clang and javac (not installed here)")
    def test_android_java_and_jni_without_build_context_are_skipped_not_false_errors(self):
        write(self.tmp, "MainActivity.java", """
            import android.app.Activity;
            import android.content.Context;
            public class MainActivity extends Activity { Context context; }
        """)
        write(self.tmp, "native.cpp", """
            #include <jni.h>
            #include <android/log.h>
            JNIEXPORT void JNICALL Java_test_Main_run(JNIEnv *env, jobject obj) {}
        """)
        res = analyze.analyze(self.tmp, timeout=20,
                             only=["javac", "clang", "clang-analyze"])
        details = {d["tool"]: d for d in res["tool_details"]}
        self.assertEqual(details["javac"]["status"], "skipped", details)
        self.assertEqual(details["clang"]["status"], "skipped", details)
        self.assertEqual(details["clang-analyze"]["status"], "skipped", details)
        self.assertIn("android-build-context", res["tools_missing"])
        self.assertIn("android-ndk-context", res["tools_missing"])
        self.assertFalse([d for d in res["observations"]
                        if d["source"] == "diag:coverage"
                        and d["component"] in ("pkg.java", "pkg.clang")],
                        res["observations"])
        self.assertFalse([d for d in res["observations"]
                        if d["component"] in ("code.java.import", "code.cpp.import")
                        and d["severity"] == "error"], res["observations"])


class FailedToolIsNotCleanTest(unittest.TestCase):
    """A tool that breaks, skips a file or is called wrongly must never read as "no problems found". Every tool here is a
    stand-in that fails the way the real one does, so the answers are the same on every computer and phone."""

    def run_fake(self, files, tool, script, only, others=None):
        tmp = tempfile.mkdtemp(prefix="diag-fail-")
        old = os.environ["PATH"]
        try:
            proj, bindir = os.path.join(tmp, "p"), os.path.join(tmp, "bin")
            for rel, text in files.items():
                write(proj, rel, text)
            for name, body in dict(others or {}, **{tool: script}).items():
                write(bindir, name, "#!%s\nimport sys, os, json\n%s\n" % (sys.executable, textwrap.dedent(body)), 0o755)
            os.environ["PATH"] = bindir + os.pathsep + "/usr/bin" + os.pathsep + "/bin"
            res = analyze.analyze(proj, timeout=20, only=[only])
        finally:
            os.environ["PATH"] = old
            shutil.rmtree(tmp, ignore_errors=True)
        det = [d for d in res["tool_details"] if d["tool"] == only]
        clean = [o["component"] for o in res["observations"] if o["ok"]]
        return res, det[0]["status"] if det else None, clean

    def test_clang_analyze_of_code_that_does_not_compile(self):
        fake = "sys.stderr.write(sys.argv[-1] + \":1:1: fatal error: 'x.h' file not found\\n\"); sys.exit(1)"
        _, st, clean = self.run_fake({"a.c": "#include \"x.h\"\n"}, "clang", fake, "clang-analyze")
        self.assertEqual((st, clean), ("partial", []))

    def test_tsc_wrong_option(self):
        fake = "print(\"error TS5023: Unknown compiler option '--x'.\"); sys.exit(1)"
        res, st, clean = self.run_fake({"a.ts": "let a = 1;\n"}, "tsc", fake, "tsc")
        self.assertEqual((st, clean), ("error", []))

    def test_javac_out_of_memory(self):
        fake = "sys.stderr.write('There is insufficient memory for the Java Runtime Environment to continue.'); sys.exit(1)"
        _, st, clean = self.run_fake({"A.java": "class A {}\n"}, "javac", fake, "javac")
        self.assertEqual((st, clean), ("error", []))

    def test_org_json_is_not_android(self):
        _, st, clean = self.run_fake({"A.java": "import org.json.JSONObject;\nclass A {}\n"}, "javac", "sys.exit(0)", "javac")
        self.assertEqual(st, "ok")
        self.assertIn("code.java.syntax", clean)

    def test_semgrep_rule_it_cannot_read(self):
        fake = "print(json.dumps({'results': [], 'errors': [{'level': 'error', 'message': 'Invalid rule schema'}]}))"
        _, st, clean = self.run_fake({"a.py": "x = 1\n", ".semgrep.yml": "rules: []\n"}, "semgrep", fake, "semgrep")
        self.assertEqual((st, clean), ("partial", []))

    def test_go_vet_fails_in_the_second_module(self):
        fake = """
            if os.getcwd().endswith("/a"):
                sys.stderr.write("./a.go:1:1: self-assignment of x\\n")
            else:
                sys.stderr.write("internal error: package without types\\n")
            sys.exit(1)"""
        res, _, clean = self.run_fake({"a/go.mod": "module a\n", "a/a.go": "package a\n", "b/go.mod": "module b\n", "b/b.go": "package b\n"}, "go", fake, "go-vet")
        self.assertTrue(by(res, source="lint:go-vet", component="code.go.type"), res["observations"])
        self.assertNotIn("code.go.type", clean)

    def test_go_files_outside_every_module(self):
        _, st, clean = self.run_fake({"a/go.mod": "module a\n", "a/a.go": "package a\n", "loose/b.go": "package b\n"}, "go", "sys.exit(0)", "go-vet")
        self.assertEqual((st, clean), ("partial", []))

    def test_cargo_warning_does_not_hide_the_failure(self):
        fake = """
            print(json.dumps({"reason": "compiler-message", "message": {"level": "warning", "message": "unused variable", "spans": [{"file_name": "src/main.rs", "line_start": 1, "column_start": 1, "is_primary": True}]}}))
            sys.stderr.write("error: failed to run custom build command for `x`\\n"); sys.exit(101)"""
        res, _, clean = self.run_fake({"Cargo.toml": "[package]\nname='x'\n", "src/main.rs": "fn main() {}\n"}, "cargo", fake, "cargo-check")
        self.assertTrue([o for o in res["observations"] if o["severity"] == "error" and "cargo check failed" in o["message"]], res["observations"])

    def test_eslint_without_a_report_and_with_no_js(self):
        fail = "sys.stderr.write('Oops! Something went wrong!'); sys.exit(2)"
        _, st, clean = self.run_fake({"a.js": "var x;\n", "eslint.config.js": "x\n"}, "eslint", fail, "eslint")
        self.assertEqual((st, clean), ("error", []))
        empty = "print(json.dumps([{'filePath': a, 'messages': []} for a in sys.argv if a.endswith('.ts')]))"
        _, st, clean = self.run_fake({"a.ts": "let x;\n", ".eslintrc": "{}\n"}, "eslint", empty, "eslint")
        self.assertNotIn("code.js.lint", clean)
        ignored = "print(json.dumps([{'filePath': a, 'messages': [{'severity': 1, 'ruleId': None, 'message': 'File ignored because of a matching ignore pattern.'}]} for a in sys.argv if a.endswith('.js') and 'config' not in a]))"
        res, st, clean = self.run_fake({"a.js": "var x;\n"}, "eslint", ignored, "eslint")
        self.assertEqual((st, clean), ("partial", []))
        self.assertFalse([o for o in res["observations"] if o["component"] == "code.js.syntax"])

    def test_shellcheck_that_could_not_read_a_file(self):
        _, st, clean = self.run_fake({"a.sh": "echo hi\n"}, "shellcheck", "print('{\"comments\": []}'); sys.exit(2)", "shellcheck")
        self.assertEqual((st, clean), ("error", []))

    def test_only_an_import_that_is_caught_is_optional(self):
        code = "try:\n    import nope_one\nexcept ValueError:\n    pass\ntry:\n    import nope_two\nexcept (ImportError, OSError):\n    pass\n"
        res, _, _ = self.run_fake({"a.py": code}, "zz", "pass", "py-imports", {"python3": "os.execv(%r, [%r] + sys.argv[1:])" % (sys.executable, sys.executable)})
        sev = {o["line"]: o["severity"] for o in by(res, component="code.python.import")}
        self.assertEqual(sev, {2: "error", 6: "warning"})

    def test_a_child_that_keeps_the_pipe_does_not_hang_the_run(self):
        started = time.time()
        r = analyze.run_cmd([sys.executable, "-c", "import subprocess, sys, time; subprocess.Popen(['sleep', '25'], start_new_session=True); print('x', flush=True); time.sleep(60)"], "/", 1, dict(os.environ))
        self.assertEqual(r["status"], "timeout")
        self.assertLess(time.time() - started, 15)

    def test_big_files_are_not_copied(self):
        tmp = tempfile.mkdtemp(prefix="diag-copy-")
        try:
            write(tmp, "a/src/main.rs", "fn main() {}\n")
            with open(os.path.join(tmp, "a/model.gguf"), "wb") as fh:
                fh.truncate(analyze.MAX_FILE_BYTES + 1)
            analyze.copy_tree(os.path.join(tmp, "a"), os.path.join(tmp, "b"))
            self.assertTrue(os.path.islink(os.path.join(tmp, "b/model.gguf")))
            self.assertFalse(os.path.islink(os.path.join(tmp, "b/src/main.rs")))
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


class JSLexerTest(unittest.TestCase):
    def specs(self, src):
        return [s for s, _ in analyze.extract_js_imports(src)]

    def test_nested_templates(self):
        self.assertEqual(self.specs("const s = `a ${`b ${x ? `c` : '}'}`} d`;\nimport y from './y';"), ["./y"])
        self.assertEqual(self.specs("const s = `import a from './no'`; const o = {f() { return `${ {a: 1}.a }` }};\nrequire('./yes')"), ["./yes"])

    def test_regex_after_a_word_and_after_a_condition(self):
        self.assertEqual(self.specs("function f(s) { return /['\"]/.test(s) }\nrequire('./a')"), ["./a"])
        self.assertEqual(self.specs("if (x) /[`'\"]/.test(y);\nrequire('./b')"), ["./b"])
        self.assertEqual(self.specs("var q = o.in / 2; var w = (a + b) / 2; require('./c') / 1"), ["./c"])

    def test_a_string_left_open_ends_with_its_line(self):
        self.assertEqual(self.specs("var a = 'open\nrequire('./d')"), ["./d"])


if __name__ == "__main__":
    unittest.main()
