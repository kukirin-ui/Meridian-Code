/* Meridian Forge (3.0.00): Parallel's production line. From one sentence to a tested, cleaned, security-reviewed, packaged
   product, with the whole suite taking part. window.MeridianForge.

   Stages, each with its status, time and evidence (nothing is called done that was not checked):
     spec          what is asked: product kind, language (chosen from what is installed and what worked before), size,
                   requirements and acceptance criteria. A model drafts the spec when one is free; without one the kind's
                   own template is used. Offensive tools are refused here: the Forge builds defensive security only.
     knowledge     what the suite knows (knowledge.find: the library, learned cards, lessons of what failed), each with how far
                   it was tested; lessons are passed on as "avoid".
     system        what this phone can do now: the language's toolchain in Termux (versions), Core's Survival Mode, free
                   memory, which model slots are up (Chat's main 8080, helper 8081, judge 8082). A missing toolchain stops
                   the line with the exact install command: installing is the owner's step.
     architecture  the plan of parts (Code on request plans it); reviewed before any part is written: model-free checks
                   (every requirement covered by a part, part sizes) and, when the judge slot is up, the judge's review,
                   which may reorder the parts.
     build         Code on request writes each part with its tests, the Sandbox runs them, Diagnose repairs, every part
                   proven before the next. No size cap (Constitution C7).
     diagnosis     only when the build did not pass: the panel. Every free model slot diagnoses the failure on its own,
                   model-free localization ranks the lines, and the hypotheses that independent slots agree on are tried
                   in one more full build. Disagreement is reported, not hidden.
     clean         the language's own checkers in the Sandbox (compile checks, linters that are installed); warnings counted.
     security      a static review of every file: secrets, command and code injection, unsafe C functions, disabled TLS
                   checks, dangerous deletes, plaintext transport. Each finding: file, line, rule, severity, what to do.
     product       the product: the program and its tests, README.md (spec, architecture, how to build, run and test,
                   security, trust), FORGE.json (every stage with its evidence) and MANIFEST.sha256 (every file's hash).
     learn         the suite learns: an outcome per stage for the Learning Kernel, a recipe card for this kind of product
                   (trust SOURCE until reused and verified), the report as a document in Core's Mind.
   Saving the product into Termux is a consequential action (Constitution C4): it goes through Core's Proof Engine with all
   eight parts, writes into a new folder only (any size, in chunks), and is verified by sha256sum -c afterwards. */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("forge", function () { return window.MeridianForge; });
(function (W) {
  "use strict";
  if (W.MeridianForge) return;

  var STAGES = [
    { id: "spec", name: "Understand the request" },
    { id: "knowledge", name: "Gather what the suite knows" },
    { id: "system", name: "Check the system" },
    { id: "architecture", name: "Plan and review the architecture" },
    { id: "build", name: "Write, test and repair every part" },
    { id: "diagnosis", name: "Multiple diagnosis" },
    { id: "clean", name: "Clean" },
    { id: "security", name: "Security review" },
    { id: "product", name: "Assemble the product" },
    { id: "learn", name: "Teach the suite" }
  ];
  var NAME = { python: "Python", c: "C", cpp: "C++", javascript: "JavaScript", typescript: "TypeScript", bash: "Bash", go: "Go", rust: "Rust", lua: "Lua", ruby: "Ruby", java: "Java", kotlin: "Kotlin", perl: "Perl", php: "PHP", web: "web page" };
  /* which package a language needs, and which toolchain runs it: the code engine's table */
  function pkgOf(lang) { var E = W.MeridianCodeEngine; return E ? E.install(lang) : ""; }
  function runsOn(lang) { var E = W.MeridianCodeEngine; return E ? E.runsOn(lang) : lang; }

  /* the kinds of product the Forge knows how to shape; size is a starting estimate the owner can change, never a cap */
  var KINDS = [
    { id: "engine3d", label: "3D engine", rx: /\b(3d|three[- ]?d|engine|renderer|ray ?trac\w*|rasteri[sz]\w*|mesh|quaternion|physics)\b/i, size: 8000,
      langs: ["cpp", "rust", "c", "go", "typescript", "python"],
      needs: ["vector, matrix and quaternion math with exact tests", "a scene graph with transforms", "a software renderer into an image buffer, testable without a screen", "a fixed-step physics update with collision tests", "loading a simple mesh format"] },
    { id: "game", label: "game", rx: /\b(game|igr[aeu]|igrica|platformer|puzzle|snake|tetris|chess|šah|rpg|shooter|arcade)\b/i, size: 2500,
      langs: ["cpp", "rust", "c", "javascript", "python", "lua", "go"],
      needs: ["game rules and state separated from drawing and input", "a fixed-step game loop", "deterministic tests of the rules with a seeded random generator", "scoring, win and loss conditions", "a text or buffer renderer that tests can read"] },
    { id: "security", label: "defensive security tool", rx: /\b(antivirus|anti-virus|virus scan\w*|malware scan\w*|scanner|yara|integrity|hash check|firewall|intrusion|ids|audit|security|sigurnos\w*|zaštit\w*)\b/i, size: 4000,
      langs: ["python", "go", "rust", "c", "cpp"],
      needs: ["a signature database (hashes and byte patterns) with a versioned format", "a file walker with limits on depth, size and symlinks", "heuristics that explain every score", "quarantine that moves and never deletes without the owner's consent", "tests with harmless test files only (EICAR-style strings, made at test time)", "a report of what was scanned, found and skipped"] },
    { id: "server", label: "server", rx: /\b(server|api|http|rest|websocket|backend|poslužitelj)\b/i, size: 1500,
      langs: ["go", "python", "javascript", "rust", "typescript"],
      needs: ["request routing with input validation", "handlers separated from transport so tests call them directly", "errors with status codes", "no secrets in code: configuration from the environment"] },
    { id: "library", label: "library", rx: /\b(library|biblioteka|module|sdk|parser|compiler|interpreter|lexer|vm|virtual machine)\b/i, size: 1500,
      langs: ["rust", "go", "cpp", "python", "typescript", "c"],
      needs: ["a small public API with documentation comments", "errors as values, not crashes", "tests for every public function, edge cases included"] },
    { id: "data", label: "data tool", rx: /\b(csv|json|data|analy[sz]\w*|statistic\w*|report|izvještaj|podac\w*)\b/i, size: 600,
      langs: ["python", "go", "rust", "javascript"],
      needs: ["parsing with clear errors for bad input", "the computation separated from reading and printing", "tests with small fixed data sets"] },
    { id: "suite", label: "suite", rx: /\b(suite|platform|ecosystem|sustav aplikacija)\b/i, size: 12000,
      langs: ["go", "rust", "python", "typescript"],
      needs: ["independent components with typed interfaces between them", "one shared data model", "each component testable alone", "an integration test across components"] },
    { id: "cli", label: "command-line tool", rx: /\b(cli|command[- ]line|tool|alat|script|skripta|utility)\b/i, size: 400,
      langs: ["python", "go", "rust", "bash", "javascript"],
      needs: ["arguments parsed with help text", "the logic in functions that tests call", "exit codes that mean something"] }
  ];
  var PROGRAM = { id: "program", label: "program", size: 500, langs: ["python", "javascript", "go", "rust", "cpp", "c"], needs: ["the logic in functions that tests call", "clear errors for bad input"] };
  /* what the Forge does not build: tools that attack systems or people (defensive security is built above) */
  var OFFENSIVE = /\b(ransomware|keylogger|key ?logger|botnet|ddos|credential (stealer|harvest\w*)|steal\w* (passwords?|cookies|credentials)|phishing (kit|page)|exploit kit|rootkit|backdoor|spyware|stalkerware|crypto ?jacker)\b/i;

  var CG = function () { return W.MeridianCodegen || null; }, MM = function () { return W.MeridianMind || null; };
  var running = false, stopped = false, last = null;

  function now() { return Date.now(); }
  function toks(s) { return String(s || "").toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []; }
  function plain(s) { return String(s || "").replace(/đ/g, "d").replace(/Đ/g, "D").normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }   /* šah -> sah */
  function slug(s) { return toks(plain(s)).slice(0, 5).join("-").replace(/[^a-z0-9-]/g, "").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 40).replace(/-$/, "") || "product"; }
  function clip(s, n) { s = String(s == null ? "" : s); return s.length > n ? s.slice(0, n) + "…" : s; }
  function jsonOf(text) {
    var t = String(text || ""), a = t.indexOf("{"), b = t.lastIndexOf("}");
    if (a < 0 || b <= a) return null;
    try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { return null; }
  }
  function engine() { var C = CG(); try { return C && C.engine ? C.engine() : null; } catch (e) { return null; } }
  /* the model slots that are up: main always when Chat shares a model; helper and judge when Chat runs them */
  /* the seats Chat has a model on (its engine record says which); each is asked by its job, Core picks the server (3.0.30)
     and starts one that is down (3.0.37, the Framework) */
  function seats() {
    var e = engine(), out = [];
    if (e && e.url) out.push({ id: "main", job: "fix", url: e.url, name: e.name || "main" });
    if (e && e.helper && e.helper.url) out.push({ id: "helper", job: "helper", url: e.helper.url, name: e.helper.name || "helper" });
    if (e && e.judge && e.judge.url) out.push({ id: "judge", job: "judge", url: e.judge.url, name: e.judge.name || "judge" });
    return out.filter(function (s, i) { return !out.slice(0, i).some(function (o) { return o.url === s.url && o.name === s.name; }); });   /* one model in two seats is one voice */
  }
  function askK(what, input, seconds) { return MeridianEngines.ask("knowledge", what, input, { from: "forge", seconds: seconds }); }
  function armMean(key) {
    var M = MM(), m = M && M.mirror ? M.mirror() : null, best = null;
    ((m && m.arms) || []).forEach(function (a) { var k = String(a.key); if (k === key || k.indexOf(key) === 0 && !/[\w+#]/.test(k.charAt(key.length))) best = a;   /* program:c is not program:cpp */ });
    return best ? best.mean : 0.5;
  }

  /* ---------------------------------------------------------------- spec */

  function kindOf(prompt) {
    for (var i = 0; i < KINDS.length; i++) if (KINDS[i].rx.test(prompt)) return KINDS[i];
    return PROGRAM;
  }

  /** the language: the owner's choice; else the kind's languages that are installed, ranked by how Forge builds went here */
  function chooseLang(kind, asked, installed) {
    if (asked && !NAME[asked]) return { lang: asked, why: "chosen by you", unknown: true };   /* never quietly another one */
    if (asked) return { lang: asked, why: "chosen by you" };
    var ok = kind.langs.filter(function (l) { return installed[runsOn(l)]; });
    if (!ok.length) return { lang: kind.langs[0], why: "none of " + kind.langs.map(function (l) { return NAME[l]; }).join(", ") + " is installed; " + NAME[kind.langs[0]] + " fits a " + kind.label + " best", missing: true };
    var ranked = ok.map(function (l, i) { return { l: l, s: armMean("parallel:forge:build|" + kind.id + ":" + l) - i * 0.04 }; }).sort(function (a, b) { return b.s - a.s; });
    var top = ranked[0];
    return { lang: top.l, why: NAME[top.l] + ": installed, fits a " + kind.label + (Math.abs(armMean("parallel:forge:build|" + kind.id + ":" + top.l) - 0.5) > 0.01 ? ", and Forge builds in it went " + Math.round(armMean("parallel:forge:build|" + kind.id + ":" + top.l) * 100) + "% well here" : "") };
  }

  function specPrompt(prompt, kind, lang, size) {
    return "Turn this request into a precise software specification. Answer with one JSON object only, no prose:\n"
      + '{"name": short product name, "goal": one sentence, "features": [what it must do, each testable], "acceptance": [checks that prove it works, each runnable as a test], "nonGoals": [what it will not do], "risks": [what could go wrong]}\n'
      + "Kind: " + kind.label + ". Language: " + NAME[lang] + ". Target size about " + size + " lines.\n"
      + "It must run in Termux on an Android phone with no network access during tests and no screen (tests read text or buffers).\n"
      + "Request: " + prompt;
  }

  function templateSpec(prompt, kind) {
    return { name: slug(prompt).replace(/-/g, " "), goal: prompt.trim(), features: kind.needs.slice(), acceptance: kind.needs.map(function (n) { return "a test proves: " + n; }),
      nonGoals: ["network access during tests", "a graphical window (output goes to text or image buffers)"], risks: ["the size estimate may be off; parts are added as the plan needs"], from: "template" };
  }

  /* ---------------------------------------------------------------- knowledge */

  /** asked with the request and with every requirement of the spec, so knowledge about each planned part is found; the lessons of
   *  what failed come with it, as "avoid" */
  function knowledge(prompt, kind, spec, lang) {
    var out = { text: "", used: [], byTrust: {}, core: true }, asks = [prompt + " " + kind.label].concat(((spec && spec.features) || []).slice(0, 12)), parts = [], seen = {}, left = 6000;
    return asks.reduce(function (p, a, n) {
      return p.then(function () {
        if (left < 300 || stopped) return null;
        return askK("find", { q: a, task: true, app: "parallel", room: "small", chars: Math.min(left, n ? 900 : 2400), notes: n ? 1 : 4, proven: n ? undefined : { lang: lang, error: { signature: a }, lessons: 6 } }, 5).then(function (r) {
          var o = r.output; if (!o) { if (!n) out.core = false; return; }
          var fresh = o.cards.filter(function (c) { return !seen[c.id]; });
          (n ? [] : o.lessons).forEach(function (l) {
            if (seen[l.id] || left < 300) return; seen[l.id] = 1; var t = "AVOID (failed before): " + clip(String(l.tried).replace(/\s+/g, " "), 300) + " for " + clip(l.error && l.error.signature, 160); parts.push(t); left -= t.length;
            out.used.push({ id: l.id, title: clip(l.error && l.error.signature, 160), trust: "FAILED", kind: "lesson" }); out.byTrust.FAILED = (out.byTrust.FAILED || 0) + 1;
          });
          if (!fresh.length) return;   /* the same cards again: they are in the text already */
          parts.push(o.text); left -= o.text.length;
          fresh.forEach(function (c) { var tr = String(c.status || "unverified").toUpperCase(); seen[c.id] = 1; out.used.push({ id: c.id, title: c.title, trust: tr, kind: c.from }); out.byTrust[tr] = (out.byTrust[tr] || 0) + 1; });
        });
      });
    }, Promise.resolve()).then(function () {
      if (parts.length) out.text = "What the Meridian suite already knows (each card says how far it was tested; AVOID = a change that failed before; leave out what does not fit):\n" + parts.join("\n\n");
      return out;
    });
  }

  /* ---------------------------------------------------------------- architecture review */

  function coverage(spec, plan) {
    var parts = plan.map(function (p) { return toks(p.what + " " + p.path); });
    return (spec.features || []).map(function (f) {
      var ft = toks(f).filter(function (w) { return w.length > 3; }), best = 0, at = "";
      parts.forEach(function (pt, i) { var hit = ft.filter(function (w) { return pt.indexOf(w) >= 0; }).length; if (hit > best) { best = hit; at = plan[i].path; } });
      return { feature: f, part: best ? at : "", covered: best > 0 };
    });
  }

  function reviewPlan(ctx, plan) {
    var st = ctx.stage("architecture");
    var cov = coverage(ctx.spec, plan), uncovered = cov.filter(function (c) { return !c.covered; });
    st.detail = plan.length + " parts, " + plan.reduce(function (n, p) { return n + (p.lines || 0); }, 0) + " lines planned; " + (cov.length - uncovered.length) + " of " + cov.length + " requirements map to a part";
    ctx.report.architecture = { parts: plan.map(function (p) { return { path: p.path, lines: p.lines, what: p.what }; }), coverage: cov, review: null };
    var judge = seats().filter(function (s) { return s.id === "judge"; })[0], C = CG();
    if (!judge || !C || !C.askJob) {
      st.evidence.push("model-free review: requirement coverage" + (uncovered.length ? "; not mapped: " + uncovered.map(function (u) { return u.feature; }).join("; ") : ""));
      st.status = uncovered.length ? "warn" : "ok"; ctx.emit();
      return Promise.resolve(plan);
    }
    st.detail += "; the judge (" + judge.name + ") reviews it"; ctx.emit();
    var msg = "Review this software plan against its specification. Answer with one JSON object only: "
      + '{"ok": true|false, "issues": [problems, each one sentence], "order": [the part paths in the order they should be built, dependencies first]}\n'
      + "Specification: " + JSON.stringify({ goal: ctx.spec.goal, features: ctx.spec.features }) + "\nPlan: " + JSON.stringify(plan.map(function (p) { return { path: p.path, what: p.what, lines: p.lines }; }));
    return C.askJob(judge.job, judge.name, [{ role: "user", content: msg }], { maxTokens: 900, temperature: 0.1, slot: "judge", base: judge.url }).then(function (a) {
      var j = a.ok ? jsonOf(a.text) : null, out = plan;
      if (j && Array.isArray(j.order) && j.order.length === plan.length) {
        var by = {}; plan.forEach(function (p) { by[p.path] = p; });
        var re = j.order.map(function (p) { return by[p]; });
        if (re.every(Boolean)) out = re;
      }
      ctx.report.architecture.review = j ? { by: judge.name, ok: !!j.ok, issues: (j.issues || []).slice(0, 12), reordered: out !== plan } : { by: judge.name, error: a.err || "no readable review" };
      st.evidence.push(j ? "judge review: " + ((j.issues || []).length ? (j.issues || []).length + " issues" : "no issues") + (out !== plan ? "; parts reordered, dependencies first" : "") : "judge review unreadable: " + (a.err || ""));
      st.status = (j && j.ok === false) || uncovered.length ? "warn" : "ok"; ctx.emit();
      return out;
    }, function () { st.status = "warn"; st.evidence.push("the judge did not answer; model-free review only"); ctx.emit(); return plan; });
  }

  /* ---------------------------------------------------------------- the diagnosis panel */

  /* where the failure points: the Repair engine reads the error and the code, no model and no run (repair.diagnose) */
  function excerpt(files, err, lang) {
    return MeridianEngines.ask("repair", "diagnose", { files: files, error: err, lang: lang }, { from: "forge", seconds: 30 }).then(function (r) { return shown(files, (r.output && r.output.where || []).slice(0, 4)); });
  }
  function shown(files, spots) {
    var parts = spots.map(function (s) {
      var f = files.filter(function (x) { return x.path === s.file; })[0]; if (!f) return "";
      var L = String(f.text).split("\n"), a = Math.max(0, s.line - 6), b = Math.min(L.length, s.line + 5);
      return "### " + s.file + " lines " + (a + 1) + "-" + b + "\n" + L.slice(a, b).map(function (x, i) { return (a + i + 1) + ": " + x; }).join("\n");
    }).filter(Boolean);
    if (!parts.length) parts = files.slice(0, 3).map(function (f) { return "### " + f.path + "\n" + clip(f.text, 2500); });
    return { text: parts.join("\n\n"), spots: spots };
  }

  /** every free slot diagnoses on its own; hypotheses agree when they name the same file within 4 lines or share the cause */
  function panel(ctx, files, err) {
    var st = ctx.stage("diagnosis"), C = CG(), ss = seats();
    return excerpt(files, err, ctx.report.lang).then(function (ex) {
    st.evidence.push("model-free localization: " + (ex.spots.length ? ex.spots.map(function (s) { return s.file + ":" + s.line; }).join(", ") : "no line named by the error"));
    if (!C || !C.askJob || !ss.length) { st.status = "warn"; st.detail = "no model slot is up: localization only"; ctx.emit(); return Promise.resolve({ agreed: null, all: [], spots: ex.spots }); }
    st.detail = ss.length + " slot" + (ss.length > 1 ? "s" : "") + " diagnosing independently"; ctx.emit();
    var ask = "A program's tests fail. Find the cause. Answer with one JSON object only: "
      + '{"file": path, "line": number, "cause": one sentence, "fix": one sentence, "confidence": 0..1}\n'
      + "Failure:\n" + clip(err, 3000) + "\n\nCode:\n" + ex.text;
    return Promise.all(ss.map(function (s) {
      return C.askJob(s.job, s.name, [{ role: "user", content: ask }], { maxTokens: 500, temperature: 0.1, base: s.url })
        .then(function (a) { var j = a.ok ? jsonOf(a.text) : null; return j ? { seat: s.id, model: s.name, file: String(j.file || ""), line: Number(j.line) || 0, cause: String(j.cause || ""), fix: String(j.fix || ""), confidence: Number(j.confidence) || 0 } : { seat: s.id, model: s.name, error: a.err || "unreadable" }; },
          function (e) { return { seat: s.id, model: s.name, error: String(e) }; });
    })).then(function (all) {
      var good = all.filter(function (h) { return !h.error; }), agreed = null, best = 0;
      good.forEach(function (h) {
        var votes = good.filter(function (o) { return o === h || (o.file && o.file === h.file && Math.abs(o.line - h.line) <= 4) || overlap(o.cause, h.cause) >= 0.4; });
        var w = votes.reduce(function (n, o) { return n + 0.5 + o.confidence; }, 0);
        if (votes.length >= 2 && w > best) { best = w; agreed = { file: h.file, line: h.line, cause: h.cause, fix: h.fix, seats: votes.map(function (o) { return o.seat; }) }; }
      });
      st.evidence.push(good.length + " of " + all.length + " slots answered" + (agreed ? "; agreed: " + agreed.file + ":" + agreed.line + " (" + agreed.seats.join(" + ") + ")" : good.length > 1 ? "; they disagree" : ""));
      st.status = agreed ? "ok" : "warn"; ctx.emit();
      return { agreed: agreed, all: all, spots: ex.spots };
    });
    });
  }
  function overlap(a, b) { var x = toks(a), y = toks(b); if (!x.length || !y.length) return 0; x = x.filter(function (w, i) { return x.indexOf(w) === i; }); y = y.filter(function (w, i) { return y.indexOf(w) === i; });
    var n = x.filter(function (w) { return y.indexOf(w) >= 0; }).length; return n / Math.max(3, Math.min(x.length, y.length)); }   /* one shared word ("error") is no agreement */

  /* ---------------------------------------------------------------- clean */

  /* every checker ends with COMPILE_ERRORS <n>: the errors it named, at least 1 when it failed. A checker that failed is never "0 errors" */
  function counted(cmd) { return "o=$(" + cmd + " 2>&1); e=$?; [ -z \"$o\" ] || printf '%s\\n' \"$o\"; n=0; if [ $e -ne 0 ]; then n=$(printf '%s\\n' \"$o\" | grep -ciE '(^|[^a-z])error'); [ \"$n\" -gt 0 ] || n=1; fi; echo COMPILE_ERRORS $n"; }
  function each(ext, cmd, more) { return "find . -name '*." + ext + "' -not -path './node_modules/*' > .meridian-files; n=0; while IFS= read -r f; do " + cmd + " || n=$((n+1)); done < .meridian-files; " + (more || "") + "echo COMPILE_ERRORS $n"; }
  var LINT = {
    python: "python3 - <<'PY'\nimport py_compile,glob,sys\nbad=0\nfor f in glob.glob('**/*.py',recursive=True):\n  try: py_compile.compile(f,doraise=True)\n  except Exception as e: print(e); bad+=1\nprint('COMPILE_ERRORS',bad)\nPY\npython3 -m pyflakes . 2>&1 | grep -v 'No module named' || true",
    javascript: each("js", "node --check \"$f\""),
    typescript: counted("tsc --noEmit --strict --target es2020 --module commonjs $(find . -name '*.ts' -not -path './node_modules/*')"),
    c: counted("cc -std=c11 -Wall -Wextra -fsyntax-only $(find . -name '*.c')"),
    cpp: counted("c++ -std=c++17 -Wall -Wextra -fsyntax-only $(find . -name '*.cpp')"),
    go: "gofmt -l . | sed 's/$/: not gofmt-formatted/'; " + counted("go vet ./..."),
    rust: counted("if cargo clippy --version >/dev/null 2>&1; then cargo clippy --offline -q; else cargo check --offline -q; fi"),
    lua: "L=$(command -v luac5.4 || command -v luac5.3 || command -v luac); if [ -z \"$L\" ]; then echo 'luac not installed'; echo COMPILE_ERRORS 0; else " + each("lua", "\"$L\" -p \"$f\"") + "; fi",
    ruby: each("rb", "ruby -wc \"$f\" >/dev/null"),
    bash: each("sh", "bash -n \"$f\"", "command -v shellcheck >/dev/null && shellcheck $(cat .meridian-files); "),
    java: counted("javac -Xlint:all -d .meridian-out $(find . -name '*.java')"),
    kotlin: counted("kotlinc $(find . -name '*.kt') -d .meridian-out.jar"),
    perl: each("pl", "perl -wc \"$f\""),
    php: each("php", "php -l \"$f\" >/dev/null")
  };
  LINT.web = LINT.javascript;

  function clean(ctx, lang, files) {
    var st = ctx.stage("clean");
    if (!LINT[lang]) { st.status = "skipped"; st.detail = "no checker for " + NAME[lang]; ctx.emit(); return Promise.resolve(null); }
    st.detail = "running " + NAME[lang] + "'s checkers in the Sandbox"; ctx.emit();
    return MeridianEngines.code({ lang: runsOn(lang), files: files, cmd: LINT[lang], limit: 240, memMB: 768 }, { from: "forge" }).then(function (r) {
      if (r.error) throw new Error(r.error);
      var text = String(r.out || "") + "\n" + String(r.err || ""), m = text.match(/COMPILE_ERRORS (\d+)/), errors = m ? Number(m[1]) : 0;
      if (!m) throw new Error(r.timedOut ? "they took longer than 4 minutes" : "they ended without a result (exit " + r.exit + ")");
      var warns = text.split("\n").filter(function (l) { return /(?<![\w./-])[\w./-]+:\d+(:\d+)?:/.test(l) && !/COMPILE_ERRORS/.test(l); });
      var res = { errors: errors, warnings: warns.length, sample: warns.slice(0, 12), unavailable: /not installed|No module named/.test(text) ? "a checker is not installed" : "" };
      st.evidence.push(errors ? errors + " compile errors" : "compiles cleanly", warns.length + " warnings" + (res.unavailable ? " (" + res.unavailable + ")" : ""));
      st.status = errors ? "fail" : warns.length ? "warn" : "ok"; st.detail = (errors ? errors + " errors, " : "") + warns.length + " warnings"; ctx.emit();
      return res;
    }).catch(function (e) { st.status = "warn"; st.detail = "the checkers did not run: " + String(e && e.message || e); ctx.emit(); return null; });
  }

  /* ---------------------------------------------------------------- security */

  var RULES = [
    { id: "secret", sev: "high", rx: /(api[_-]?key|secret|passw(or)?d|access[_-]?token|auth[_-]?token)\s*[:=]\s*["'][^"'\s]{8,}["']/i, what: "a secret written into the code", fix: "read it from the environment or a file outside the project" },
    { id: "private-key", sev: "high", rx: /-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/, what: "a private key in the code", fix: "remove it; load keys from protected storage" },
    { id: "tls-off", sev: "high", rx: /verify\s*=\s*False|InsecureSkipVerify\s*:\s*true|rejectUnauthorized\s*:\s*false|CURLOPT_SSL_VERIFYPEER\s*,\s*0/, what: "TLS certificate checks turned off", fix: "keep certificate verification on" },
    { id: "shell-injection", sev: "high", langs: ["python"], rx: /\b(os\.system|os\.popen)\s*\(|subprocess\.\w+\([^)]*shell\s*=\s*True/, what: "a shell command built from strings", fix: "pass an argument list to subprocess without shell=True" },
    { id: "code-injection", sev: "high", langs: ["python"], rx: /\b(eval|exec)\s*\(/, what: "eval/exec of data", fix: "parse the data (ast.literal_eval, json) instead of running it" },
    { id: "unsafe-deserialize", sev: "medium", langs: ["python"], rx: /\bpickle\.loads?\s*\(|\byaml\.load\s*\((?![^)]*SafeLoader)/, what: "deserializing untrusted data into objects", fix: "use json, or yaml.safe_load" },
    { id: "temp-race", sev: "medium", langs: ["python"], rx: /\btempfile\.mktemp\s*\(/, what: "a temporary file name that another process can take first", fix: "tempfile.mkstemp or NamedTemporaryFile" },
    { id: "code-injection", sev: "high", langs: ["javascript", "typescript", "web"], rx: /\beval\s*\(|\bnew\s+Function\s*\(/, what: "eval of data", fix: "parse the data (JSON.parse) instead of running it" },
    { id: "shell-injection", sev: "high", langs: ["javascript", "typescript", "web"], rx: /child_process[\s\S]{0,40}\bexec(Sync)?\s*\(|\bexec(Sync)?\s*\(\s*`/, also: { when: /\bchild_process\b/, rx: /(?:^|[^.\w])exec(?:Sync)?\s*\(|\b(?:cp|child_?process|childProcess|proc)\.exec(?:Sync)?\s*\(/i }, what: "a shell command built from strings", fix: "execFile/spawn with an argument list" },
    { id: "html-injection", sev: "medium", langs: ["javascript", "typescript", "web"], rx: /\.innerHTML\s*=(?!\s*["'`]\s*["'`])/, what: "HTML built from data", fix: "textContent, or escape before inserting" },
    { id: "unbounded-copy", sev: "high", langs: ["c", "cpp"], rx: /\bgets\s*\(|\bscanf\s*\(\s*"%s/, what: "input read without a size limit (buffer overflow)", fix: "fgets with the buffer size; %Ns in scanf" },
    { id: "unsafe-string", sev: "medium", langs: ["c", "cpp"], rx: /\b(strcpy|strcat|sprintf|vsprintf)\s*\(/, what: "string functions without a size limit", fix: "snprintf, strncpy with explicit termination, or std::string" },
    { id: "shell-injection", sev: "high", langs: ["c", "cpp"], rx: /\b(system|popen)\s*\(/, what: "a shell command from the program", fix: "execv/posix_spawn with an argument list" },
    { id: "shell-injection", sev: "high", langs: ["go"], rx: /exec\.Command\(\s*"(sh|bash)"\s*,\s*"-c"/, what: "a shell command built from strings", fix: "exec.Command with the program and its arguments" },
    { id: "unsafe-block", sev: "info", langs: ["rust"], rx: /\bunsafe\s*(\{|fn\b|impl\b|trait\b|extern\b)/, what: "unsafe code", fix: "keep it minimal and document why it is sound" },
    { id: "code-injection", sev: "high", langs: ["bash"], rx: /\beval\s+["$]/, what: "eval of data", fix: "avoid eval; use arrays for arguments" },
    { id: "dangerous-delete", sev: "high", langs: ["bash"], rx: /\brm\s+-[a-z]*r[a-z]*f?\s+["']?\$\{?\w+\}?\/?["']?(\s|$)/, what: "a recursive delete of a path held in a variable (empty variable = wrong folder)", fix: "check the variable is set and inside the project: ${VAR:?} and a prefix test" },
    { id: "pipe-to-shell", sev: "high", langs: ["bash"], rx: /\b(curl|wget)\b[^|]*\|\s*(ba)?sh\b/, what: "a downloaded script run directly", fix: "download, check its hash, then run" },
    { id: "code-injection", sev: "high", langs: ["ruby", "lua"], rx: /\b(eval|loadstring|os\.execute|`[^`]*#\{)/, what: "code or commands built from data", fix: "avoid evaluating data; pass arguments as a list" },
    { id: "code-injection", sev: "high", langs: ["php"], rx: /\b(eval|shell_exec|passthru|popen|proc_open|system)\s*\(|(?<![>:\w])exec\s*\(/, what: "code or commands run from the page", fix: "avoid them; escapeshellarg on every argument where a command is needed" },
    { id: "html-injection", sev: "medium", langs: ["php"], rx: /\becho\b[^;]*\$_(GET|POST|REQUEST|COOKIE)/, what: "input printed into the page as it came", fix: "htmlspecialchars" },
    { id: "shell-injection", sev: "high", langs: ["perl"], rx: /\beval\s+["$]|\b(system|exec)\s*\(?\s*"[^"]*\$|`[^`]*\$/, what: "code or commands built from data", fix: "system with a list of arguments; no eval of strings" },
    { id: "shell-injection", sev: "high", langs: ["java", "kotlin"], rx: /\.exec\s*\(\s*(?:"[^"]*"\s*\+|"[^"]*\$|\w+\s*\+)/, what: "a command built from strings", fix: "ProcessBuilder with a list of arguments" },
    { id: "unsafe-deserialize", sev: "medium", langs: ["java", "kotlin"], rx: /\bObjectInputStream\s*\(/, what: "deserializing untrusted data into objects", fix: "a data format such as JSON" },
    { id: "weak-hash", sev: "low", rx: /\b(md5|sha1)\b/i, what: "MD5/SHA-1 (fine for change detection, not for security)", fix: "SHA-256 or better where it protects something" },
    { id: "plaintext", sev: "low", rx: /["']http:\/\/(?!127\.0\.0\.1|localhost)[^"']+["']/, what: "a plaintext http:// address", fix: "https://" }
  ];

  function security(ctx, lang, files) {
    var st = ctx.stage("security"), found = [];
    files.forEach(function (f) {
      var on = RULES.filter(function (r) { return !r.langs || r.langs.indexOf(lang) >= 0; }), whole = String(f.text), also = on.filter(function (r) { return r.also && r.also.when.test(whole); });
      whole.split("\n").forEach(function (line, i) {
        /* a minified file is one long line: it is read in pieces that overlap, never skipped */
        var bits = []; for (var at = 0; at === 0 || at < line.length; at += 3600) bits.push(line.slice(at, at + 4000));
        on.forEach(function (r) {
          if (bits.some(function (b) { return r.rx.test(b) || also.indexOf(r) >= 0 && r.also.rx.test(b); })) found.push({ file: f.path, line: i + 1, rule: r.id, severity: r.sev, what: r.what, fix: r.fix, code: clip(line.trim(), 160) });
        });
      });
    });
    var high = found.filter(function (x) { return x.severity === "high"; }).length, med = found.filter(function (x) { return x.severity === "medium"; }).length;
    st.evidence.push(files.length + " files read line by line against " + RULES.filter(function (r) { return !r.langs || r.langs.indexOf(lang) >= 0; }).length + " rules for " + NAME[lang]);
    st.detail = found.length ? high + " high, " + med + " medium, " + (found.length - high - med) + " low/info" : "no findings";
    st.status = high ? "fail" : med ? "warn" : "ok"; ctx.emit();
    return { findings: found, high: high, medium: med };
  }

  /* ---------------------------------------------------------------- product */

  /* SHA-256 in plain JavaScript (the WebView's file:// page is not a secure context, so crypto.subtle may be missing) */
  function sha256(str) {
    var bytes = unescape(encodeURIComponent(str)), K = [], H = [1779033703, 3144134277, 1013904242, 2773480762, 1359893119, 2600822924, 528734635, 1541459225];
    var n = 2, c = 0; while (c < 64) { var p = true; for (var d = 2; d * d <= n; d++) if (n % d === 0) { p = false; break; } if (p) { K[c++] = (Math.pow(n, 1 / 3) % 1) * 4294967296 | 0; } n++; }
    var l = bytes.length, words = [], i;
    for (i = 0; i < l; i++) words[i >> 2] |= bytes.charCodeAt(i) << (24 - (i % 4) * 8);
    words[l >> 2] |= 0x80 << (24 - (l % 4) * 8);
    words[((l + 8) >> 6 << 4) + 15] = l * 8;
    for (i = 0; i < words.length; i += 16) {
      var w = [], a = H[0], b = H[1], cc = H[2], dd = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (var j = 0; j < 64; j++) {
        if (j < 16) w[j] = words[i + j] | 0;
        else { var x = w[j - 15], y = w[j - 2]; w[j] = (((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ (x >>> 3)) + w[j - 7] + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ (y >>> 10)) + w[j - 16]) | 0; }
        var t1 = (h + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + ((e & f) ^ (~e & g)) + K[j] + w[j]) | 0;
        var t2 = (((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + ((a & b) ^ (a & cc) ^ (b & cc))) | 0;
        h = g; g = f; f = e; e = (dd + t1) | 0; dd = cc; cc = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + cc) | 0; H[3] = (H[3] + dd) | 0; H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    return H.map(function (v) { return ("00000000" + (v >>> 0).toString(16)).slice(-8); }).join("");
  }

  function readme(ctx, lang, files) {
    var C = CG(), L = C && C.layout ? C.layout(lang) : null, r = ctx.report, sp = ctx.spec;
    var tests = files.filter(function (f) { return L && L.isTest && L.isTest.test(f.path); }).map(function (f) { return f.path; });
    var sec = r.security || { findings: [] };
    return "# " + (sp.name || "Product") + "\n\n" + (sp.goal || "") + "\n\n"
      + "Made by the Meridian Forge in Parallel on " + new Date(r.at).toISOString().slice(0, 10) + ". Every part was written with its tests and proven in the Sandbox before the next one.\n\n"
      + "## What it does\n\n" + (sp.features || []).map(function (f) { return "- " + f; }).join("\n") + "\n\n"
      + "## How it is proven\n\n" + (sp.acceptance || []).map(function (f) { return "- " + f; }).join("\n") + "\n\nTests: " + (tests.join(", ") || "none") + ".\n\n"
      + "## Build, run, test\n\n```sh\n" + (L && L.build ? L.build + "\n" : "") + (L ? L.cmd : "") + "\n```\n\n"
      + "## Architecture\n\n" + ((r.architecture && r.architecture.parts) || [{ path: L ? L.main : "", what: "the whole program" }]).map(function (p) { return "- `" + p.path + "`: " + (p.what || ""); }).join("\n") + "\n\n"
      + "## Not in scope\n\n" + (sp.nonGoals || []).map(function (f) { return "- " + f; }).join("\n") + "\n\n"
      + "## Security review\n\n" + (sec.findings.length ? sec.findings.map(function (x) { return "- " + x.severity.toUpperCase() + " `" + x.file + ":" + x.line + "` " + x.what + ". " + x.fix + "."; }).join("\n") : "No findings.") + "\n\n"
      + "## Trust\n\nKnowledge used while building: " + (Object.keys((r.knowledge || {}).byTrust || {}).map(function (k) { return r.knowledge.byTrust[k] + " " + k; }).join(", ") || "none") + ".\n"
      + "Integrity: every file's SHA-256 is in MANIFEST.sha256 (`sha256sum -c MANIFEST.sha256`). The full record of every stage is FORGE.json.\n";
  }

  function product(ctx, lang, files) {
    var st = ctx.stage("product"), r = ctx.report;
    var docs = [{ path: "README.md", text: readme(ctx, lang, files) }];
    var forgeJson = JSON.stringify({ forge: 1, at: r.at, prompt: r.prompt, kind: r.kind, lang: lang, spec: ctx.spec, stages: r.stages.map(function (s) { return { id: s.id, status: s.status, ms: s.ms, detail: s.detail, evidence: s.evidence }; }),
      architecture: r.architecture, build: r.build, diagnosis: r.diagnosis, clean: r.clean, security: r.security, knowledge: r.knowledge && { used: r.knowledge.used, byTrust: r.knowledge.byTrust }, system: r.system }, null, 1);
    docs.push({ path: "FORGE.json", text: forgeJson + "\n" });
    var all = files.concat(docs);
    var manifest = all.map(function (f) { return sha256(f.text) + "  " + f.path; }).join("\n") + "\n";
    all.push({ path: "MANIFEST.sha256", text: manifest });
    var lines = files.reduce(function (n, f) { return n + String(f.text).split("\n").length; }, 0), bytes = all.reduce(function (n, f) { return n + unescape(encodeURIComponent(f.text)).length; }, 0);
    st.detail = all.length + " files, " + lines + " lines of code, " + Math.round(bytes / 1024) + " KB"; st.status = "ok";
    st.evidence.push("README.md, FORGE.json and MANIFEST.sha256 (" + (all.length - 1) + " hashes) written");
    ctx.emit();
    return { files: all, lines: lines, bytes: bytes, name: slug(ctx.spec.name || r.prompt) };
  }

  /* ---------------------------------------------------------------- learn */

  function learn(ctx, ok) {
    var st = ctx.stage("learn"), M = MM(), r = ctx.report, n = 0, kept = 0;
    if (!M) { st.status = "skipped"; st.detail = "Core is away: nothing to learn into now"; ctx.emit(); return Promise.resolve(); }
    var c = r.kind + ":" + r.lang, told = [];
    r.stages.forEach(function (s) {
      if (s.id === "learn" || (s.status !== "ok" && s.status !== "warn" && s.status !== "fail")) return;
      n++; told.push(askK("outcome", { action: "forge:" + s.id, ctx: c.slice(0, 64), reward: s.status === "ok" ? 1 : s.status === "warn" ? 0.6 : 0, evidence: String(s.detail || "").slice(0, 200) }).then(function (x) { if (x.state === "done") kept++; }));
    });
    if (ok && r.architecture && r.architecture.parts && !(r.security && r.security.high)) {   /* a product with a high finding is no recipe to repeat */
      var body = "Kind: " + r.kind + ". Language: " + NAME[r.lang] + ". Built and proven by the Forge (" + (r.build ? r.build.rounds : "?") + " Sandbox rounds).\n"
        + "Parts in build order:\n" + r.architecture.parts.map(function (p) { return "- " + p.path + ": " + p.what; }).join("\n")
        + "\nRequirements: " + (ctx.spec.features || []).join("; ");
      told.push(askK("keep", { note: { kind: "skill", title: "Forge recipe: " + r.kindLabel + " in " + NAME[r.lang], body: body, trust: "SOURCE" } }).then(function (k) { if (k.output) st.evidence.push("recipe card " + k.output.id + (k.output.merged ? " (already known)" : "")); }));
    }
    told.push(askK("keep", { doc: { title: "Forge report: " + (ctx.spec.name || r.prompt), text: JSON.stringify(r, null, 1), trust: "SOURCE" } }).then(function (k) { if (k.output) st.evidence.push("report kept in Core's Mind as " + k.output.id); }));
    return Promise.all(told).then(function () {
      if (!n) { st.detail = "no finished stage to record"; st.status = "skipped"; }
      else if (!kept) { st.detail = "Core did not take the " + n + " stage outcome" + (n === 1 ? "" : "s"); st.status = "warn"; }
      else if (kept < n) { st.detail = kept + " of " + n + " stage outcomes kept. Core refused the rest."; st.status = "warn"; }
      else { st.detail = n + " stage outcomes for the Learning Kernel"; st.status = "ok"; }
      ctx.emit();
    });
  }

  /* ---------------------------------------------------------------- the line */

  function run(opts, onUpdate) {
    if (running) return Promise.resolve({ ok: false, why: "The Forge is already running." });
    opts = opts || {}; running = true; stopped = false;
    var prompt = String(opts.prompt || "").trim();
    var report = { forge: 1, at: now(), prompt: prompt, stages: STAGES.map(function (s) { return { id: s.id, name: s.name, status: "pending", detail: "", evidence: [], ms: 0, t0: 0 }; }) };
    var ctx = {
      report: report, spec: null,
      stage: function (id) { var s = report.stages.filter(function (x) { return x.id === id; })[0]; if (s && !s.t0) { s.t0 = now(); s.status = "running"; } return s; },
      emit: function () {
        report.stages.forEach(function (s) { if (s.t0 && s.status !== "running" && !s.ms) s.ms = now() - s.t0; });
        last = report; if (typeof onUpdate === "function") { try { onUpdate(report); } catch (e) { /* a progress hook must not stop the forge */ } }
      }
    };
    function done(ok, why) {
      running = false; report.ok = ok; report.why = why || ""; report.ms = now() - report.at;
      report.stages.forEach(function (s) { if (s.status === "running") { s.status = stopped ? "stopped" : "fail"; s.ms = now() - s.t0; } });
      ctx.emit(); return report;
    }
    if (!prompt) return Promise.resolve(done(false, "Describe what to build."));
    var C = CG();
    if (!MeridianEngines.has("run", "code") || !C) return Promise.resolve(done(false, "The Sandbox and Code on request are needed (meridian-sandbox.js, meridian-codegen.js)."));

    /* spec */
    var sp = ctx.stage("spec");
    if (OFFENSIVE.test(prompt)) {
      sp.status = "fail"; sp.detail = "refused: the Forge builds defensive tools, not tools that attack systems or people";
      sp.evidence.push("matched an offensive-tool request"); return Promise.resolve(done(false, sp.detail));
    }
    var kind = kindOf(prompt);
    report.kind = kind.id; report.kindLabel = kind.label;
    return MeridianEngines.ask("run", "tools", {}, { from: "forge" }).then(function (have) {
      var inst = have.output ? have.output.langs : {};
      report.system = { installed: inst };
      var lc = chooseLang(kind, opts.lang, inst), lang = lc.lang;
      report.lang = lang; report.langWhy = lc.why;
      if (lc.unknown) { sp.status = "fail"; sp.detail = "The Forge does not know the language \"" + clip(lang, 40) + "\". It writes: " + Object.keys(NAME).join(", ") + "."; ctx.emit(); return done(false, sp.detail); }
      var size = Math.max(1, Math.round(Number(opts.size) || kind.size));
      report.size = size;
      sp.evidence.push("kind: " + kind.label, "language: " + lc.why, "size: about " + size + " lines" + (opts.size ? " (yours)" : " (the kind's estimate; no cap)"));
      if (lc.missing) report.missingLang = true;
      var src = C.sources(), via = opts.via || (src.local ? "local" : src.online ? "online" : "");
      report.via = via;
      var specAsk = via ? C.ask([{ role: "user", content: specPrompt(prompt, kind, lang, size) }], { via: via, maxTokens: 900, temperature: 0.2, json: true }) : Promise.resolve({ ok: false });
      sp.detail = via ? "the model drafts the specification" : "the " + kind.label + " template (no model is free)"; ctx.emit();
      return specAsk.then(function (a) {
        var j = a.ok ? jsonOf(a.text) : null;
        ctx.spec = j && Array.isArray(j.features) && j.features.length ? { name: String(j.name || ""), goal: String(j.goal || prompt), features: j.features.map(String), acceptance: (j.acceptance || []).map(String), nonGoals: (j.nonGoals || []).map(String), risks: (j.risks || []).map(String), from: a.model || "model" } : templateSpec(prompt, kind);
        /* the kind's needs are part of the spec whatever the model wrote: they are what makes this kind of product sound */
        kind.needs.forEach(function (n) {
          var i = -1; ctx.spec.features.forEach(function (f, k) { if (i < 0 && overlap(f, n) >= 0.5) i = k; });
          if (i < 0) ctx.spec.features.push(n);
          /* the same requirement in two wordings: the more specific one stays (more words that carry meaning) */
          else if (toks(n).length > toks(ctx.spec.features[i]).length) ctx.spec.features[i] = n;
        });
        report.spec = ctx.spec;
        sp.status = "ok"; sp.detail = (ctx.spec.from === "template" ? "template spec" : "spec by " + ctx.spec.from) + ": " + ctx.spec.features.length + " requirements, " + ctx.spec.acceptance.length + " acceptance checks";
        ctx.emit();

        /* knowledge */
        var kn = ctx.stage("knowledge"); ctx.emit();
        return knowledge(prompt, kind, ctx.spec, lang).then(function (K) {
        report.knowledge = K;
        kn.status = K.core ? "ok" : "skipped";
        kn.detail = K.core ? K.used.length + " records from Core's Mind (" + (Object.keys(K.byTrust).map(function (t) { return K.byTrust[t] + " " + t.toLowerCase(); }).join(", ") || "none relevant yet") + ")" : "no Core";
        ctx.emit();

        /* system */
        var sy = ctx.stage("system");
        return MeridianEngines.ask("run", "tools", {}, { from: "forge" }).then(function (tl) {
          var tv = tl.output ? tl.output.versions : {};
          var M = MM(), h = M ? M.health() : { state: "OFFLINE" }, ss = seats();
          var mem = null; try { var p = W.MeridianBus && MeridianBus.read("tlm.phone"); mem = p && p.data && p.data.memAvail ? Math.round(p.data.memAvail / 1048576 * 10) / 10 : null; } catch (e) { /* the memory reading may be missing: the forge goes on */ }
          report.system.tools = tv; report.system.health = h.state; report.system.seats = ss.map(function (s) { return s.id + " " + s.name; }); report.system.memGB = mem;
          sy.evidence.push(NAME[lang] + ": " + (inst[runsOn(lang)] ? (tv[lang] || "installed") : "NOT installed"), "Core: " + h.state, "model slots: " + (ss.length ? ss.map(function (s) { return s.id; }).join(", ") : "none") + (via === "online" ? " (+ online)" : ""), mem != null ? "free memory " + mem + " GB" : "free memory unknown (Core reads it while a page asks)");
          if (!inst[runsOn(lang)]) { sy.status = "fail"; sy.detail = NAME[lang] + " is not installed. Install: " + pkgOf(lang); report.install = pkgOf(lang); ctx.emit(); return done(false, sy.detail); }
          if (h.state === "RECOVERY") { sy.status = "fail"; sy.detail = "Core is in Recovery: it takes no writes now"; ctx.emit(); return done(false, sy.detail); }
          if (!via) { sy.status = "fail"; sy.detail = "writing a program needs a model: load one in Chat (it is shared through Core) or set up an online model in Chat"; ctx.emit(); return done(false, sy.detail); }
          sy.status = "ok"; sy.detail = NAME[lang] + " " + (tv[lang] || "") + " · Core " + h.state.toLowerCase() + " · " + (via === "online" ? "online model" : ss.length + " model slot" + (ss.length > 1 ? "s" : "")); ctx.emit();
          return buildLine(ctx, lang, size, via, K, null);
        });
        });
      });
    }).then(function (rep) { return rep; }, function (e) { return done(false, "The Forge stopped on an error: " + (e && e.message || e)); });

    function buildLine(ctx, lang, size, via, K, hint) {
      var arch = ctx.stage("architecture"), b = ctx.stage("build");
      arch.detail = "Code on request plans the parts"; b.detail = "waiting for the plan"; ctx.emit();
      var full = prompt + "\n\nSpecification:\n" + JSON.stringify({ goal: ctx.spec.goal, features: ctx.spec.features, acceptance: ctx.spec.acceptance, nonGoals: ctx.spec.nonGoals })
        + (hint ? "\n\nA previous full build failed. Independent diagnoses agreed: " + hint + " Avoid that cause." : "");
      var oneGo = (C.limits && C.limits.oneGo) || 1000;
      if (size <= oneGo) { arch.status = "ok"; arch.detail = "one part (" + size + " lines): written in one go"; report.architecture = { parts: [{ path: (C.layout(lang) || {}).main, lines: size, what: "the whole program" }], coverage: [], review: null }; ctx.emit(); }
      return C.write(full, {
        lang: lang, maxLines: size, via: via, knowledge: K.text,
        reviewPlan: function (plan) { return reviewPlan(ctx, plan); },
        onProgress: function (x) { b.status = "running"; b.detail = (x.step === "plan" ? "planning" : x.part ? "part " + ((x.k || 0) + 1) + (x.of ? " of " + x.of : "") + ": " + x.part : x.step) + (x.round ? " · round " + x.round : ""); ctx.emit(); }
      }).then(function (res) {
        report.build = { ok: res.ok, rounds: res.rounds, lines: res.report.lines, parts: res.report.parts, tests: res.report.tests, cards: res.report.cards, note: res.report.note, failures: res.report.failures };
        b.evidence.push(res.rounds + " Sandbox runs", res.ok ? "every test passes" : "not passing: " + clip((res.report.failures || [])[0] || res.report.note, 300));
        if ((res.report.cards || []).length) b.evidence.push(res.report.cards.length + " proven fixes kept as cards in Core");
        b.status = res.ok ? "ok" : stopped ? "stopped" : "fail"; b.detail = res.ok ? res.report.lines + " lines, tests pass" : clip(res.report.note, 200); ctx.emit();
        if (stopped) return done(false, "Stopped.");
        if (!res.ok && res.files && res.files.length && !hint) {
          return panel(ctx, res.files, (res.report.failures || []).join("\n") || res.report.note).then(function (pn) {
            report.diagnosis = pn;
            if (pn.agreed) {
              ctx.stage("diagnosis").detail = "agreed cause tried in one more full build";
              report.stages.forEach(function (s) { if (s.id === "build" || s.id === "architecture") { s.status = "running"; s.t0 = now(); s.ms = 0; s.evidence.push(s.id === "build" ? "second build with the agreed diagnosis" : "planned again for the second build"); } });
              ctx.emit();
              return buildLine(ctx, lang, size, via, K, pn.agreed.cause + " (" + pn.agreed.file + ":" + pn.agreed.line + "). Suggested fix: " + pn.agreed.fix);
            }
            return finishLine(ctx, lang, res);
          });
        }
        if (res.ok) { var dg = report.stages.filter(function (s) { return s.id === "diagnosis"; })[0]; if (dg.status === "pending") { dg.status = "skipped"; dg.detail = "not needed: the build passed"; } }
        return finishLine(ctx, lang, res);
      });
    }

    function finishLine(ctx, lang, res) {
      var files = res.files || [];
      if (!files.length) return done(false, res.report.note || "No files were written.");
      return clean(ctx, lang, files).then(function (cl) {
        report.clean = cl;
        report.security = security(ctx, lang, files);
        report.product = product(ctx, lang, files);
        return learn(ctx, res.ok).then(function () { return done(res.ok, res.ok ? (report.security.high ? "Built and proven, with " + report.security.high + " high security findings to fix before release." : "Built, proven, cleaned and reviewed.") : "Not proven: the last attempt is in the product for inspection, not for use."); });
      });
    }
  }

  /* ---------------------------------------------------------------- saving (Constitution C4) */

  function b64(s) { return btoa(unescape(encodeURIComponent(s))); }
  function q(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; }

  /**
   * Writes the product into ~/forge/<name>-<date>, a new folder (never over anything). Any size: each file goes in chunks of
   * base64 through the job runner, then sha256sum -c proves every byte. Asks Core's Proof Engine first.
   */
  function save(rep) {
    var M = MM();
    if (!rep || !rep.product || !Array.isArray(rep.product.files) || !rep.product.files.length) return Promise.resolve({ ok: false, why: "Nothing to save." });
    var unsafe = rep.product.files.filter(function (f) { return !/^[\w][\w.+ -]*(\/[\w.][\w.+ -]*)*$/.test(String(f && f.path)) || /(^|\/)\.\.?(\/|$)/.test(f.path); })[0];
    if (unsafe || !/^[a-z0-9][a-z0-9-]*$/.test(String(rep.product.name))) return Promise.resolve({ ok: false, why: "Not saved: the file name " + JSON.stringify(unsafe ? unsafe.path : rep.product.name) + " would leave the product's folder." });
    var d = new Date(), pad = function (x) { return (x < 10 ? "0" : "") + x; };   /* the phone's local time, as the owner reads it */
    var p = rep.product, folder = "forge/" + p.name + "-" + d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "-" + pad(d.getHours()) + pad(d.getMinutes());
    var dir = "$HOME/" + folder;
    var proof = {
      intent: "save the Forge product \"" + (rep.spec && rep.spec.name || p.name) + "\" into ~/" + folder,
      justification: "the owner asked the Forge for this product and tapped Save",
      evidence: [rep.ok ? "every test passed in the Sandbox (" + (rep.build && rep.build.rounds) + " runs)" : "the build is NOT proven; saved for inspection", "security: " + (rep.security ? rep.security.high + " high, " + rep.security.medium + " medium findings" : "not reviewed"), p.files.length + " files, SHA-256 of each in MANIFEST.sha256"],
      preconditions: ["~/" + folder + " does not exist yet (a new folder; nothing is overwritten)", "Termux is reachable"],
      expected: p.files.length + " files, " + p.bytes + " bytes, every hash matching MANIFEST.sha256",
      verification: "sha256sum -c MANIFEST.sha256 in the new folder reports every file OK",
      rollback: "remove the new folder ~/" + folder + " (nothing outside it is touched)",
      uncertainty: [rep.ok ? "tests prove what they check, not everything" : "the code did not pass its tests", "the product was written by a model and checked by machines, not reviewed by a person"]
    };
    var pr = M ? M.proof("forge.apply", proof) : { ok: true, decision: "permitted", id: "" , standalone: true };
    if (!pr || !pr.ok || pr.decision !== "permitted") return Promise.resolve({ ok: false, why: pr && (pr.why || ("the proof is " + pr.decision)) || "Core did not answer", proof: pr });
    var jobs = ["[ -e " + dir + " ] && { echo EXISTS; exit 3; }; mkdir -p " + dir + " && echo MADE"];
    var batch = "", CH = 60000;
    function flush() { if (batch) { jobs.push("set -e; cd " + dir + "; " + batch); batch = ""; } }
    p.files.forEach(function (f) {
      var data = b64(f.text), parent = f.path.indexOf("/") > 0 ? f.path.slice(0, f.path.lastIndexOf("/")) : "";
      var head = (parent ? "mkdir -p " + q(parent) + "; " : "") + ": > " + q(f.path + ".b64") + "; ";
      if (batch.length + head.length > 90000) flush();
      batch += head;
      for (var i = 0; i < data.length; i += CH) {
        var piece = "printf '%s' '" + data.slice(i, i + CH) + "' >> " + q(f.path + ".b64") + "; ";
        if (batch.length + piece.length > 90000) flush();
        batch += piece;
      }
      var tail = "base64 -d " + q(f.path + ".b64") + " > " + q(f.path) + " || exit 5; rm " + q(f.path + ".b64") + "; ";   /* "a && b" would not stop a script under set -e */
      if (batch.length + tail.length > 90000) flush();
      batch += tail;
    });
    flush();
    jobs.push("cd " + dir + " || exit 4; v=$(sha256sum -c MANIFEST.sha256 2>&1); e=$?; printf '%s\\n' \"$v\" | tail -n 200; echo VERIFY_EXIT $e");
    var k = 0, outs = [], made = false;
    /* it stopped in the middle: the proof is closed as failed, and the half-written folder, which this save made itself, goes again */
    function broke(why) {
      if (M && pr.id) M.verify(pr.id, false, clip(why, 400));
      var res = { ok: false, why: why, proof: pr.id || "" };
      if (!made) return res;
      return MeridianEngines.script("rm -rf -- \"" + dir + "\" && echo GONE", 60, { from: "forge", quiet: true }).then(function (r) { return !!r.ok && /GONE/.test(r.out); }, function () { return false; })
        .then(function (gone) { res.why += gone ? ". The half-written folder was removed" : ". An unfinished folder is left: ~/" + folder; if (!gone) res.folder = "~/" + folder; return res; });
    }
    function next() {
      if (k >= jobs.length) {
        var v = outs[outs.length - 1] || "", okAll = /VERIFY_EXIT 0/.test(v) && !/FAILED/.test(v);
        if (!okAll) return broke("sha256sum -c did not pass: " + clip(v, 400));
        if (M && pr.id) M.verify(pr.id, true, "sha256sum -c: every file OK in ~/" + folder);
        return { ok: true, folder: "~/" + folder, proof: pr.id || "", verify: clip(v, 2000) };
      }
      var cmd = jobs[k++];
      return MeridianEngines.script(cmd, 180, { from: "forge", quiet: true }).then(function (r) {
        if (!r.ok) return broke("Termux did not take step " + k + " of " + jobs.length + ": " + r.why);
        outs.push(String(r.out || ""));
        if (k === 1 && /EXISTS/.test(r.out)) return broke("~/" + folder + " already exists; nothing was written");
        if (r.code && k < jobs.length) return broke("writing stopped at step " + k + " of " + jobs.length + ": " + clip(r.out, 300));
        if (k === 1) made = /MADE/.test(r.out);
        return next();
      }, function (e) { return broke("Termux did not take step " + k + " of " + jobs.length + ": " + String(e && e.message || e)); });
    }
    return next();
  }

  W.MeridianForge = {
    run: run, save: save, stages: function () { return STAGES.slice(); }, kinds: function () { return KINDS.concat([PROGRAM]).map(function (k) { return { id: k.id, label: k.label, size: k.size }; }); },
    running: function () { return running; }, last: function () { return last; },
    stop: function () { stopped = true; var C = CG(); if (C) C.cancel(); },
    /* for tests: the model-free parts */
    _kindOf: kindOf, _slug: slug, _overlap: overlap, _seats: seats, _armMean: armMean, _lint: LINT, _clean: clean, _chooseLang: chooseLang, _security: function (lang, files) { var r = { stage: function () { return { evidence: [] }; }, emit: function () { } }; return security(r, lang, files); }, _sha256: sha256, _offensive: function (s) { return OFFENSIVE.test(s); }, _coverage: coverage,
    _learn: function (report, spec, builtOk) {
      var ctx = { report: report, spec: spec || {}, emit: function () {}, stage: function (id) {
        var s = (report.stages || []).filter(function (x) { return x.id === id; })[0];
        if (!s) { s = { id: id, status: "pending", detail: "", evidence: [] }; report.stages.push(s); }
        if (!s.evidence) s.evidence = [];
        if (s.status === "pending") s.status = "running";
        return s;
      } };
      return learn(ctx, !!builtOk).then(function () { return (report.stages || []).filter(function (x) { return x.id === "learn"; })[0]; });
    }
  };
})(typeof window !== "undefined" ? window : globalThis);
