/* Meridian Code Engine (3.0.18): the checks behind Code on request (window.MeridianCodeEngine). meridian-codegen.js runs
   the stages; this file holds, per language, what each stage runs in the Sandbox and how its output is read.

   Stages (the order meridian-codegen.js runs them in):
     spec     the request becomes a specification: interface, inputs, outputs, errors, edge cases, worked examples
     tests    the tests are written from the spec BEFORE the program, against a stub: they count only when they run and
              fail on the stub (proof that they check something); then they are locked
     write    up to 3 drafts against the locked tests; the first that passes is kept, else the best goes to the Fixer
     strict   the compiler's and linter's strictest useful settings on the program (never on the locked tests), then the
              tests again: C/C++ -Wall -Wextra -Werror with UndefinedBehaviorSanitizer (and AddressSanitizer where it runs),
              Python py_compile + ruff/pyflakes + warnings as errors, TypeScript tsc --strict and more, Go vet, Rust clippy
              or warnings as errors, Ruby -w, shell bash -n + shellcheck, JavaScript node --check + --throw-deprecation
     edge     extra tests for edge cases and error paths, written from the spec; the locked tests stay as anchors
     coverage line coverage of the program by all tests, at least COVER_MIN %; under it, tests for the missed lines are
              added and it is measured again. main() / the command-line wiring and a web page's DOM wiring do not count
     fuzz     C and C++: a libFuzzer harness, FUZZ_S seconds with the sanitizers; a crash goes to the Fixer
   Every command runs under sh (POSIX) in the Sandbox's folder and runs the locked tests too, so no repair can break them.
   A tool that is missing makes its stage BLOCKED with the reason, never PASS.

   Lines printed for the engine (stdout):
     MERIDIAN-TOOLS: <what ran>                       the strict stage's tools
     MERIDIAN-COV <file> <covered> <total> <missed>  one per program file (missed: comma list of line numbers or -)
     MERIDIAN-COV-BLOCKED <reason>                    no coverage tool for this language here
     MERIDIAN-FUZZ-BLOCKED <reason> / MERIDIAN-FUZZ-READY / MERIDIAN-FUZZ-OK */
(function () {
  "use strict";
  if (window.MeridianCodeEngine) return;
  var COVER_MIN = 80, FUZZ_S = 60, DRAFTS = 3;

  /* ---------- shared pieces of shell ---------- */
  function progOf(ext, tests) {   /* the program's files of one extension, without the test, fuzz and helper files */
    return "$(ls *." + ext + " 2>/dev/null | grep -v -x" + tests.map(function (t) { return " -e " + t; }).join("") + " | tr '\\n' ' ')";
  }
  var C_TESTS = ["test.c", "test_edge.c", "fuzz.c", "mfz_probe.c", "asan_probe.c"];
  var CPP_TESTS = ["test.cpp", "test_edge.cpp", "fuzz.cpp", "mfz_probe.cpp", "asan_probe.cpp"];
  /* AddressSanitizer is used only when a probe built with it really runs (it does not on every phone) */
  function sanProbe(cc, ext) {
    return "SAN=undefined; printf 'int main(void){return 0;}\\n' > asan_probe." + ext + "; if " + cc + " -fsanitize=address asan_probe." + ext + " -o asan_probe >/dev/null 2>&1 && ./asan_probe >/dev/null 2>&1; then SAN=address,undefined; fi; rm -f asan_probe asan_probe." + ext;
  }
  function cFamily(lang) {
    var cpp = lang === "cpp", cc = cpp ? "c++" : "cc", ext = cpp ? "cpp" : "c", std = cpp ? "-std=c++17" : "-std=c11", T = cpp ? CPP_TESTS : C_TESTS, lm = cpp ? "" : " -lm";
    var src = "SRC=" + progOf(ext, T);
    var test = "test." + ext, edge = "test_edge." + ext, fz = "fuzz." + ext;
    /* the locked tests (and the edge tests when they exist), each its own binary: two test mains cannot share one */
    var anchors = src + "\n" + cc + " " + std + " -O0 -Wall -DTESTING -o test_bin $SRC " + test + lm + " || exit 1\n./test_bin || exit 1\n"
      + "if [ -f " + edge + " ]; then " + cc + " " + std + " -O0 -Wall -DTESTING -o edge_bin $SRC " + edge + lm + " || exit 1; ./edge_bin || exit 1; fi\n";
    var F = std + " -O1 -g -Wall -Wextra -Wno-unused-parameter -fsanitize=$SAN -fno-sanitize-recover=all -fno-omit-frame-pointer -DTESTING";
    var strict = sanProbe(cc, ext) + "\n" + src + "\n"
      + "echo \"MERIDIAN-TOOLS: " + cc + " -Wall -Wextra -Werror, -fsanitize=$SAN\"\n"
      + "rm -rf so && mkdir so || exit 1\n"
      + "for f in $SRC; do " + cc + " " + F + " -Werror -c \"$f\" -o \"so/$(echo \"$f\" | tr / _).o\" || exit 1; done\n"   /* -Werror on the program only */
      + cc + " " + F + " -c " + test + " -o so_test.o || exit 1\n"
      + cc + " " + F + " so/*.o so_test.o -o test_strict" + lm + " || exit 1\n"
      + "UBSAN_OPTIONS=print_stacktrace=1:halt_on_error=1 ASAN_OPTIONS=detect_leaks=0 ./test_strict || exit 1\n"
      + "if [ -f " + edge + " ]; then " + cc + " " + F + " -c " + edge + " -o so_edge.o || exit 1; " + cc + " " + F + " so/*.o so_edge.o -o edge_strict" + lm + " || exit 1; UBSAN_OPTIONS=print_stacktrace=1:halt_on_error=1 ASAN_OPTIONS=detect_leaks=0 ./edge_strict || exit 1; fi\n";
    /* gcov counters of the program's objects add up over both test binaries; llvm-cov reads what clang writes, gcov what gcc writes */
    var cov = src + "\n"
      + "if " + cc + " --version 2>/dev/null | grep -qi clang; then GC=\"llvm-cov gcov\"; command -v llvm-cov >/dev/null 2>&1 || GC=\"\"; else GC=gcov; command -v gcov >/dev/null 2>&1 || GC=\"\"; fi\n"
      + "[ -n \"$GC\" ] || { echo \"MERIDIAN-COV-BLOCKED llvm-cov or gcov (the coverage reader for this compiler) is not installed\"; exit 0; }\n"
      + "rm -rf covo && mkdir covo && cd covo || exit 1\n"
      + "for f in $SRC; do " + cc + " " + std + " -O0 -g --coverage -DTESTING -c \"../$f\" -o \"$(echo \"$f\" | tr / _).o\" || exit 1; done\n"
      + cc + " " + std + " -O0 -g --coverage -DTESTING -c ../" + test + " -o mt_test.o || exit 1\n"
      + "OBJS=$(ls *.o | grep -v -e '^mt_test.o$' -e '^mt_edge.o$' | tr '\\n' ' ')\n"
      + cc + " --coverage $OBJS mt_test.o -o cov_test" + lm + " || exit 1\n./cov_test >/dev/null || exit 1\n"
      + "if [ -f ../" + edge + " ]; then " + cc + " " + std + " -O0 -g --coverage -DTESTING -c ../" + edge + " -o mt_edge.o || exit 1; " + cc + " --coverage $OBJS mt_edge.o -o cov_edge" + lm + " || exit 1; ./cov_edge >/dev/null || exit 1; fi\n"
      + "for f in $SRC; do o=\"$(echo \"$f\" | tr / _)\"; $GC -o \"$o.o\" \"../$f\" > gc.txt 2>&1; t=$(awk -v w=\"../$f\" 'index($0, \"File \") == 1 { on = (index($0, w) > 0) } on && /Lines executed/ { print; exit }' gc.txt); [ -f \"$(basename \"$f\").gcov\" ] || { echo \"MERIDIAN-COV $f 0 0 -\"; continue; }\n"
      + "  pct=$(echo \"$t\" | sed -n 's/.*executed:\\([0-9.]*\\)% of \\([0-9]*\\).*/\\1 \\2/p'); set -- $pct; tot=${2:-0}; cvd=$(awk -v p=\"${1:-0}\" -v n=\"$tot\" 'BEGIN{printf \"%d\", p*n/100+0.5}')\n"
      + "  miss=$(awk -F: '$1 ~ /#####/ {gsub(/ /,\"\",$2); printf \"%s,\", $2}' \"$(basename \"$f\").gcov\"); [ -n \"$miss\" ] || miss=-\n"
      + "  echo \"MERIDIAN-COV $f $cvd $tot ${miss%,}\"; done\n";
    var fuzzProbe = "printf '#include <stddef.h>\\n#include <stdint.h>\\n" + (cpp ? "extern \"C\" " : "") + "int LLVMFuzzerTestOneInput(const uint8_t *d, size_t n) { (void)d; (void)n; return 0; }\\n' > mfz_probe." + ext + "\n"
      + "if " + cc + " -fsanitize=fuzzer mfz_probe." + ext + " -o mfz_probe >/dev/null 2>&1; then rm -f mfz_probe mfz_probe." + ext + "; echo MERIDIAN-FUZZ-READY; else rm -f mfz_probe mfz_probe." + ext + "; echo \"MERIDIAN-FUZZ-BLOCKED this compiler has no libFuzzer (-fsanitize=fuzzer)\"; fi\n";
    var fuzz = anchors + sanProbe(cc, ext) + "\n"
      + cc + " " + std + " -O1 -g -fsanitize=fuzzer,$SAN -fno-sanitize-recover=all -DTESTING -DFUZZING -o fuzz_bin $SRC " + fz + lm + " || exit 1\n"
      + "mkdir -p corpus && UBSAN_OPTIONS=print_stacktrace=1:halt_on_error=1 ASAN_OPTIONS=detect_leaks=0 ./fuzz_bin -max_total_time=" + FUZZ_S + " -rss_limit_mb=1024 -timeout=5 -print_final_stats=1 corpus || exit 1\n"
      + "echo MERIDIAN-FUZZ-OK\n";
    return {
      edge: edge, isTest: new RegExp("(^|/)(test|test_edge|fuzz)\\." + ext + "$"), anchors: anchors,
      strict: strict, strictLabel: cc + " -Wall -Wextra -Werror with sanitizers, then the tests",
      cov: cov, fuzz: { path: fz, probe: fuzzProbe, cmd: fuzz, label: "libFuzzer with sanitizers, " + FUZZ_S + " s" }
    };
  }

  /* the JavaScript family: Node runs the tests; V8's own coverage (NODE_V8_COVERAGE) is read by meridian_cov.js */
  var JS_HELPERS = ["test.js", "test_edge.js", "check_page.js", "meridian_cov.js"];
  function jsCov(tests, prog, web) {
    return "MCOV_TESTS='" + tests + "' MCOV_PROG=\"" + prog + "\"" + (web ? " MCOV_WEB=1" : "") + " node meridian_cov.js || exit 1\n";
  }

  var LANG = {
    python: function () {
      var P = "$(ls *.py 2>/dev/null | grep -v -e '^test_' -e '^meridian_cov\\.py$' | tr '\\n' ' ')";
      var anchors = "for t in test_*.py; do python3 \"$t\" || exit 1; done\n";
      return {
        edge: "test_edge.py", isTest: /(^|\/)test_[\w-]*\.py$/, anchors: anchors,
        strict: "P=" + P + "\nT=\"py_compile, warnings as errors\"\n"
          + "if command -v ruff >/dev/null 2>&1; then T=\"$T, ruff (E9, F)\"; elif python3 -c 'import pyflakes' 2>/dev/null; then T=\"$T, pyflakes\"; else T=\"$T (ruff and pyflakes are not installed)\"; fi\n"
          + "echo \"MERIDIAN-TOOLS: $T\"\npython3 -m py_compile $P || exit 1\n"
          + "if command -v ruff >/dev/null 2>&1; then ruff check --no-cache --select E9,F $P || exit 1; elif python3 -c 'import pyflakes' 2>/dev/null; then python3 -m pyflakes $P || exit 1; fi\n"
          /* a warning counts where the program raises it, by its modules: the locked tests cannot be changed, so theirs do not */
          + "W=; for f in $P; do W=\"$W -W error:::${f%.py}\"; done\nfor t in test_*.py; do python3 $W \"$t\" || exit 1; done\n",
        strictLabel: "py_compile, ruff or pyflakes, warnings as errors, then the tests",
        cov: "python3 meridian_cov.py || exit 1\n", covFiles: ["meridian_cov.py"]
      };
    },
    javascript: function () {
      var P = progOf("js", JS_HELPERS);
      var anchors = "node test.js || exit 1\n[ ! -f test_edge.js ] || node test_edge.js || exit 1\n";
      return {
        edge: "test_edge.js", isTest: /(^|\/)test(_edge)?\.js$/, anchors: anchors,
        strict: "echo \"MERIDIAN-TOOLS: node --check, --throw-deprecation\"\nfor f in " + P + "; do node --check \"$f\" || exit 1; done\n"
          + "node --throw-deprecation test.js || exit 1\n[ ! -f test_edge.js ] || node --throw-deprecation test_edge.js || exit 1\n",
        strictLabel: "node --check and deprecations as errors, then the tests",
        cov: "P=" + P + "\nT=test.js; [ ! -f test_edge.js ] || T=\"test.js test_edge.js\"\n" + jsCov("$T", "$P", false).replace("'$T'", "\"$T\""), covFiles: ["meridian_cov.js"]
      };
    },
    web: function () {
      var js = LANG.javascript(), chk = "node check_page.js || exit 1\n";
      return {
        edge: js.edge, isTest: js.isTest, anchors: js.anchors + chk, strict: js.strict + chk, strictLabel: js.strictLabel + " and the page check",
        cov: js.cov.replace("node meridian_cov.js", "MCOV_WEB=1 node meridian_cov.js"), covFiles: js.covFiles
      };
    },
    typescript: function () {
      var P = progOf("ts", ["test.ts", "test_edge.ts"]);
      var build = "tsc --strict --target es2020 --module commonjs --outDir out *.ts || exit 1\n";
      var anchors = build + "node out/test.js || exit 1\n[ ! -f out/test_edge.js ] || node out/test_edge.js || exit 1\n";
      return {
        edge: "test_edge.ts", isTest: /(^|\/)test(_edge)?\.ts$/, anchors: anchors,
        strict: "P=" + P + "\necho \"MERIDIAN-TOOLS: tsc --strict --noImplicitReturns --noFallthroughCasesInSwitch --noUnusedLocals\"\n"
          + "tsc --noEmit --strict --noImplicitReturns --noFallthroughCasesInSwitch --noUnusedLocals --target es2020 --module commonjs $P || exit 1\n" + anchors,
        strictLabel: "tsc --strict with no implicit returns, fallthrough or unused locals, then the tests",
        /* measured on the compiled JavaScript in out/ (line numbers are those of out/*.js) */
        cov: build + "P=$(cd out && ls *.js | grep -v -x -e test.js -e test_edge.js | sed 's#^#out/#' | tr '\\n' ' ')\nT=out/test.js; [ ! -f out/test_edge.js ] || T=\"out/test.js out/test_edge.js\"\n" + jsCov("$T", "$P", false).replace("'$T'", "\"$T\""),
        covFiles: ["meridian_cov.js"], covNote: "measured on the compiled JavaScript (out/)"
      };
    },
    c: function () { return cFamily("c"); },
    cpp: function () { return cFamily("cpp"); },
    go: function () {
      return {
        edge: "edge_test.go", isTest: /_test\.go$/, anchors: "go test ./... || exit 1\n",
        strict: "echo \"MERIDIAN-TOOLS: go vet\"\ngo vet ./... || exit 1\ngo test ./... || exit 1\n", strictLabel: "go vet, then the tests",
        cov: "go test -coverprofile=meridian_c.out ./... >/dev/null || { go test ./...; exit 1; }\necho MERIDIAN-GOCOV\ncat meridian_c.out\n"
      };
    },
    rust: function () {
      return {
        edge: "tests/edge.rs", isTest: /^tests\//, anchors: "cargo test --offline -q || exit 1\n",
        strict: "if cargo clippy --version >/dev/null 2>&1; then echo \"MERIDIAN-TOOLS: cargo clippy -D warnings, warnings as errors\"; cargo clippy --offline -q --all-targets -- -D warnings || exit 1; else echo \"MERIDIAN-TOOLS: warnings as errors (clippy is not installed)\"; fi\n"
          + "RUSTFLAGS=\"-D warnings\" cargo test --offline -q || exit 1\n",
        strictLabel: "clippy (when installed) and warnings as errors, then the tests",
        cov: "cargo test --offline -q >/dev/null || exit 1\necho \"MERIDIAN-COV-BLOCKED no coverage reader for Rust here (cargo-llvm-cov is not part of the Sandbox)\"\n"
      };
    },
    lua: function () {
      var Lr = "L=$(command -v lua5.4 || command -v lua || command -v lua5.3)\n";
      var anchors = Lr + "\"$L\" test.lua || exit 1\n[ ! -f test_edge.lua ] || \"$L\" test_edge.lua || exit 1\n";
      return {
        edge: "test_edge.lua", isTest: /(^|\/)test(_edge)?\.lua$/, anchors: anchors,
        strict: "C=$(command -v luac5.4 || command -v luac || command -v luac5.3)\nif [ -n \"$C\" ]; then echo \"MERIDIAN-TOOLS: luac -p\"; \"$C\" -p *.lua || exit 1; else echo \"MERIDIAN-TOOLS: none (luac is not installed)\"; fi\n" + anchors,
        strictLabel: "luac -p, then the tests",
        cov: anchors + "echo \"MERIDIAN-COV-BLOCKED no coverage reader for Lua here\"\n"
      };
    },
    ruby: function () {
      var P = progOf("rb", ["test.rb", "test_edge.rb"]);
      var anchors = "ruby test.rb || exit 1\n[ ! -f test_edge.rb ] || ruby test_edge.rb || exit 1\n";
      return {
        edge: "test_edge.rb", isTest: /(^|\/)test(_edge)?\.rb$/, anchors: anchors,
        strict: "echo \"MERIDIAN-TOOLS: ruby -wc (warnings as errors)\"\nfor f in " + P + "; do w=$(ruby -wc \"$f\" 2>&1 >/dev/null); [ -z \"$w\" ] || { echo \"$w\" >&2; exit 1; }; done\n" + anchors,
        strictLabel: "ruby -wc with warnings as errors, then the tests",
        cov: anchors + "echo \"MERIDIAN-COV-BLOCKED no coverage reader for Ruby here yet\"\n"
      };
    },
    /* 3.0.20 the JVM: javac -Xlint:all -Werror / kotlinc -Werror on the program (never on the locked tests), then the tests;
       no coverage reader in the Sandbox (JaCoCo is not part of it), said as BLOCKED */
    java: function () {
      var P = "$(ls *.java | grep -v -e '^Test' | tr '\\n' ' ')";
      var anchors = "rm -rf out && javac -d out *.java || exit 1\njava -cp out TestMain || exit 1\n[ ! -f TestEdge.java ] || java -cp out TestEdge || exit 1\n";
      return {
        edge: "TestEdge.java", isTest: /(^|\/)Test\w*\.java$/, anchors: anchors,
        strict: "echo \"MERIDIAN-TOOLS: javac -Xlint:all -Werror\"\nrm -rf sout && javac -Xlint:all -Werror -d sout " + P + " || exit 1\n" + anchors, strictLabel: "javac -Xlint:all -Werror on the program, then the tests",
        cov: anchors + "echo \"MERIDIAN-COV-BLOCKED no coverage reader for Java in the Sandbox (JaCoCo is not part of it)\"\n"
      };
    },
    kotlin: function () {
      var P = "$(ls *.kt | grep -v -e '^Test' | tr '\\n' ' ')";
      var anchors = "kotlinc *.kt -include-runtime -d app.jar 2>&1 || exit 1\njava -cp app.jar TestMainKt || exit 1\n[ ! -f TestEdge.kt ] || java -cp app.jar TestEdgeKt || exit 1\n";
      return {
        edge: "TestEdge.kt", isTest: /(^|\/)Test\w*\.kt$/, anchors: anchors,
        strict: "echo \"MERIDIAN-TOOLS: kotlinc -Werror\"\nkotlinc -Werror " + P + " -d sout.jar 2>&1 || exit 1\n" + anchors, strictLabel: "kotlinc -Werror on the program, then the tests",
        cov: anchors + "echo \"MERIDIAN-COV-BLOCKED no coverage reader for Kotlin in the Sandbox\"\n"
      };
    },
    perl: function () {
      var P = progOf("pl", ["test.pl", "test_edge.pl"]), anchors = "perl test.pl || exit 1\n[ ! -f test_edge.pl ] || perl test_edge.pl || exit 1\n";
      return { edge: "test_edge.pl", isTest: /(^|\/)test(_edge)?\.pl$/, anchors: anchors,
        strict: "echo \"MERIDIAN-TOOLS: perl -wc (warnings as errors)\"\nfor f in " + P + "; do w=$(perl -wc \"$f\" 2>&1 | grep -v ' syntax OK$'); [ -z \"$w\" ] || { echo \"$w\" >&2; exit 1; }; done\n" + anchors,
        strictLabel: "perl -wc with warnings as errors, then the tests", cov: anchors + "echo \"MERIDIAN-COV-BLOCKED no coverage reader for Perl in the Sandbox (Devel::Cover is not part of it)\"\n" };
    },
    php: function () {
      var P = progOf("php", ["test.php", "test_edge.php"]), anchors = "php test.php || exit 1\n[ ! -f test_edge.php ] || php test_edge.php || exit 1\n";
      return { edge: "test_edge.php", isTest: /(^|\/)test(_edge)?\.php$/, anchors: anchors,
        strict: "echo \"MERIDIAN-TOOLS: php -l, notices and warnings as errors\"\nfor f in " + P + "; do php -l \"$f\" >/dev/null || exit 1; done\nphp -d error_reporting=-1 -d display_errors=stderr -r 'set_error_handler(function ($n, $s, $f, $l) { if (!(error_reporting() & $n)) return false; fwrite(STDERR, \"$f:$l: $s\\n\"); exit(1); }); require \"test.php\";' || exit 1\n[ ! -f test_edge.php ] || php test_edge.php || exit 1\n",
        strictLabel: "php -l and every notice or warning as an error, then the tests", cov: anchors + "echo \"MERIDIAN-COV-BLOCKED no coverage reader for PHP in the Sandbox (Xdebug/PCOV are not part of it)\"\n" };
    },
    bash: function () {
      var P = progOf("sh", ["test.sh", "test_edge.sh"]);
      var anchors = "bash test.sh || exit 1\n[ ! -f test_edge.sh ] || bash test_edge.sh || exit 1\n";
      return {
        edge: "test_edge.sh", isTest: /(^|\/)test(_edge)?\.sh$/, anchors: anchors,
        strict: "if command -v shellcheck >/dev/null 2>&1; then echo \"MERIDIAN-TOOLS: bash -n, shellcheck\"; else echo \"MERIDIAN-TOOLS: bash -n (shellcheck is not installed)\"; fi\n"
          + "for f in " + P + "; do bash -n \"$f\" || exit 1; done\n"
          + "if command -v shellcheck >/dev/null 2>&1; then shellcheck -S warning " + P + " || exit 1; fi\n" + anchors,
        strictLabel: "bash -n and shellcheck (when installed), then the tests",
        cov: anchors + "echo \"MERIDIAN-COV-BLOCKED no coverage reader for shell scripts here\"\n"
      };
    }
  };

  /* ---------- the coverage helpers, added to the Sandbox's folder for the coverage stage only ---------- */
  var PY_COV = [
    "# written by Meridian: line coverage of the program by every test_*.py, with the standard library only (trace)",
    "import ast, dis, os, runpy, sys, trace",
    "here = os.getcwd()",
    "tests = sorted(f for f in os.listdir(here) if f.startswith('test_') and f.endswith('.py'))",
    "prog = sorted(f for f in os.listdir(here) if f.endswith('.py') and not f.startswith('test_') and f != 'meridian_cov.py')",
    "sys.path.insert(0, here)",
    "tr = trace.Trace(count=1, trace=0)",
    "for t in tests:",
    "    try:",
    "        tr.runfunc(runpy.run_path, os.path.join(here, t), run_name='__main__')",
    "    except SystemExit as e:",
    "        if e.code not in (0, None):",
    "            print('MERIDIAN-COV-TESTFAIL %s exit %s' % (t, e.code)); sys.exit(1)",
    "    except BaseException as e:",
    "        print('MERIDIAN-COV-TESTFAIL %s %s: %s' % (t, type(e).__name__, e)); sys.exit(1)",
    "hit = set()",
    "for (fn, ln), n in tr.results().counts.items():",
    "    if n: hit.add((os.path.abspath(fn), ln))",
    "def lines_of(path):",
    "    src = open(path, encoding='utf-8').read()",
    "    out = set()",
    "    def walk(co):",
    "        for _, ln in dis.findlinestarts(co):",
    "            if ln: out.add(ln)",
    "        for c in co.co_consts:",
    "            if hasattr(c, 'co_code'): walk(c)",
    "    walk(compile(src, path, 'exec'))",
    "    skip = set()",
    "    for node in ast.parse(src).body:",
    "        main_fn = isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == 'main'",
    "        guard = isinstance(node, ast.If) and '__name__' in ast.dump(node.test)",
    "        if main_fn or guard: skip.update(range(node.lineno, (getattr(node, 'end_lineno', None) or node.lineno) + 1))",
    "    return out - skip",
    "for f in prog:",
    "    p = os.path.join(here, f)",
    "    lines = lines_of(p)",
    "    missed = sorted(l for l in lines if (p, l) not in hit)",
    "    print('MERIDIAN-COV %s %d %d %s' % (f, len(lines) - len(missed), len(lines), ','.join(map(str, missed)) or '-'))",
    ""].join("\n");
  var JS_COV = [
    "// written by Meridian: line coverage of the program by the tests, read from V8's own coverage (NODE_V8_COVERAGE)",
    "const fs = require('fs'), path = require('path'), cp = require('child_process'), url = require('url');",
    "const tests = String(process.env.MCOV_TESTS || 'test.js').split(/\\s+/).filter(Boolean);",
    "const prog = String(process.env.MCOV_PROG || '').split(/\\s+/).filter(Boolean);",
    "const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || process.cwd(), 'v8cov-'));",
    "for (const t of tests) {",
    "  const r = cp.spawnSync(process.execPath, [t], { stdio: ['ignore', 'ignore', 'inherit'], env: Object.assign({}, process.env, { NODE_V8_COVERAGE: dir }) });",
    "  if (r.status !== 0) { console.log('MERIDIAN-COV-TESTFAIL ' + t + ' exit ' + r.status); process.exit(1); }",
    "}",
    "const runs = {};   // file -> [functions of one run]",
    "for (const f of fs.readdirSync(dir)) {",
    "  let j; try { j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (e) { continue; }",
    "  for (const s of j.result || []) {",
    "    if (!/^file:/.test(s.url)) continue;",
    "    const rel = path.relative(process.cwd(), url.fileURLToPath(s.url)).split(path.sep).join('/');",
    "    if (prog.indexOf(rel) >= 0) (runs[rel] = runs[rel] || []).push(s.functions);",
    "  }",
    "}",
    String(blockEnd),
    "for (const rel of prog) {",
    "  const src = fs.readFileSync(rel, 'utf8'), seen = new Uint8Array(src.length), skip = new Uint8Array(src.length);",
    "  for (const fns of runs[rel] || []) {",
    "    const cnt = new Int32Array(src.length).fill(-1), all = [];",
    "    fns.forEach(fn => fn.ranges.forEach((r, i) => all.push({ s: r.startOffset, e: r.endOffset, c: r.count, main: i === 0 && fn.functionName === 'main' })));",
    "    all.sort((a, b) => (b.e - b.s) - (a.e - a.s));   // outer ranges first, inner ones override",
    "    all.forEach(r => { for (let i = r.s; i < r.e && i < src.length; i++) cnt[i] = r.c; if (r.main) for (let i = r.s; i < r.e && i < src.length; i++) skip[i] = 1; });",
    "    for (let i = 0; i < src.length; i++) if (cnt[i] > 0) seen[i] = 1;",
    "  }",
    "  if (process.env.MCOV_WEB) { const re = /if\\s*\\(\\s*typeof\\s+document\\s*!==?\\s*['\"]undefined['\"]\\s*\\)/g; let m; while ((m = re.exec(src))) { const e = blockEnd(src, m.index); for (let i = m.index; i < e; i++) skip[i] = 1; re.lastIndex = Math.max(e, re.lastIndex); } }",
    "  let pos = 0, total = 0, cov = 0; const missed = [];",
    "  src.split('\\n').forEach((line, n) => {",
    "    const code = line.replace(/\\/\\/.*$/, '').trim(), start = pos; pos += line.length + 1;",
    "    if (!code || /^[\\]\\)\\};,]+$/.test(code) || /^\\/?\\*/.test(code) || /^main\\(\\s*\\)\\s*;?$/.test(code)) return;",
    "    let any = false, sk = false;",
    "    for (let i = start; i < start + line.length; i++) { if (/\\s/.test(src[i])) continue; if (skip[i]) sk = true; if (seen[i]) any = true; }",
    "    if (sk && !any) return;",
    "    total++; if (any) cov++; else missed.push(n + 1);",
    "  });",
    "  console.log('MERIDIAN-COV ' + rel + ' ' + cov + ' ' + total + ' ' + (missed.join(',') || '-'));",
    "}",
    ""].join("\n");
  var HELPERS = { "meridian_cov.py": PY_COV, "meridian_cov.js": JS_COV };

  /* ---------- reading the output ---------- */
  /* where the block that opens after "at" ends; a brace in a string or a comment is none. The coverage helper carries the same function */
  function blockEnd(src, at) {
    for (var d = 0, i = src.indexOf("{", at), q = ""; i >= 0 && i < src.length; i++) {
      var c = src[i], n = src[i + 1];
      if (q) { if (c === "\\" && q !== "//" && q !== "/*") i++; else if (q === "//" ? c === "\n" : q === "/*" ? c === "*" && n === "/" : c === q || c === "\n" && q !== "`") { if (q === "/*") i++; q = ""; } continue; }
      if (c === "/" && (n === "/" || n === "*")) { q = c + n; i++; }
      else if (c === "\"" || c === "'" || c === "`") q = c;
      else if (c === "{") d++;
      else if (c === "}" && --d === 0) return i + 1;
    }
    return src.length;
  }
  function lineAt(src, off) { return src.slice(0, off).split("\n").length; }
  /* Go: the cover profile ("file:l1.c1,l2.c2 statements count"); func main does not count */
  function goCov(out, files) {
    var at = out.indexOf("MERIDIAN-GOCOV"); if (at < 0) return null;
    var skip = {};
    (files || []).forEach(function (f) {
      var m = /^func main\(\)/m.exec(f.text || ""); if (!m) return;
      skip[f.path] = [lineAt(f.text, m.index), lineAt(f.text, blockEnd(f.text, m.index) - 1)];
    });
    /* the profile says "app/cmd/main.go"; two files called util.go in two folders are two files */
    var named = {}, nameOf = function (p) {
      if (named[p]) return named[p];
      var hit = (files || []).map(function (f) { return f.path; }).filter(function (x) { return p === x || p.slice(-x.length - 1) === "/" + x; }).sort(function (a, b) { return b.length - a.length; })[0];
      return named[p] = hit || p.replace(/^.*\//, "");
    };
    var per = {};
    out.slice(at).split("\n").forEach(function (l) {
      var m = l.match(/^([^\s:]+\.go):(\d+)\.\d+,(\d+)\.\d+ (\d+) (\d+)$/); if (!m || /_test\.go$/.test(m[1])) return;
      var f = nameOf(m[1]), a = +m[2], b = +m[3], n = +m[4], c = +m[5], s = skip[f];
      if (s && a >= s[0] && b <= s[1]) return;
      var p = per[f] = per[f] || { file: f, covered: 0, total: 0, missed: [], seen: {} };
      var key = a + "," + b; if (p.seen[key]) { if (c > 0 && !p.seen[key].c) { p.seen[key].c = true; p.covered += p.seen[key].n; } return; }
      p.seen[key] = { n: n, c: c > 0 }; p.total += n; if (c > 0) p.covered += n; else for (var i = a; i <= b; i++) p.missed.push(i);
    });
    return Object.keys(per).map(function (k) { var p = per[k]; delete p.seen; p.missed = p.missed.filter(function (x, i, arr) { return arr.indexOf(x) === i; }); return p; });
  }
  /* -> { blocked: reason } | { pct, covered, total, files: [{ file, covered, total, missed }] } | { error } */
  function coverage(lang, r, files) {
    var out = String((r && r.out) || "") + "\n" + String((r && r.err) || "");
    var b = out.match(/MERIDIAN-COV-BLOCKED ([^\n]+)/); if (b) return { blocked: b[1].trim() };
    var per = lang === "go" ? goCov(out, files) : null;
    if (!per) {
      per = [];
      out.split("\n").forEach(function (l) {
        var m = l.match(/^MERIDIAN-COV (\S+) (\d+) (\d+) (\S+)$/); if (!m) return;
        per.push({ file: m[1], covered: +m[2], total: +m[3], missed: m[4] === "-" ? [] : m[4].split(",").map(Number).filter(function (x) { return x > 0; }) });
      });
    }
    if (!r || !r.ok) return { error: "the coverage run failed (exit " + (r ? r.exit : "?") + ")" };
    var covered = 0, total = 0; per.forEach(function (p) { covered += p.covered; total += p.total; });
    if (!per.length || !total) return { blocked: "the coverage run measured no program lines" };
    return { pct: Math.floor(covered * 1000 / total) / 10, covered: covered, total: total, files: per };
  }
  function tools(r) { var m = String((r && r.out) || "").match(/MERIDIAN-TOOLS: ([^\n]+)/); return m ? m[1].trim() : ""; }
  function fuzzState(r) {
    var o = String((r && r.out) || "");
    var b = o.match(/MERIDIAN-FUZZ-BLOCKED ([^\n]+)/); if (b) return { blocked: b[1].trim() };
    return { ready: /MERIDIAN-FUZZ-READY/.test(o), ok: /MERIDIAN-FUZZ-OK/.test(o) };
  }
  /* the lines a coverage gap names, with their code, for the model that writes tests for them */
  function missedText(cov, files, max) {
    var byPath = {}; (files || []).forEach(function (f) { byPath[f.path] = String(f.text).split("\n"); byPath[f.path.replace(/^.*\//, "")] = byPath[f.path]; });
    var out = [], n = 0; max = max || 60;
    (cov.files || []).forEach(function (p) {
      var src = byPath[p.file] || byPath[String(p.file).replace(/^.*\//, "")]; if (!p.missed.length) return;
      out.push("-- " + p.file + " (" + p.covered + " of " + p.total + " lines run)");
      p.missed.forEach(function (ln) { if (n++ < max) out.push(ln + ": " + (src ? String(src[ln - 1] || "").trim() : "")); });
    });
    return out.join("\n");
  }
  /* a rough count of the checks in a test file, for the report and to see that rewritten tests did not lose checks */
  function checks(text) {
    var m = String(text || "").replace(/^\s*(#(?!define|\[)|\/\/|--|\/?\*).*$/gm, "").match(/\bassert\w*\s*[\(!]|\bassert\s|\bexpect\s*\(|\bt\.(Error|Fatal)f?\s*\(|\bif\s*\(?.*\)?\s*\{?\s*(fail|return 1|throw|t\.Error|exit 1)|\bcheck\s*\(|\bCHECK\s*\(|\brefute\w*\s*\(/g);
    return m ? m.length : 0;
  }

  /* ---------- 3.0.20 mutation testing: do the tests catch real changes to the program? ----------
     Up to MUT_MAX mutants, spread over the program's files (never the tests), each one small change on one code line:
     a comparison, an arithmetic or logic operator, a boolean, an integer constant. All of them run in ONE Sandbox run: a
     script copies the project, puts one mutant in, runs the locked and edge tests, and prints one line per mutant:
       killed    the tests fail (or hang past MUT_S seconds)            survived  the tests still pass
       invalid   the mutant does not build or parse (never counted)
     equivalent is never guessed: only when it is proven (C and C++: Trivial Compiler Equivalence, the original and the
     mutant compile with -O2 to identical machine code); any other mutant whose behaviour is not proven equal counts as
     survived, so the score is never better than the truth. Invalid and equivalent mutants are not counted. score = killed / (killed + survived); at least MUT_MIN % overall and MUT_FLOOR % in every
     file with MUT_VALID or more valid mutants, so a good total cannot hide a weak file; with fewer than MUT_VALID valid
     mutants in all there is no score, and the stage says so (BLOCKED). */
  var MUT_MAX = 30, MUT_S = 15, MUT_MIN = 80, MUT_FLOOR = 60, MUT_VALID = 5;   /* fewer valid mutants than MUT_VALID give no score that means anything */
  var MUT_OPS = [
    [/ == /, " != ", "== -> !="], [/ != /, " == ", "!= -> =="], [/ <= /, " < ", "<= -> <"], [/ >= /, " > ", ">= -> >"],
    [/ < (?!=)/, " <= ", "< -> <="], [/ > (?!=)/, " >= ", "> -> >="], [/ \+ (?!=)/, " - ", "+ -> -"], [/ - (?!=)/, " + ", "- -> +"],
    [/ \* (?!=)/, " / ", "* -> /"], [/ && /, " || ", "&& -> ||"], [/ \|\| /, " && ", "|| -> &&"], [/ and /, " or ", "and -> or"], [/ or /, " and ", "or -> and"],
    [/\bTrue\b/, "False", "True -> False"], [/\bFalse\b/, "True", "False -> True"], [/\btrue\b/, "false", "true -> false"], [/\bfalse\b/, "true", "false -> true"]
  ];
  /* is this place of the line inside a string? An escaped quote ends none, an apostrophe inside "..." opens none, nor does a Rust lifetime ('a) */
  function inQuotes(line, at) {
    for (var i = 0, q = ""; i < at; i++) {
      var c = line[i];
      if (q) { if (c === "\\") i++; else if (c === q) q = ""; }
      else if (c === "'" && /[&<]/.test(line[i - 1] || "") && /^'[a-z_]\w*(?!\w*')/.test(line.slice(i))) continue;   /* &'a str, <'a> */
      else if (c === "\"" || c === "'" || c === "`") q = c;
    }
    return !!q;
  }
  function codeLine(l) { var t = l.trim(); return t && !/^(#|\/\/|\/\*|\*|import |from |#include|using |package |require|use |--)/.test(t) && !/^["'`]/.test(t); }
  /* lines no test can reach, left out as in coverage: main() and the __main__ guard, C/C++ code under #ifndef TESTING, the
     require.main line, func main, a web page's DOM wiring */
  function unreachable(lang, text) {
    var L = String(text).split("\n"), skip = {};
    function braceBlock(i) { var d = 0, seen = false; for (var j = i; j < L.length; j++) { skip[j + 1] = 1; for (var c = 0; c < L[j].length; c++) { if (L[j][c] === "{") { d++; seen = true; } else if (L[j][c] === "}") d--; } if (seen && d <= 0) return; } }
    L.forEach(function (l, i) {
      if (lang === "python" && (/^def main\(/.test(l) || /^if __name__/.test(l))) { skip[i + 1] = 1; for (var j = i + 1; j < L.length && (/^\s/.test(L[j]) || !L[j].trim()); j++) skip[j + 1] = 1; }
      if ((lang === "c" || lang === "cpp") && /^\s*#\s*ifndef\s+TESTING\b/.test(l)) { var d = 0; for (var k = i; k < L.length; k++) { skip[k + 1] = 1; if (/^\s*#\s*if/.test(L[k])) d++; else if (/^\s*#\s*endif/.test(L[k]) && --d === 0) break; } }
      if (/require\.main === module/.test(l)) skip[i + 1] = 1;
      if (/^\s*(export\s+)?function main\s*\(/.test(l) || (lang === "go" && /^func main\(\)/.test(l))) braceBlock(i);
      if (lang === "web" && /if\s*\(\s*typeof\s+document\s*!==?/.test(l)) braceBlock(i);
    });
    return skip;
  }
  function mutate(lang, files, P) {
    var prog = files.filter(function (f) { return !P.isTest.test(f.path) && !/\.(html|css|toml|mod|json|md)$/.test(f.path) && f.path !== "check_page.js"; }), all = [];
    prog.forEach(function (f) {
      var skip = unreachable(lang, f.text);
      String(f.text).split("\n").forEach(function (l, i) {
        if (!codeLine(l) || skip[i + 1]) return;
        MUT_OPS.forEach(function (op) { var m = op[0].exec(l); if (m && !inQuotes(l, m.index)) all.push({ file: f.path, line: i + 1, op: op[2], to: l.slice(0, m.index) + op[1] + l.slice(m.index + m[0].length), from: l }); });
        var n = /(^|[^\w.])(\d+)(?![\w.])/.exec(l); if (n && !inQuotes(l, n.index) && !/\[\s*\d+\s*\]/.test(l)) all.push({ file: f.path, line: i + 1, op: n[2] + " -> " + (Number(n[2]) + 1), from: l, to: l.slice(0, n.index + n[1].length) + (Number(n[2]) + 1) + l.slice(n.index + n[0].length) });
      });
    });
    var step = Math.max(1, all.length / MUT_MAX), picked = [];
    for (var x = 0; x < all.length && picked.length < MUT_MAX; x += step) picked.push(all[Math.floor(x)]);
    var extra = [], byPath = {}; prog.forEach(function (f) { byPath[f.path] = f.text; });
    picked.forEach(function (m, k) {
      var lines = String(byPath[m.file]).split("\n"); lines[m.line - 1] = m.to; m.k = k + 1;
      extra.push({ path: "mut/" + m.k + "/" + m.file, text: lines.join("\n") });
    });
    extra.push({ path: "mut/anchors.sh", text: P.anchors });
    var tce = (lang === "c" || lang === "cpp") ? (lang === "cpp" ? "c++ -std=c++17" : "cc -std=c11") + " -O2 -DTESTING -S -o" : "";
    var bad = "SyntaxError|IndentationError|: error:|error\\[E[0-9]+\\]|error TS[0-9]+|undefined reference|cannot find symbol|Parse error|syntax error";
    /* what a build left behind is not copied for each mutant; cargo builds them all into one target folder */
    var LEFT = ["mut", "mrun", "mlog", "target", "covo", "so", "out", "sout", "corpus", "node_modules", ".git", "test_bin", "edge_bin", "fuzz_bin"].map(function (x) { return " -e " + x; }).join("");
    var cmd = "export CARGO_TARGET_DIR=\"$PWD/target\"; n=" + picked.length + "; k=1\nwhile [ $k -le $n ]; do\n"
      + "  rm -rf mrun && mkdir mrun || exit 3\n"
      + "  ls -A | grep -v -x" + LEFT + " | while IFS= read -r f; do cp -R \"$f\" mrun/ || exit 3; done || exit 3\n"
      + "  cp -R mut/$k/. mrun/ || exit 3\n"
      + (tce ? "  mf=$(cd mut/$k && find . -type f | head -n 1); if " + tce + " mo.s \"$mf\" 2>/dev/null && " + tce + " mm.s \"mrun/$mf\" 2>/dev/null && cmp -s mo.s mm.s; then rm -f mo.s mm.s; echo \"MERIDIAN-MUT $k equivalent\"; k=$((k + 1)); continue; fi; rm -f mo.s mm.s\n" : "")
      + "  ( cd mrun && timeout " + MUT_S + " sh ../mut/anchors.sh ) > mlog 2>&1; rc=$?\n"
      + "  if [ $rc -eq 0 ]; then st=survived; elif grep -qE '" + bad + "' mlog; then st=invalid; else st=killed; fi\n"
      + "  echo \"MERIDIAN-MUT $k $st\"; k=$((k + 1))\ndone\nrm -rf mrun mlog\n";
    return { mutants: picked, extra: extra, cmd: cmd, timeoutS: Math.min(600, picked.length * MUT_S + 60) };
  }
  /* -> { killed, survived, invalid, score, files: [{file, killed, survived, score}], weak: [file], survivors: [mutant], ok } */
  function mutationScore(r, mutants) {
    var st = {}; String((r && r.out) || "").split("\n").forEach(function (l) { var m = l.match(/^MERIDIAN-MUT (\d+) (killed|survived|invalid|equivalent)$/); if (m) st[m[1]] = m[2]; });
    var per = {}, K = 0, S = 0, I = 0, Q = 0, survivors = [];
    mutants.forEach(function (m) {
      var s = st[m.k] || "invalid", p = per[m.file] = per[m.file] || { file: m.file, killed: 0, survived: 0, invalid: 0 }; m.status = s;
      if (s === "killed") { K++; p.killed++; } else if (s === "survived") { S++; p.survived++; survivors.push(m); } else if (s === "equivalent") { Q++; p.equivalent = (p.equivalent || 0) + 1; } else { I++; p.invalid++; }
    });
    var files = Object.keys(per).map(function (k) { var p = per[k], v = p.killed + p.survived; p.score = v ? Math.floor(p.killed * 1000 / v) / 10 : null; return p; });
    var weak = files.filter(function (p) { return p.killed + p.survived >= MUT_VALID && p.score < MUT_FLOOR; }).map(function (p) { return p.file; });
    var valid = K + S, score = valid ? Math.floor(K * 1000 / valid) / 10 : null;
    return { killed: K, survived: S, invalid: I, equivalent: Q, score: score, files: files, weak: weak, survivors: survivors, valid: valid, enough: valid >= MUT_VALID, ok: valid >= MUT_VALID && score >= MUT_MIN && !weak.length };
  }

  /* ---------- 3.0.20 the repository map: a symbol and dependency graph, ranked (our own, after Aider's repo-map idea) ----------
     Definitions per language from the code itself; references are identifier tokens of the code with strings and comments
     removed, so a name in a comment or a string is never a use. Edge A -> B for every use in A of a name B defines (weighted
     by count); PageRank (damping 0.85, 30 rounds, personalised toward the files in focus) ranks the files; the map lists the
     top files with their definition lines within a character budget. -> { nodes, edges: [{from, to, w, names}], rank: {path: r}, text } */
  var DEF = {
    python: /^\s*(?:async\s+)?(?:def|class)\s+([A-Za-z_]\w*)|^([A-Z_][A-Z0-9_]*)\s*=/,
    javascript: /^\s*(?:export\s+)?(?:async\s+)?(?:function\s*\*?\s*([A-Za-z_$][\w$]*)|class\s+([A-Za-z_$][\w$]*)|(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=)/,
    c: /^(?:static\s+|inline\s+|extern\s+)*[A-Za-z_][\w\s\*]*?\b([A-Za-z_]\w*)\s*\([^;]*\)\s*\{?\s*$|^\s*(?:typedef\s+)?struct\s+([A-Za-z_]\w*)|^#define\s+([A-Za-z_]\w*)/,
    go: /^func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)|^type\s+([A-Za-z_]\w*)|^(?:var|const)\s+([A-Za-z_]\w*)/,
    rust: /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:fn|struct|enum|trait|type|const|static|mod)\s+([A-Za-z_]\w*)/,
    ruby: /^\s*(?:def\s+(?:self\.)?|class\s+|module\s+)([A-Za-z_]\w*[?!]?)/,
    lua: /^\s*(?:local\s+)?function\s+(?:[\w.]+[.:])?([A-Za-z_]\w*)|^\s*local\s+([A-Za-z_]\w*)\s*=/,
    bash: /^\s*(?:function\s+)?([A-Za-z_][\w-]*)\s*\(\)/,
    perl: /^\s*sub\s+([A-Za-z_]\w*)/, php: /^\s*(?:(?:public|private|protected|static|final|abstract)\s+)*(?:function\s+([A-Za-z_]\w*)|class\s+([A-Za-z_]\w*))/,
    jvm: /^\s*(?:(?:public|private|protected|internal|static|final|abstract|open|override|data|sealed|suspend)\s+)*(?:fun|class|interface|object|enum\s+class|val|var)\s+([A-Za-z_]\w*)|^\s*(?:(?:public|private|protected|static|final|abstract)\s+)+[\w<>\[\],\s]+\s+([A-Za-z_]\w*)\s*\(/
  };
  var DEF_OF = { typescript: "javascript", web: "javascript", cpp: "c", kotlin: "jvm", java: "jvm" };
  /* strings and comments in one pass, whichever begins first: the apostrophe in "// don't" opens no string, the "//" in "http://" no comment */
  function stripCode(lang, t) {
    var ch = lang === "rust" ? "'(?:[^'\\\\\\n]|\\\\[^\\n]*?)'" : "'(?:[^'\\\\\\n]|\\\\.)*'";
    var com = lang === "python" || lang === "ruby" || lang === "bash" || lang === "perl" ? "#[^\\n]*" : lang === "lua" ? "--[^\\n]*" : (lang === "php" ? "#[^\\n]*|" : "") + "\\/\\*[\\s\\S]*?\\*\\/|\\/\\/[^\\n]*";
    return String(t).replace(new RegExp("(\"(?:[^\"\\\\\\n]|\\\\.)*\"|" + ch + "|`(?:[^`\\\\]|\\\\.)*`)|" + com, "g"), function (m, str) { return str ? '""' : " "; });
  }
  function repoMap(lang, files, o) {
    o = o || {}; var rx = DEF[DEF_OF[lang] || lang] || DEF.javascript, focus = o.focus || [], budget = o.budget || 4000;
    var src = (files || []).filter(function (f) { return !/\.(html|css|toml|mod|json|md|txt)$/.test(f.path); });
    var defs = {}, sig = {};
    src.forEach(function (f) {
      sig[f.path] = [];
      String(f.text).split("\n").forEach(function (l, i) {
        var m = rx.exec(l); if (!m) return;
        var name = m.slice(1).filter(Boolean)[0]; if (!name || name === "main") return;
        (defs[name] = defs[name] || []).push(f.path); sig[f.path].push((i + 1) + ": " + l.trim().slice(0, 160));
      });
    });
    var edges = {};
    src.forEach(function (f) {
      var toks = stripCode(lang, f.text).match(/[A-Za-z_$][\w$]*/g) || [];
      var count = {}; toks.forEach(function (t) { count[t] = (count[t] || 0) + 1; });
      Object.keys(count).forEach(function (t) {
        (defs[t] || []).forEach(function (to) {
          if (to === f.path) return;
          var key = f.path + "\u0000" + to, e = edges[key] = edges[key] || { from: f.path, to: to, w: 0, names: [] };
          e.w += count[t]; if (e.names.indexOf(t) < 0) e.names.push(t);
        });
      });
    });
    var E = Object.keys(edges).map(function (k) { return edges[k]; }), N = src.map(function (f) { return f.path; }), n = N.length || 1;
    var pers = {}; N.forEach(function (p) { pers[p] = focus.length ? (focus.indexOf(p) >= 0 ? 1 / focus.length : 0) : 1 / n; });
    var rank = {}; N.forEach(function (p) { rank[p] = 1 / n; });
    var out = {}; E.forEach(function (e) { out[e.from] = (out[e.from] || 0) + e.w; });
    for (var it = 0; it < 30; it++) {
      var nx = {}; N.forEach(function (p) { nx[p] = 0.15 * pers[p]; });
      var dangling = 0; N.forEach(function (p) { if (!out[p]) dangling += rank[p]; });
      E.forEach(function (e) { nx[e.to] += 0.85 * rank[e.from] * e.w / out[e.from]; });
      N.forEach(function (p) { nx[p] += 0.85 * dangling * pers[p]; });
      rank = nx;
    }
    var order = N.slice().sort(function (a, b) { return rank[b] - rank[a]; }), text = "", used = 0;
    order.forEach(function (p) {
      var block = p + " (rank " + rank[p].toFixed(3) + ")\n" + sig[p].map(function (x) { return "  " + x; }).join("\n") + "\n";
      if (used + block.length <= budget) { text += block; used += block.length; }
    });
    return { nodes: N, edges: E, rank: rank, text: text.trim() };
  }

  /* ---------- 3.0.20 the Language Capability Contract: what each language really has here, checked by tests/codeenginetest.js ----------
     status: full (layout, strict, edge, coverage, mutation, repo map, the Fixer's templates), partial (runs and is checked;
     what is missing is named), planned (the Termux package exists, verified in termux-packages; not wired yet) */
  var CONTRACT = {
    python: { pkg: "python", status: "full", lint: "py_compile + ruff/pyflakes", cov: "trace (stdlib)", templates: true },
    javascript: { pkg: "nodejs", status: "full", lint: "node --check", cov: "V8", templates: true },
    web: { pkg: "nodejs", status: "full", lint: "node --check + page check", cov: "V8 (DOM wiring left out)", templates: true },
    typescript: { pkg: "nodejs + typescript (npm)", status: "full", lint: "tsc --strict", cov: "V8 on out/", templates: true },
    c: { pkg: "clang", status: "full", lint: "-Wall -Wextra -Werror, UBSan/ASan", cov: "gcov/llvm-cov", fuzz: "libFuzzer", templates: true },
    cpp: { pkg: "clang", status: "full", lint: "-Wall -Wextra -Werror, UBSan/ASan", cov: "gcov/llvm-cov", fuzz: "libFuzzer", templates: true },
    go: { pkg: "golang", status: "full", lint: "go vet", cov: "cover profile", templates: true },
    rust: { pkg: "rust", status: "partial", lint: "clippy / -D warnings", cov: "", missing: "coverage (no cargo-llvm-cov in the Sandbox)", templates: true },
    ruby: { pkg: "ruby", status: "partial", lint: "ruby -wc", cov: "", missing: "coverage", templates: true },
    lua: { pkg: "lua54", status: "partial", lint: "luac -p", cov: "", missing: "coverage", templates: true },
    bash: { pkg: "bash", status: "partial", lint: "bash -n + shellcheck", cov: "", missing: "coverage", templates: true },
    java: { pkg: "openjdk-21", status: "partial", lint: "javac -Xlint:all -Werror", cov: "", missing: "coverage (no JaCoCo), the Fixer's templates", templates: false },
    kotlin: { pkg: "openjdk-21 kotlin", status: "partial", lint: "kotlinc -Werror", cov: "", missing: "coverage, the Fixer's templates", templates: false },
    scala: { pkg: "scala", status: "planned" }, groovy: { pkg: "groovy", status: "planned" }, csharp: { pkg: "dotnet8.0 / dotnet9.0", status: "planned" },
    swift: { pkg: "swift", status: "planned" }, zig: { pkg: "zig", status: "planned" }, nim: { pkg: "nim", status: "planned" }, dart: { pkg: "dart", status: "planned" },
    perl: { pkg: "perl", status: "partial", lint: "perl -wc, warnings as errors", cov: "", missing: "coverage (no Devel::Cover), the Fixer's templates", templates: false },
    php: { pkg: "php", status: "partial", lint: "php -l, notices and warnings as errors", cov: "", missing: "coverage (no Xdebug/PCOV), the Fixer's templates", templates: false },
    haskell: { pkg: "ghc", status: "planned" },
    elixir: { pkg: "elixir", status: "planned" }, erlang: { pkg: "erlang", status: "planned" }, crystal: { pkg: "crystal", status: "planned" }
  };

  W_set();
  function W_set() {
    window.MeridianCodeEngine = {
      COVER_MIN: COVER_MIN, FUZZ_S: FUZZ_S, DRAFTS: DRAFTS,
      has: function (lang) { return !!LANG[lang]; },
      /* -> { edge, isTest, anchors, strict, strictLabel, cov, covFiles?, covNote?, fuzz? } with the helper files' text */
      plan: function (lang) {
        if (!LANG[lang]) return null;
        var p = LANG[lang]();
        p.helpers = (p.covFiles || []).map(function (n) { return { path: n, text: HELPERS[n] }; });
        return p;
      },
      /* the one command that installs a language's tools in Termux ("" for one that is only planned), and the language Termux is asked about (a web page's tests run in Node) */
      install: function (lang) { var c = CONTRACT[lang]; if (!c || c.status === "planned") return ""; return "pkg install -y " + c.pkg.replace(/ \+ typescript \(npm\)$/, "") + (lang === "typescript" ? " && npm install -g typescript" : ""); },
      runsOn: function (lang) { return lang === "web" ? "javascript" : lang; },
      contract: function () { return JSON.parse(JSON.stringify(CONTRACT)); }, repoMap: repoMap, MUT_MIN: MUT_MIN, MUT_FLOOR: MUT_FLOOR, MUT_VALID: MUT_VALID, MUT_MAX: MUT_MAX, mutate: mutate, mutationScore: mutationScore,
      coverage: coverage, tools: tools, fuzzState: fuzzState, missedText: missedText, checks: checks, _inQuotes: inQuotes, _stripCode: stripCode, _blockEnd: blockEnd, helper: function (n) { return HELPERS[n] || ""; }
    };
  }
})();
