/* Meridian Codegen: Code on request for Parallel (window.MeridianCodegen, see /home gen-contract "Code on request").
   The model writes a program and its tests; MeridianSandbox runs the tests; a failure goes to Diagnose
   (MeridianDiag.fixCase) and the fix is run again, at most 5 rounds. Code is called working only when the Sandbox ran
   its tests with exit 0; otherwise the last attempt comes back with its failures listed.

   The model is Chat's, reached through Meridian Core the way the rest of the family does it: MeridianEngines.model names a
   job (fix, helper, judge) and Core picks the server. This file does not keep its own wait on the work port.
   Online (3.0.00): Chat's online seat, asked through Chat (meridian-cloud.js); Parallel holds no key.

   Size: up to 1000 lines in one go. Above that (or when the local model's context is too small for one go) the model
   first lists the parts (one module/file each), then writes one part at a time; each part is tested in the Sandbox
   (with the parts before it) before the next is written. 3.0.00 (Constitution C7): no total cap; a program is as large
   as its parts add up to. ONE_GO is the size of one part, a shape, not a limit. Premium off keeps its own product tier.
   3.0.00 hooks for the Forge (meridian-forge.js): o.knowledge (text added to every write prompt: Core's knowledge with
   trust labels), o.reviewPlan(plan) -> Promise<plan> (the plan is reviewed before any part is written).
   Tests are the specification once they are proven to run: LLM-written tests are often broken themselves (a call to a
   test function that was never defined, a bad import), and broken tests locked in round 1 could never pass. So the
   tests are locked only after a Sandbox run shows they run (pass, or fail on the program); a failure that starts in a
   test file before any check ran sends the tests (only them) back to Diagnose, up to 2 times. After locking, a fix may
   change program files only. report.tests says in which round each part's tests were locked.
   Fixes: Diagnose rewrites whole regions as JSON (meridian-diag-fix.js; Chat's llama-server gets the JSON schema), up
   to 2 candidates per round, each run in the Sandbox; the second one is told how the first failed (self-debug). A slow
   model (a fix ask over 3 min) drops to 1 candidate for the rest of the run.
   Sizes go down to 1 line; under TINY lines the request is one short prompt.
   Reader model (2.6.7, when Chat runs one): Diagnose asks it where the bug is in every repair round (attempt.reader), and
   the test-or-program question asks it first (attempt.testReader); testFault stays the rule that decides.
   Each part (one go: the whole program) gets the language's skill card as a strict contract and what the library has for it
   (knowledge.find); report.contracts and the library cards' tools ("card:<id>": version) record which version. */
(function () {
  "use strict";
  if (window.MeridianCodegen) return;
  var W = window;
  var MAX_ROUNDS = 5, ONE_GO = 1000, MAX_LINES = Infinity, TOK_PER_LINE = 10, TINY = 50, ANSWER = MeridianEngines.ANSWER;
  function cap(n) { n = Number(n) || 0; if (n < 1) n = ANSWER; return n > ANSWER ? ANSWER : n; }
  var CANDIDATES = 2, SLOW_FIX_MS = 180000, TEST_REPAIRS = 2;
  var SPEED_KEY = "pm-codegen-tps";

  /* ---------- per-language layout: fixed names, so the Sandbox commands never come from the model ---------- */
  var L = {
    python: { ext: "py", main: "main.py", test: "test_main.py", isTest: /(^|\/)test_[\w-]*\.py$/, build: "", cmd: "for t in test_*.py; do python3 \"$t\" || exit 1; done",
      rule: "main.py ends with if __name__ == \"__main__\": main(). Other modules are imported by main.py. test_main.py imports the program and checks it with plain assert statements; it prints OK at the end." },
    javascript: { ext: "js", main: "main.js", test: "test.js", isTest: /(^|\/)test\.js$/, build: "", cmd: "node test.js",
      rule: "CommonJS. main.js exports its functions (module.exports) and runs main() only when require.main === module. test.js uses require('assert') and prints OK at the end." },
    typescript: { ext: "ts", main: "main.ts", test: "test.ts", isTest: /(^|\/)test\.ts$/, build: "tsc --strict --target es2020 --module commonjs --outDir out *.ts", cmd: "node out/test.js",
      rule: "main.ts exports its functions and runs main() only when require.main === module (declare const require: any; declare const module: any). test.ts imports from ./main, checks with if/throw and prints OK at the end. No npm packages." },
    c: { ext: "c", main: "main.c", test: "test.c", isTest: /(^|\/)test\.c$/, build: "cc -std=c11 -O0 -Wall -DTESTING -o test_bin *.c -lm", cmd: "./test_bin",
      rule: "Every .c file is compiled together with -DTESTING. main() of the program is inside #ifndef TESTING. test.c has its own main() inside #ifdef TESTING, declares (or includes a .h for) the functions it checks, and returns 1 on a failed check. It prints OK at the end." },
    cpp: { ext: "cpp", main: "main.cpp", test: "test.cpp", isTest: /(^|\/)test\.cpp$/, build: "c++ -std=c++17 -O0 -Wall -DTESTING -o test_bin *.cpp", cmd: "./test_bin",
      rule: "Every .cpp file is compiled together with -DTESTING. main() of the program is inside #ifndef TESTING. test.cpp has its own main() inside #ifdef TESTING, declares (or includes a .h for) what it checks, and returns 1 on a failed check. It prints OK at the end." },
    go: { ext: "go", main: "main.go", test: "main_test.go", isTest: /_test\.go$/, build: "", cmd: "go test ./...",
      rule: "One package main in the folder (go.mod is added for you: module app). Tests in main_test.go use the testing package." },
    rust: { ext: "rs", main: "src/main.rs", test: "tests/test.rs", isTest: /^tests\//, build: "", cmd: "cargo test --offline -q",
      rule: "Cargo.toml is added for you (package app, no dependencies). The logic is in src/lib.rs (and modules it declares); src/main.rs calls it. tests/test.rs uses app::... and #[test] functions." },
    lua: { ext: "lua", main: "main.lua", test: "test.lua", isTest: /(^|\/)test\.lua$/, build: "", cmd: "L=$(command -v lua5.4 || command -v lua || command -v lua5.3); \"$L\" test.lua",
      rule: "main.lua returns a module table and runs main only when it is the script started (if not pcall(debug.getlocal, 4, 1) then main() end). test.lua loads it with dofile(\"main.lua\"), checks with assert and prints OK at the end." },
    ruby: { ext: "rb", main: "main.rb", test: "test.rb", isTest: /(^|\/)test\.rb$/, build: "", cmd: "ruby test.rb",
      rule: "main.rb runs main only when __FILE__ == $0. test.rb uses require_relative \"main\" and minitest/autorun." },
    /* 3.0.00 a web app: a real page (index.html, style.css) with its logic in app.js, run by the browser on the phone.
       The logic is tested in Node (the same file, exported for tests); check_page.js, added for you, proves the page loads
       its script and style and that every element id app.js reaches for is in the page. */
    web: { ext: "js", main: "app.js", test: "test.js", isTest: /(^|\/)test\.js$/, build: "", sandbox: "javascript", cmd: "node test.js && node check_page.js",
      rule: "A web app with a real screen. index.html (the page: semantic HTML, a <meta name=\"viewport\">, <link rel=\"stylesheet\" href=\"style.css\">, <script src=\"app.js\"></script> at the end of body), style.css (a modern responsive design: CSS variables, flex or grid, dark and light via prefers-color-scheme, works at 360 px wide), app.js (plain JavaScript, no libraries, no network: the logic as pure functions, the page wiring inside if (typeof document !== \"undefined\") { ... }, and at the end if (typeof module !== \"undefined\") module.exports = { ...the pure functions }). Data the app keeps goes to localStorage. test.js uses require('assert') on the exported functions and prints OK at the end. Every element app.js finds by id (getElementById) must be in index.html with that id." },
    /* 3.0.20 the JVM: plain classes, no build tool and no test framework to download (the Sandbox has no network) */
    java: { ext: "java", main: "Main.java", test: "TestMain.java", isTest: /(^|\/)Test\w*\.java$/, build: "javac -d out *.java", cmd: "java -cp out TestMain",
      rule: "Main.java holds public class Main with the program's static methods and public static void main(String[] args). Other classes go in their own files. TestMain.java holds public class TestMain whose main() calls the program and checks each result with if (...) { System.err.println(\"FAIL ...\"); System.exit(1); }; it prints OK at the end. No packages (default package), no libraries." },
    kotlin: { ext: "kt", main: "Main.kt", test: "TestMain.kt", isTest: /(^|\/)Test\w*\.kt$/, build: "kotlinc *.kt -include-runtime -d app.jar 2>&1", cmd: "java -cp app.jar TestMainKt",
      rule: "Main.kt holds the program's top-level functions and fun main(). TestMain.kt holds fun main() (it compiles to TestMainKt) that calls the program and checks each result with check(...) or if (...) { System.err.println(\"FAIL ...\"); kotlin.system.exitProcess(1) }; it prints OK at the end. No package line, no libraries." },
    perl: { ext: "pl", main: "main.pl", test: "test.pl", isTest: /(^|\/)test(_edge)?\.pl$/, build: "", cmd: "perl test.pl",
      rule: "main.pl starts with use strict; use warnings;, defines its subs and runs main() only when it is the script started (main() unless caller;), and ends with 1;. test.pl does require './main.pl'; and checks each result with die \"FAIL ...\\n\" unless ...; it prints OK at the end." },
    php: { ext: "php", main: "main.php", test: "test.php", isTest: /(^|\/)test(_edge)?\.php$/, build: "", cmd: "php test.php",
      rule: "main.php starts with <?php and declare(strict_types=1);, defines its functions and runs main() only when started directly (if (realpath($argv[0] ?? '') === __FILE__) main();). test.php does require __DIR__ . '/main.php'; and checks each result with if (...) { fwrite(STDERR, \"FAIL ...\\n\"); exit(1); }; it prints OK at the end." },
    bash: { ext: "sh", main: "main.sh", test: "test.sh", isTest: /(^|\/)test\.sh$/, build: "", cmd: "bash test.sh",
      rule: "main.sh defines functions and runs main only when [[ \"${BASH_SOURCE[0]}\" == \"$0\" ]]. test.sh sources main.sh, checks results and exits 1 on a failed check; it prints OK at the end." }
  };
  var EXTRA_FILES = {   /* files the layout needs that the model does not write */
    go: [{ path: "go.mod", text: "module app\n\ngo 1.21\n" }],
    rust: [{ path: "Cargo.toml", text: "[package]\nname = \"app\"\nversion = \"0.1.0\"\nedition = \"2021\"\n\n[dependencies]\n" }],
    web: [{ path: "check_page.js", text: [
      "// written by Meridian: the page loads its own script and style, and every id app.js uses is in the page",
      "const fs = require('fs');",
      "const fail = m => { console.error('PAGE CHECK FAILED: ' + m); process.exit(1); };",
      "if (!fs.existsSync('index.html')) fail('index.html is missing');",
      "const html = fs.readFileSync('index.html', 'utf8'), js = fs.readFileSync('app.js', 'utf8');",
      "if (!/<script[^>]+src=[\"']app\\.js[\"']/i.test(html)) fail('index.html does not load app.js');",
      "if (!/<link[^>]+href=[\"']style\\.css[\"']/i.test(html) || !fs.existsSync('style.css')) fail('index.html does not load style.css, or style.css is missing');",
      "if (!/<meta[^>]+viewport/i.test(html)) fail('index.html has no viewport meta (it would not fit a phone)');",
      "const ids = new Set([...html.matchAll(/\\sid=[\"']([^\"']+)[\"']/g)].map(m => m[1]));",
      "const used = [...js.matchAll(/getElementById\\(\\s*[\"']([^\"']+)[\"']/g)].map(m => m[1]);",
      "const missing = used.filter(i => !ids.has(i));",
      "if (missing.length) fail('app.js uses ids that index.html does not have: ' + missing.join(', '));",
      "console.log('PAGE OK: ' + ids.size + ' ids, ' + used.length + ' used by app.js');"].join("\n") + "\n" }]
  };
  function timeoutFor(lang) { return /^(rust|go|cpp|typescript|java|kotlin)$/.test(lang) ? 300 : 120; }

  /* ---------- premium: the gates from the contract when Core's switch is off ---------- */
  function premium() { try { return MeridianPage.need("parallel.premium") ? MeridianPage.need("parallel.premium").on() : true; } catch (e) { return true; } }
  function capLines(n) { n = Math.max(1, Math.round(Number(n)) || 250); return premium() ? n : Math.min(n, 100); }   /* from 1 line: a real bug is often 1-3 lines */

  /* ---------- the model ---------- */
  function engine() {   /* Chat's engine (prm.engine): { url, name, ctx, tune } or null */
    try { var e = W.MeridianBus && MeridianBus.read("prm.engine"); if (e && e.data && e.data.url) return e.data; } catch (x) { /* the engine port may be unreadable: none is used */ }
    return null;
  }
  function platform() {   /* 3.0.00: Chat's online seat { name, model }, asked through Chat (meridian-cloud.js), or null */
    try { var st = MeridianPage.need("parallel.cloud") ? MeridianPage.need("parallel.cloud").seat() : null; return st && st.ok ? st : null; } catch (e) { return null; }
  }
  function core() { try { return !!(W.MeridianWork && W.MeridianBus && String(MeridianWork.available()) === "1"); } catch (e) { return false; } }
  function sources() {
    var e = engine(), p = platform();
    return { core: core(), local: e ? { name: e.name || "Chat's model", url: e.url, ctx: Number(e.ctx) || 8192 } : null, online: p ? { name: p.model || p.name || "online model", provider: p.name } : null };
  }

  var live = {};   /* job id -> true while Core works on it, for cancel() */
  var stopped = false, runId = "code";   /* runId: this task's asks, so one Stop ends the repair that runs for it too */
  var writeActive = false;
  /* one request through Core's work service; resolves { ok, text, code, err, ms } */
  /* 3.0.00: the code adapter for this language (code-py, code-c ...); a language without one gets worker-shell's base */
  function codeSlotOf(lang) { return W.MeridianSlots.code(lang) || "worker-shell"; }
  /* 3.0.30: a model request names a job (engine/router/conf/jobs.json and ports/: fix, helper, judge); Core's ModelGate picks the server.
     The answer is { ok, text, code, err, ms, route }; err "no-model: ..." = no server for this job now. */
  function jobCall(job, path, body, watch) {
    return MeridianEngines.model(job, body, 900, { from: "code", run: runId, path: path, prefix: "cg", onProgress: watch && watch.onProgress });
  }
  /* 3.0.32 the live screen: what the model writes as it writes it (local engine, streamed), with its speed */
  var liveFn = null, liveCtx = {};
  function live1(x) { if (!liveFn) return; try { liveFn(Object.assign({}, liveCtx, x)); } catch (e) { /* a live hook must not stop the write */ } }
  /* a streamed answer (server-sent events): the text so far, how many pieces, and llama.cpp's timings at the end */
  function sseJoin(raw) {
    var out = "", n = 0, tm = null;
    String(raw || "").split("\n").forEach(function (l) {
      if (l.indexOf("data:") !== 0) return; var d = l.slice(5).trim(); if (!d || d === "[DONE]") return;
      try { var j = JSON.parse(d), c = ((j.choices || [])[0] || {}); var piece = (c.delta && c.delta.content) || (c.message && c.message.content) || c.text || ""; if (piece) { out += piece; n++; } if (j.timings) tm = j.timings; } catch (e) { /* a bad stream line is skipped */ }
    });
    return { text: out, n: n, timings: tm };
  }
  /* the adapter list of the server a job goes to (GET /lora-adapters, routed the same way) */
  function jobGet(job) {
    return function (u) { var m = String(u || "").match(/^https?:\/\/[^\/]+(\/.*)$/); return jobCall(job, m ? m[1] : "/lora-adapters", null).then(function (r) { return { ok: r.ok, text: r.text }; }); };
  }
  function withLora(base, slot, b, job) {
    return MeridianEngines.ask("models", "adapter", { url: base, slot: slot, get: jobGet(job || "fix") }, { from: "code" }).then(function (a) { if (a.output && a.output.lora) b.lora = a.output.lora; return b; });
  }
  /* ask(messages, { via: "local"|"online", maxTokens, temperature, json }) -> { ok, text, err, tps, model }
     json (online, OpenAI-style providers): response_format json_object; a provider that refuses it (HTTP 4xx) is asked
     again without it, and the reply is read by the tolerant parser either way. (Fixes on the local engine go through
     Diagnose, which sends its JSON schema itself.) */
  function ask(messages, o) {
    o = o || {};
    if (o.json && o.via === "online" && !o.noJson) return ask(messages, Object.assign({}, o, { noJson: true, jsonOn: true })).then(function (a) {
      return !a.ok && a.code >= 400 && a.code < 500 ? ask(messages, Object.assign({}, o, { noJson: true, jsonOn: false })) : a;
    });
    var temp = o.temperature != null ? o.temperature : 0.2;
    if (o.via === "online") {
      var p = platform(); if (!p) return Promise.resolve({ ok: false, err: "No online model: set one up in Chat (Settings, Online)." });
      var id = "cg" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t0 = Date.now();
      live[id] = "cloud";
      var opts = { id: id, temperature: temp, max_tokens: o.maxTokens || ANSWER };
      if (o.jsonOn) opts.response_format = { type: "json_object" };
      return MeridianPage.need("parallel.cloud").chat(messages, opts).then(function (r) {
        delete live[id];
        if (!r.ok) return { ok: false, err: noModel(r.err), model: p.model, code: r.code || 0 };
        var text = String(r.text || "").replace(/<think>[\s\S]*?(<\/think>|$)/g, ""), ms = r.ms || (Date.now() - t0);
        var tps = r.usage && r.usage.completion_tokens && ms > 0 ? r.usage.completion_tokens / (ms / 1000) : 0;
        return text.trim() ? { ok: true, text: text, tps: tps, model: p.model } : { ok: false, err: "The model's answer was empty.", model: p.model };
      });
    }
    var e = engine(); if (!e) return Promise.resolve({ ok: false, err: "Chat's model is not shared yet: open Chat and load a model." });
    var url = String(e.url).replace(/\/+$/, ""); if (!/\/v1$/.test(url)) url += "/v1";
    var b = { model: e.name || "local", messages: messages, stream: !!liveFn, temperature: temp, max_tokens: o.maxTokens || ANSWER, cache_prompt: true, chat_template_kwargs: { enable_thinking: false } };
    /* 3.0.00: the worker adapter on Chat's server when there is one (MeridianAdapters); none = the plain base.
       3.0.30: job "fix" (Chat's main model); Core picks the server, the engine record only names the model
       3.0.32: while the live screen watches (onLive), the answer streams: each new piece of text goes to it as it comes */
    var t0 = Date.now(), first = 0;
    var watch = liveFn ? { onProgress: function (rec) { var j = sseJoin(rec && rec.text); if (j.n && !first) first = Date.now(); live1({ text: j.text, tokens: j.n, tps: first && j.n > 1 ? (j.n - 1) / ((Date.now() - first) / 1000) : 0, ttft: first ? first - t0 : 0 }); } } : null;
    return withLora(url, o.slot || "worker-shell", b, "fix").then(function (b2) { return jobCall("fix", "/v1/chat/completions", b2, watch); }).then(function (r) { var a = parse(r, e.name || "Chat's model"); if (a.tps) remember(a.tps, a.model); if (liveFn && a.ok) live1({ text: a.text, tokens: a.tokens || 0, tps: a.tps || 0, done: true }); return a; });
  }
  function parse(r, model) {
    if (!r.ok) return { ok: false, err: noModel(r.err), model: model, code: r.code || 0 };
    if (/^\s*(?:(?::|event:|id:|retry:)[^\n]*\n\s*)*data:/.test(r.text || "")) {   /* 3.0.32 a streamed answer; it can begin with a comment (": keep-alive") */
      var sj = sseJoin(r.text), st = String(sj.text || "").replace(/<think>[\s\S]*?(<\/think>|$)/g, "");
      var stps = sj.timings && sj.timings.predicted_per_second ? Number(sj.timings.predicted_per_second) : (sj.n && r.ms > 0 ? sj.n / (r.ms / 1000) : 0);
      return st.trim() ? { ok: true, text: st, tps: stps, tokens: sj.n, model: model } : { ok: false, err: "The model's answer was empty.", model: model };
    }
    try {
      var j = JSON.parse(r.text || "{}"), text = (((j.choices || [])[0] || {}).message || {}).content;
      var tps = j.timings && j.timings.predicted_per_second ? Number(j.timings.predicted_per_second) : 0;
      if (!tps && j.usage && j.usage.completion_tokens && r.ms > 0) tps = j.usage.completion_tokens / (r.ms / 1000);
      text = String(text || "").replace(/<think>[\s\S]*?(<\/think>|$)/g, "");
      return text.trim() ? { ok: true, text: text, tps: tps, model: model } : { ok: false, err: "The model's answer was empty.", model: model };
    } catch (e) { return { ok: false, err: "The answer was not readable.", model: model }; }
  }
  function remember(tps, model) { try { localStorage.setItem(SPEED_KEY, JSON.stringify({ tps: Math.round(tps * 10) / 10, model: model, at: Date.now() })); } catch (e) { /* the measured speed may not be stored */ } }

  /* ---------- speed and the time estimate for a local model ---------- */
  /* tok/s from: Chat's speed test if Chat shares it in prm.engine, then the last Code run with the same model, then a short
     test request now. Each answer says where its number came from. */
  function speed() {
    var e = engine(); if (!e) return Promise.resolve({ tps: 0, source: "" });
    var t = e.tune || {}, n = Number(t.tg || e.tg || (e.bench && e.bench.tg)) || 0;
    if (n > 0) return Promise.resolve({ tps: n, source: "Chat's speed test" });
    try { var s = JSON.parse(localStorage.getItem(SPEED_KEY) || "null"); if (s && s.tps > 0 && s.model === (e.name || "Chat's model")) return Promise.resolve({ tps: s.tps, source: "measured on an earlier Code run" }); } catch (e) { /* a stored speed may be unreadable: measure again */ }
    return ask([{ role: "user", content: "Write the numbers 1 to 60 separated by spaces." }], { via: "local", maxTokens: 96 })
      .then(function (a) { return a.ok && a.tps ? { tps: a.tps, source: "a short test just now" } : { tps: 0, source: "", err: a.err }; });
  }
  function testLines(lines) { return Math.max(4, Math.min(30, lines), Math.round(lines * 0.3)); }
  /* estimate(lines) -> { tokens, tps, seconds, source } (seconds 0 when the speed is unknown) */
  function estimate(lines) {
    lines = capLines(lines);
    var tokens = (lines + testLines(lines)) * TOK_PER_LINE;
    return speed().then(function (s) { return { lines: lines, tokens: tokens, tps: s.tps, seconds: s.tps ? Math.round(tokens / s.tps) : 0, source: s.source, err: s.err || "" }; });
  }

  /* ---------- reading the model's files ---------- */
  function safePath(p) { return /^[\w][\w.\/-]{0,120}$/.test(p) && p.split("/").indexOf("..") < 0; }
  /* these are built with "*.ext" in the project's own folder: a source file in a sub-folder would silently not be part of the program */
  function flatOK(path, lang) { var c = L[lang]; return !(c.build && c.build.indexOf("*." + c.ext) >= 0) || path.indexOf("/") < 0; }
  /* partial: a part of a program in parts that is not the last; the entry file comes with the last part */
  function validateFiles(files, lang, partial) {
    if (!Array.isArray(files) || !files.length) return "No files were returned.";
    var seen = Object.create(null), total = 0, tests = 0, main = false;
    for (var i = 0; i < files.length; i++) {
      var f = files[i], path = String(f && f.path || ""), body = String(f && f.text || "");
      if (!safePath(path)) return "Unsafe or invalid file path: " + path;
      if (seen[path]) return "Duplicate file path: " + path;
      if (!flatOK(path, lang)) return "The build takes the files of the project folder itself, not of a sub-folder: " + path;
      seen[path] = true;
      total += body.length;
      if (L[lang].isTest.test(path)) tests++;
      if (path === L[lang].main) main = true;
    }
    if (!main && !partial) return "The generated project is missing its entry file: " + L[lang].main;
    if (!tests) return "The generated project has no test file (expected " + L[lang].test + ").";
    return "";
  }
  function filesOf(text, lang) {
    var out = [], re = /^#{2,4}\s*FILE:\s*`?([^\s`]+)`?\s*\n+```[^\n]*\n([\s\S]*?)\n```/gm, m;
    while ((m = re.exec(String(text)))) if (safePath(m[1])) out.push({ path: m[1], text: m[2] + "\n" });
    if (lang && validateFiles(out, lang)) return [];
    return out;
  }
  function merge(base, add) {   /* add replaces files with the same path */
    var map = {}, order = [];
    base.concat(add).forEach(function (f) { if (!(f.path in map)) order.push(f.path); map[f.path] = f.text; });
    return order.map(function (p) { return { path: p, text: map[p] }; });
  }
  function lineCount(files) { return files.reduce(function (n, f) { return n + String(f.text).split("\n").length - 1; }, 0); }
  function tail(s, n) { s = String(s || ""); return s.length > n ? "…" + s.slice(-n) : s; }

  /* ---------- prompts ---------- */
  function sysPrompt(lang) {
    var c = L[lang];
    return "You write complete, working " + lang + " programs and their tests for Termux on Android (no root, no network, no input from the user).\n"
      + "Programs are deterministic: no clock, no randomness without a fixed seed, no network, no reading stdin.\n"
      + "Layout: " + c.rule + (flatOK("a/b", lang) ? "" : " Every file is in the project folder itself: no sub-folders.") + "\nThe test command is: " + (c.build ? c.build + " && " : "") + c.cmd + "\n"
      + "Write every file in full, each as:\n### FILE: <path>\n```" + lang + "\n<the whole file>\n```\nNo text between files except a one-line note at the end.";
  }
  function writePrompt(prompt, lang, lines) {
    var c = L[lang];
    /* a tiny request gets a tiny prompt: a small model follows a short ask better, and there is little to plan */
    if (lines < TINY) return "Task: " + prompt + "\n\nWrite " + c.main + " (at most " + lines + " line" + (lines === 1 ? "" : "s") + " of its own logic) and " + c.test + " (a few checks). Keep both short.";
    /* below 100 lines the size is a ceiling, not a target ("about 60 lines" invites padding) */
    var size = lines < 100 ? "with its own code in at most " + lines + " lines (the layout lines asked for below do not count)" : "in about " + lines + " lines (" + c.main + " plus modules if useful)";
    return "Task: " + prompt + "\n\nWrite the program " + size + " and the tests in " + c.test
      + " (about " + testLines(lines) + " lines) that check its real behaviour.";
  }
  function planPrompt(prompt, lang, lines, partLines) {
    return "Task: " + prompt + "\n\nThe program will be about " + lines + " lines of " + lang + ", too big to write in one go. Split it into parts of at most "
      + partLines + " lines, one file (module) each, the entry file (" + L[lang].main + ") last. Reply with one line per part and nothing else:\n"
      + "PART <path> | <lines> | <what it does and the functions/types it offers to the other parts>";
  }
  function partPrompt(prompt, lang, part, plan, sigs, k) {
    var c = L[lang], test = k === plan.length - 1 ? c.test : testName(lang, part.path, k);
    return "Task of the whole program: " + prompt + "\n\nParts (in order):\n" + plan.map(function (p, i) { return (i + 1) + ". " + p.path + " (" + p.lines + " lines): " + p.what; }).join("\n")
      + (sigs ? "\n\nWhat the parts already written offer (they are written and tested; do not rewrite them):\n" + sigs : "")
      + "\n\nNow write part " + (k + 1) + ": " + part.path + " (about " + part.lines + " lines), and its tests in " + test + ". Write only these two files.";
  }
  /* tests of a part that is not the last: next to the main test file, named so the language's test rule finds them */
  function testName(lang, path, k) {
    var base = path.replace(/^.*\//, "").replace(/\.\w+$/, "");
    if (lang === "python") return "test_" + base + ".py";
    if (lang === "go") return base + "_test.go";
    if (lang === "rust") return "tests/" + base + ".rs";
    return L[lang].test;   /* one test file per language: each part's tests replace the last part's, the earlier parts stay tested by the final run */
  }
  function sigsOf(files, lang) {   /* the lines that declare what a file offers, so a part's prompt stays small */
    var rx = { python: /^(def |class |[A-Z_]+ =)/, javascript: /^(function |class |module\.exports|exports\.|const [A-Z_]+ =)/, typescript: /^(export |function |class |interface |type )/,
      c: /^[\w][\w\s\*]*\([^;{]*\)\s*\{?\s*$|^(typedef|struct|#define)/, cpp: /^[\w][\w\s\*:<>,&]*\([^;{]*\)\s*(const)?\s*\{?\s*$|^(class|struct|typedef|using|#define|namespace)/,
      go: /^(func |type |var |const )/, rust: /^(pub |mod |use )/, lua: /^(local function |function |M\.[\w]+ =)/, ruby: /^\s*(def |class |module )/, bash: /^[\w-]+\s*\(\)\s*\{?/ }[lang];
    return files.filter(function (f) { return !L[lang].isTest.test(f.path); }).map(function (f) {
      return "-- " + f.path + "\n" + String(f.text).split("\n").filter(function (l) { return rx && rx.test(l); }).slice(0, 60).join("\n");
    }).join("\n");
  }
  function planExtensionOK(path, lang) {
    var ext = String(path).split(".").pop().toLowerCase(), allowed = { c: ["c", "h"], cpp: ["cpp", "cc", "cxx", "hpp", "hh", "hxx"], rust: ["rs"], web: ["js", "html", "css"] };
    return (allowed[lang] || [L[lang].ext]).indexOf(ext) >= 0;
  }
  function planOf(text, lang, total) {
    if (!L[lang]) return [];
    var parts = [], seen = Object.create(null), invalid = false;
    String(text).split("\n").forEach(function (l) {
      var m = l.match(/^\s*PART\s+`?([^\s`|]+)`?\s*\|\s*(\d+)\s*\|\s*(.+)$/);
      if (!m) return;
      var path = m[1], count = Number(m[2]), what = m[3].trim();
      if (!safePath(path) || path.split("/").some(function (x) { return !x || x === "." || x === ".."; }) ||
          !planExtensionOK(path, lang) || !flatOK(path, lang) || L[lang].isTest.test(path) || seen[path] || !isFinite(count) || count < 1 || !what) { invalid = true; return; }
      seen[path] = true;
      parts.push({ path: path, requestedLines: Math.max(20, Math.min(ONE_GO, count)), lines: 0, what: what.slice(0, 300) });
    });
    total = Math.max(1, Math.floor(Number(total) || ONE_GO));
    if (invalid || !parts.length || parts.length > 12 || !seen[L[lang].main] || total < parts.length * 20) return [];
    var main = parts.filter(function (p) { return p.path === L[lang].main; });
    parts = parts.filter(function (p) { return p.path !== L[lang].main; }).concat(main);
    var requested = parts.reduce(function (n, p) { return n + p.requestedLines; }, 0);
    if (requested <= total) parts.forEach(function (p) { p.lines = p.requestedLines; });
    else {
      var remaining = total - parts.length * 20, weights = parts.map(function (p) { return Math.max(0, p.requestedLines - 20); });
      var weightTotal = weights.reduce(function (a, b) { return a + b; }, 0), used = 0;
      parts.forEach(function (p, i) { var extra = weightTotal ? Math.floor(remaining * weights[i] / weightTotal) : 0; p.lines = 20 + extra; used += extra; });
      for (var j = 0; used < remaining; j = (j + 1) % parts.length, used++) parts[j].lines++;
    }
    if (parts.reduce(function (n, p) { return n + p.lines; }, 0) > total) return [];
    parts.forEach(function (p) { delete p.requestedLines; });
    return parts;
  }

  /* a review may change the order of the parts, nothing else: the same parts, each once, the entry file last */
  function reordered(plan, p2, main) {
    var by = {}, out = []; plan.forEach(function (p) { by[p.path] = p; });
    (Array.isArray(p2) ? p2 : []).forEach(function (p) { var x = p && by[p.path]; if (x) { out.push(x); delete by[p.path]; } });
    if (out.length !== plan.length || p2.length !== plan.length) return plan;
    return out.filter(function (p) { return p.path !== main; }).concat(out.filter(function (p) { return p.path === main; }));
  }

  /* ---------- the Sandbox and Diagnose ---------- */
  /* mode (3.0.18, the engine's stages): { cmd, build, extra: helper files, timeoutS, isTest, label, goal, rounds }; none = the layout's tests */
  function isTestOf(lang, mode) { return (mode && mode.isTest) || L[lang].isTest; }
  function sandboxRun(lang, files, mode) {
    if (!MeridianEngines.has("run", "code")) return Promise.resolve({ ok: false, exit: -1, out: "", err: "The Sandbox is not in this app.", ms: 0, phase: "build", missing: true });
    var c = L[lang], m = mode || {}, to = m.timeoutS || timeoutFor(lang);
    return Promise.resolve(MeridianEngines.code({ lang: c.sandbox || lang, files: merge(merge(EXTRA_FILES[lang] || [], files), m.extra || []), build: m.cmd ? (m.build || "") : c.build, cmd: m.cmd || c.cmd, limit: to, buildLimit: timeoutFor(lang) * 2, memMB: 1024 }, { from: "code", run: runId }))   /* one Stop ends the task's runs too */
      .then(function (r) { r = r || {}; r.ok = !!r.ok && Number(r.exit) === 0 && !r.timedOut; return r; }, function (e) { return { ok: false, exit: -1, err: String(e && e.message || e), ms: 0, phase: "run" }; });
  }
  /* a model that is not there, said as a person would; the ports that were tried stay in the run's own steps */
  function noModel(e) { return /^no-model:/.test(e || "") ? "No model runs for this now. Start one in Core \u203a Models, wait until it says Running, then try again." : e || "The model did not answer."; }
  function errText(r) { return (r.timedOut ? "Timed out after " + Math.round((r.ms || 0) / 1000) + " s.\n" : "") + tail(String(r.err || "") + (r.out ? "\n" + r.out : ""), 4000); }
  /* Did the failure start in a test file before any check ran? -> { file, line, why } or null.
     Yes when the innermost place the error names is a test file and it is not a failed check: the test does not build
     (a compiler error in it), or it raised a non-assertion error in its own code (Python: the innermost traceback frame,
     e.g. NameError at module level for a test entry point that was never defined). A failed assert in a test file is the
     tests doing their job, so it never counts. */
  var CHECK_FAILED = /AssertionError|assertion|assert_eq|\bassert\w* failed|Expected:|expected .*(but|got|to be)|Failure:|--- FAIL|not ok \d/i;
  /* compiler output only: Python is read by its exception line (its tracebacks underline code with ^^^ too) */
  var BUILD_ERR = /\[build failed\]|could not compile|error\[E\d+\]|error TS\d+|:\d+:\d+: error:/;
  function locate(text, files) {
    var D = W.MeridianDiag;
    if (D && D.fix && typeof D.fix.locate === "function") return D.fix.locate(text, files);
    /* Diagnose not loaded: the two common forms, innermost first for a Python traceback */
    var out = [], m, re = /File "([^"]+)", line (\d+)|(?<![\w.\/-])([\w.\/-]+\.\w+):(\d+)/g;
    while ((m = re.exec(text))) { var p = String(m[1] || m[3]).replace(/^.*\//, ""), f = files.filter(function (x) { return x.path.replace(/^.*\//, "") === p; })[0]; if (f) out.push({ file: f.path, line: Number(m[2] || m[4]) }); }
    return /Traceback \(most recent call last\)/.test(text) ? out.reverse() : out;
  }
  function testFault(lang, files, r, mode) {
    var text = errText(r), first = locate(text, files)[0];
    if (!first || !isTestOf(lang, mode).test(first.file)) return null;
    var where = first.file + " line " + first.line;
    if (r.phase === "build" || (lang !== "python" && BUILD_ERR.test(text))) return { file: first.file, line: first.line, why: "it does not build: " + where };
    if (lang === "python") {
      var last = text.split("\n").map(function (l) { return l.trim(); }).filter(function (l) { return /^[A-Za-z_][\w.]*(Error|Exception|Exit|Interrupt)\b/.test(l); }).pop() || "";
      return /^AssertionError/.test(last) ? null : { file: first.file, line: first.line, why: (last || "an error") + " at " + where };
    }
    return CHECK_FAILED.test(text) ? null : { file: first.file, line: first.line, why: "an error in the test code at " + where };
  }
  function preview(t) { t = String(t || "").trim().replace(/\s+/g, " "); return t ? "It returned: \"" + t.slice(0, 200) + (t.length > 200 ? "…" : "") + "\"" : "It returned nothing."; }
  /* One fix: Diagnose (JSON regions) changes only the files in o.editable; its note says what the model returned when
     nothing was usable. o: { editable, goal, sample, feedback }. -> { files (changed, editable only), by, note } */
  /* the failing run as a Diagnose case (no expected output: the tests are the check) */
  function caseOf(lang, files, r, mode) {
    var c = L[lang];
    return { id: "code-" + Date.now().toString(36), lang: lang, size: lineCount(files), files: files.map(function (f) { return { path: f.path, clean: "", broken: f.text }; }),
      run: mode && mode.cmd ? { build: "", cmd: mode.label || "the engine's check" } : { build: c.build, cmd: c.cmd }, expect: "", faults: [], error: { tool: r.phase === "build" ? "build" : "test", exit: Number(r.exit), text: errText(r) }, created: Date.now(), source: "code" };
  }
  /* Test or program? The rule (testFault) decides; the reader model, when Chat runs one, is asked first and checked against
     it: when both put the cause in the test, the reader's summary goes into the repair goal; when they disagree, the rule
     is trusted and the disagreement is noted. -> Promise<{ tf, reader, note }> */
  function judge(lang, files, r, mode) {
    var rule = testFault(lang, files, r, mode), DF = W.MeridianDiag && W.MeridianDiag.fix;
    if (!DF || typeof DF.read !== "function" || !(DF.hasReader && DF.hasReader())) return Promise.resolve({ tf: rule, reader: null, note: "" });
    return Promise.resolve(DF.read(caseOf(lang, files, r, mode), { question: "test" })).then(function (rd) {
      if (!rd || !rd.ans) return { tf: rule, reader: rd ? rd.info : null, note: "" };
      var says = rd.ans.kind === "test" || isTestOf(lang, mode).test(rd.ans.file) ? "test" : "program", rs = rule ? "test" : "program";
      if (says !== rs) return { tf: rule, reader: rd.info, note: "The reader model put the cause in the " + says + " (" + rd.ans.summary + "); the rule says the " + rs + " and is trusted." };
      if (rule) rule.why += "; the reader model: " + rd.ans.summary;
      return { tf: rule, reader: rd.info, note: "" };
    }, function () { return { tf: rule, reader: null, note: "" }; });
  }
  /* 3.0.20 the Fixer first: the first candidate of every repair is the Repair engine's (repair.fix: Core's cards and lessons,
     templates, debugger, Core's Reasoner, Core's model order), with the tests locked; only when it cannot fix it and Chat's
     online seat was chosen does the online model try, as the last step */
  function fixer(lang, files, r, prompt, o) {
    if (!MeridianEngines.has("repair", "fix")) return Promise.resolve(null);
    var c = L[lang], m = o.mode || {}, all = merge(merge(EXTRA_FILES[lang] || [], m.extra || []), files), editable = (o.editable || []).slice();
    return MeridianEngines.ask("repair", "fix", { lang: c.sandbox || lang, files: all, from: "code",
      run: { build: m.cmd ? (m.build || "") : c.build, cmd: m.cmd || c.cmd, timeoutS: m.timeoutS || timeoutFor(lang), memMB: 1024 },
      error: Object.assign({ tool: r.phase === "build" ? "build" : "test", exit: Number(r.exit), text: errText(r) }, r.phase === "build" ? { phase: "build" } : {}), editable: editable }, { from: "code", run: runId }).then(function (a) {
      var res = a.output; if (!res) return { files: [], by: "the Fixer", note: "The Fixer could not run: " + a.why };
      var pass = res.verdict === "pass", keep = pass ? res.files.filter(function (f) { return editable.indexOf(f.path) >= 0 && res.changed.indexOf(f.path) >= 0; }) : [];
      return { files: keep, route: res.trace, noModel: res.noModel, by: pass ? "the Fixer (" + (res.by === "template" ? "template " + res.pattern : res.model || res.by) + ")" : "the Fixer",
        note: pass ? res.note : "The Fixer did not fix it" + (res.why ? ": " + res.why.split("\n")[0] : "") + "." };
    });
  }
  function fix(lang, files, r, via, prompt, o) {
    if (!o.sample && !o.noFixer) return fixer(lang, files, r, prompt, o).then(function (a) {
      if (a && a.files.length) return a;
      var online = via === "online" && platform();
      if (!a || (a.noModel && online)) return fix(lang, files, r, via, prompt, Object.assign({}, o, { noFixer: true })).then(function (b) { if (a) { b.route = a.route; b.note = a.note + " " + (b.note || ""); } return b; });
      return a;
    });
    var D = W.MeridianDiag, cs = caseOf(lang, files, r, o.mode);
    var viaDiag = D && typeof D.fixCase === "function"
      ? Promise.resolve(D.fixCase(cs, { editable: o.editable, goal: o.goal, sample: o.sample, feedback: o.feedback })).then(function (a) {
          if (!a) return { files: [], by: "Diagnose", note: "Diagnose gave no answer." };
          return { files: a.changed ? a.files || [] : [], by: "Diagnose", note: a.note || (a.changed ? "" : "Diagnose changed nothing."), reader: a.reader || null };
        }, function (e) { return { files: [], by: "Diagnose", note: "Diagnose failed: " + String(e && e.message || e) }; })
      : Promise.resolve(null);
    return viaDiag.then(function (a) {
      if (a) return a;
      /* Diagnose not loaded: the same model gets the error and the files (said so in the report) */
      return ask([{ role: "system", content: sysPrompt(lang) }, { role: "user", content: "Task: " + prompt + "\n\nThe tests fail. " + o.goal + " Only these files may change: " + o.editable.join(", ") + ".\n\nError:\n" + errText(r) + "\n\nFiles:\n"
        + files.map(function (f) { return "### FILE: " + f.path + "\n```" + lang + "\n" + f.text + "```"; }).join("\n") + "\n\nWrite only the files you change, in full." }],
        { slot: codeSlotOf(lang), via: via, temperature: [0.2, 0.6, 0.9][o.sample || 0], maxTokens: cap(lineCount(files) * 12 + 600) }).then(function (m) {
          var got = m.ok ? filesOf(m.text) : [];
          return { files: got, by: "the model (Diagnose was not available)", note: !m.ok ? m.err : got.length ? "" : "The model's reply had no files in the asked form. " + preview(m.text) };
        });
    }).then(function (a) {
      var old = {}; files.forEach(function (f) { old[f.path] = f.text; });
      var changed = (a.files || []).filter(function (f) { return old[f.path] !== f.text; });
      var keep = changed.filter(function (f) { return o.editable.indexOf(f.path) >= 0; });
      return { files: keep, by: a.by, note: a.note + (keep.length < changed.length ? " Changes to locked files were left out." : ""), reader: a.reader || null };
    });
  }
  function addNote(a, t) { a.note = (a.note ? a.note + " " : "") + t; }
  /* Round loop for one set of files: run, fix, run again; at most MAX_ROUNDS rounds. st is shared by the whole write()
     run, so a slow model drops to one candidate everywhere. held: test files an earlier part already proved; they are
     never repaired (a new failure in them comes from the new part). -> { ok, files, attempts, proven, tests: { lockedAt, repairs } } */
  function prove(lang, files, via, prompt, part, emit, st, held, mode) {
    var attempts = [], proven = [], dry = 0, tests = { lockedAt: 0, repairs: 0 }, isT = isTestOf(lang, mode), rounds = (mode && mode.rounds) || MAX_ROUNDS;
    function out(ok, cur, extra) { return Object.assign({ ok: ok, files: cur, attempts: attempts, proven: proven, tests: tests }, extra || {}); }
    function runOnce(cur, n, cand) {
      emit({ step: "sandbox", round: n, part: part, candidate: cand });
      return sandboxRun(lang, cur, mode).then(function (r) {
        var a = { part: part, round: n, ok: r.ok, phase: r.phase || "run", exit: r.exit, ms: r.ms || 0, timedOut: !!r.timedOut, out: tail(r.out, 1500), err: tail(r.err, 1500) };
        if (cand) a.candidate = cand;
        attempts.push(a); emit({ step: "result", attempt: a });
        return { r: r, a: a };
      });
    }
    /* run = { r, a } of round n on cur; prevFail = the program fix that led here (for the library card) */
    function step(n, cur, run, prevFail) {
      var r = run.r, a = run.a;
      if (r.ok) {
        if (!tests.lockedAt) { tests.lockedAt = n; addNote(a, "The tests ran, so they are locked from round " + n + "."); }
        if (prevFail) proven.push({ before: prevFail.files, after: cur, error: prevFail.error });
        return out(true, cur);
      }
      if (stopped) return out(false, cur, { stopped: true });
      if (r.missing || (r.error && r.exit == null)) return out(false, cur, { unjudged: true });
      /* test or program: asked only while the tests are not locked yet */
      return (tests.lockedAt ? Promise.resolve({ tf: null }) : judge(lang, cur, r, mode)).then(function (j) {
        if (j.reader) a.testReader = j.reader;
        if (j.note) addNote(a, j.note);
        return repair(n, cur, run, prevFail, j.tf);
      });
    }
    function repair(n, cur, run, prevFail, tf) {
      var r = run.r, a = run.a;
      if (tf && (held || []).indexOf(tf.file) >= 0) tf = null;
      if (!tests.lockedAt && !tf) { tests.lockedAt = n; addNote(a, "The tests ran (they fail on the program), so they are locked from round " + n + "."); }
      if (n >= rounds) return out(false, cur);
      if (tf && tests.repairs >= TEST_REPAIRS) return out(false, cur, { note: "The tests still fail before they check anything after " + TEST_REPAIRS + " repairs (" + tf.why + "), so nothing could be proven." });
      if (tf) tests.repairs++;
      var editable = tf ? [tf.file] : cur.map(function (f) { return f.path; }).filter(function (p) { return !isT.test(p); });
      var goal = tf ? "The test file " + tf.file + " is broken: it fails before it checks the program (" + tf.why + "). Fix only " + tf.file + " so that it runs; keep every check of the program as it is."
        : (mode && mode.goal) || "Fix the program so that the tests pass. The tests are the specification and do not change.";
      /* a test repair needs one good reply; program fixes get candidates while the model is quick enough */
      var want = tf ? 1 : st.cands, k = 0, best = null, notes = [];
      emit({ step: tf ? "fix-tests" : "fix", round: n, part: part });
      function tryOne(feedback) {
        var t0 = Date.now();
        return fix(lang, cur, r, via, prompt, { editable: editable, goal: goal, sample: Math.min(2, k + dry), feedback: feedback, mode: mode }).then(function (fx) {
          if (Date.now() - t0 > SLOW_FIX_MS) st.cands = 1;
          k++; a.fixedBy = fx.by + (tf ? " (test repair " + tests.repairs + " of " + TEST_REPAIRS + ")" : ""); if (fx.route) a.route = fx.route;
          if (fx.reader) a.reader = fx.reader;   /* { name, ms, kind, summary, used, why } of Diagnose's reader step */
          notes.push((want > 1 ? "Candidate " + k + ": " : "") + (fx.note || ""));
          if (!fx.files.length) return k < Math.min(want, st.cands) && !stopped ? tryOne(feedback) : null;
          var next = merge(cur, fx.files);
          return runOnce(next, n + 1, want > 1 ? k : 0).then(function (res) {
            /* keep a passing candidate; else prefer one that built, else the newest */
            if (res.r.ok || !best || !(res.r.phase === "build" && best.run.r.phase !== "build")) best = { files: next, run: res };
            if (res.r.ok || k >= Math.min(want, st.cands) || stopped) return null;
            return tryOne({ files: next, error: errText(res.r) });   /* self-debug: the next sample sees how this one failed */
          });
        });
      }
      return tryOne(null).then(function () {
        addNote(a, notes.join(" ").trim());
        /* no usable reply at all: the round is used up. Asked again the same way it would answer the same, so the next one is asked
           differently (the next sample); after two such rounds in a row nothing new is to be expected */
        if (!best) { if (++dry >= 3) return out(false, cur, { note: "No usable fix came back " + dry + " times in a row." }); return step(n + 1, cur, run, prevFail); }
        dry = 0;
        return step(n + 1, best.files, best.run, tf ? null : { files: cur, error: errText(r) });
      });
    }
    return runOnce(files, 1, 0).then(function (run) { return step(1, files, run, null); });
  }

  /* ---------- the knowledge for one part, or none: the language's skill card (a strict contract), then what the library has
     for this very part (knowledge.find: sized for the model, only what is near enough) ---------- */
  var ROUTE_MS = 2500;
  function contract(prompt, lang, part) {
    var q = (part ? (part.what || "") + " " + (part.path || "") + "\n" : "") + prompt;
    return MeridianEngines.ask("knowledge", "find", { q: q.slice(0, 2000), task: true, app: "parallel", room: "small", lang: lang }, { from: "code", seconds: ROUTE_MS / 1000 }).then(function (r) {   /* never holds the run back */
      var o = r.output;
      return o && o.text ? { text: "\n\nKnowledge for this part, from Meridian's library (a skill card is a strict contract; a PROVEN fix wins over the rest; leave out what does not fit):\n" + o.text,
        used: o.cards.map(function (c) { return { id: c.id, version: c.version, src: c.from }; }) } : { text: "", used: [] };
    });
  }
  /* a passing part that relied on cards is kept in the Sandbox's proven/ folder with those cards' versions, so that
     MeridianRouter.recheck can run its tests again when one of the cards changes (an older chunk must not break silently) */
  /* 3.0.00 a part the Sandbox proved is an episode in Core (the write request -> the program and its tests): VERIFIED there,
     with the run as evidence, for every app and model to learn from; returns {path?, id, trust} or {why} for the report */
  var storing = [];   /* what is still being stored: a task ends when it is (stored()) */
  function provenEpisode(lang, askText, files, r, via, m, used) {
    var rec = {};
    if (!files.length) { rec.why = "no files"; return rec; }
    storing.push(MeridianEngines.ask("knowledge", "keep", { cards: used, episode: { slot: codeSlotOf(lang), prompt: String(askText).slice(0, 60000), reply: files.map(function (f) { return f.path + "\n```" + (lang || "") + "\n" + String(f.text == null ? "" : f.text).replace(/\n+$/, "") + "\n```"; }).join("\n\n"), model: (m && m.model) || via, reward: 1, evidence: "sandbox: tests passed after " + ((r.attempts || []).length || 1) + " run(s)" } }, { from: "code" }).then(function (k) {
      if (k.output) { rec.id = k.output.id; rec.trust = k.output.trust; } else rec.why = k.why;
    }));
    return rec;
  }
  function stored(x) { return Promise.all(storing.splice(0)).then(function () { return x; }); }
  /* did the cards in a part's prompt help: told once, when the Sandbox really ran the part's tests (knowledge.outcome) */
  function tellCards(lang, used, r) {
    var a = (r.attempts || []).slice(-1)[0];
    if (!used.length || r.stopped || r.unjudged || !a || (!r.ok && a.exit == null)) return;
    MeridianEngines.ask("knowledge", "outcome", { cards: used.map(function (u) { return u.id; }), ctx: lang, reward: r.ok ? 1 : 0, evidence: r.ok ? "the part's tests passed in the Sandbox" : "the part's tests failed in the Sandbox" }, { from: "code" });
  }
  function keepPart(lang, files, used, label) {
    if (!used.length) return;
    var c = L[lang], all = merge(EXTRA_FILES[lang] || [], files);
    var cs = { id: ("code-" + Date.now().toString(36) + "-" + label).replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 64), lang: lang, size: lineCount(all),
      files: all.map(function (f) { return { path: f.path, clean: f.text, broken: f.text }; }), run: { build: c.build, cmd: c.cmd, timeoutS: timeoutFor(lang), buildTimeoutS: timeoutFor(lang) * 2, memMB: 1024 },
      expect: "", faults: [], error: null, source: "code", cards: used, created: Date.now() };
    MeridianEngines.ask("run", "keep", { "case": cs, files: all }, { from: "code" });
  }

  /* ---------- cards for MeridianLibrary (source "code"): one per fix the Sandbox proved ---------- */
  function hash(s) { var h = 2166136261; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); }
  function signature(err) {
    var line = String(err || "").split("\n").map(function (l) { return l.trim(); }).filter(function (l) { return /error|exception|assert|fail|panic|undefined|expected/i.test(l); })[0] || String(err || "").trim().split("\n")[0] || "";
    return line.replace(/(\/[\w.-]+)+\//g, "").replace(/0x[0-9a-f]+/gi, "0x").replace(/\d+/g, "N").replace(/(["'`]).*?\1/g, "$1X$1").slice(0, 160);
  }
  function cardsOf(lang, proven, files) {
    var c = L[lang], testText = files.filter(function (f) { return c.isTest.test(f.path); }).map(function (f) { return f.text; }).join("\n");
    return proven.map(function (p) {
      var best = null;
      p.after.forEach(function (f) {
        var old = (p.before.filter(function (b) { return b.path === f.path; })[0] || {}).text; if (old == null || old === f.text) return;
        var a = old.split("\n"), b = f.text.split("\n"), s = 0, e1 = a.length, e2 = b.length;
        while (s < a.length && s < b.length && a[s] === b[s]) s++;
        while (e1 > s && e2 > s && a[e1 - 1] === b[e2 - 1]) { e1--; e2--; }
        var d = { file: f.path, line: s + 1, wrong: a.slice(s, e1).join("\n"), fixed: b.slice(s, e2).join("\n") };
        if (!best || d.wrong.length + d.fixed.length < best.wrong.length + best.fixed.length) best = d;
      });
      if (!best) return null;
      return { kind: "fix", tier: "proven", lang: lang, error: { signature: signature(p.error), text: tail(p.error, 1200) }, wrong: best.wrong.slice(0, 4000), fixed: best.fixed.slice(0, 4000),
        file: best.file, line: best.line, lines: best.fixed.split("\n").length, test: { cmd: (c.build ? c.build + " && " : "") + c.cmd, hash: hash(testText) },
        tools: {}, source: "code", app: "parallel", at: Date.now(), made: p.cards || [] };   /* made: the part's contract, for putCards */
    }).filter(Boolean);
  }
  function putCards(cards) {
    return Promise.all(cards.map(function (cd) {
      var made = cd.made; delete cd.made;
      return MeridianEngines.ask("knowledge", "keep", { fix: cd, evidence: "the Sandbox ran the tests and they passed", cards: made }, { from: "code" }).then(function (r) { return r.output && r.output.id || null; });
    }))
      .then(function (ids) { return ids.filter(Boolean); });
  }

  /* ---------- 3.0.18 the engine: spec, tests first, drafts, strict, edge, coverage, fuzz (meridian-code-engine.js) ----------
     Each stage is recorded in report.stages as { id, name, status: PASS|FAIL|BLOCKED|NOT RUN, detail, evidence }.
     WORKING needs every stage PASS or BLOCKED (a missing tool, said with its reason); the first FAIL ends the run and the
     files that passed the stages before it are what comes back. The locked tests run in every stage's command. */
  var STAGES = [["spec", "Specification"], ["tests", "Tests first"], ["write", "Write"], ["strict", "Strict checks"], ["edge", "Edge cases"], ["coverage", "Coverage"], ["mutation", "Mutation testing"], ["fuzz", "Fuzzing"]];
  /* 3.0.20 a program larger than VIEW_LINES is shown to the model as the repository map (the ranked symbol graph) plus the
     files in focus, not as every file in full */
  var VIEW_LINES = 600;
  function programView(prog, lang, focus) {
    var CE = W.MeridianCodeEngine;
    if (!CE || !CE.repoMap || lineCount(prog) <= VIEW_LINES) return fence(prog, lang);
    var m = CE.repoMap(lang, prog, { focus: focus || [], budget: 5000 }), top = Object.keys(m.rank).sort(function (a, b) { return m.rank[b] - m.rank[a]; }).slice(0, 2);
    var keep = prog.filter(function (f) { return (focus || []).indexOf(f.path) >= 0 || top.indexOf(f.path) >= 0; });
    return "Repository map (definitions, ranked by how the files use each other):\n" + m.text + "\n\nThe files in focus, in full:\n" + fence(keep, lang);
  }
  function fence(files, lang) { return files.map(function (f) { return "### FILE: " + f.path + "\n```" + lang + "\n" + String(f.text).replace(/\n$/, "") + "\n```"; }).join("\n"); }
  function specPrompt(prompt, lang) {
    return "Request: " + prompt + "\n\nWrite the specification of this " + lang + " program before any code exists. Reply in exactly this form and nothing else:\n"
      + "PURPOSE: <one sentence>\nINTERFACE:\n<one line per function or type the tests will call: its name, its parameters with types, what it returns>\n"
      + "INPUTS: <what it takes, and the limits>\nOUTPUTS: <what it returns or prints, exactly>\nERRORS: <what happens on each kind of bad input>\n"
      + "EDGE CASES:\n<one per line: empty, smallest, largest, zero, negative, unicode, duplicates, whatever applies>\n"
      + "EXAMPLES:\n<at least 5 lines, each: a call -> its exact result>\nNo code.";
  }
  function specOf(text) {
    var t = String(text || "").replace(/<think>[\s\S]*?(<\/think>|$)/g, "").replace(/^```\w*\n?|```$/gm, "").trim();
    var at = t.search(/EXAMPLES:/i); if (at < 0 || !/INTERFACE:/i.test(t)) return "";
    var ex = t.slice(at).split("\n").filter(function (l) { return /->|=>/.test(l); }).length;
    return ex >= 3 ? t.slice(0, 4000) : "";
  }
  function stubNote(lang) { return lang === "rust" ? "src/lib.rs (the functions) and src/main.rs" : L[lang].main + (lang === "web" ? " (and index.html, style.css)" : ""); }
  function testsPrompt(prompt, spec, lang, lines) {
    var c = L[lang];
    return "Request: " + prompt + (spec ? "\n\nSpecification:\n" + spec : "") + "\n\nWrite the tests FIRST, before the program exists. Write these files:\n"
      + "1. " + c.test + ": checks of the interface against every example, edge case and error of the specification (at least " + Math.max(6, Math.min(30, Math.round(testLines(lines) / 3))) + " checks), each one checking an exact result.\n"
      + "2. A stub of the program, " + stubNote(lang) + ": every function and type the tests use, declared exactly as they will be, with bodies that do nothing useful: they return a value of the right type (0, false, an empty string, list or map) so the tests run and fail at their checks.\n"
      + "The stub must build and load, so that the tests run against it and fail there.";
  }
  function draftPrompt(prompt, spec, lang, lines, tests) {
    var c = L[lang], size = lines < 100 ? "with its own code in at most " + lines + " lines" : "in about " + lines + " lines";
    return "Request: " + prompt + (spec ? "\n\nSpecification:\n" + spec : "") + "\n\nThe tests are written and locked. The program must pass them as they are:\n" + fence(tests, lang)
      + "\n\nWrite the program " + size + " as the layout asks (entry file " + c.main + "). Write every program file in full; do not write the test files.";
  }
  function edgePrompt(prompt, spec, lang, P, files) {
    var isT = P.isTest, tests = files.filter(function (f) { return isT.test(f.path); }), prog = files.filter(function (f) { return !isT.test(f.path); });
    return "Request: " + prompt + (spec ? "\n\nSpecification:\n" + spec : "") + "\n\nThe program passes these tests:\n" + fence(tests, lang) + "\n\nThe program:\n" + programView(prog, lang)
      + "\n\nWrite " + P.edge + ": more tests for what the tests above do not check yet: every edge case and error of the specification, empty and very large inputs, zero and negative numbers, unicode text, boundaries. "
      + "At least 6 checks, in the same style as " + L[lang].test + " (the same imports and the same way of failing). Check what the specification asks for, not what the program happens to do. Write only " + P.edge + ".";
  }
  function coverPrompt(prompt, spec, lang, P, files, cv) {
    var CE = W.MeridianCodeEngine, edge = files.filter(function (f) { return f.path === P.edge; })[0];
    return "Request: " + prompt + (spec ? "\n\nSpecification:\n" + spec : "") + "\n\nThe program:\n" + programView(files.filter(function (f) { return !P.isTest.test(f.path); }), lang)
      + "\n\nThe tests run only " + cv.pct + "% of the program's lines (" + CE.COVER_MIN + "% are needed). These lines never run:\n" + CE.missedText(cv, files)
      + (edge ? "\n\nThe edge tests now:\n" + fence([edge], lang) + "\n\nRewrite " + P.edge + " in full: keep every check it has, and add checks"
        : "\n\nWrite " + P.edge + " in the same style as " + L[lang].test + ", with checks") + " that make these lines run, each checking the result the specification asks for. Write only " + P.edge + ".";
  }
  function fuzzPrompt(prompt, spec, lang, P, files) {
    return "Request: " + prompt + (spec ? "\n\nSpecification:\n" + spec : "") + "\n\nThe program:\n" + programView(files.filter(function (f) { return !P.isTest.test(f.path); }), lang)
      + "\n\nWrite " + P.fuzz.path + ": a libFuzzer harness. It defines " + (lang === "cpp" ? "extern \"C\" " : "") + "int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size) that turns the bytes into calls of the program's functions with every input the specification allows "
      + "(keep to the documented preconditions, so that a crash is a real bug), and returns 0. Include <stdint.h> and <stddef.h> and declare the functions it calls. No main(). It is compiled with -DTESTING -DFUZZING together with the program's files. Write only " + P.fuzz.path + ".";
  }
  /* 3.0.20 the spec's worked examples as tests, with no model. Only a complete call with a literal result becomes a check; each
     keeps its line as written ("spec example: ..."), and a few examples are never taken as the whole function: the report
     says how many examples became checks and how many stayed examples. -> { file: {path, text}, used, kept } | null */
  var LIT = /^(-?\d+(\.\d+)?|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|true|false|True|False|None|null|\[.*\]|\{.*\})$/;
  function examplesToTests(lang, spec) {
    if (["python", "javascript", "web", "typescript"].indexOf(lang) < 0 || !spec) return null;
    var at = spec.search(/EXAMPLES:/i); if (at < 0) return null;
    var used = [], kept = [];
    spec.slice(at).split("\n").slice(1).forEach(function (l) {
      var m = l.trim().replace(/^[-*\d.)\s]+/, "").match(/^([A-Za-z_]\w*\(.*\))\s*(?:->|=>)\s*(.+?)\s*$/);
      if (!m) { if (/->|=>/.test(l)) kept.push(l.trim()); return; }
      var call = m[1], res = m[2], err = /^[A-Z]\w*(Error|Exception)$/.test(res);
      if (!err && !LIT.test(res)) { kept.push(l.trim()); return; }
      used.push({ line: l.trim(), call: call, res: res, err: err });
    });
    if (used.length < 3) return null;
    var c = L[lang], py = lang === "python", body;
    if (py) body = "import main\n\n" + used.map(function (u) {
      return "# spec example: " + u.line + "\n" + (u.err ? "try:\n    main." + u.call + "\n    raise SystemExit('expected " + u.res + "')\nexcept " + u.res + ":\n    pass\n"
        : "assert main." + u.call + " == " + u.res + ", " + JSON.stringify(u.line) + "\n");
    }).join("\n") + "print('OK')\n";
    else {
      /* Python's words for a value, anywhere outside a string: [True, None] too */
      var jsv = function (v) { return String(v).replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b(?:True|False|None)\b/g, function (x) { return { True: "true", False: "false", None: "null" }[x] || x; }); };
      var imp = lang === "typescript" ? "import * as m from './main';\ndeclare const require: any;\nconst assert = require('assert');\n" : "const assert = require('assert');\nconst m = require('./" + c.main.replace(/\.js$/, "") + "');\n";
      body = imp + "\n" + used.map(function (u) {
        return "// spec example: " + u.line + "\n" + (u.err ? "assert.throws(() => m." + jsv(u.call) + ");\n" : "assert.deepStrictEqual(m." + jsv(u.call) + ", " + jsv(u.res) + ", " + JSON.stringify(u.line) + ");\n");
      }).join("") + "console.log('OK');\n";
    }
    return { file: { path: c.test, text: body }, used: used.length, kept: kept.length };
  }
  /* 3.0.20 reuse: programs Core already holds as VERIFIED episodes for this kind of work, matched by the request and its spec.
     They are only candidates: proven in their own context, never here until this specification's locked tests pass. */
  function reuseCandidates(lang, prompt, spec) {
    return MeridianEngines.ask("knowledge", "find", { q: String(prompt + "\n" + (spec || "")).slice(0, 1500), work: 3, slot: codeSlotOf(lang), library: false, learned: false }, { from: "code" }).then(function (a) { return (a.output && a.output.work || []).map(function (x) {
      var files = filesOf(x.reply), re = /^([\w][\w.\/-]{0,120})\n```[^\n]*\n([\s\S]*?)\n```/gm, m;
      if (!files.length) while ((m = re.exec(String(x.reply)))) if (safePath(m[1])) files.push({ path: m[1], text: m[2] + "\n" });
      return { id: String(x.id || ""), trust: x.trust || "", files: files.filter(function (f) { return !L[lang].isTest.test(f.path); }) };
    }).filter(function (x) { return x.files.length; }); });
  }
  /* ctx: { prompt, lang, lines, via, emit, st, extra, report, kn, parts, noModel } -> Promise<{ ok, files, proven, stopped, note }> */
  function engineRun(ctx, planned) {
    var CE = W.MeridianCodeEngine, lang = ctx.lang, via = ctx.via, emit = ctx.emit, report = ctx.report, c = L[lang], P = CE.plan(lang);
    var spec = String(ctx.spec || "").trim(), proven = [], files = [], locked = [];
    report.stages = STAGES.filter(function (x) { return x[0] !== "fuzz" || P.fuzz; }).map(function (x) { return { id: x[0], name: x[1], status: "NOT RUN", detail: "", evidence: "" }; });
    function S(id) { return report.stages.filter(function (s) { return s.id === id; })[0]; }
    function begin(id) { var s = S(id); s.status = "RUNNING"; emit({ step: "stage", stage: id, name: s.name }); return s; }
    function end(s, status, detail, ev) { s.status = status; s.detail = detail || ""; s.evidence = tail(ev || "", 1500); emit({ step: "stage-done", stage: s.id, status: status }); return s; }
    function took(r, label) { report.attempts = report.attempts.concat((r.attempts || []).map(function (a) { a.part = label; return a; })); proven = proven.concat(r.proven || []); }
    function quit(note) { return { ok: false, files: files, proven: proven, stopped: stopped, note: note }; }
    function heldNow() { return files.map(function (f) { return f.path; }).filter(function (p) { return P.isTest.test(p); }); }
    function one(text, path) { var got = filesOf(text).filter(function (f) { return f.path === path; })[0]; return got || null; }
    var opts = { slot: codeSlotOf(lang), via: via };

    /* 1 spec */
    var s1 = begin("spec");
    var specDone = spec ? Promise.resolve(end(s1, "PASS", "Written by you.")) : ask([{ role: "system", content: "You write precise software specifications. No code." }, { role: "user", content: specPrompt(ctx.prompt, lang) }], { slot: opts.slot, via: via, maxTokens: 1400, temperature: 0.2 }).then(function (m) {
      spec = m.ok ? specOf(m.text) : "";
      return spec ? end(s1, "PASS", (spec.slice(spec.search(/EXAMPLES:/i)).split("\n").filter(function (l) { return /->|=>/.test(l); }).length) + " worked examples.") : end(s1, "BLOCKED", m.ok ? "The model's specification was not in the asked form, so the request alone is the specification." : m.err, m.ok ? m.text : "");
    });
    return specDone.then(function () {
      report.spec = spec;
      if (stopped) return quit("Stopped.");
      if (planned) return planned(spec).then(function (r) {   /* a program in parts: each part is written and tested in order */
        files = r.files || []; took(r, "parts");
        S("tests").detail = "A program in parts writes each part's tests with it, before the next part.";
        if (!r.ok) { end(S("write"), "FAIL", r.note || "A part did not pass its tests."); return quit(r.note); }
        end(S("write"), "PASS", (r.parts || 0) + " parts, each proven by its tests in the Sandbox.");
        return harden();
      });
      /* 2 tests first, against a stub; with no model, the spec's examples are the tests (there is no stub to fail on) */
      var s2 = begin("tests"), vacuous = 0, repairs = 0;
      if (ctx.noModel) {
        var et = examplesToTests(lang, spec);
        if (!et) { end(s2, "FAIL", "No model, and the specification has fewer than 3 examples written as a complete call -> literal result, so there are no tests to write the program against."); return quit("No tests without a model."); }
        files = [et.file]; locked = [et.file];
        end(s2, "PASS", et.used + " spec examples became checks (each keeps its line); " + et.kept + " stayed examples. No model: there is no stub to fail on, so these checks are the specification as written. Locked.");
        return drafts();
      }
      return ask([{ role: "system", content: sysPrompt(lang) }, { role: "user", content: testsPrompt(ctx.prompt, spec, lang, ctx.lines) }], Object.assign({ maxTokens: cap(testLines(ctx.lines) * 18 + 900) }, opts)).then(function testsFrom(m) {
        if (!m.ok) { end(s2, "FAIL", m.err); return quit(m.err); }
        var got = filesOf(m.text), bad = validateFiles(got, lang);
        if (bad) { end(s2, "FAIL", bad, m.text); return quit(bad + " " + preview(m.text)); }
        files = got;
        function check() {
          if (stopped) return quit("Stopped.");
          emit({ step: "sandbox", part: "tests" });
          return sandboxRun(lang, files).then(function (r) {
            if (r.missing) { end(s2, "BLOCKED", r.err); return null; }
            if (r.ok) {   /* the tests pass on a stub that does nothing: they check nothing */
              if (vacuous++ < 1) return ask([{ role: "system", content: sysPrompt(lang) }, { role: "user", content: testsPrompt(ctx.prompt, spec, lang, ctx.lines) + "\n\nA first try was refused: its tests PASSED on the stub, so they checked nothing. Every check must compare an exact result the stub cannot give." }], Object.assign({ maxTokens: cap(testLines(ctx.lines) * 18 + 900) }, opts)).then(testsFrom);
              end(s2, "FAIL", "The tests pass on a stub that does nothing, so they check nothing."); return quit("The tests could not be made to check anything.");
            }
            var build = r.phase === "build" || (lang !== "python" && BUILD_ERR.test(errText(r))), tf = testFault(lang, files, r);
            if ((build || tf) && repairs < TEST_REPAIRS) {   /* the tests or the stub do not run yet: make them run, keep every check */
              repairs++; emit({ step: "fix-tests", part: "tests", round: repairs });
              return fix(lang, files, r, via, ctx.prompt, { editable: files.map(function (f) { return f.path; }), sample: 0,
                goal: "The tests must run against the stub and fail at their checks. Something stops them first (" + (tf ? tf.why : "it does not build") + "). Fix that: a test that cannot run is fixed; a function the tests need that the stub lacks is added to the stub with a body that does nothing useful. Keep every check exactly as it is; do not make the stub pass." })
                .then(function (fx) { if (fx.files.length) files = merge(files, fx.files); return check(); });
            }
            if (build) { end(s2, "FAIL", "The tests or the stub still do not build after " + repairs + " repairs.", errText(r)); return quit("The tests could not be made to run."); }
            /* an error the stub gave back is a check of a kind (None has no .items()); a name or a module the test itself lacks is a test that never checks */
            if (tf && /\b(NameError|UnboundLocalError|ImportError|ModuleNotFoundError|SyntaxError|IndentationError|TabError|ReferenceError)\b|is not defined/.test(tf.why + " " + errText(r))) { end(s2, "FAIL", "The tests still stop before their first check after " + repairs + " repairs: " + tf.why + ".", errText(r)); return quit("The tests could not be made to run."); }
            locked = files.filter(function (f) { return c.isTest.test(f.path); });
            var n = locked.reduce(function (k, f) { return k + CE.checks(f.text); }, 0);
            end(s2, "PASS", "About " + n + " checks; they run and fail on the stub (exit " + r.exit + "), so they check something. Locked." + (tf ? " They stop with an error on the stub rather than at a check." : ""), errText(r));
            return null;
          });
        }
        return check().then(function (q) { return q || drafts(); });
      });
    });

    /* 3 drafts against the locked tests; the first that passes is kept, else the best goes to the Fixer */
    function drafts() {
      if (S("tests").status !== "PASS") return quit(S("tests").detail);
      var s3 = begin("write"), temps = [0.2, 0.5, 0.8], best = null, k = 0, stub = files.filter(function (f) { return !c.isTest.test(f.path); });
      var reuse = [], ri = 0;
      function nextReuse() {
        if (stopped || ri >= reuse.length) return Promise.resolve(null);
        var x = reuse[ri++], cur = merge(merge(stub, x.files), locked);
        emit({ step: "sandbox", part: "reused program " + ri + " from Core" });
        return sandboxRun(lang, cur).then(function (r) {
          report.drafts.push({ k: "reuse " + ri, ok: r.ok, from: x.id, trust: x.trust, phase: r.phase, exit: r.exit });
          report.attempts.push({ part: "reuse " + ri, round: 1, ok: r.ok, phase: r.phase || "run", exit: r.exit, ms: r.ms || 0, timedOut: !!r.timedOut, out: tail(r.out, 1500), err: tail(r.err, 1500) });
          return r.ok ? { files: cur, reuse: x } : nextReuse();
        });
      }
      /* 3.0.20 ranking of drafts that pass the locked tests (never agreement over tests): 1 the mandatory tests (already
         passed), 2 the strict checks, 3 the spec's examples as extra checks, 4 agreement (how many other passing drafts also
         pass the extra checks) only to break a tie. A draft best on every tier is taken at once; otherwise the next draft is
         tried and the best passing one wins. */
      var passing = [], extraTest = examplesToTests(lang, spec);
      function rank(cur, rec) {
        var strictMode = { cmd: P.strict, isTest: P.isTest, label: P.strictLabel, timeoutS: timeoutFor(lang) * 2 };
        return sandboxRun(lang, cur, strictMode).then(function (sr) {
          rec.strict = !!sr.ok;
          if (!extraTest) return null;
          var ex = { path: extraTest.file.path.replace(/^test(_main)?\./, "test_spec."), text: extraTest.file.text };
          var cmd = lang === "python" ? "python3 " + ex.path : lang === "typescript" ? null : "node " + ex.path;
          if (!cmd) return null;
          return sandboxRun(lang, merge(cur, [ex]), { cmd: cmd, isTest: P.isTest, label: "the spec's examples as extra checks" }).then(function (xr) { return !!xr.ok; });
        }).then(function (extraOk) {
          rec.extra = extraOk; passing.push({ files: cur, k: rec.k, strict: rec.strict, extra: extraOk });
          return rec.strict && extraOk !== false;
        });
      }
      function bestPassing() {
        if (!passing.length) return null;
        passing.forEach(function (p) { p.agree = passing.filter(function (q) { return q !== p && q.extra === p.extra; }).length; });
        passing.sort(function (a, b) { return (b.strict - a.strict) || ((b.extra === true) - (a.extra === true)) || (b.agree - a.agree) || (a.k - b.k); });
        return passing[0];
      }
      function nextDraft() {
        if (stopped || k >= CE.DRAFTS) { var bp = bestPassing(); return Promise.resolve(bp ? { files: bp.files, k: bp.k, ranked: true } : null); }
        var t0 = Date.now(), temp = temps[k]; k++;
        emit({ step: "write", part: "draft " + k + " of " + CE.DRAFTS });
        return ask([{ role: "system", content: sysPrompt(lang) }, { role: "user", content: draftPrompt(ctx.prompt, spec, lang, ctx.lines, locked) + (ctx.kn || "") + (ctx.extra || "") }],
          Object.assign({ temperature: temp, maxTokens: cap(Math.max(800, ctx.lines * 14 + 600)) }, opts)).then(function (m) {
          var slow = Date.now() - t0 > SLOW_FIX_MS * 1.5;
          var got = m.ok ? filesOf(m.text).filter(function (f) { return !c.isTest.test(f.path); }) : [];
          if (!got.length) { report.drafts.push({ k: k, ok: false, note: m.ok ? "no program files in the reply" : m.err }); return slow ? null : nextDraft(); }
          var cur = merge(merge(stub, got), locked);
          emit({ step: "sandbox", part: "draft " + k });
          return sandboxRun(lang, cur).then(function (r) {
            var rec = { k: k, ok: r.ok, phase: r.phase, exit: r.exit, ms: Date.now() - t0 }; report.drafts.push(rec);
            report.attempts.push({ part: "draft " + k, round: 1, ok: r.ok, phase: r.phase || "run", exit: r.exit, ms: r.ms || 0, timedOut: !!r.timedOut, out: tail(r.out, 1500), err: tail(r.err, 1500) });
            if (r.ok) return rank(cur, rec).then(function (top) { return top ? { files: cur, k: k } : (slow ? null : nextDraft()); });
            var builds = r.phase !== "build" && !BUILD_ERR.test(errText(r));
            if (!best || (builds && !best.builds)) best = { files: cur, builds: builds };
            return slow ? null : nextDraft();
          });
        });
      }
      return reuseCandidates(lang, ctx.prompt, spec).then(function (l) { reuse = l; return nextReuse(); }).then(function (rw) {
        if (rw) { files = rw.files; report.reused = { id: rw.reuse.id, trust: rw.reuse.trust };
          end(s3, "PASS", "Reused from Core (episode " + rw.reuse.id + ", " + (rw.reuse.trust || "proven") + " in its own context); it passed this specification's locked tests, which is what makes it count here."); return harden(); }
        if (ctx.noModel) { end(s3, "FAIL", reuse.length ? "No model, and none of the " + reuse.length + " programs Core holds for this passed the locked tests." : "No model, and Core holds no proven program that matches this request."); return quit("Nothing to write the program with: no model and no matching proven program in Core."); }
        return nextDraft();
      }).then(function (win) {
        if (win && win.files && win.reuse) return win;   /* the reused program already finished the run */
        if (win && win.ok !== undefined && win.files && !win.k) return win;
        if (win) { files = win.files; var wr = report.drafts.filter(function (d) { return d.k === win.k; })[0] || {};
          end(s3, "PASS", "Draft " + win.k + " of up to " + CE.DRAFTS + " passed the locked tests" + (wr.strict != null ? ", " + (wr.strict ? "passes" : "fails") + " the strict checks" : "") + (wr.extra != null ? ", " + (wr.extra ? "passes" : "fails") + " the spec's examples" : "") + (win.ranked ? "; the best of the passing drafts by tests, then static checks, then the spec's examples, then agreement" : "") + "."); return harden(); }
        if (stopped) return quit("Stopped.");
        if (!best) { end(s3, "FAIL", "No draft had program files."); return quit("The model wrote no program."); }
        return prove(lang, best.files, via, ctx.prompt, "write", emit, ctx.st, locked.map(function (f) { return f.path; })).then(function (r) {
          took(r, "write"); files = r.files;
          if (!r.ok) { end(s3, "FAIL", "No draft passed, and the Fixer did not make the best one pass in " + MAX_ROUNDS + " rounds.", (r.attempts.slice(-1)[0] || {}).err); return quit(r.note || "Not working."); }
          end(s3, "PASS", "No draft passed at once; the best one passed after the Fixer's repairs (" + r.attempts.length + " Sandbox runs)."); return harden();
        });
      });
    }

    /* 4-7 strict checks, edge cases, coverage, fuzzing: every command runs the locked tests too */
    function harden() {
      if (!locked.length) locked = files.filter(function (f) { return P.isTest.test(f.path); });
      return strict().then(function (q) { return q || edge(); }).then(function (q) { return q || cover(); }).then(function (q) { return q || mutation(); }).then(function (q) { return q || fuzz(); })
        .then(function (q) { return q || { ok: true, files: files, proven: proven, stopped: false, note: "" }; });
    }
    function strict() {
      if (stopped) return Promise.resolve(quit("Stopped."));
      var s = begin("strict"), mode = { cmd: P.strict, isTest: P.isTest, label: P.strictLabel, timeoutS: timeoutFor(lang) * 2,
        goal: "Fix the program so that it passes the strict check (compiler warnings as errors, sanitizers, the linter) and the tests. The tests do not change." };
      emit({ step: "sandbox", part: "strict" });
      return sandboxRun(lang, files, mode).then(function (r) {
        var t = W.MeridianCodeEngine.tools(r);
        if (r.ok) { end(s, "PASS", t || P.strictLabel, r.out); return null; }
        if (r.missing) { end(s, "BLOCKED", r.err); return null; }
        var tf = testFault(lang, files, r, mode);
        if (tf) { end(s, "BLOCKED", "The strict check stops in the locked tests (" + tf.why + "), so the program could not be checked strictly.", errText(r)); return null; }
        return prove(lang, files, via, ctx.prompt, "strict", emit, ctx.st, heldNow(), mode).then(function (p) {
          took(p, "strict");
          if (!p.ok) { end(s, "FAIL", (t ? t + ": " : "") + "the program does not pass after " + MAX_ROUNDS + " rounds.", (p.attempts.slice(-1)[0] || {}).err); return quit("The strict check fails."); }
          files = p.files; end(s, "PASS", (t || P.strictLabel) + ", after the Fixer's repairs.", ""); return null;
        });
      });
    }
    function edge() {
      if (stopped) return Promise.resolve(quit("Stopped."));
      var s = begin("edge");
      return ask([{ role: "system", content: sysPrompt(lang) }, { role: "user", content: edgePrompt(ctx.prompt, spec, lang, P, files) }], Object.assign({ maxTokens: ANSWER }, opts)).then(function (m) {
        var e = m.ok ? one(m.text, P.edge) : null;
        if (!e) { end(s, "BLOCKED", m.ok ? "The model wrote no " + P.edge + "." : m.err, m.ok ? m.text : ""); return null; }
        var before = files, mode = { cmd: P.anchors, isTest: P.isTest, label: "the locked tests and the edge tests" };
        return prove(lang, merge(files, [e]), via, ctx.prompt, "edge", emit, ctx.st, locked.map(function (f) { return f.path; }), mode).then(function (p) {
          took(p, "edge");
          if (!p.ok) { report.edgeFailed = (p.files.filter(function (f) { return f.path === P.edge; })[0] || e).text; files = before;
            end(s, "FAIL", "The program does not pass its edge tests after the Fixer's rounds; the edge tests are shown with the report, the files are those that passed the stages before.", (p.attempts.slice(-1)[0] || {}).err); return quit("Edge cases fail."); }
          files = p.files; var n = W.MeridianCodeEngine.checks((files.filter(function (f) { return f.path === P.edge; })[0] || {}).text);
          end(s, "PASS", "About " + n + " edge checks pass" + (p.attempts.length > 1 ? ", after " + (p.attempts.length - 1) + " repairs" : "") + "."); return null;
        });
      });
    }
    function measure() { return sandboxRun(lang, files, { cmd: P.cov, extra: P.helpers, isTest: P.isTest, label: "coverage", timeoutS: timeoutFor(lang) * 2 }).then(function (r) { return W.MeridianCodeEngine.coverage(lang, r, files); }); }
    function cover() {
      if (stopped) return Promise.resolve(quit("Stopped."));
      var s = begin("coverage"), CE2 = W.MeridianCodeEngine, rounds = 0, first = null;
      emit({ step: "sandbox", part: "coverage" });
      function step(cv) {
        if (!first) first = cv;
        if (cv.blocked) { end(s, "BLOCKED", cv.blocked); return null; }
        if (cv.error) { end(s, "FAIL", cv.error); return quit("The coverage run failed."); }
        var txt = cv.pct + "% of " + cv.total + " program lines run" + (P.covNote ? " (" + P.covNote + ")" : "");
        if (cv.pct >= CE2.COVER_MIN) { end(s, "PASS", txt + (rounds ? ", after " + rounds + " round" + (rounds > 1 ? "s" : "") + " of new tests (from " + first.pct + "%)" : "") + "."); return null; }
        if (rounds >= 2 || stopped) { end(s, "FAIL", txt + "; " + CE2.COVER_MIN + "% are needed.", CE2.missedText(cv, files)); return quit("Coverage is under " + CE2.COVER_MIN + "%."); }
        if (ctx.noModel) { end(s, "BLOCKED", txt + "; " + CE2.COVER_MIN + "% are needed, and with no model nothing can write tests for the missed lines.", CE2.missedText(cv, files)); return null; }
        rounds++; emit({ step: "write", part: "tests for the lines no test runs (" + cv.pct + "%)" });
        var old = files.filter(function (f) { return f.path === P.edge; })[0];
        return ask([{ role: "system", content: sysPrompt(lang) }, { role: "user", content: coverPrompt(ctx.prompt, spec, lang, P, files, cv) }], Object.assign({ maxTokens: ANSWER }, opts)).then(function (m) {
          var e = m.ok ? one(m.text, P.edge) : null;
          if (!e || (old && CE2.checks(e.text) < CE2.checks(old.text))) { end(s, "FAIL", txt + "; " + CE2.COVER_MIN + "% are needed, and the new tests " + (e ? "dropped checks" : "did not come") + ".", CE2.missedText(cv, files)); return quit("Coverage is under " + CE2.COVER_MIN + "%."); }
          return prove(lang, merge(files, [e]), via, ctx.prompt, "coverage", emit, ctx.st, locked.map(function (f) { return f.path; }), { cmd: P.anchors, isTest: P.isTest, label: "the locked tests and the edge tests" }).then(function (p) {
            took(p, "coverage");
            if (!p.ok) { end(s, "FAIL", txt + "; the new tests for the missed lines do not pass.", (p.attempts.slice(-1)[0] || {}).err); return quit("Coverage is under " + CE2.COVER_MIN + "%."); }
            files = p.files; return measure().then(step);
          });
        });
      }
      return measure().then(step);
    }
    /* mutation testing: the tests must catch real changes (killed / (killed + survived) >= 80%, every file >= 60%) */
    function mutation() {
      if (stopped) return Promise.resolve(quit("Stopped."));
      var s = begin("mutation"), CE3 = W.MeridianCodeEngine, round = 0, first = null;
      function once() {
        var M = CE3.mutate(lang, files, P);
        if (!M.mutants.length) { end(s, "BLOCKED", "No code line the mutation operators apply to."); return Promise.resolve(null); }
        emit({ step: "sandbox", part: "mutation (" + M.mutants.length + " mutants)" });
        return sandboxRun(lang, files, { cmd: M.cmd, extra: M.extra, isTest: P.isTest, label: "mutation testing", timeoutS: M.timeoutS }).then(function (r) {
          var ms = CE3.mutationScore(r, M.mutants); if (!first) first = ms; report.mutation = { killed: ms.killed, survived: ms.survived, invalid: ms.invalid, equivalent: ms.equivalent || 0, score: ms.score, files: ms.files };
          var txt = ms.killed + " killed, " + ms.survived + " survived, " + ms.invalid + " invalid, " + (ms.equivalent || 0) + " proven equivalent (those two not counted): " + (ms.score == null ? "no valid mutant" : ms.score + "%") + (ms.weak.length ? "; under " + CE3.MUT_FLOOR + "% in " + ms.weak.join(", ") : "");
          var ev = ms.survivors.map(function (m) { return m.file + ":" + m.line + " (" + m.op + "): " + m.to.trim(); }).join("\n");
          if (ms.score == null || !ms.enough) { end(s, "BLOCKED", txt + "; " + (ms.valid || 0) + " valid mutants are too few for a score that means anything (" + CE3.MUT_VALID + " are needed).", ev || errText(r)); return null; }
          if (ms.ok) { end(s, "PASS", txt + (round ? ", after new tests (from " + first.score + "%)" : "") + "."); return null; }
          if (ctx.noModel) { end(s, "BLOCKED", txt + "; " + CE3.MUT_MIN + "% are needed, and with no model nothing can write tests that catch the survivors.", ev); return null; }
          if (round++ >= 1 || stopped) { end(s, "FAIL", txt + "; " + CE3.MUT_MIN + "% are needed (every file " + CE3.MUT_FLOOR + "%).", ev); return quit("The tests do not catch enough changes to the program."); }
          emit({ step: "write", part: "tests that catch the surviving mutants (" + ms.score + "%)" });
          var old = files.filter(function (f) { return f.path === P.edge; })[0];
          return ask([{ role: "system", content: sysPrompt(lang) }, { role: "user", content: "Request: " + ctx.prompt + (spec ? "\n\nSpecification:\n" + spec : "") + "\n\nThe program:\n" + programView(files.filter(function (f) { return !P.isTest.test(f.path); }), lang)
            + "\n\nThe tests do not notice these changes to the program (each line as it was changed); each one still passes every test:\n" + ev
            + (old ? "\n\nThe edge tests now:\n" + fence([old], lang) + "\n\nRewrite " + P.edge + " in full: keep every check, and add checks" : "\n\nWrite " + P.edge + " in the same style as " + L[lang].test + ", with checks")
            + " that fail on each changed program and pass on the real one, each checking what the specification asks for. Write only " + P.edge + "." }], { slot: codeSlotOf(lang), via: via, maxTokens: ANSWER }).then(function (m) {
            var e = m.ok ? one(m.text, P.edge) : null;
            if (!e || (old && CE3.checks(e.text) < CE3.checks(old.text))) { end(s, "FAIL", txt + "; the new tests " + (e ? "dropped checks" : "did not come") + ".", ev); return quit("The tests do not catch enough changes to the program."); }
            return prove(lang, merge(files, [e]), via, ctx.prompt, "mutation", emit, ctx.st, locked.map(function (f) { return f.path; }), { cmd: P.anchors, isTest: P.isTest, label: "the locked tests and the edge tests" }).then(function (p) {
              took(p, "mutation");
              if (!p.ok) { end(s, "FAIL", txt + "; the new tests do not pass on the real program.", (p.attempts.slice(-1)[0] || {}).err); return quit("The tests do not catch enough changes to the program."); }
              files = p.files; return once();
            });
          });
        });
      }
      return once();
    }
    function fuzz() {
      if (!P.fuzz || stopped) return Promise.resolve(stopped ? quit("Stopped.") : null);
      var s = begin("fuzz");
      return sandboxRun(lang, files, { cmd: P.fuzz.probe, label: "libFuzzer probe" }).then(function (r) {
        var fs = W.MeridianCodeEngine.fuzzState(r);
        if (fs.blocked || !fs.ready) { end(s, "BLOCKED", fs.blocked || "The fuzzer probe did not answer.", errText(r)); return null; }
        return ask([{ role: "system", content: sysPrompt(lang) }, { role: "user", content: fuzzPrompt(ctx.prompt, spec, lang, P, files) }], Object.assign({ maxTokens: ANSWER }, opts)).then(function (m) {
          var h = m.ok ? one(m.text, P.fuzz.path) : null;
          if (!h) { end(s, "BLOCKED", m.ok ? "The model wrote no " + P.fuzz.path + "." : m.err); return null; }
          var mode = { cmd: P.fuzz.cmd, isTest: P.isTest, label: P.fuzz.label, timeoutS: W.MeridianCodeEngine.FUZZ_S + 150, rounds: 3,
            goal: "Fix the program so that the fuzzer finds no crash, sanitizer error or hang, and the tests pass. The tests do not change." };
          emit({ step: "sandbox", part: "fuzz" });
          return prove(lang, merge(files, [h]), via, ctx.prompt, "fuzz", emit, ctx.st, heldNow(), mode).then(function (p) {
            took(p, "fuzz");
            if (!p.ok) { end(s, "FAIL", "The fuzzer still finds a failure after the Fixer's rounds.", (p.attempts.slice(-1)[0] || {}).err); return quit("Fuzzing finds a failure."); }
            files = p.files; end(s, "PASS", P.fuzz.label + ": no crash, sanitizer error or hang" + (p.attempts.length > 1 ? ", after " + (p.attempts.length - 1) + " repairs" : "") + "."); return null;
          });
        });
      });
    }
  }

  /* ---------- write ---------- */
  /* the molecule of one run (front/steps draws it): the stages as the chain (the model writes the specification, the
     tests and the program; the Sandbox runs every other stage), each write, Sandbox run and fix hanging on its stage.
     -> { on(progress), spec() } */
  function stagesFlow() {
    var MODEL_STAGE = { spec: 1, tests: 1, write: 1 }, mol = { phases: [], items: [], cur: "", n: 0, last: null };
    function on(x) {
      if (x.step === "stage") {
        mol.phases.forEach(function (p) { if (p.state === "active") p.state = "done"; });
        mol.phases.push({ id: x.stage, label: x.name || x.stage, kind: MODEL_STAGE[x.stage] ? "model" : "system", state: "active" }); mol.cur = x.stage;
      } else if (x.step === "stage-done") {
        mol.phases.forEach(function (p) { if (p.id === x.stage) p.state = x.status === "PASS" ? "done" : x.status === "NOT RUN" ? "idle" : "failed"; });
      } else if (x.step === "write" || x.step === "sandbox" || x.step === "fix" || x.step === "fix-tests" || x.step === "plan") {
        if (!mol.cur) { mol.phases.push({ id: "work", label: "Write", kind: "model", state: "active" }); mol.cur = "work"; }
        mol.last = { id: "s" + (++mol.n), phase: mol.cur, label: ({ write: "Write", sandbox: "Sandbox", fix: "Fix", "fix-tests": "Fix the tests", plan: "Plan" }[x.step] + (x.part ? ": " + x.part : "") + (x.round ? " " + x.round : "")).slice(0, 40), state: "wait", info: "" };
        mol.items.push(mol.last);
      } else if (x.step === "result" && mol.last) {
        var at = x.attempt || {}; mol.last.state = at.ok ? "ok" : "bad"; mol.last.info = (at.ok ? "Passed" : at.timedOut ? "Timed out" : "Exit " + at.exit) + (at.err || at.out ? "\n" + String(at.err || at.out).slice(-800) : "");
      }
    }
    return { on: on, spec: function () { return { phases: mol.phases.map(function (p) { return Object.assign({}, p); }), items: mol.items.slice(-120).map(function (i) { return Object.assign({}, i); }), links: [] }; } };
  }

  /* write(prompt, { lang, maxLines, via: "local"|"online", onProgress, engine, spec }) -> Promise<{ ok, files, rounds, report }>
     engine (3.0.18): the full engine above; Code on request turns it on, the Forge does not (yet) */
  function writeRun(prompt, o) {
    o = o || {}; stopped = false;
    if (!String(prompt || "").trim()) return writeWith(prompt, o, null);
    /* worked examples: the most similar programs any app wrote on this phone that passed their tests (this language's slot
       first); one for the local model's smaller context, two online */
    var src = sources(), local = o.via !== "online" && (o.via === "local" || !!src.local);
    return MeridianEngines.ask("knowledge", "find", { q: String(prompt).slice(0, 2000), examples: local ? 1 : 2, slot: codeSlotOf(L[o.lang] ? o.lang : "python"), chars: local ? 2500 : 5000, library: false, learned: false }, { from: "code", seconds: ROUTE_MS / 1000 })
      .then(function (r) { return writeWith(prompt, o, r.output); });
  }
  function writeWith(prompt, o, ex) {
    liveFn = typeof o.onLive === "function" ? o.onLive : null; liveCtx = {};
    var lang = L[o.lang] ? o.lang : "python", lines = capLines(o.maxLines), emit = typeof o.onProgress === "function" ? function (x) { if (x && x.step && x.step !== "stage" && x.step !== "stage-done") liveCtx = { step: x.step, part: x.part || "", k: x.k, of: x.of, round: x.round || 0 }; try { o.onProgress(x); } catch (e) { /* a progress hook must not stop the write */ } } : function () { };
    var src = sources(), via = o.via === "online" ? "online" : o.via === "local" ? "local" : src.local ? "local" : "online";
    /* contracts: [{ part, cards: [{ id, version, src }] }], the router cards each part was written with (one-go: part "") */
    var report = { lang: lang, lines: lines, via: via, model: via === "online" ? (src.online || {}).name : (src.local || {}).name, parts: [], attempts: [], failures: [], cards: [], contracts: [], tests: [], episodes: [], note: "" };
    /* tests: [{ part, lockedAt, repairs }]: the round whose Sandbox run showed the tests run (0 = never locked) */
    var st = { cands: CANDIDATES };
    var extra = o.knowledge ? "\n\n" + String(o.knowledge) : "";
    if (ex && ex.text) { extra += "\n\n" + ex.text; report.examples = ex.used; }
    function finish(ok, files, note) {
      report.note = note || ""; report.lines = lineCount(files);
      if (!ok) { var last = report.attempts[report.attempts.length - 1]; report.failures = last && !last.ok ? [(last.part ? last.part + ": " : "") + (last.timedOut ? "timed out" : (last.phase === "build" ? "build failed" : "tests failed") + " (exit " + last.exit + ")") + (last.err || last.out ? "\n" + tail(last.err || last.out, 800) : "")] : [note || "Not proven in the Sandbox."]; }
      return { ok: ok, files: files, rounds: report.attempts.length, report: report };
    }
    if (!String(prompt || "").trim()) return Promise.resolve(finish(false, [], "Describe the program first."));
    if (!src.core) return Promise.resolve(finish(false, [], "Meridian Core is needed: the model is reached through Core."));
    var noModel = !src.local && !src.online, engineOn = !!(o.engine && W.MeridianCodeEngine && W.MeridianCodeEngine.has(lang));
    /* 3.0.20 the engine with no model: the specification you wrote (its examples become the tests), Core's proven programs,
       the Fixer's templates and every check; without a specification there is nothing to work from */
    if (engineOn && noModel && !String(o.spec || "").trim()) return Promise.resolve(finish(false, [], "No model is reachable. Write the specification (with at least 3 examples as call -> result) and the engine works without a model: the examples become the tests, Core's proven programs are tried, the Fixer repairs."));
    if (!(engineOn && noModel)) {
    if (via === "local" && !src.local) return Promise.resolve(finish(false, [], "Chat's model is not shared yet: open Chat and load a model, or choose Online."));
    if (via === "online" && !src.online) return Promise.resolve(finish(false, [], "No online model: set one up in Chat (Settings, Online)."));
    }
    var proven = [];
    /* Diagnose (meridian-diag-fix.js) asks Chat's engine first by itself; when Online was chosen here, its fixes use the
       online model too, for the length of this run (MeridianDiag.fix.setModel; the default order comes back after) */
    var DF = W.MeridianDiag && W.MeridianDiag.fix, plugged = false;
    if (via === "online" && DF && typeof DF.setModel === "function") {
      DF.setModel(function (p) {
        return ask([{ role: "system", content: p.system }, { role: "user", content: p.user }], { via: "online", maxTokens: cap(p.maxTokens || ANSWER), temperature: p.temperature, json: true })
          .then(function (a) { if (!a.ok) throw new Error(a.err); return a.text; });
      });
      plugged = true;
    }
    function unplug(x) { if (plugged) { try { DF.setModel(null); } catch (e) { /* the model plug may not come out: the write ends */ } plugged = false; } return x; }
    function lockInfo(part, r) { report.tests.push({ part: part, lockedAt: r.tests ? r.tests.lockedAt : 0, repairs: r.tests ? r.tests.repairs : 0 }); }
    function done(r, files) {
      var cards = r.ok ? cardsOf(lang, proven, files) : [];
      return putCards(cards).then(function (ids) {
        report.cards = ids;
        var note = r.ok ? "The tests pass in the Sandbox." + (cards.length ? "" : " It passed without a fix, so there was no fix to keep as a card.")
          : r.stopped ? "Stopped. The last attempt is shown; it is not proven." : (r.note ? r.note + " " : "") + "Not working after " + report.attempts.length + " Sandbox runs. The last attempt is shown with its failures; do not use it as working code.";
        var locks = report.tests.map(function (t) { return (t.part ? t.part + ": " : "") + (t.lockedAt ? "tests locked in round " + t.lockedAt : "tests never locked") + (t.repairs ? " after " + t.repairs + " test repair" + (t.repairs > 1 ? "s" : "") : ""); });
        var lockText = locks.join("; ");
        return finish(r.ok, files, note + (lockText ? " " + lockText.charAt(0).toUpperCase() + lockText.slice(1) + "." : ""));
      });
    }
    /* the local model: one go only when the program and its tests fit its context */
    var budget = via === "local" ? Math.floor(((src.local.ctx || 8192) - 1500) / (TOK_PER_LINE * 1.3)) : ONE_GO;
    var oneGo = Math.max(100, Math.min(ONE_GO, budget));
    /* 3.0.18 the engine (Code on request): spec, tests first, drafts, strict checks, edge cases, coverage, fuzzing */
    if (o.engine && W.MeridianCodeEngine && W.MeridianCodeEngine.has(lang)) {
      report.drafts = []; report.engine = true;
      var knE = { text: "", used: [] }, ctx = { prompt: prompt, lang: lang, lines: lines, via: via, emit: emit, st: st, extra: extra, report: report, spec: o.spec, noModel: noModel };
      report.model = noModel ? "none (no model reachable)" : report.model;
      return contract(prompt, lang, null).then(function (kn) {
        knE = kn; ctx.kn = kn.text; report.contracts.push({ part: "", cards: kn.used });
        return engineRun(ctx, lines <= oneGo || noModel ? null : function (spec) { return parts(prompt + (spec ? "\n\nSpecification:\n" + spec : ""), true); });
      }).then(function (res) {
        proven = proven.concat(res.proven || []); proven.forEach(function (p) { p.cards = p.cards || knE.used; });
        var files = res.files || [], cards = res.ok ? cardsOf(lang, proven, files) : [];
        /* a program built in parts was told part by part; one reused from Core had no model and no prompt */
        if (!report.parts.length && !report.reused) tellCards(lang, knE.used, { ok: res.ok, stopped: res.stopped, attempts: report.attempts });
        if (res.ok) { keepPart(lang, files, knE.used, "all"); report.episodes.push(provenEpisode(lang, prompt, files, { attempts: report.attempts }, via, { model: report.model }, knE.used)); }
        return putCards(cards).then(function (ids) {
          report.cards = ids;
          var sg = report.stages || [], blocked = sg.filter(function (x) { return x.status === "BLOCKED"; }), passed = sg.filter(function (x) { return x.status === "PASS"; });
          report.verdict = res.ok ? "WORKING" : res.stopped ? "STOPPED" : "NOT WORKING";
          var note = res.ok ? "Working: " + passed.length + " of " + sg.length + " stages passed in the Sandbox" + (blocked.length ? "; not checked here: " + blocked.map(function (x) { return x.name.toLowerCase() + " (" + x.detail + ")"; }).join("; ") : "") + "."
            : res.stopped ? "Stopped. Nothing after the last finished stage is proven."
            : (res.note || "Not working.") + " The files shown are the last that passed a stage; do not use them as working code.";
          return finish(res.ok, files, note);
        });
      }).then(unplug, function (e) { unplug(); throw e; });
    }
    if (lines <= oneGo) {
      emit({ step: "write", part: "" });
      var kn0 = null, ask0 = writePrompt(prompt, lang, lines);
      return contract(prompt, lang, null).then(function (kn) {
        kn0 = kn; report.contracts.push({ part: "", cards: kn.used });
        return ask([{ role: "system", content: sysPrompt(lang) }, { role: "user", content: ask0 + kn.text + extra }], { slot: codeSlotOf(lang), via: via, maxTokens: cap(Math.max(800, (lines + testLines(lines)) * 14 + 400)) });
      }).then(function (m) {
          return oneRun(m);
        }).then(unplug, function (e) { unplug(); throw e; });
      function oneRun(m) {
          if (!m.ok) return finish(false, [], m.err);
          var files = filesOf(m.text, lang), validation = validateFiles(files, lang);
          if (validation) return finish(false, files, validation + " The model's answer: " + preview(m.text));
          return prove(lang, files, via, prompt, "", emit, st).then(function (r) {
            lockInfo("", r); report.attempts = r.attempts; proven = r.proven; proven.forEach(function (p) { p.cards = kn0.used; }); tellCards(lang, kn0.used, r);
            if (r.ok) { keepPart(lang, r.files, kn0.used, "all"); report.episodes.push(provenEpisode(lang, ask0, r.files, r, via, m, kn0.used)); }
            return done(r, r.files);
          });
      }
    }
    /* in parts: the plan, then one part at a time, each tested before the next */
    return parts(prompt, false).then(unplug, function (e) { unplug(); throw e; });
    /* eng (the engine's planned path): the result comes back as { ok, files, note, stopped, parts } instead of the report */
    function parts(prompt, eng) {
    var nParts = 0;
    function fin(ok, files, note, r) {
      if (eng) return { ok: ok, files: files, note: note || "", stopped: !!(r && r.stopped), parts: nParts, attempts: [], proven: [] };
      return r ? done(r, files) : finish(ok, files, note);
    }
    emit({ step: "plan" });
    return ask([{ role: "system", content: sysPrompt(lang) }, { role: "user", content: planPrompt(prompt, lang, lines, oneGo) }], { slot: codeSlotOf(lang), via: via, maxTokens: 800 }).then(function (m) {
      if (!m.ok) return fin(false, [], m.err);
      var plan = planOf(m.text, lang, lines);
      if (!plan.length) return fin(false, [], "The model did not list the parts in the asked form.");
      if (typeof o.reviewPlan === "function") return Promise.resolve(o.reviewPlan(plan)).then(function (p2) { return build(reordered(plan, p2, L[lang].main)); }, function () { return build(plan); });
      return build(plan);
    });
    function build(plan) {
      report.parts = plan.map(function (p) { return { path: p.path, lines: p.lines, what: p.what, ok: null }; }); nParts = plan.length;
      var files = [];
      function next(k) {
        if (k >= plan.length) return fin(true, files, "", { ok: true });
        if (stopped) return fin(false, files, "Stopped.", { ok: false, stopped: true });
        emit({ step: "write", part: plan[k].path, k: k, of: plan.length });
        var CEm = W.MeridianCodeEngine, sigs = CEm && CEm.repoMap && files.length ? CEm.repoMap(lang, files.filter(function (f) { return !L[lang].isTest.test(f.path); }), { budget: 3500 }).text : sigsOf(files, lang);
        var kn = null, askK = partPrompt(prompt, lang, plan[k], plan, sigs, k), gotPaths = [];
        return contract(prompt, lang, { path: plan[k].path, what: plan[k].what, k: k, of: plan.length }).then(function (x) {
          kn = x; report.parts[k].cards = x.used; report.contracts.push({ part: plan[k].path, cards: x.used });
          return ask([{ role: "system", content: sysPrompt(lang) }, { role: "user", content: askK + x.text + extra }],
            { slot: codeSlotOf(lang), via: via, maxTokens: cap((plan[k].lines + testLines(plan[k].lines)) * 14 + 400) });
        }).then(function (a) {
          if (a && a.ok) gotPaths = filesOf(a.text).map(function (f) { return f.path; });
          if (!a.ok) return fin(false, files, "Part " + plan[k].path + ": " + a.err);
          var got = filesOf(a.text), validation = got.length ? "" : "No valid files were returned.";
          if (validation) return fin(false, files, "Part " + plan[k].path + ": " + validation + " " + preview(a.text));
          /* a part brings its own file, its tests and new helpers; a file an earlier part has already proved stays as it is */
          var had = files.map(function (f) { return f.path; }), isT = L[lang].isTest;
          got = got.filter(function (f) { return isT.test(f.path) || f.path === plan[k].path || had.indexOf(f.path) < 0; });
          gotPaths = got.map(function (f) { return f.path; });
          var combined = merge(files, got), combinedValidation = validateFiles(combined, lang, k < plan.length - 1);
          if (combinedValidation) return fin(false, files, "Part " + plan[k].path + ": " + combinedValidation);
          return prove(lang, combined, via, prompt, plan[k].path, emit, st,
            /* held: the tests earlier parts proved and this part did not write anew (most languages have one test file, so it does) */
            had.filter(function (p) { return isT.test(p) && gotPaths.indexOf(p) < 0; })).then(function (r) {
            lockInfo(plan[k].path, r); report.parts[k].testsLockedAt = r.tests.lockedAt; r.proven.forEach(function (p) { p.cards = kn.used; }); tellCards(lang, kn.used, r);
            report.attempts = report.attempts.concat(r.attempts); proven = proven.concat(r.proven); report.parts[k].ok = r.ok;
            files = r.files;
            if (r.ok) { keepPart(lang, files, kn.used, "p" + (k + 1)); report.episodes.push(provenEpisode(lang, askK, files.filter(function (f) { return gotPaths.indexOf(f.path) >= 0; }), r, via, a, kn.used)); }
            if (!r.ok) return fin(false, files, r.note || "Part " + plan[k].path + " did not pass its tests.", r);
            return next(k + 1);
          });
        });
      }
      return next(0);
    }
    }
  }
  /* Only one CodeGen run may own the shared Diagnose model override and cancellation state. */
  function write(prompt, o) {
    if (writeActive) return Promise.resolve({ ok: false, files: [], rounds: 0, report: {
      lang: o && L[o.lang] ? o.lang : "python", attempts: [], failures: ["Another CodeGen task is already running."],
      parts: [], cards: [], contracts: [], tests: [], note: "Another CodeGen task is already running. Wait for it to finish or stop it first."
    } });
    writeActive = true; runId = "code-" + Date.now().toString(36);
    /* the task is one run in the family's steps sheet (MeridianSteps): its stages, writes and sandbox runs are its steps */
    var st = null; try { st = MeridianPage.need("steps.sheet") ? MeridianPage.need("steps.sheet").begin("Code on request", String(prompt || "").slice(0, 160)) : null; } catch (e) { st = null; }
    if (st) {
      var user = o && o.onProgress, stage = {}, run = "";
      /* the molecule in the steps sheet: the engine's stages as the chain (stagesFlow) */
      var mol = stagesFlow(); if (st.flow) st.flow(mol.spec);
      o = Object.assign({}, o || {}, { onProgress: function (x) {
        try { if (x) mol.on(x); } catch (e) { /* the step chain must not stop the write */ }
        try {
          if (x && x.step === "stage") stage[x.stage] = st.step("check", x.name || x.stage, "");
          else if (x && x.step === "stage-done") st.done(stage[x.stage], x.status === "PASS", x.status);
          else if (x && (x.step === "write" || x.step === "sandbox" || x.step === "fix" || x.step === "fix-tests" || x.step === "plan")) {
            if (run) st.done(run, true);
            run = st.step(x.step === "sandbox" ? "tool" : x.step === "plan" ? "note" : "file", { write: "Write", sandbox: "Sandbox", fix: "Fix", "fix-tests": "Fix the tests", plan: "Plan" }[x.step] + (x.part ? ": " + x.part : "") + (x.round ? " (round " + x.round + ")" : ""), "");
          } else if (x && x.step === "result" && run) { var a = x.attempt || {}; st.done(run, !!a.ok, (a.ok ? "Passed" : a.timedOut ? "Timed out" : "Exit " + a.exit) + " in " + Math.round((a.ms || 0) / 100) / 10 + " s." + (!a.ok && (a.err || a.out) ? "\n" + String(a.err || a.out).slice(-600) : "")); run = ""; }
        } catch (e) { /* the step sheet must not stop the write */ }
        if (typeof user === "function") user(x);
      } });
    }
    var result;
    try { result = writeRun(prompt, o); }
    catch (e) { writeActive = false; liveFn = null; if (st) st.end(false, String(e && e.message || e)); throw e; }
    return Promise.resolve(result).then(stored).then(function (r) {
      writeActive = false; liveFn = null;
      if (st) { try { st.end(!!(r && r.ok), (r && r.report && r.report.note) || (r && r.ok ? "Done: the checks passed." : "Not done.")); } catch (x) { /* the run card may not close: the result returns */ } }
      /* 3.0.00: how the language's adapter did on this task (the Adapters page in Chat) */
      try { var lg = (r && r.report && r.report.lang) || (o && o.lang) || "", fl = r && r.report && r.report.failures || [];
        if (lg) MeridianEngines.ask("models", "outcome", { slot: codeSlotOf(lg), pass: !!(r && r.ok), by: "parallel code", why: fl.length ? String(fl[fl.length - 1]) : "" }, { from: "code" }); } catch (x) { /* the adapter score may not be kept: the result returns */ }
      return r;
    }, function (e) { writeActive = false; liveFn = null; if (st) st.end(false, String(e && e.message || e)); throw e; });
  }
  function cancel() { stopped = true; MeridianEngines.stop(runId); Object.keys(live).forEach(function (id) { try { if (live[id] === "cloud") MeridianPage.need("parallel.cloud").cancel(id); else MeridianWork.cancel(id); } catch (e) { /* a cancel may miss: the run is still marked stopped */ } }); }

  /* 3.0.30: one model by job (fix = Chat's main model, helper, judge), the same way through Core as ask(). The Forge's
     diagnosis panel and plan review and Recipes use it; Core's ModelGate picks the server and holds the request while it is
     busy. base: the server's address when the caller knows it (for its adapter list), else Chat's engine address. */
  function askJob(job, name, messages, o) {
    o = o || {};
    if (!job) return Promise.resolve({ ok: false, err: "no job" });
    var e = engine(), base = String(o.base || (e && e.url) || "http://127.0.0.1:8080").replace(/\/+$/, ""); if (!/\/v1$/.test(base)) base += "/v1";
    var b = { model: name || "local", messages: messages, stream: false, temperature: o.temperature != null ? o.temperature : 0.2, max_tokens: o.maxTokens || ANSWER, cache_prompt: true, chat_template_kwargs: { enable_thinking: false } };
    return withLora(base, o.slot || "fixer-shell", b, job).then(function (b2) { return jobCall(job, "/v1/chat/completions", b2); }).then(function (r) { return parse(r, name || "model"); });
  }
  /* A program the caller already has. The Sandbox loads it and runs it. A failure goes to the Fixer, which writes what
     is wrong, repairs, and runs again. A pass is an episode. A repair is also a library card. A fail is an outcome and
     no card. mode is prove's mode (cmd, rounds, goal). */
  function runCode(lang, files, prompt, mode) {
    if (!L[lang] || !files || !files.length) return Promise.resolve({ ok: false, why: "nothing to run", files: [], attempts: 0, saved: "", by: "" });
    /* a run of its own: it does not begin beside another one, and an earlier Stop is not its Stop */
    if (writeActive) return Promise.resolve({ ok: false, why: "Another program is being written or run now. Wait for it to end, or stop it first.", files: [], attempts: 0, saved: "", by: "" });
    writeActive = true; stopped = false; runId = "code-" + Date.now().toString(36);
    var free = function () { writeActive = false; };
    var ran = Promise.resolve().then(function () { return prove(lang, files, "local", String(prompt || ""), String(files[0].path || "main"), function () {}, { cands: 1 }, [], mode || null); });
    ran.then(free, free);
    return ran.then(function (r) {
      r = r || {};
      var last = (r.attempts || []).slice(-1)[0] || {};
      var why = r.ok ? "" : String(r.note || last.err || last.out || "it failed").replace(/\s+/g, " ").trim().slice(0, 400);
      function done(saved) {
        W.MeridianEngines.ask("knowledge", "outcome", { action: "code:run", ctx: lang, reward: r.ok ? 1 : 0, evidence: (r.ok ? "sandbox passed" + (saved ? " " + saved : "") : why).slice(0, 200) }, { from: "code" });
        return { ok: !!r.ok, files: r.files || [], why: why, attempts: (r.attempts || []).length, saved: saved || "", by: last.fixedBy || "" };
      }
      if (!r.ok) return done("");
      var ep = {}; try { ep = provenEpisode(lang, String(prompt || ""), r.files, r, "local", null) || {}; } catch (e2) { ep = {}; }
      var cards = []; try { cards = cardsOf(lang, r.proven || [], r.files) || []; } catch (e3) { cards = []; }
      return stored().then(function () { return putCards(cards); }).then(function (more) { return done((ep.id ? [ep.id] : []).concat(more).join(", ")); });
    });
  }
  /* ---------- build.program: a program from words (MeridianEngines, meridian-page.js) ----------
     in  { prompt, lang, lines, spec, via, knowledge, engine (false: without the stages after the tests), whole (true: the Forge, a product
           with its papers, security review and hashes) }
     in, from this page only: onProgress(x), onLive(x) as write() gives them
     out { verdict "pass" (its tests passed in the Sandbox) | "fail", files, note, report, evidence, used }
     Progress is in the steps sheet; Stop there, or the asker's, ends it. Saving it into Termux stays the owner's own tap. */
  function programAsk(i, ctx) {
    var prompt = String(i.prompt || "").trim(), F = i.whole === true ? MeridianPage.need("forge") : null;
    if (!prompt) throw new Error("Say what to build");
    if (i.lang && !L[i.lang]) throw new Error("Code on request does not write " + String(i.lang).slice(0, 20) + ". It writes " + Object.keys(L).join(", "));
    if (i.whole === true && !F) throw new Error("The Forge is not in this app");
    if (writeActive || F && F.running()) throw new Error("Another program is being written now. Wait for it to end, or stop it first");
    if (ctx.signal && ctx.signal.aborted) throw new Error("Stopped before it began");
    if (ctx.signal) ctx.signal.addEventListener("abort", function () { if (F) F.stop(); else cancel(); }, { once: true });
    if (F) return F.run({ prompt: prompt, lang: i.lang || "", size: Number(i.lines) || 0, via: i.via || "" }).then(function (r) {
      if (!r.product && !r.build) throw new Error(r.why || "The Forge did not start");
      return { verdict: r.ok ? "pass" : "fail", files: r.product ? r.product.files : [], note: r.why, report: Object.assign({}, r, { product: undefined }), evidence: r.build ? r.build.rounds + " Sandbox runs" : "", used: r.knowledge ? r.knowledge.used.map(function (x) { return x.id; }) : [] };
    });
    return write(prompt, { lang: i.lang || "python", maxLines: Number(i.lines) || 250, spec: i.spec || "", via: i.via || "", knowledge: i.knowledge || "", engine: i.engine !== false,
      /* the page's own screen follows along (functions: only an asker on this page has any) */
      onProgress: typeof i.onProgress === "function" ? i.onProgress : null, onLive: typeof i.onLive === "function" ? i.onLive : null }).then(function (r) {
      if (!r.files.length && !r.report.attempts.length) throw new Error(r.report.note || "Nothing was written");
      return { verdict: r.ok ? "pass" : "fail", files: r.files, rounds: r.rounds, note: r.report.note, report: r.report, evidence: r.rounds + " Sandbox runs", used: [].concat.apply([], (r.report.contracts || []).map(function (x) { return x.cards.map(function (c) { return c.id; }); })) };
    });
  }
  MeridianEngines.answer("build", "program", programAsk);

  W.MeridianCodegen = { _stagesFlow: stagesFlow, _judge: { parse: parse, reordered: reordered, validateFiles: validateFiles, examplesToTests: examplesToTests }, write: write, runCode: runCode, sseJoin: sseJoin, estimate: estimate, sources: sources, cancel: cancel, langs: function () { return Object.keys(L); },
    validateFiles: validateFiles, parseFiles: filesOf, parsePlan: planOf, ask: ask, askJob: askJob, engine: engine, layout: function (lang) { return L[lang] || null; }, extraFiles: function (lang) { return (EXTRA_FILES[lang] || []).slice(); },
    limits: { oneGo: ONE_GO, max: MAX_LINES, rounds: MAX_ROUNDS, tokPerLine: TOK_PER_LINE, answer: ANSWER } };
})();
