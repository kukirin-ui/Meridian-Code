/* Meridian Sandbox: runs generated programs in Termux for the generator, Diagnose and Code on request.
   No native bridge of its own: every step is a quiet job through Parallel's existing job runner in index.html
   (jobOpen / jobPoll / jobCancel). With Meridian Core that runner gives one Core job per command (MeridianWork termux), so
   up to LIMIT (8) sessions run side by side; without Core it is Parallel's one Termux slot, so only one session runs at a
   time.

   The eight are four pairs, each with its own trade (PAIRS): scripts, the JVM, Rust and Go, C and C++. Two places belong to
   a pair; an empty one is lent to another language until its own work comes. So one Java build does not wait behind ten
   Python runs, and the other way round. How much really runs is ROOM, the phone's four fast cores: a program that is built
   first counts 1, a script half, a session that runs several versions together counts each of them.
   The JVM pair starts javac from a picture of itself already loaded (class data sharing, made at the first build and kept in
   ~/.meridian/sandbox) and both compilers without the slow optimizer. Measured on 27 December 2026 with a Java that has no
   picture of its own, as Termux's: javac 0.75 s -> 0.30 s, kotlinc 4.2 s -> 3.3 s.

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

   With Core's open line to Termux (native/wire) steps 1 and 2 are one job, and its own runner (native/wire prove.rs) does
   what run.sh does, in one process and by the same rules. It also takes many versions of a program in one go (tries): they
   run side by side and the first that passes ends the rest. Without the line run.sh does it, one version after another.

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
     runTries({ .. as run, tries: [[{ path, text }], ..], expect })
       -> Promise<{ tried: [{ n, .. as run }], winner: n or -1, error? }>   each try is files with its own put over them; a try
          that was still running or waiting when another passed has no answer. expect null: exit 0 is the pass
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
  var LIMIT = 8;                 /* sessions at once, two for each pair; without Core the runner itself allows only 1 */
  var ROOM = 4;                  /* programs that really work at once: the fast cores */
  var PAIRS = { scripts: "python javascript typescript bash lua ruby perl php", jvm: "java kotlin", native: "rust go", c: "c cpp" }, PLACES = 2;
  var CHUNK = 60000;             /* characters of base64 per upload job, well under the runner's 100 000 */
  var OUT_CAP = 22000;           /* stdout bytes kept: base64 of it plus stderr must stay under Core's 40 000 */
  var ERR_CAP = 2400;            /* stderr bytes kept (head and tail) */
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

  /* ---------- the jobs: phone/termux-jobs' one quiet Termux script (Parallel's runner, or Core's when no screen is there) ---------- */
  var STOPPED = "Stopped by the owner.";
  function coreOn() { try { return !!(W.MeridianJobs && W.MeridianJobs.channel().core()); } catch (e) { return false; } }
  function runJob(cmd, maxMs, cancelled) { return W.MeridianJobs ? W.MeridianJobs.script(cmd, maxMs, cancelled) : Promise.reject(new Error("The Termux jobs (meridian-jobs.js) are not on this page.")); }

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
  var running = 0, queue = [], cap = LIMIT, retry = 0, load = 0, held = { scripts: 0, jvm: 0, native: 0, c: 0 };
  function pairOf(lang) { for (var k in PAIRS) if ((" " + PAIRS[k] + " ").indexOf(" " + lang + " ") >= 0) return k; return "scripts"; }
  function weight(lang) { return pairOf(lang) === "scripts" && lang !== "typescript" ? 0.5 : 1; }
  function limit() { return Math.min(cap, coreOn() ? LIMIT : 1); }
  /* free memory already leaves out the sessions running, but a reading is up to a few seconds old: their memMB stays
     reserved, so two sessions started together do not count the same free RAM twice */
  function fits(t) {
    if (!running) return true;
    var m = memory();
    return m.budgetMB == null || t.memMB <= m.budgetMB - reserved;
  }
  /* the first in the queue that may start now. A pair that has a place left goes before one that already sits on borrowed ones,
     and the core it waits for is kept free for it */
  function nextUp() {
    var due = queue.some(function (t) { return held[t.pair] < PLACES; });
    for (var i = 0; i < queue.length; i++) {
      var t = queue[i]; if (due && held[t.pair] >= PLACES) continue;
      return (!running || load + t.load <= ROOM) && fits(t) ? i : -1;
    }
    return -1;
  }
  function pump() {
    queue = queue.filter(function (t) { if (!t.gone()) return true; t.reject(new Error(STOPPED)); return false; });
    for (var i; queue.length && running < limit() && (i = nextUp()) >= 0;) begin(queue.splice(i, 1)[0]);
    /* waiting for memory: asked again every 3 s (a reading changes without a session ending) */
    if (queue.length && running < limit() && !retry) retry = setTimeout(function () { retry = 0; pump(); }, 3000);
  }
  /* each session gives back exactly what it took: two begun in one turn of the loop above shared one variable, and both gave
     back the second one's memory */
  function begin(t) {
    running++; reserved += t.memMB; load += t.load; held[t.pair]++;
    function done() { running--; reserved -= t.memMB; load -= t.load; held[t.pair]--; pump(); }
    Promise.resolve().then(t.fn).then(t.resolve, t.reject).then(done, done);
  }
  function session(fn, memMB, cancelled, lang, width) {
    var gone = function () { try { return typeof cancelled === "function" && !!cancelled(); } catch (e) { return false; } };
    return new Promise(function (resolve, reject) { queue.push({ fn: fn, pair: pairOf(lang), load: Math.min(ROOM, weight(lang) * (width || 1)), memMB: memMB || 512, resolve: resolve, reject: reject, gone: gone }); pump(); });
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

  /* ---------- the runner on the open line ---------- */
  var WIRE_REST = 600000, wireOff = 0, wireOld = false;   /* no line: run.sh is used, and the line is looked for again after this */
  /* the answers of one order, by try; null when this job did not come over the line */
  function prove(id, key, order, maxMs, cancelled) {
    var plain = order; order = b64(JSON.stringify(Object.assign({ id: id, key: key }, order)));
    var go = "\"$MERIDIAN_WIRE\" prove", no = "[ -x \"$MERIDIAN_WIRE\" ] || { echo __MSB" + key + "_NOWIRE__; exit 0; }\n", p = Promise.resolve(true);
    var f = "\"$HOME/meridian-sandbox/gen/order-" + id + "\"", small = order.length <= CHUNK, mark = "__MSB" + key + "_PART__";
    for (var i = 0; !small && i < order.length; i += CHUNK) (function (piece) {
      p = p.then(function (on) { return on && runJob(no + "mkdir -p \"$HOME/meridian-sandbox/gen\" && printf %s '" + piece + "' >> " + f + " && echo " + mark, 120000, cancelled).then(function (r) {
        if (r.out.indexOf("_NOWIRE__") >= 0) return false;
        if (r.out.indexOf(mark) < 0) throw new Error("The files did not reach Termux: " + tail(r.out, 200));
        return true; }); });
    })(order.slice(i, i + CHUNK));
    return p.then(function (on) {
      if (!on) { wireOff = Date.now(); return null; }
      return runJob(no + (small && !wireOld ? "exec " + go + " '" + order + "'" : small ? "printf %s '" + order + "' | base64 -d | " + go : "base64 -d < " + f + " | " + go + "; rm -f " + f), maxMs, cancelled).then(function (r) {
        if (small && !wireOld && /order could not be read/.test(r.out)) { wireOld = true; return prove(id, key, plain, maxMs, cancelled); }   /* a Core from before 4.1.0: its runner reads the order from a pipe */
        if (r.out.indexOf("__MSB" + key + "_NOWIRE__") >= 0) { wireOff = Date.now(); return null; }
        if (r.out.indexOf("__MSB" + key + "_DONE__") < 0) throw new Error("The Sandbox printed no result: " + tail(r.out, 300));
        var got = [];
        r.out.split("\n").forEach(function (l) {
          var at = l.indexOf("__MSB" + key + "_TRY__"); if (at < 0) return;
          var v = JSON.parse(l.slice(at + key.length + 11));
          got.push(v.error ? Object.assign(fail(v.error), { n: v.n }) : { n: v.n, phase: v.phase, exit: v.exit, timedOut: v.timedOut, ms: v.ms, cpuMs: v.cpuMs, peakKb: v.peakKb, out: unb64(v.out), err: unb64(v.err), cut: v.cut, outBytes: v.outBytes,
            pass: v.pass, ok: v.phase === "run" && v.exit === 0 && !v.timedOut });
        });
        return got.sort(function (a, b) { return a.n - b.n; });
      });
    });
  }
  function onWire() { return coreOn() && (!wireOff || Date.now() - wireOff > WIRE_REST); }

  /* the JVM pair's trade: both compilers start with the quick compiler alone, and javac from its own picture. Termux's Java comes
     without any picture (it is built on another machine), so javac's is made from nothing: the first program that builds says
     which classes javac needs, and Java writes them out. A new Java makes a new one, by its number; one that cannot is
     remembered (.no) and simply builds. Only a plain javac or kotlinc line is touched */
  function quickStart(lang, build) {
    var m = pairOf(lang) === "jvm" && /^(javac|kotlinc)(\s[^|&;<>`$()"'\n]*)$/.exec(build); if (!m) return build;
    var on = "-XX:TieredStopAtLevel=1 -XX:+UseSerialGC";
    if (m[1] === "kotlinc") return 'JAVA_OPTS="-Xmx1g ' + on + '" kotlinc' + m[2];
    var quick = "-J" + on.replace(" ", " -J") + " -J-Xlog:disable" + m[2];
    return ['j=$(readlink -f "$(command -v javac)"); d="$HOME/.meridian/sandbox"; mkdir -p "$d"; a="$d/javac-$(ls -Lid "$j" | tr -dc 0-9 | cut -c1-12).jsa"',
      'if [ -s "$a" ]; then javac -J-XX:SharedArchiveFile="$a" ' + quick + '; exit; fi',
      'if [ -e "$a.no" ]; then javac ' + quick + '; exit; fi',
      'javac -J-XX:DumpLoadedClassList="$a.$$.l" ' + quick + '; r=$?',
      'if [ $r = 0 ]; then "${j%/*}/java" -Xshare:dump -XX:SharedClassListFile="$a.$$.l" -XX:SharedArchiveFile="$a.$$" -XX:+UseSerialGC -Xlog:disable --module jdk.compiler/com.sun.tools.javac.Main > /dev/null 2>&1',
      'if [ -s "$a.$$" ]; then mv -f "$a.$$" "$a"; else : > "$a.no"; fi; fi',
      'rm -f "$a.$$" "$a.$$.l"; exit $r'].join("\n");
  }

  /* ---------- public API ---------- */
  function run(o) {
    o = o || {};
    var t0 = Date.now();
    if (LANGS.indexOf(o.lang) < 0) return Promise.resolve(fail("Unknown language: " + o.lang));
    var nf = normFiles(o.files); if (nf.error) return Promise.resolve(fail(nf.error));
    var cmd = String(o.cmd || "").trim(); if (!cmd) return Promise.resolve(fail("No run command."));
    var build = quickStart(o.lang, String(o.build || "").trim()), lines = lineCount(nf.files), dt = timeouts(o.lang, lines);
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
        var byWire = !onWire() ? Promise.resolve(null) : prove(id, key, { files: nf.files, build: build, cmd: cmd, buildS: bt, runS: rt, memMB: lim, buildMemMB: bmem, outCap: OUT_CAP, errCap: ERR_CAP }, jobMax, o.cancelled);
        return byWire.then(function (a) { return a ? a[0] || fail("The Sandbox printed no result.", Date.now() - t0) : byScript(); }, function (e) { return fail(e && e.message || e, Date.now() - t0); });
        function byScript() { return upload(id, key, nf.files, 120000, o.cancelled)
          .then(function () { return runJob(runCmd, jobMax, o.cancelled); })
          .then(function (r) {
            var p = parseRun(r.out, key);
            if (!p) { wipe(id); return fail("The Sandbox printed no result: " + tail(r.out, 300), Date.now() - t0); }
            p.ok = p.phase === "run" && p.exit === 0 && !p.timedOut;
            return p;
          }, function (e) { wipe(id); return fail(e && e.message || e, Date.now() - t0); }); }
      }, mem, o.cancelled, o.lang).then(function (result) { return result; }, function (e) { return fail(e && e.message || e, Date.now() - t0); })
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

  /* many versions of one program: over the open line in one job, else each by run(), two at a time, until one passes */
  function runTries(o) {
    o = o || {};
    var tries = Array.isArray(o.tries) ? o.tries : [], byExit = o.expect == null, want = byExit ? null : String(o.expect), nf = normFiles(o.files), stop = o.cancelled;
    var none = function (why) { return { tried: [], winner: -1, error: why }; };
    if (nf.error || !tries.length) return Promise.resolve(none(nf.error || "No versions to try."));
    var sets = []; for (var i = 0; i < tries.length; i++) { var s = normFiles(tries[i]); if (s.error) return Promise.resolve(none(s.error)); sets.push(s.files); }
    var whole = function (n) { var by = {}; sets[n].forEach(function (f) { by[f.path] = 1; }); return nf.files.filter(function (f) { return !by[f.path]; }).concat(sets[n]); };
    var one = function (n) { return run(Object.assign({}, o, { files: whole(n) })).then(function (r) { r.n = n; r.pass = judge(r, want, byExit).pass; return r; }); };
    var win = function (got) { for (var k = 0; k < got.length; k++) if (got[k].pass) return got[k].n; return -1; };
    function each() {
      var got = [], next = 0, broken = "";
      function lane() { if (next >= sets.length || broken || win(got) >= 0 || (typeof stop === "function" && stop())) return Promise.resolve(); return one(next++).then(function (r) { if (r.error) broken = r.error; else got.push(r); return lane(); }); }
      return Promise.all([lane(), lane()]).then(function () { got.sort(function (a, b) { return a.n - b.n; }); return { tried: got, winner: win(got), error: broken }; });
    }
    var cmd = String(o.cmd || "").trim(), build = quickStart(o.lang, String(o.build || "").trim()), t0 = Date.now(), dt = timeouts(o.lang, lineCount(nf.files));
    if (!onWire() || LANGS.indexOf(o.lang) < 0 || !cmd) return each();
    var rt = clampInt(o.timeoutS, 1, 600, dt.run), bt = clampInt(o.buildTimeoutS, 5, 1200, dt.build), mem = clampInt(o.memMB, 32, 4096, 512), width = Math.min(pairOf(o.lang) === "scripts" ? 4 : 2, sets.length);   /* half the room, so that the other side of a duel has the other half */
    var auditId = "sandbox-" + Date.now().toString(36) + "-" + randomKey().slice(0, 8), end = {};
    return Promise.all([sha256Hex(cmd), build ? sha256Hex(build) : ""]).then(function (h) {
      return auditEvent({ kind: "sandbox-start", runId: auditId, language: o.lang, fileCount: nf.files.length, tries: sets.length, lines: lineCount(nf.files), hasBuild: !!build, commandHash: h[0], buildHash: h[1], timeoutS: rt, buildTimeoutS: bt, memMB: mem });
    }).then(function (saved) {
      if (!saved.ok) return none("Sandbox was not started because its audit event could not be persisted: " + (saved.error || "unknown audit error"));
      return session(function () {
        var lim = ceiling(mem);
        return prove(newId(), randomKey(), { files: nf.files, tries: sets, build: build, cmd: cmd, buildS: bt, runS: rt, memMB: lim, buildMemMB: Math.max(lim, BUILD_MEM[o.lang] || 768), outCap: OUT_CAP, errCap: 900, want: want, judge: true, atOnce: width },
          (Math.ceil(sets.length / width) * (bt + rt) + 90) * 1000, stop);
      }, mem * width, stop, o.lang, width).then(function (got) {
        end = got || [];
        if (!got) return each();
        var bad = got.filter(function (r) { return r.error; })[0]; if (bad) return none(bad.error);
        /* a long output comes back shortened. Where it goes wrong is in what came, or that one version runs once more alone */
        var p = Promise.resolve();
        got.forEach(function (r, k) {
          if (r.pass || !r.cut || r.phase !== "run") return;
          var seen = r.out.slice(0, r.out.lastIndexOf("\n") + 1);
          if (want != null && seen && want.slice(0, seen.length) !== seen) { r.out = seen; r.cut = false; return; }
          if (r.outBytes > OUT_CAP) return;   /* alone it would come back cut too */
          p = p.then(function () { return typeof stop === "function" && stop() ? null : one(r.n).then(function (x) { if (!x.error) got[k] = x; }); });
        });
        return p.then(function () { return { tried: got, winner: win(got), error: "" }; });
      }, function (e) { return none(String(e && e.message || e)); });
    }).then(function (r) {
      return auditEvent({ kind: "sandbox-finish", runId: auditId, language: o.lang, ok: r.winner >= 0, phase: "tries", exit: null, tries: end.length || 0, timedOut: false, durationMs: Date.now() - t0, errorHash: "" }).then(function () { return r; });
    });
  }

  /* fixed files for every file of the case: what the fix returned, else the broken text (a fix may skip unchanged files) */
  function caseFiles(caseObj, fixedFiles) {
    var byPath = Object.create(null); (fixedFiles || []).forEach(function (f) { if (f && f.path != null) byPath[String(f.path)] = String(f.text == null ? "" : f.text); });
    return (caseObj.files || []).map(function (f) { return { path: f.path, text: f.path in byPath ? byPath[f.path] : String(f.broken == null ? "" : f.broken) }; });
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
    run: run, runTries: runTries, verify: verify, keep: keep, installed: installed, tools: tools, timeouts: timeouts,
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
    var tool = String((r.phase === "build" ? o.build : o.cmd) || "").trim().replace(/^(?:[A-Za-z_]\w*=\S*\s+)+/, "").split(/\s+/)[0];
    return (r.exit === 127 || r.exit === 126) && tool && new RegExp("(^|\\W)" + tool.replace(/[^\w]/g, "\\$&") + ".*(not found|inaccessible|[Pp]ermission denied)").test(String(r.err || "")) ? tool : "";
  }
  if (W.MeridianEngines) W.MeridianEngines.answer("run", "code", function (q, ctx) {
    var byExit = q.expect == null, sig = ctx.signal, o = { lang: q.lang, files: q.files, build: q.build, cmd: q.cmd, timeoutS: q.limit, buildTimeoutS: q.buildLimit, memMB: q.memMB, cancelled: function () { return !!(sig && sig.aborted); } };
    if (sig) sig.addEventListener("abort", function () { pump(); });   /* a session that still waits in line leaves it now */
    if (Array.isArray(q.tries)) return runTries(Object.assign(o, { tries: q.tries, expect: q.expect })).then(function (a) {
      var tool = "", tried = a.tried.map(function (r) {
        var v = judge(r, String(byExit ? "" : q.expect), byExit), t = missing(r, o); tool = tool || t;
        return { n: r.n, pass: v.pass, unsure: !!(t || v.unsure), why: t ? t + " is not installed in Termux." : v.pass ? "" : v.diff, exit: r.exit, out: r.out, err: r.err, ms: r.ms, cpuMs: r.cpuMs, peakKb: r.peakKb, timedOut: r.timedOut, phase: r.phase, cut: !!r.cut };
      });
      var why = tool ? tool + " is not installed in Termux, so this was not run. Install it, then try again." : a.error;
      return { verdict: why ? "" : a.winner >= 0 ? "pass" : "fail", why: why, error: why, tried: tried, winner: a.winner, used: ["sandbox:" + q.lang],
        evidence: why ? null : { command: String(o.cmd || ""), tries: tried.length, winner: a.winner, checked: byExit ? "exit 0" : "the exact output" } };
    });
    return run(o).then(function (r) {
      var v = judge(r, String(byExit ? "" : q.expect), byExit), tool = r.error ? "" : missing(r, o);
      var why = tool ? tool + " is not installed in Termux, so this was not run. Install it, then try again." : v.pass ? "" : v.diff;
      return { verdict: tool || v.unsure ? "" : v.pass ? "pass" : "fail", why: why, exit: r.exit, out: r.out, err: r.err, ms: r.ms, timedOut: r.timedOut, phase: r.phase, cut: !!r.cut, error: r.error || (tool ? why : ""),
        used: ["sandbox:" + q.lang], evidence: r.error || tool ? null : { command: String((r.phase === "build" ? o.build : o.cmd) || ""), exit: r.exit, ms: r.ms, checked: byExit ? "exit 0" : "the exact output" }, warning: r.auditWarning || "" };
    });
  });
  if (W.MeridianEngines) W.MeridianEngines.answer("run", "tools", function (q) {
    return readTools(q.fresh === true).then(function (t) { var o = {}; LANGS.forEach(function (k) { o[k] = !!t.langs[k]; }); return { verdict: "read", langs: o, versions: Object.assign({}, t.versions) }; });
  });
  if (W.MeridianEngines) W.MeridianEngines.answer("run", "keep", function (q) {
    return keep(q["case"], q.files, q.model).then(function (r) { return { verdict: r.ok ? "kept" : "", path: r.path || "", episode: r.episode || "", trust: r.episode ? r.core : "", why: r.error || (r.episode ? "" : r.core || "") , core: r.core || "" }; });
  });
  /* the fix audit's oldest rows go to Termux through this runner (fixer/audit keeps no runner of its own) */
  if (W.MeridianFixAudit) W.MeridianFixAudit.archiveWith(function (cmd, maxMs) { return runJob(cmd, maxMs).catch(function () { return null; }); });
})(typeof window !== "undefined" ? window : globalThis);
