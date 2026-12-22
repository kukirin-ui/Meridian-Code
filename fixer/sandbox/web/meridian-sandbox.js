/* Meridian Sandbox: runs generated programs in Termux for the generator, Diagnose and Code on request.
   No native bridge of its own: every step is a quiet job through Parallel's existing job runner in index.html
   (jobOpen / jobPoll / jobCancel). With Meridian Core that runner gives one Core job per command (MeridianWork termux), so
   up to LIMIT (4) sessions run side by side; without Core it is Parallel's one Termux slot, so only one session runs at a
   time. The rest wait in order.

   Memory (memory()): the budget is 85% of the phone's free real RAM now (Core's reading, MeridianTelemetry). Free RAM
   already leaves out what is in use, so a model loaded on 8080 counts against it and a model not loaded does not. With
   the owner's switch "RAM Plus for the Sandbox" (ramPlus(true), kept in m-sandbox-ramplus) the free RAM Plus the phone
   has (Settings > Device care > Memory) counts too; it is off by default, RAM Plus is storage and slow. A session waits
   until its memMB (what it expects to use, 512 MB unless the caller says) fits in what the budget has left after the
   sessions running, and a session alone always starts. Its own ceiling (ulimit) is the whole budget, so a heavier task
   than expected is not killed for it. Without a reading (no Core) it is as before: memMB itself, at most 4096.

   A session:
     1. upload  files go to ~/meridian-sandbox/gen/run-<id>/in as base64, in jobs of at most CHUNK characters
                (Parallel's runner refuses a command over 100 000 characters, and a 5000-line file is bigger than that);
     2. run     one job installs ~/.meridian/sandbox/run.sh when it is missing or outdated, then runs it. run.sh (POSIX sh)
                unpacks the files into run-<id>/src, sets ulimits, builds and runs under timeout, prints one framed result
                (stdout capped, stderr head+tail) and wipes run-<id> whatever happens.
   Core keeps only the last 40 000 characters of a job's output, so the framed result is kept under ~36 000 characters:
   stdout is capped at OUT_CAP bytes. A program that prints more than that cannot be verified (verify says so).

   Isolation, plainly: ulimit (data memory, CPU time, file size, processes where the shell allows it), a timeout that
   kills the whole process group, a private folder that is wiped, stdin from /dev/null. There is NO network isolation and
   no filesystem jail: without root, Termux cannot cut a process off the network or hide the rest of $HOME from it.
   Generated programs are deterministic and make no network calls by contract; that contract is the only guard.

   API (window.MeridianSandbox), per docs in /home/claude/gen-contract.md:
     The way in for the other engines is the ask run.code (at the end of this file): run() and judge() below, with a verdict.
     run({ lang, files: [{ path, text }], build, cmd, timeoutS, memMB, buildTimeoutS?, cancelled? })
       -> Promise<{ ok, exit, out, err, ms, timedOut, phase: "build"|"run", cut, error? }>
          error is set only when the Sandbox itself could not run (no Termux, runner busy too long, bad input).
          cancelled(): asked while the session waits and each second while it runs; true stops it, in Termux too.
     verify(caseObj, fixedFiles) -> Promise<{ pass, out, err, ms, diff, exit, timedOut, error? }>
     keep(caseObj, fixedFiles)   -> Promise<{ ok, path, error? }>   copies clean, broken, fixed and case.json to proven/<id>/
     sessions() -> { running, queued, limit }      installed() -> Promise<{ python: bool, ... }>
     tools() -> Promise<{ <tool>: "<version line>" }>   setLimit(n) (1, or anything else for LIMIT; the premium switch uses it)
     memory() -> { budgetMB, realMB, plusMB, ramPlus, reservedMB } or { budgetMB: null } with no reading
     ramPlus(on?) -> whether free RAM Plus counts in the budget (on: true/false sets it)
     timeouts(lang, lines) -> { build, run }        the size-scaled defaults run() uses
     job(cmd, maxMs) -> Promise<{ out, code }>      one job through Parallel's runner (no session slot; for short reads) */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("sandbox", function () { return window.MeridianSandbox; });
(function (W) {
  "use strict";

  var SR = W.MeridianSandboxRun, VERSION = SR.VERSION;
  var LIMIT = 4;                 /* sessions at once (2.6.13: 4, so templates, the debugger and model wakes do not queue); without Core the runner itself allows only 1 */
  var CHUNK = 60000;             /* characters of base64 per upload job, well under the runner's 100 000 */
  var OUT_CAP = 22000;           /* stdout bytes kept: base64 of it plus stderr must stay under Core's 40 000 */
  var ERR_CAP = 2400;            /* stderr bytes kept (head and tail) */
  var BUSY_WAIT_MS = 180000;     /* how long to wait for Parallel's one runner when another job holds it */
  var LANGS = ["python", "c", "cpp", "javascript", "typescript", "bash", "go", "rust", "lua", "ruby", "java", "kotlin", "perl", "php"];

  /* Build time grows with size; a 5000-line C++ or Rust file takes minutes on a phone. [base seconds, per 1000 lines] */
  var BUILD_T = { c: [30, 12], cpp: [60, 30], rust: [90, 45], go: [45, 15], typescript: [45, 15], java: [60, 20], kotlin: [180, 60] };
  var BUILD_MEM = { cpp: 1536, rust: 1536, go: 1024, typescript: 1024, c: 768, java: 1024, kotlin: 2048 };

  /* ---------- run.sh: installed into ~/.meridian/sandbox/run.sh. Line 2 carries the version the JS checks. ---------- */
  var RUN_SH = SR.text;   /* 3.0.32 shared/web/meridian-sandbox-run.js: the same run.sh for every app */

  /* ---------- small helpers ---------- */
  function b64(s) {   /* UTF-8 text -> base64 */
    var bytes = (typeof TextEncoder !== "undefined") ? new TextEncoder().encode(String(s)) : null, bin = "";
    if (bytes) { for (var i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); }
    else bin = unescape(encodeURIComponent(String(s)));
    return btoa(bin);
  }
  function unb64(s) {   /* base64 -> UTF-8 text (bad bytes become U+FFFD instead of throwing) */
    var bin = ""; try { bin = atob(String(s || "").replace(/[^A-Za-z0-9+\/=]/g, "")); } catch (e) { return ""; }
    if (typeof TextDecoder !== "undefined") { var a = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new TextDecoder("utf-8").decode(a); }
    try { return decodeURIComponent(escape(bin)); } catch (e) { return bin; }
  }
  function randomKey() {
    var s = ""; try { var a = new Uint8Array(5); (W.crypto || crypto).getRandomValues(a); for (var i = 0; i < a.length; i++) s += ("0" + a[i].toString(16)).slice(-2); }
    catch (e) { s = Math.floor(Math.random() * 0xffffffffff).toString(16); }
    return s;
  }
  var seq = 0;
  function newId() { return Date.now().toString(36) + (++seq).toString(36) + randomKey().slice(0, 4); }
  function okPath(p) { p = String(p || ""); return p.length > 0 && p.length < 200 && p.charAt(0) !== "/" && p.indexOf("..") < 0 && /^[A-Za-z0-9._\/-]+$/.test(p); }
  function okCaseId(id) { return /^[A-Za-z0-9_-]{1,64}$/.test(String(id || "")); }
  function lineCount(files) { var n = 0; (files || []).forEach(function (f) { n += String(f.text || "").split("\n").length; }); return n; }
  function clampInt(v, lo, hi, dflt) { v = Math.round(Number(v)); return isFinite(v) && v > 0 ? Math.max(lo, Math.min(hi, v)) : dflt; }

  function timeouts(lang, lines) {
    var k = Math.max(1, Number(lines) || 1) / 1000, b = BUILD_T[lang] || [30, 10];
    return { build: Math.round(b[0] + b[1] * k), run: Math.round(10 + 4 * k) };
  }

  /* ---------- Parallel's job runner (index.html). Looked up on each call: the page defines it after this file loads. ---------- */
  function host() {
    if (typeof MeridianPage.need("parallel.jobOpen") !== "function" || typeof MeridianPage.need("parallel.jobPoll") !== "function") return null;
    return { open: MeridianPage.need("parallel.jobOpen"), poll: MeridianPage.need("parallel.jobPoll"), cancel: MeridianPage.need("parallel.jobCancel"), core: typeof MeridianPage.need("parallel.core") === "function" ? MeridianPage.need("parallel.core") : function () { return false; } };
  }
  function coreOn() { var h = host(); try { return !!(h && h.core()); } catch (e) { return false; } }
  var REASONS = { busy: "Termux is busy with another command.", full: "Too many commands are running.", missing: "Termux is not installed.",
                  setup: "Termux is not connected to Parallel yet (Setup).", permission: "Android has not allowed Parallel to run Termux commands." };

  /* One job: resolves { out, code } when it ends; rejects when it cannot start or runs past maxMs (then it is cancelled).
     cancelled (optional): the owner's Stop, asked each second; when it says yes the job is cancelled in Termux and the
     promise rejects with "Stopped by the owner." (engineering/intelligence-system-architecture) */
  var STOPPED = "Stopped by the owner.";
  function runJob(cmd, maxMs, cancelled) {
    return new Promise(function (resolve, reject) {
      var h = host(); if (!h) { reject(new Error("Parallel's Termux runner is not on this page.")); return; }
      var t0 = Date.now(), handle = null, timer = 0, started = 0;
      function isCancelled() { try { return typeof cancelled === "function" && !!cancelled(); } catch (e) { return false; } }
      (function open() {
        if (isCancelled()) { reject(new Error(STOPPED)); return; }
        var r; try { r = h.open(cmd, null, {}); } catch (e) { r = String(e && e.message || e); }
        if (r && typeof r === "object") { handle = r; handle.kind = "sandbox"; started = Date.now(); timer = W.MeridianClock.every(1, poll, { name: "fixer.sandbox", hidden: true }); return; }
        if (r === "busy" && Date.now() - t0 < BUSY_WAIT_MS) { setTimeout(open, 900); return; }
        reject(new Error(REASONS[r] || String(r || "Termux did not take the job.")));
      })();
      function poll() {
        var st = null; try { st = JSON.parse(h.poll(handle)); } catch (e) { st = null; }
        if (st && st.done) { if (timer && timer.stop) timer.stop(); resolve({ out: String(st.out || "").replace(/\r/g, ""), code: Number(st.code) }); return; }
        if (isCancelled()) { if (timer && timer.stop) timer.stop(); try { h.cancel(handle); } catch (e) { } reject(new Error(STOPPED)); return; }
        if (Date.now() - started > maxMs) { if (timer && timer.stop) timer.stop(); try { h.cancel(handle); } catch (e) { } reject(new Error("The Sandbox job ran past its time limit and was stopped.")); }
      }
    });
  }

  /* ---------- memory: the budget from Core's reading, the owner's RAM Plus switch ---------- */
  var RAM_SHARE = 0.85, RAMPLUS_KEY = "m-sandbox-ramplus";
  function ramPlus(on) {
    try {
      if (on === true || on === false) { localStorage.setItem(RAMPLUS_KEY, on ? "1" : "0"); pump(); }
      return localStorage.getItem(RAMPLUS_KEY) === "1";
    } catch (e) { return false; }
  }
  function reading() {
    var T = W.MeridianTelemetry; if (!T) return null;
    try { var d = (T.fresh && T.fresh()) || (T.latest && T.latest()); return d && d.memAvail > 0 && Date.now() - (d.at || 0) < 60000 ? d : null; } catch (e) { return null; }
  }
  var reserved = 0;           /* memMB of the sessions running now */
  function memory() {
    var d = reading();
    if (!d) return { budgetMB: null, ramPlus: ramPlus(), reservedMB: reserved };
    var realMB = Math.floor(d.memAvail / 1024), plusMB = Math.floor((d.swapFree || 0) / 1024), on = ramPlus();
    return { budgetMB: Math.floor((realMB + (on ? plusMB : 0)) * RAM_SHARE), realMB: realMB, plusMB: plusMB, ramPlus: on, reservedMB: reserved };
  }

  /* ---------- sessions: at most LIMIT at once (1 without Core), and only while their memory fits; the rest wait in order ---------- */
  var running = 0, queue = [], cap = LIMIT, retry = 0;
  function limit() { return Math.min(cap, coreOn() ? LIMIT : 1); }
  /* free memory already leaves out the sessions running, but a reading is up to a few seconds old: their memMB stays
     reserved, so two sessions started together do not count the same free RAM twice */
  function fits(t) {
    if (!running) return true;
    var m = memory();
    return m.budgetMB == null || t.memMB <= m.budgetMB - reserved;
  }
  function pump() {
    queue = queue.filter(function (t) { if (!t.gone()) return true; t.reject(new Error(STOPPED)); return false; });
    while (queue.length && running < limit() && fits(queue[0])) {
      var t = queue.shift(), mem = t.memMB; running++; reserved += mem;
      var done = function () { running--; reserved -= mem; pump(); };
      Promise.resolve().then(t.fn).then(t.resolve, t.reject).then(done, done);
    }
    /* waiting for memory: asked again every 3 s (a reading changes without a session ending) */
    if (queue.length && running < limit() && !retry) retry = setTimeout(function () { retry = 0; pump(); }, 3000);
  }
  function session(fn, memMB, cancelled) {
    var gone = function () { try { return typeof cancelled === "function" && !!cancelled(); } catch (e) { return false; } };
    return new Promise(function (resolve, reject) { queue.push({ fn: fn, memMB: memMB || 512, resolve: resolve, reject: reject, gone: gone }); pump(); });
  }
  /* the ceiling one session runs under: the whole budget now (never below what it asked for); without a reading, what it asked */
  function ceiling(memMB) { var m = memory(); return m.budgetMB == null ? memMB : Math.max(memMB, Math.min(m.budgetMB, 65536)); }

  /* ---------- the jobs of one session ---------- */
  var INSTALL_CHECK = SR.install;
  function inDir(id) { return "\"$HOME/meridian-sandbox/gen/run-" + id + "/in\""; }

  /* Upload: pieces of every file's base64, packed into jobs of at most CHUNK characters. */
  function upload(id, key, files, maxMs, cancelled) {
    var jobs = [], cur = [], size = 0;
    function flush() { if (cur.length) jobs.push(cur); cur = []; size = 0; }
    files.forEach(function (f, n) {
      var data = b64(f.text), first = true;
      if (!data.length) { cur.push("printf %s '" + b64(f.path) + "' > \"$d/" + n + ".path\" && : > \"$d/" + n + ".data\""); return; }
      for (var i = 0; i < data.length; i += CHUNK) {
        var piece = data.slice(i, i + CHUNK);
        if (size + piece.length > CHUNK) flush();
        cur.push((first ? "printf %s '" + b64(f.path) + "' > \"$d/" + n + ".path\" && : > \"$d/" + n + ".data\" && " : "") + "printf %s '" + piece + "' >> \"$d/" + n + ".data\"");
        size += piece.length; first = false;
      }
    });
    flush();
    var p = Promise.resolve();
    jobs.forEach(function (lines, j) {
      var mark = "__MSB" + key + "_UP" + j + "__";
      var cmd = "d=" + inDir(id) + "\nmkdir -p \"$d\" || exit 3\n" + lines.join(" || exit 3\n") + " || exit 3\necho " + mark + "\n";
      p = p.then(function () { return runJob(cmd, maxMs, cancelled); }).then(function (r) { if (r.out.indexOf(mark) < 0) throw new Error("The files did not reach Termux: " + tail(r.out, 200)); });
    });
    return p;
  }
  function tail(s, n) { s = String(s || "").trim(); return s.length > n ? "..." + s.slice(-n) : s; }
  function wipe(id) { return runJob("sh \"$HOME/.meridian/sandbox/run.sh\" wipe " + id + " 2>/dev/null; rm -rf \"$HOME/meridian-sandbox/gen/run-" + id + "\"", 30000).catch(function () { }); }

  /* the framed block run.sh printed, or null */
  function frame(out, key) {
    var b = "__MSB" + key + "_", i = out.lastIndexOf(b + "BEGIN__"), j = out.lastIndexOf(b + "END__");
    if (i < 0 || j < i) return null;
    return out.slice(i + b.length + 7, j);
  }
  function parseRun(out, key) {
    var f = frame(out, key); if (f == null) return null;
    var b = "__MSB" + key + "_", io = f.indexOf(b + "OUT__"), ie = f.indexOf(b + "ERR__");
    if (io < 0 || ie < io) return null;
    var head = {}; f.slice(0, io).split("\n").forEach(function (l) { var m = /^(\w+)=(.*)$/.exec(l.trim()); if (m) head[m[1]] = m[2]; });
    var out1 = unb64(f.slice(io + b.length + 5, ie)), err1 = unb64(f.slice(ie + b.length + 5));
    var ob = Number(head.outbytes) || 0;
    return { phase: head.phase === "build" ? "build" : "run", exit: Number(head.exit), timedOut: head.timedout === "1", ms: Number(head.ms) || 0,
             out: out1, err: err1, cut: ob > OUT_CAP, outBytes: ob };
  }
  function fail(msg, ms) { return { ok: false, exit: null, out: "", err: String(msg), ms: ms || 0, timedOut: false, phase: "build", cut: false, error: String(msg) }; }
  function auditEvent(event) {
    try {
      var fn = W.MeridianFixAudit && W.MeridianFixAudit.record;
      if (typeof fn !== "function") return Promise.resolve({ ok: false, error: "The repair audit service is unavailable." });
      return Promise.resolve(fn(event)).then(function (r) {
        return r && r.ok === true ? r : { ok: false, error: r && r.error || "The audit event was not persisted." };
      }, function (e) { return { ok: false, error: String(e && e.message || e) }; });
    } catch (e) { return Promise.resolve({ ok: false, error: String(e && e.message || e) }); }
  }
  function sha256Hex(value) {
    if (!W.crypto || !W.crypto.subtle || typeof W.TextEncoder !== "function") return Promise.reject(new Error("WebCrypto SHA-256 is unavailable."));
    return W.crypto.subtle.digest("SHA-256", new W.TextEncoder().encode(String(value == null ? "" : value))).then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
    });
  }

  function normFiles(files) {
    var out = [], seen = {};
    for (var i = 0; i < (files || []).length; i++) {
      var f = files[i] || {}, p = String(f.path || "").replace(/^\.\//, "");
      if (!okPath(p)) return { error: "Refused file path: " + JSON.stringify(f.path) + " (relative paths of letters, digits, . _ - / only)." };
      if (seen[p]) return { error: "The same file is listed twice: " + p };
      seen[p] = 1; out.push({ path: p, text: String(f.text == null ? "" : f.text) });
    }
    return out.length ? { files: out } : { error: "No files to run." };
  }

  /* ---------- public API ---------- */
  function run(o) {
    o = o || {};
    var t0 = Date.now();
    if (LANGS.indexOf(o.lang) < 0) return Promise.resolve(fail("Unknown language: " + o.lang));
    var nf = normFiles(o.files); if (nf.error) return Promise.resolve(fail(nf.error));
    var cmd = String(o.cmd || "").trim(); if (!cmd) return Promise.resolve(fail("No run command."));
    var build = String(o.build || "").trim(), lines = lineCount(nf.files), dt = timeouts(o.lang, lines);
    var rt = clampInt(o.timeoutS, 1, 600, dt.run), bt = clampInt(o.buildTimeoutS, 5, 1200, dt.build);
    var mem = clampInt(o.memMB, 32, 4096, 512);   /* what the session expects to use: it waits until this much is free */
    var auditId = "sandbox-" + Date.now().toString(36) + "-" + randomKey().slice(0, 8);
    return Promise.all([sha256Hex(cmd), build ? sha256Hex(build) : Promise.resolve("")]).then(function (hashes) {
      return auditEvent({ kind: "sandbox-start", runId: auditId, language: o.lang, fileCount: nf.files.length, lines: lines,
        hasBuild: !!build, commandHash: hashes[0], buildHash: hashes[1], timeoutS: rt, buildTimeoutS: bt, memMB: mem });
    }).then(function (saved) {
      if (!saved.ok) return fail("Sandbox was not started because its audit event could not be persisted: " + (saved.error || "unknown audit error"), Date.now() - t0);
      return session(function () {
        var id = newId(), key = randomKey(), jobMax = (bt + rt + 90) * 1000;
        var lim = ceiling(mem), bmem = Math.max(lim, BUILD_MEM[o.lang] || 768);   /* its ceiling: the budget, so a heavier task is not killed for it */
        var runCmd = INSTALL_CHECK + "d=" + inDir(id) + "\nmkdir -p \"$d\" && printf %s '" + b64(build) + "' > \"$d/build\" && printf %s '" + b64(cmd) + "' > \"$d/cmd\" || exit 3\n" +
          "sh \"$S\" run " + id + " " + key + " " + (build ? bt : 0) + " " + rt + " " + lim + " " + bmem + " " + OUT_CAP + " " + ERR_CAP + "\n";
        return upload(id, key, nf.files, 120000, o.cancelled)
          .then(function () { return runJob(runCmd, jobMax, o.cancelled); })
          .then(function (r) {
            var p = parseRun(r.out, key);
            if (!p) { wipe(id); return fail("The Sandbox printed no result: " + tail(r.out, 300), Date.now() - t0); }
            p.ok = p.phase === "run" && p.exit === 0 && !p.timedOut;
            return p;
          }, function (e) { wipe(id); return fail(e && e.message || e, Date.now() - t0); });
      }, mem, o.cancelled).then(function (result) { return result; }, function (e) { return fail(e && e.message || e, Date.now() - t0); })
        .then(function (result) {
          return sha256Hex(result.error || result.err || "").catch(function () { return ""; }).then(function (errorHash) {
            return auditEvent({ kind: "sandbox-finish", runId: auditId, language: o.lang, ok: !!result.ok, phase: result.phase || "unknown",
              exit: result.exit == null ? null : result.exit, timedOut: !!result.timedOut, durationMs: result.ms || (Date.now() - t0), errorHash: errorHash })
              .then(function (savedEnd) {
                if (!savedEnd.ok) result.auditWarning = "Sandbox finished, but its completion event could not be persisted.";
                return result;
              });
          });
        });
    }, function (e) { return fail("Sandbox was not started because command hashing failed: " + String(e && e.message || e), Date.now() - t0); });
  }

  /* fixed files for every file of the case: what the fix returned, else the broken text (a fix may skip unchanged files) */
  function caseFiles(caseObj, fixedFiles) {
    var byPath = {}; (fixedFiles || []).forEach(function (f) { if (f && f.path != null) byPath[String(f.path)] = String(f.text == null ? "" : f.text); });
    return (caseObj.files || []).map(function (f) { return { path: f.path, text: byPath.hasOwnProperty(f.path) ? byPath[f.path] : String(f.broken == null ? "" : f.broken) }; });
  }
  function shortDiff(want, got) {
    var a = String(want).split("\n"), b = String(got).split("\n"), n = Math.max(a.length, b.length);
    function cut(s) { s = s == null ? "(no line)" : JSON.stringify(s); return s.length > 120 ? s.slice(0, 117) + "..." : s; }
    for (var i = 0; i < n; i++) if (a[i] !== b[i]) return "line " + (i + 1) + ": expected " + cut(a[i]) + ", got " + cut(b[i]) + " (expected " + a.length + " lines, got " + b.length + ")";
    return "";
  }
  /* what a run says about the program: byExit: exit 0 is the pass (3.0.20: a case proven by its tests), else stdout must
     be want, byte for byte. unsure: the run says nothing about it (the Sandbox did not run, or kept only part of stdout) */
  function judge(r, want, byExit) {
    var res = { pass: false, out: r.out, err: r.err, ms: r.ms, exit: r.exit, timedOut: r.timedOut, phase: r.phase, diff: "" };
    if (r.error) { res.unsure = true; res.error = r.error; res.diff = "The Sandbox could not run: " + r.error; return res; }
    if (r.phase === "build") { res.diff = "Build failed (exit " + r.exit + (r.timedOut ? ", timed out" : "") + "): " + tail(r.err, 300); return res; }
    if (r.timedOut) { res.diff = "Timed out after " + Math.round(r.ms / 1000) + " s."; return res; }
    if (byExit) { if (r.exit !== 0) { res.diff = "The tests fail (exit " + r.exit + "): " + tail(String(r.err || "") + "\n" + String(r.out || ""), 400); return res; } res.pass = true; return res; }
    if (r.cut) { res.unsure = true; res.diff = "Stdout is " + r.outBytes + " bytes, more than the Sandbox keeps (" + OUT_CAP + "); it cannot be compared."; return res; }
    if (r.out !== want) { res.diff = shortDiff(want, r.out) || "stdout differs."; return res; }
    if (r.exit !== 0) { res.diff = "stdout matches but the program exited with " + r.exit + ": " + tail(r.err, 200); return res; }
    res.pass = true; return res;
  }
  /* Pass only when the build worked, the program ended by itself with exit 0 (the clean program's exit, by the generator's
     "clean must run ok") and stdout is byte-for-byte the case's expect. */
  function verify(caseObj, fixedFiles) {
    caseObj = caseObj || {};
    var rn = caseObj.run || {}, want = String(caseObj.expect == null ? "" : caseObj.expect);
    return run({ lang: caseObj.lang, files: caseFiles(caseObj, fixedFiles), build: rn.build, cmd: rn.cmd, timeoutS: rn.timeoutS, buildTimeoutS: rn.buildTimeoutS, memMB: rn.memMB })
      .then(function (r) { return judge(r, want, caseObj.pass === "exit"); });
  }
  /* 3.0.00 the proof is Core's: work the Sandbox proved is an episode in Core's Mind (MeridianMind.episode, reward 1 with
     the run as evidence = VERIFIED, on the Trust Ledger), where every app and every model reads it and the adapters' training
     export takes it. The Sandbox is where it ran; proven/<id>/ stays only as the files MeridianRouter.recheck runs again.
     The prompt and the answer have the form tools/proven_to_train.py used, so old and new rows train the same way. */
  var SLOT = { python: "code-py", c: "code-c", cpp: "code-c", bash: "code-sh", javascript: "code-web", typescript: "code-web", go: "code-rust-go", rust: "code-rust-go", java: "code-jvm", kotlin: "code-jvm" };
  var LANG_NAME = { python: "Python", c: "C", cpp: "C++", bash: "Bash", javascript: "JavaScript", typescript: "TypeScript", go: "Go", rust: "Rust", java: "Java", kotlin: "Kotlin" };
  function fenced(files, lang) { return files.map(function (f) { return f.path + "\n```" + (lang || "") + "\n" + String(f.text == null ? "" : f.text).replace(/\n+$/, "") + "\n```"; }).join("\n\n"); }
  function episode(lang, prompt, reply, evidence, model) {
    var M = W.MeridianMind, slot = SLOT[lang];
    if (!slot || !M || typeof M.episode !== "function") return { ok: false, why: !slot ? "no adapter slot for " + lang : "Meridian Core is not reachable" };
    var r = M.episode({ slot: slot, prompt: String(prompt), reply: String(reply), model: String(model || "sandbox").slice(0, 64), reward: 1, evidence: String(evidence).slice(0, 200) });
    return r || { ok: false, why: "Core did not answer" };
  }
  /* a repair the Sandbox proved: the failing program with its error -> the changed files in full */
  function repairEpisode(caseObj, fixed, model) {
    var changed = [], broken = [];
    (caseObj.files || []).forEach(function (f, i) { broken.push({ path: f.path, text: f.broken || "" }); if (fixed[i] && fixed[i].text !== (f.broken || "")) changed.push(fixed[i]); });
    if (!changed.length) return { ok: false, why: "nothing was repaired" };
    var e = caseObj.error, err = String((e && typeof e === "object" ? e.text : e) || "").trim().slice(-1500), exp = String(caseObj.expect || "").trim();
    var prompt = "This " + (LANG_NAME[caseObj.lang] || caseObj.lang) + " program fails." + (err ? "\n\nError:\n" + err : "") + (exp ? "\n\nExpected output:\n" + exp.slice(0, 600) : "")
      + "\n\n" + fenced(broken, caseObj.lang) + "\n\nFix it. Reply with every file you change, in full.";
    return episode(caseObj.lang, prompt, fenced(changed, caseObj.lang), "sandbox " + caseObj.id + ": passed", model);
  }

  function keep(caseObj, fixedFiles, model) {
    caseObj = caseObj || {};
    if (!okCaseId(caseObj.id)) return Promise.resolve({ ok: false, error: "Bad case id." });
    var fixed = caseFiles(caseObj, fixedFiles), files = [];
    var core = repairEpisode(caseObj, fixed, model);   /* first, and whatever happens to the files on disk */
    (caseObj.files || []).forEach(function (f, i) {
      files.push({ path: "clean/" + f.path, text: f.clean || "" }, { path: "broken/" + f.path, text: f.broken || "" }, { path: "fixed/" + f.path, text: fixed[i].text });
    });
    var meta = {}; Object.keys(caseObj).forEach(function (k) { if (k !== "files") meta[k] = caseObj[k]; });
    meta.files = (caseObj.files || []).map(function (f) { return f.path; }); meta.provenAt = new Date().toISOString();
    files.push({ path: "case.json", text: JSON.stringify(meta, null, 1) });
    var nf = normFiles(files); if (nf.error) return Promise.resolve({ ok: false, error: nf.error });
    return session(function () {
      var id = newId(), key = randomKey();
      return upload(id, key, nf.files, 120000)
        .then(function () { return runJob(INSTALL_CHECK + "sh \"$S\" keep " + id + " " + key + " " + caseObj.id + "\n", 60000); })
        .then(function (r) {
          if (r.out.indexOf("__MSB" + key + "_KEPT__") >= 0) return { ok: true, path: "~/meridian-sandbox/gen/proven/" + caseObj.id + "/", episode: core.ok ? core.id : "", core: core.ok ? core.trust : core.why };
          wipe(id); return { ok: false, error: "Not kept: " + tail(r.out, 200), episode: core.ok ? core.id : "", core: core.ok ? core.trust : core.why };
        }, function (e) { wipe(id); return { ok: false, error: String(e && e.message || e), episode: core.ok ? core.id : "", core: core.ok ? core.trust : core.why }; });
    });
  }

  /* tools: one job, cached for 10 minutes (a pkg install in between is seen after that, or with installed(true)) */
  var toolCache = null, toolAt = 0, toolWait = null;
  function readTools(force) {
    if (!force && toolCache && Date.now() - toolAt < 600000) return Promise.resolve(toolCache);
    if (toolWait) return toolWait;
    toolWait = session(function () {
      var key = randomKey();
      return runJob(INSTALL_CHECK + "sh \"$S\" tools " + key + "\n", 60000).then(function (r) {
        var f = frame(r.out, key); if (f == null) throw new Error("The tool check printed no result: " + tail(r.out, 200));
        var langs = {}, vers = {};
        f.split("\n").forEach(function (l) {
          var m = /^T (\S+) (\S+)(?: (.*))?$/.exec(l.trim()); if (!m) return;
          if (m[1] === "timeout") { langs.__timeout = m[2] !== "-"; return; }
          langs[m[1]] = m[2] !== "-";
          if (m[2] !== "-") vers[m[2]] = String(m[3] || "").trim();
        });
        var ok = !!langs.__timeout; delete langs.__timeout;
        LANGS.forEach(function (k) { langs[k] = ok && !!langs[k]; });   /* without timeout nothing can run safely */
        toolCache = { langs: langs, versions: vers }; toolAt = Date.now();
        return toolCache;
      });
    });
    toolWait.then(function () { toolWait = null; }, function () { toolWait = null; });
    return toolWait;
  }
  function installed(force) {
    return readTools(force).then(function (t) { var o = {}; LANGS.forEach(function (k) { o[k] = !!t.langs[k]; }); return o; },
      function () { var o = {}; LANGS.forEach(function (k) { o[k] = false; }); return o; });
  }
  function tools(force) { return readTools(force).then(function (t) { return Object.assign({}, t.versions); }, function () { return {}; }); }

  W.MeridianSandbox = {
    version: VERSION, LIMIT: LIMIT, OUT_CAP: OUT_CAP, LANGS: LANGS.slice(),
    run: run, verify: verify, keep: keep, installed: installed, tools: tools, timeouts: timeouts,
    /* 3.0.00: proven work to Core (episode(lang, prompt, reply, evidence, model) -> Core's {ok, id, trust} or {ok:false, why}); fenced(files, lang) */
    episode: episode, fenced: fenced,
    sessions: function () { return { running: running, queued: queue.length, limit: limit(), reservedMB: reserved }; },
    memory: memory, ramPlus: ramPlus,
    setLimit: function (n) { cap = n === 1 ? 1 : LIMIT; pump(); return cap; },
    job: runJob,   /* one quiet job through the same runner, for modules that read proven/ back (meridian-router.js recheck) */
    _runSh: RUN_SH, _shortDiff: shortDiff,   /* for the integrator's smoke test */
    _session: session, _ceiling: ceiling     /* for tools/check/test_pages.js: the queue and the ceiling without a Termux job */
  };
  /* run.code: the Sandbox for the other engines. The same run (its queue, limits, audit) and the same judgement as verify;
     the verdict is what the run showed, and "" when it showed nothing about the code: no Termux, a language that is not
     installed (sh's 126 and 127), a stdout longer than the Sandbox keeps. Stop and the end of the asker's time stop it in Termux. */
  function missing(r, o) {
    var tool = String((r.phase === "build" ? o.build : o.cmd) || "").trim().split(/\s+/)[0];
    return (r.exit === 127 || r.exit === 126) && tool && new RegExp("(^|\\W)" + tool.replace(/[^\w]/g, "\\$&") + ".*(not found|inaccessible|[Pp]ermission denied)").test(String(r.err || "")) ? tool : "";
  }
  if (W.MeridianEngines) W.MeridianEngines.answer("run", "code", function (q, ctx) {
    var byExit = q.expect == null, sig = ctx.signal, o = { lang: q.lang, files: q.files, build: q.build, cmd: q.cmd, timeoutS: q.limit, buildTimeoutS: q.buildLimit, memMB: q.memMB, cancelled: function () { return !!(sig && sig.aborted); } };
    if (sig) sig.addEventListener("abort", function () { pump(); });   /* a session that still waits in line leaves it now */
    return run(o).then(function (r) {
      var v = judge(r, String(byExit ? "" : q.expect), byExit), tool = r.error ? "" : missing(r, o);
      var why = tool ? tool + " is not installed in Termux, so this was not run. Install it, then try again." : v.pass ? "" : v.diff;
      return { verdict: tool || v.unsure ? "" : v.pass ? "pass" : "fail", why: why, exit: r.exit, out: r.out, err: r.err, ms: r.ms, timedOut: r.timedOut, phase: r.phase, cut: !!r.cut,
        used: ["sandbox:" + q.lang], evidence: r.error || tool ? null : { command: String((r.phase === "build" ? o.build : o.cmd) || ""), exit: r.exit, ms: r.ms, checked: byExit ? "exit 0" : "the exact output" }, warning: r.auditWarning || "" };
    });
  });
  /* the fix audit's oldest rows go to Termux through this runner (fixer/audit keeps no runner of its own) */
  if (W.MeridianFixAudit) W.MeridianFixAudit.archiveWith(function (cmd, maxMs) { return runJob(cmd, maxMs).catch(function () { return null; }); });
})(typeof window !== "undefined" ? window : globalThis);
