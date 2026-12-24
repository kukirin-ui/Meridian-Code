/* MERIDIAN_REPRO  meridian-repro.js: Parallel's Repro Lab (3.0.00; 3.0.13 adds what to expect, timeouts, file checks, full
   logs, a stop per problem, a recheck you can pause, proof for exports and replays in the Sandbox).

   Every problem as a package that can be run again, on this phone, at any time:
     capture    the files, the exact commands, what came out (exit code, output, time) and the environment (Android, Termux,
                the tools the commands use, the environment's names and values with secrets left out), each file's SHA-256.
                Kept in Termux at ~/meridian-repro/<id>/, any size; an index here. The files are checked first (refused
                paths, missing, folders, unreadable, too big), and each one is reported.
     expect     what the owner says should happen: "fail" (the default: a failure kept to be fixed) or "pass" (commands that
                should work, kept to see that they keep working). Never guessed from the exit code alone.
     signature  the failure's fingerprint: the exit code and the first error line with paths, numbers and addresses taken
                out, so "the same failure" survives a new temp path or line number
     replay     the package in a fresh folder: the same failure, gone, a different one; for "pass": passes or regressed.
                A failure that was fixed and comes back is "regressed". Every run's whole output goes to a log in the
                package (logs/, the newest 10 kept); the page keeps the end of it.
     sandbox    the same replay in Parallel's Sandbox (meridian-sandbox.js): a wiped folder, ulimits and a timeout, stdin
                closed; not a network jail. A problem that no longer fails there is proven; Core still writes its card.
     minimize   ddmin (Zeller's delta debugging), no model: the smallest set of lines that still gives the same failure,
                one real run per try, every try remembered so none runs twice; each problem can be stopped on its own,
                and the best found so far is kept
     recheck    after an update (Termux packages or tools changed: the environment's fingerprint moved), every kept problem is
                run again: what got fixed by itself, what still fails, what fails differently, what regressed. It can be
                paused and cancelled between problems; what was rechecked stays rechecked.
     export     one .tar.gz in Downloads (or in ~/meridian-repro when storage is not set up), tested with gzip -t, with its
                size, its SHA-256, its file count and its manifest checked
   Models are optional: the main model reads the minimized case (a few lines instead of hundreds) and proposes a cause; a fix
   recipe goes through the Recipe Compiler. A recipe that makes the replay stop failing is linked to the problem.
   Knowledge goes to Core only (MeridianMind.put, and knowledge.outcome for how a run ended); what was found goes to the family's event log
   (MeridianBus evr.log). Output is masked for secrets with the training traces' masks (MeridianTrace.mask).

   3.0.1.4 (the evidence protocol):
     secrets    one sanitizer for the family (shared/web/meridian-secrets.js): the same rules run in Termux as a sed script
                between the commands and the disk log, the tee and the runner's answer, so a raw secret never lands in a log;
                the page masks again before a signature, a card, the family log, the manifest, an export or the screen.
                Without a working sed no log is kept (fail closed). An export names the package files that hold a secret.
     result     three states: pass, fail, unresolved. A timeout, a runner that did not answer, a step that did not finish or
                a Sandbox error is unresolved, never a pass and never a new failure; nothing is stamped checked on it.
     card       one card a problem, id "repro-<problem id>", changed in place in Core (Mind.put with an id the app owns);
                a deleted problem's card is retired in Core (restorable for 90 days), never silently removed.
     proven     an evidence protocol, not one Sandbox pass (ClusterFuzz's fixed-testcase check, made stricter): the
                failure was recorded by a resolved run; something changed since (a linked recipe or a new environment);
                then PROOF_RUNS resolved Sandbox runs and one Termux run all pass. Core gets an outcome with scope
                "sandbox", so the card is OBSERVED at most, never phone-VERIFIED (LibCards' rule for Sandbox passes).
     minimize   only a problem whose failure reproduces now (one baseline run gives the same signature); an unresolved try
                is "?" in Zeller's ddmin: not a failure, not remembered, and the run stops when the runner keeps failing.
     models     the likely cause asks Chat's model through MeridianCodegen.ask on the Fixer's adapter slot (the language's
                code slot or fixer-shell), with Core's proven fixes, verified examples and the Reasoner as context; an
                empty or failed answer is an error, never an empty "cause". The answer is a hypothesis, never knowledge.
     survival   Core's Survival Mode (tlm.health): STORAGE_CRITICAL stops what writes much (capture, minimize, proof,
                export); a Core write Core does not take waits in a small queue and goes again later.
   3.0.1.4 (training data and Android Lab):
     evidence   evidenceOf(id): one proven problem's evidence as Repro keeps it (the failing run's exit code, output and error
                line, now kept in failedAt; the commands, the files, the recipe, the environment before and at the proof, the
                proof's runs and the trust Core answered to it). meridian-repro-train.js turns it into the training JSONL
                (meridian.repro.training.v1); writeTraining writes that file through the same Termux mask (fail closed).
     workflow   workflow(id), recheck(id), stateOf(verdict): Card, Replay, Recheck, Minimize, Prove, Evidence, Export with
                Repro's own prerequisites, and one PASS / FAIL / UNRESOLVED word a verdict, for Android Lab's Repro pane. */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("repro", function () { return window.MeridianRepro; });
(function (W) {
  "use strict";
  if (W.MeridianRepro) return;
  /* CHUNK: characters per upload job. READ: bytes per read; its base64 (4/3 larger) must fit the quiet runner's 24 000-character
     answer, which keeps only the end of longer output. FILE_MAX / ALL_MAX: what one capture reads from the home folder (each
     READ bytes are one Termux job). TAIL: the end of a run's output the runner brings back; LOGS: logs kept per problem;
     LOG_VIEW: the end of a log the page reads */
  var KEY = "m-repro", ROOT = "$HOME/meridian-repro", CHUNK = 60000, READ = 16000;
  var FILE_MAX = 1048576, ALL_MAX = 4194304, TAIL = 12000, LOGS = 10, LOG_VIEW = 262144;
  /* PROOF_RUNS: resolved Sandbox passes the proof needs (plus one in Termux); MINDQ: Core writes waiting (Survival Mode,
     no answer); UNRESOLVED_MAX: unresolved tries in a row that stop a minimize (the runner is gone, not the failure) */
  var PROOF_RUNS = 3, MINDQ = "m-repro-mindq", MINDQ_MAX = 60, UNRESOLVED_MAX = 3;

  function index() { try { return JSON.parse(W.localStorage.getItem(KEY) || "[]") || []; } catch (e) { return []; } }
  function keep(list) { try { W.localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { } }
  function put(b) { var l = index().filter(function (x) { return x.id !== b.id; }); l.unshift(meta(b)); keep(l); return b; }
  function meta(b) { var m = {}; Object.keys(b).forEach(function (k) { if (k !== "files" && k !== "work") m[k] = b[k]; }); return m; }
  function get(rid) { return index().filter(function (b) { return b.id === rid; })[0] || null; }
  function one(idOrB) { return typeof idOrB === "string" ? get(idOrB) : idOrB || null; }
  function sq(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; }
  function b64(s) { return btoa(unescape(encodeURIComponent(String(s)))); }
  /* bytes (one character each) to text: a read that starts or ends inside a character keeps the rest of the text */
  function utf8(bin) {
    try { if (typeof TextDecoder === "function") { var u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new TextDecoder("utf-8").decode(u); } } catch (e) { }
    try { return decodeURIComponent(escape(bin)); } catch (e2) { return bin; }
  }
  function okPath(p) { p = String(p || ""); return p.length > 0 && p.length < 240 && p.charAt(0) !== "/" && p.indexOf("..") < 0 && /^[A-Za-z0-9._\/ -]+$/.test(p); }
  function secsOf(s) { var n = Math.round(Number(s)); return isFinite(n) && n > 0 ? Math.min(3600, Math.max(5, n)) : 120; }
  function expectOf(e) { return e === "pass" ? "pass" : "fail"; }
  function kb(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : n >= 1024 ? Math.round(n / 1024) + " KB" : n + " bytes"; }
  /* secrets out of what is kept, shown or sent to a model: the family's sanitizer (meridian-secrets.js); the training traces'
     masks only when it is not loaded */
  function clean(t) {
    var s = String(t == null ? "" : t), S = W.MeridianSecrets, T = W.MeridianTrace;
    try { if (S && typeof S.mask === "function") return S.mask(s); if (T && typeof T.mask === "function") return T.mask(s); } catch (e) { }
    return s;
  }
  function cleanDeep(v) { var S = W.MeridianSecrets; try { if (S && typeof S.deep === "function") return S.deep(v); } catch (e) { } return JSON.parse(clean(JSON.stringify(v))); }
  /* the same rules for Termux: a sed script written next to the packages, used only when sed takes it ("" = no mask there) */
  function maskSh() {
    var S = W.MeridianSecrets; if (!S || typeof S.sed !== "function") return "M=\"\"\n";
    return "M=\"" + ROOT + "/.mask.sed\"; mkdir -p \"" + ROOT + "\"; printf %s " + sq(b64(S.sed())) + " | base64 -d > \"$M\"\n"
      + "printf 'x\\n' | sed -E -f \"$M\" >/dev/null 2>&1 || M=\"\"\n";
  }
  /* the family's event log (evr.log, kept by Core): Chat, Core and NullCloud see what Repro Lab found */
  function tell(what, level) { try { if (W.MeridianBus && typeof MeridianBus.log === "function") MeridianBus.log(clean("Repro Lab: " + what), level || "info"); } catch (e) { } }
  /* Core's Survival Mode as Core published it (tlm.health); "" without Core */
  function survival() { try { var e = W.MeridianBus && MeridianBus.read("tlm.health"), d = e && e.data; return d && d.state ? String(d.state) : ""; } catch (x) { return ""; } }
  function heavyRefused() { return survival() === "STORAGE_CRITICAL" ? "Core says storage is critical (Survival Mode): this would write to the phone's storage, so it waits until there is room." : ""; }
  /* the Caretaker's moment (tlm.care), as AutoFeed reads it: a game in front or a busy phone */
  function careBusy() { try { var e = W.MeridianBus && MeridianBus.read("tlm.care"), d = e && e.data; return !!d && (d.focus === "gaming" || Number(d.load) >= 0.8); } catch (x) { return false; } }

  /* ---------------------------------------------------------------- the runner: Termux, with markers of its own */
  var RUN = null;
  function termux(script) {
    return new Promise(function (res) {
      var f = RUN && RUN.termux; if (typeof f !== "function") { res(null); return; }
      try { f(script, function (o) { res(o == null ? null : String(o)); }); } catch (e) { res(null); }
    });
  }
  function between(out, a, b) { var i = out.indexOf(a), j = out.indexOf(b, i + a.length); return i < 0 || j < 0 ? null : out.slice(i + a.length, j); }

  /* ---------------------------------------------------------------- the failure's fingerprint */
  var ERR = /(error|fatal|panic|traceback|exception|undefined reference|not found|segmentation|failed|cannot|no such|denied|abort)/i;
  function norm(l) {
    return String(l).toLowerCase().replace(/(?<![\w.~-])(?:[\w.~-]+)?\/[^\s:'"]+/g, "<path>").replace(/0x[0-9a-f]+/g, "<addr>").replace(/\b\d+(\.\d+)*\b/g, "<n>")
      .replace(/'[^']*'|"[^"]*"/g, function (q) { return q.length > 40 ? "<str>" : q; }).replace(/\s+/g, " ").trim();
  }
  /* the line a signature is made from: the first error line, else the last line (masked, not normalized) */
  function errorLine(out) {
    var lines = clean(out).split("\n").map(function (l) { return l.trim(); }).filter(Boolean);
    /* a Python traceback names the error on its last line ("ZeroDivisionError: division by zero"); its first line
       ("Traceback (most recent call last):") is the same for every crash, so it is no fingerprint */
    if (lines.some(function (l) { return /^Traceback \(most recent call last\):?$/.test(l); })) {
      var ex = lines.filter(function (l) { return /^[A-Za-z_][\w.]*(Error|Exception|Exit|Interrupt|Warning)\b(:|$)/.test(l); });
      if (ex.length) return ex[ex.length - 1];
    }
    return lines.filter(function (l) { return ERR.test(l); })[0] || lines[lines.length - 1] || "";
  }
  function signature(code, out) { return String(code) + "|" + norm(errorLine(out)); }

  /* ---------------------------------------------------------------- the environment */
  var ENV_SH = [
    'echo "android=$(getprop ro.build.version.release 2>/dev/null)/$(getprop ro.build.version.sdk 2>/dev/null)"',
    'echo "model=$(getprop ro.product.model 2>/dev/null)"', 'echo "kernel=$(uname -r)"', 'echo "termux=${TERMUX_VERSION:-}"',
    'echo "pkgs=$(dpkg-query -W -f "${Package}=${Version}\\n" 2>/dev/null | sha256sum | cut -c1-16)"',
    /* names and values, with anything that looks like a secret left out */
    'env | grep -vE "(KEY|TOKEN|SECRET|PASS|AUTH|COOKIE|CRED)" | grep -E "^(PATH|PREFIX|HOME|LANG|LD_LIBRARY_PATH|SHELL|TMPDIR|TERMUX_[A-Z_]+)=" | sed "s/^/env:/"'
  ].join("\n");
  function toolsOf(cmds) {   /* the first word of each command, and what it says its version is */
    var seen = {}; (cmds || []).forEach(function (c) { var w = String(c).trim().split(/\s+/)[0]; if (/^[A-Za-z0-9_+.-]+$/.test(w) && !/^(cd|echo|export|set|true|false|test|\[)$/.test(w)) seen[w] = 1; });
    return Object.keys(seen);
  }
  function envOf(cmds) {
    var tl = toolsOf(cmds).map(function (t) { return 'echo "tool:' + t + '=$( (' + t + ' --version 2>&1 || ' + t + ' -V 2>&1) | head -n1)"'; }).join("\n");
    return termux("echo __ENV\n" + ENV_SH + "\n" + tl + "\necho __END").then(function (o) {
      var b = o == null ? null : between(o, "__ENV", "__END"), e = { at: Date.now(), tools: {}, env: {} };
      if (b == null) return null;
      b.split("\n").forEach(function (l) {
        var m = l.match(/^(tool|env):([^=]+)=(.*)$/); if (m) { (m[1] === "tool" ? e.tools : e.env)[m[2]] = clean(m[3].trim()).slice(0, 200); return; }
        var k = l.match(/^(\w+)=(.*)$/); if (k) e[k[1]] = k[2].trim();
      });
      e.hash = [e.android, e.kernel, e.termux, e.pkgs].join("|");
      return e;
    });
  }

  /* ---------------------------------------------------------------- files on disk, in parts of any size */
  /* a file path inside a package folder, quoted for the shell (the folder may start with $HOME, which must expand) */
  function fp(dir, path) { return "\"" + dir + "/" + String(path).replace(/(["\\$`])/g, "\\$1") + "\""; }
  function writeFiles(dir, files) {
    var jobs = [], cur = "mkdir -p \"" + dir + "\"\n";
    var flush = function () { if (cur) { jobs.push(cur); cur = ""; } };
    files.forEach(function (f) {
      var data = b64(f.text), dst = fp(dir, f.path), tmp = fp(dir, f.path + ".b64");
      cur += "mkdir -p \"$(dirname " + dst + ")\"; : > " + tmp + "\n";
      for (var at = 0; at < data.length; at += CHUNK) { cur += "printf %s " + sq(data.slice(at, at + CHUNK)) + " >> " + tmp + "\n"; if (cur.length > CHUNK) flush(); }
      cur += "base64 -d " + tmp + " > " + dst + " && rm " + tmp + " || exit 1\n";   /* no __OK then: a file that is not there was told as written */
    });
    flush();
    return jobs.reduce(function (p, j) { return p.then(function (ok) { return ok ? termux(j + "\necho __OK").then(function (o) { return o != null && o.indexOf("__OK") >= 0; }) : false; }); }, Promise.resolve(true));
  }
  /* one file (f is a quoted shell path), from byte "from" (below 0: that many bytes before its end); the parts are joined as
     bytes and read as UTF-8 once, so a character split between two parts stays whole */
  function readOne(f, from) {
    return termux("echo __S; wc -c < " + f + "; echo __E").then(function (o) {
      var size = Number(String(between(o || "", "__S", "__E") || "").trim()) || 0, parts = [];
      var start = from < 0 ? Math.max(0, size + from) : Math.min(size, from || 0);
      var next = function (off) {
        if (off >= size) return { text: utf8(parts.join("")), size: size, from: start };
        return termux("echo __S; tail -c +" + (off + 1) + " " + f + " | head -c " + READ + " | base64 -w0; echo; echo __E").then(function (o2) {
          var s = String(between(o2 || "", "__S", "__E") || "").replace(/\s+/g, "");
          try { parts.push(atob(s)); } catch (e) { parts.push(""); }
          return next(off + READ);
        });
      };
      return next(start);
    });
  }
  function readFiles(dir, paths) {
    return paths.reduce(function (p, path) {
      return p.then(function (acc) { return readOne(fp(dir, path), 0).then(function (r) { acc.push({ path: path, text: r.text }); return acc; }); });
    }, Promise.resolve([]));
  }

  /* ---------------------------------------------------------------- the files a capture reads: checked, and a folder to pick from */
  function normPath(p) { return String(p || "").trim().replace(/^~\//, "").replace(/^(\.\/)+/, "").replace(/\/{2,}/g, "/"); }
  function refusal(p) {
    if (p.charAt(0) === "/") return "an absolute path: give it from your home folder";
    if (p.indexOf("..") >= 0) return "“..” is not allowed";
    if (p.length >= 240) return "the path is too long";
    return "only letters, digits, spaces and . _ - / can be in a path";
  }
  /* { ok, rows: [{ path, ok, why, size }], total }: every path before anything is read, so each problem shows on its own row */
  function checkPaths(paths) {
    var seen = {}, rows = [], ask = [];
    (paths || []).forEach(function (raw) {
      var p = normPath(raw); if (!p || seen[p]) return; seen[p] = 1;
      var row = { path: p, ok: false, why: "", size: 0 }; rows.push(row);
      if (!okPath(p)) row.why = refusal(p); else ask.push(row);
    });
    var done = function (total) {
      var ok = rows.length > 0 && rows.every(function (r) { return r.ok; });
      return { ok: ok && total <= ALL_MAX, rows: rows, total: total, why: total > ALL_MAX ? "Together the files are " + kb(total) + "; a problem keeps at most " + kb(ALL_MAX) + "." : "" };
    };
    if (!ask.length) return Promise.resolve(done(0));
    var sh = ask.map(function (r, i) {
      return "f=" + fp("$HOME", r.path) + "; if [ ! -e \"$f\" ]; then echo __C" + i + "=missing; elif [ -d \"$f\" ]; then echo __C" + i + "=dir; elif [ ! -r \"$f\" ]; then echo __C" + i + "=denied; else echo \"__C" + i + "=ok $(wc -c < \"$f\" | tr -d ' ')\"; fi";
    }).join("\n");
    return termux("echo __S\n" + sh + "\necho __E").then(function (o) {
      var b = o == null ? null : between(o, "__S", "__E"), total = 0;
      ask.forEach(function (r, i) {
        var m = b == null ? null : b.match(new RegExp("__C" + i + "=(\\w+)(?: (\\d+))?"));
        if (!m) r.why = "Termux did not answer";
        else if (m[1] === "missing") r.why = "not found in your home folder";
        else if (m[1] === "dir") r.why = "a folder: list the files in it";
        else if (m[1] === "denied") r.why = "not readable";
        else { r.size = Number(m[2]) || 0; if (r.size > FILE_MAX) r.why = kb(r.size) + ", more than the " + kb(FILE_MAX) + " a file may have"; else { r.ok = true; total += r.size; } }
      });
      return done(total);
    });
  }
  /* one folder of the home folder: { ok, dir, items: [{ name, path, dir, size, ok }], more } (folders first, then by name) */
  function browse(dir) {
    var d = normPath(dir).replace(/\/+$/, "");
    if (d && !okPath(d)) return Promise.resolve({ ok: false, dir: d, items: [], why: "That folder's name has characters a path here cannot have." });
    var at = d ? fp("$HOME", d) : "\"$HOME\"";
    return termux("cd " + at + " 2>/dev/null || { echo __NODIR; exit 0; }\necho __S\nfor f in * .[!.]*; do [ -e \"$f\" ] || continue; if [ -d \"$f\" ]; then printf 'd\\t\\t%s\\n' \"$f\"; else printf 'f\\t%s\\t%s\\n' \"$(wc -c < \"$f\" 2>/dev/null | tr -d ' ')\" \"$f\"; fi; done | head -n 401\necho __E").then(function (o) {
      if (o == null) return { ok: false, dir: d, items: [], why: "Termux did not answer." };
      if (o.indexOf("__NODIR") >= 0) return { ok: false, dir: d, items: [], why: "There is no such folder." };
      var items = String(between(o, "__S", "__E") || "").split("\n").filter(Boolean).map(function (l) {
        var c = l.split("\t"), name = c.slice(2).join("\t"), path = (d ? d + "/" : "") + name;
        return { name: name, path: path, dir: c[0] === "d", size: Number(c[1]) || 0, ok: okPath(path) };
      });
      items.sort(function (a, b) { return a.dir !== b.dir ? (a.dir ? -1 : 1) : a.name.localeCompare(b.name); });
      return { ok: true, dir: d, items: items.slice(0, 400), more: items.length > 400 };
    });
  }

  /* ---------------------------------------------------------------- one run of a package */
  /* the runner's markers out of what a person reads */
  function tidy(b) { return String(b).replace(/\n?__STEP \d+\n/g, "\n").replace(/__RC=-?\d+\n?/g, "").replace(/__STOP\n?/g, "").replace(/__NOMASK\n?/g, "").replace(/__DONE\n?/g, "").trim(); }
  function logName(kind) { return new Date().toISOString().replace(/[-:]/g, "").replace("Z", "") + "-" + Math.random().toString(36).slice(2, 5) + "-" + kind + ".log"; }
  /* log: { dir, name } to keep the whole output there (the newest LOGS kept), or null (the minimizer's many tries) */
  /* one run: { state: "pass" | "fail" | "unresolved", code, out, ms, sig, cut, log, why }. Unresolved: the runner did not
     answer, the folder could not be entered, a step did not finish (no exit code for it) or a step ran out of time
     (timeout's 124): what the commands would have done is not known, so it is neither a pass nor a failure. The output
     goes through the sed mask before the tee, the disk log and the answer; with no working sed, no log is kept. */
  function runIn(dir, cmds, secs, log) {
    var t = secsOf(secs), script = "cd \"" + dir + "\" || exit 99\n";
    cmds.forEach(function (c, i) { script += "printf '\\n__STEP " + i + "\\n'; timeout " + t + " sh -c " + sq(c) + " 2>&1; rc=$?; echo \"__RC=$rc\"; [ $rc -ne 0 ] && { echo __STOP; exit 0; }\n"; });
    script += "echo __DONE\n";   /* every step finished with 0: the end marker survives the tail, the early __RC lines may not */
    var lf = log ? fp(log.dir, log.name) : "", t0 = Date.now();
    var job = maskSh() + "echo __R\n"
      + "if [ -n \"$M\" ]; then\n" + (log ? "mkdir -p \"" + log.dir + "\"\n( " + script + " ) 2>&1 | sed -E -f \"$M\" | tee " + lf + " | tail -c " + TAIL : "( " + script + " ) 2>&1 | sed -E -f \"$M\" | tail -c " + TAIL)
      + "\nelse\necho __NOMASK\n( " + script + " ) 2>&1 | tail -c " + TAIL + "\nfi\necho __Z";
    if (log) job += "\n[ -f " + lf + " ] && echo \"__LOG=$(wc -c < " + lf + " | tr -d ' ')\"\nls -1t \"" + log.dir + "\"/*.log 2>/dev/null | tail -n +" + (LOGS + 1) + " | while IFS= read -r f; do rm -f \"$f\"; done";
    return termux(job).then(function (o) {
      var b = o == null ? null : between(o, "__R", "__Z");
      if (b == null) return { state: "unresolved", why: o == null ? "Termux did not answer" : "the run's answer was cut off", code: null, out: clean(o || "").slice(-2000), ms: Date.now() - t0, sig: "", cut: false, log: null };
      var rcs = b.match(/__RC=(-?\d+)/g) || [], code = rcs.length ? Number(rcs[rcs.length - 1].slice(5)) : null;
      var nomask = b.indexOf("__NOMASK") >= 0, out = clean(tidy(b)), bytes = log && !nomask ? Number((o.match(/__LOG=(\d+)/) || [])[1]) || 0 : 0;
      var r = { code: code, out: out, ms: Date.now() - t0, cut: log && !nomask ? bytes > TAIL : b.length >= TAIL, log: log && !nomask && bytes ? { name: log.name, bytes: bytes } : null, masked: !nomask };
      var finished = code != null && (code !== 0 ? /__STOP/.test(b) : /__DONE/.test(b));
      if (!finished) { r.state = "unresolved"; r.why = code == null ? "no step finished (the folder or the shell did not start)" : "a step did not finish"; r.sig = ""; return r; }
      if (code === 124) { r.state = "unresolved"; r.why = "a step ran out of its " + t + " s"; r.sig = ""; r.timedOut = true; return r; }
      r.state = code === 0 ? "pass" : "fail"; r.sig = signature(code, out);
      return r;
    });
  }
  function replayWith(b, files, cmds, log) {
    var dir = ROOT + "/" + b.id + "/work-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    return writeFiles(dir, files).then(function (ok) {
      if (!ok) return { state: "unresolved", why: "Termux did not take the files", code: null, out: "", ms: 0, sig: "", cut: false, log: null };
      return runIn(dir, cmds || b.cmds, b.secs, log).then(function (r) { return termux("rm -rf \"" + dir + "\"").then(function () { return r; }); });
    });
  }
  function logsOf(b, kind) { return { dir: ROOT + "/" + b.id + "/logs", name: logName(kind) }; }

  /* ---------------------------------------------------------------- what a run means, by what the owner said to expect */
  function classify(expect, code) { return expectOf(expect) === "pass" ? (code === 0 ? "passing" : "failing") : (code === 0 ? "no-failure" : "failing"); }
  function verdictOf(b, r) {
    if (!r || r.state === "unresolved") return "unresolved";
    if (expectOf(b.expect) === "pass") return r.code === 0 ? "passes" : "regressed";
    if (b.status === "no-failure" || b.status === "unresolved" || !b.sig) return r.code === 0 ? "not-reproduced" : "reproduced";
    if (r.sig === b.sig) return b.status === "fixed" ? "regressed" : "same";
    return r.code === 0 ? "gone" : "different";
  }
  var AFTER = { same: "failing", regressed: "failing", reproduced: "failing", gone: "fixed", passes: "passing", different: "changed", "not-reproduced": "no-failure" };
  function evidence(r, via) { return { state: r.state, code: r.code, out: clean(r.out).slice(-4000), ms: r.ms, cut: !!r.cut, log: r.log || null, via: via, why: r.why || "" }; }
  function settle(b, r, via) {
    var verdict = verdictOf(b, r), was = b.status;
    b.history = (b.history || []).concat([{ at: Date.now(), verdict: verdict, sig: r.sig || "", code: r.code, ms: r.ms, via: via, env: b.envNow || "", log: r.log ? r.log.name : "", why: r.why || "" }]).slice(-40);
    b.last = evidence(r, via);
    if (verdict === "unresolved") { put(b); return { verdict: verdict, run: r, bundle: b, via: via, why: r.why || "" }; }
    if (verdict === "reproduced") b.sig = r.sig;   /* the failure it shows now is the one kept */
    if (r.code !== 0) { b.failSig = r.sig; b.failedAt = { at: Date.now(), env: b.envNow || (b.env && b.env.hash) || "", sig: r.sig, code: r.code, via: via, out: clean(r.out).slice(-4000) }; }
    b.status = AFTER[verdict];
    /* 3.0.1.4: one pass is not proof (prove() is); a regression takes a proof back and tells Core with evidence */
    if (verdict === "regressed" && b.proven) { b.proven = null; outcome(b, 0, "regressed: " + r.sig, via === "sandbox" ? "sandbox" : ""); }
    put(b);
    if (b.status !== was) {
      if (verdict === "regressed") tell("“" + b.title + "” fails again (" + b.sig + ")", "warn");
      else if (b.status === "fixed" || b.status === "passing") tell("“" + b.title + "” no longer fails" + (via === "sandbox" ? " in the Sandbox" : ""));
      toMind(b);
    }
    return { verdict: verdict, run: r, bundle: b, via: via };
  }

  /* ---------------------------------------------------------------- capture */
  function capture(o) {
    var refused = heavyRefused(); if (refused) return Promise.resolve({ ok: false, why: refused });
    var files = (o.files || []).filter(function (f) { return okPath(f.path); }).map(function (f) { return { path: f.path, text: String(f.text || "") }; });
    var cmds = (o.cmds || []).map(String).filter(function (c) { return c.trim(); });
    if (!cmds.length) return Promise.resolve({ ok: false, why: "A problem needs at least one command that shows it." });
    var b = { id: "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), title: clean(String(o.title || cmds[0]).trim()).slice(0, 120) || clean(cmds[0]).slice(0, 120), source: o.source || "hand", at: Date.now(),
      cmds: cmds, secs: secsOf(o.secs), expect: expectOf(o.expect), paths: files.map(function (f) { return f.path; }), lines: files.reduce(function (n, f) { return n + f.text.split("\n").length; }, 0), history: [] };
    var dir = ROOT + "/" + b.id;
    return Promise.all(files.map(function (f) { return sha256(f.text); })).then(function (hs) {
      b.sha = {}; files.forEach(function (f, i) { b.sha[f.path] = hs[i]; });
      return writeFiles(dir + "/files", files);
    }).then(function (ok) {
      if (!ok) return { ok: false, why: "Termux did not take the files." };
      return envOf(cmds).then(function (env) {
        b.env = env;
        return replayWith(b, files, null, logsOf(b, "capture")).then(function (r) {
          if (r.state === "unresolved" && r.code == null && !r.log && /did not (answer|take)/.test(r.why || "")) return { ok: false, why: "Termux did not run the commands." };
          b.observed = evidence(r, "termux");
          /* an unresolved first run is kept as such: no signature, nothing to minimize or prove until a run resolves */
          if (r.state === "unresolved") { b.sig = ""; b.status = "unresolved"; }
          else { b.sig = r.sig; b.status = classify(b.expect, r.code); if (r.code !== 0) { b.failSig = r.sig; b.failedAt = { at: Date.now(), env: env ? env.hash : "", sig: r.sig, code: r.code, via: "termux", out: clean(r.out).slice(-4000) }; } }
          return manifest(b).then(function () {
            put(b); toMind(b);
            tell("kept “" + b.title + "” (" + (b.status === "failing" ? "fails: " + b.sig : b.status === "unresolved" ? "unresolved: " + (r.why || "") : b.status) + ")", b.status === "failing" ? "warn" : "info");
            return { ok: true, bundle: b };
          });
        });
      });
    });
  }
  function manifest(b) {
    /* masked: the manifest goes into exports (the commands run from the page's own index, never from here) */
    return termux("printf %s " + sq(b64(JSON.stringify(cleanDeep(meta(b)), null, 1))) + " | base64 -d > \"" + ROOT + "/" + b.id + "/manifest.json\"; printf %s " + sq(b64(clean((b.observed || {}).out || ""))) + " | base64 -d > \"" + ROOT + "/" + b.id + "/observed.txt\"; echo __OK");
  }
  function sha256(text) {
    try { if (W.crypto && crypto.subtle) return crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)).then(function (d) { return Array.prototype.map.call(new Uint8Array(d), function (x) { return ("0" + x.toString(16)).slice(-2); }).join(""); }); } catch (e) { }
    return Promise.resolve("");
  }
  /* ---------------------------------------------------------------- Core: one card a problem, and outcomes with evidence */
  function cardId(b) { return "repro-" + b.id; }
  function mindq() { try { return JSON.parse(W.localStorage.getItem(MINDQ) || "[]") || []; } catch (e) { return []; } }
  function keepq(q) { try { W.localStorage.setItem(MINDQ, JSON.stringify(q.slice(-MINDQ_MAX))); } catch (e) { } }
  function mindOn() { try { return !!(W.MeridianMind && MeridianMind.available()); } catch (e) { return false; } }
  function waits(r) { return !r || r.ok === false && /Survival Mode|did not answer|not installed/i.test(String(r.why || "")); }
  function later(op, rec) {
    var q = mindq().filter(function (x) { return !(op === "put" && x.op === "put" && x.rec.id === rec.id); }); q.push({ op: op, rec: rec, at: Date.now() }); keepq(q);
  }
  /* one card to Core; one Core did not take (Survival Mode, no answer) waits in the queue, the newest per card kept */
  function send(rec) {
    var r = null;
    if (mindOn() && survival() !== "RECOVERY") { try { r = MeridianMind.put(rec); } catch (e) { r = null; } }
    if (!waits(r)) return r;   /* taken, or refused for a reason: not retried */
    if (!W.MeridianMind) return r;   /* standalone: no Core at all, nothing to queue */
    later("put", rec);
    return { ok: false, queued: true, why: r ? r.why : "Core did not answer" };
  }
  /* how a run ended (knowledge.outcome) -> Promise of { ok, trust, queued, why }. While this problem's own card still waits
     for Core, its outcome waits behind it here: Core raises the trust only of a card it already has */
  function judged(o) {
    if (!W.MeridianMind) return Promise.resolve({ ok: false, why: "Core is not here" });
    if (!mindOn() || survival() === "RECOVERY" || o.card && mindq().some(function (x) { return x.op === "put" && x.rec.id === o.card; })) {
      later("outcome", o); return Promise.resolve({ ok: false, queued: true, why: "Core did not answer" });
    }
    return W.MeridianEngines.ask("knowledge", "outcome", o, { from: "repro" }).then(function (r) {
      return { ok: r.verdict === "kept", queued: r.verdict === "waiting", trust: r.output && r.output.trust || "", why: r.why || (r.verdict === "waiting" ? String(r.evidence || "") : "") };
    });
  }
  function flushq() {
    if (!mindOn() || survival() === "RECOVERY") return 0;
    var q = mindq(), left = [], n = 0, told = [];
    q.forEach(function (x) {
      if (x.op === "put") { var r = null; try { r = MeridianMind.put(x.rec); } catch (e) { r = null; } if (r && r.ok) n++; else if (waits(r)) left.push(x); }
      else told.push(x.rec);
    });
    keepq(left);   /* the cards still waiting stay first: judged() puts their outcomes back behind them */
    told.forEach(function (o) {
      judged(o).then(function (r) { var pb = o.action === "repro:proof" && /^repro-[a-z0-9]+$/.test(String(o.card || "")) ? get(o.card.slice(6)) : null; if (pb && pb.proven) coreSaid(pb, r); });
    });
    return n;
  }
  /* what Core answered to a proof outcome: { ok, trust (Core's word, "" when it gave none), queued, at } */
  function coreSaid(b, r) {
    /* Core's answer took a while: it goes onto the problem as it is now, and only when this is still its proof */
    var at = b && b.proven && b.proven.at; b = b && get(b.id); if (!at || !b || !b.proven || b.proven.at !== at) return;
    b.proven.core = { ok: !!(r && r.ok), trust: r && r.ok && typeof r.trust === "string" ? r.trust : "", queued: !!(r && r.queued), at: Date.now() };
    put(b);
  }
  function statusLine(b) {
    if (expectOf(b.expect) === "pass") return "Expected to pass; now " + b.status;
    return (b.sig ? "Failure " + clean(b.sig) : "No failure recorded yet") + "; now " + b.status;
  }
  /* the problem as knowledge, through Core (the only writer of cards): one card, id repro-<problem id>, changed in place */
  function toMind(b) {
    try {
      flushq();
      var rec = { id: cardId(b), kind: "card", title: clean("Problem: " + b.title), trust: "SOURCE", tags: ["repro", b.id],
        body: clean(statusLine(b) + "\nProblem id: " + b.id + "\nCommands: " + b.cmds.join(" ; ")
          + (b.minimized ? "\nMinimal case (" + b.minimized.lines + " of " + b.lines + " lines):\n" + b.minimized.excerpt : "")
          + (b.fixedBy ? "\nFixed by recipe " + b.fixedBy : "")
          + (b.proven ? "\nProven (" + b.proven.protocol + "): " + b.proven.sandbox + " Sandbox runs and " + b.proven.termux + " Termux run passed, " + new Date(b.proven.at).toISOString() + ". Measured in the Sandbox and Termux on this phone: OBSERVED, not phone-VERIFIED." : "")) };
      var r = send(rec);
      var cur = get(b.id) || b; cur.card = { id: rec.id, ok: !!(r && r.ok), queued: !!(r && r.queued), why: r && !r.ok ? String(r.why || "") : "", trust: r && r.trust || "", at: Date.now() };
      if (cur !== b) b.card = cur.card; put(cur);
      return r;
    } catch (e) { return null; }
  }
  /* an outcome on the problem's card; scope "sandbox": OBSERVED at most in Core (CardRules), never phone-VERIFIED. The
     action is one per kind (repro:proof / repro:regressed), not one per problem: the card's own arm (use:<card>) is
     per problem already, and an arm a problem only grew the mirror's arm section */
  function outcome(b, reward, ev, scope) {
    var o = { action: reward ? "repro:proof" : "repro:regressed", ctx: scope || "termux", reward: reward, evidence: clean(ev).slice(0, 200), card: cardId(b) };
    if (scope) o.scope = scope;
    return judged(o);
  }
  /* what the owner may change after a capture: the title, the timeout, what to expect. The files, the commands and the
     evidence stay as captured (a change there is a new problem) */
  function update(rid, patch) {
    var b = get(rid); if (!b) return Promise.resolve(null); patch = patch || {};
    if (patch.title != null) { var t = clean(String(patch.title).trim()).slice(0, 120); if (t) b.title = t; }
    if (patch.secs != null) b.secs = secsOf(patch.secs);
    if (patch.expect != null && expectOf(patch.expect) !== expectOf(b.expect)) { b.expect = expectOf(patch.expect); b.status = classify(b.expect, (b.last || b.observed || {}).code); }
    put(b);
    return manifest(b).then(function () { return b; });
  }
  function files(b) { return readFiles(ROOT + "/" + b.id + "/" + (b.minimized ? "minimal" : "files"), b.minimized ? b.minimized.paths : b.paths); }
  function replay(idOrB) {
    var b = one(idOrB); if (!b) return Promise.resolve(null);
    return files(b).then(function (fs) { return replayWith(b, fs, null, logsOf(b, "replay")); }).then(function (r) { return settle(b, r, "termux"); });
  }
  /* the end of one of the problem's logs (the newest when no name is given), masked */
  function readLog(idOrB, name) {
    var b = one(idOrB); if (!b) return Promise.resolve(null);
    name = name || ((b.last || b.observed || {}).log || {}).name;
    if (!/^[\w.-]+\.log$/.test(String(name || ""))) return Promise.resolve({ ok: false, why: "This run kept no log." });
    return readOne(fp(ROOT + "/" + b.id + "/logs", name), -LOG_VIEW).then(function (r) {
      if (!r.size) return { ok: false, why: "The log is gone (only the newest " + LOGS + " are kept)." };
      return { ok: true, name: name, text: clean(tidy(r.text)), bytes: r.size, from: r.from };
    });
  }

  /* ---------------------------------------------------------------- the Sandbox: the same replay, isolated as far as Termux allows */
  function sandbox(idOrB) {
    var b = one(idOrB);
    if (!b) return Promise.resolve(null);
    if (!W.MeridianEngines.has("run", "code")) return Promise.resolve({ ok: false, why: "The Sandbox is not in this app." });
    if (!(b.minimized ? b.minimized.paths : b.paths).length) return Promise.resolve({ ok: false, why: "The Sandbox runs a problem's files, and this one has none." });
    return files(b).then(function (fs) {
      return inSandbox(b, fs);
    }).then(function (s) {
      var r = sandboxRun(s);
      if (r.state === "unresolved" && (!s || s.error)) return { ok: false, verdict: "unresolved", why: "The Sandbox could not run it: " + r.why };
      var x = settle(b, r, "sandbox"); x.ok = true; return x;
    });
  }

  /* the Sandbox's answer as a run: an error or a timeout is unresolved */
  function sandboxRun(s) {
    var out = clean((String((s && s.out) || "") + (s && s.err ? "\n" + s.err : "")).trim());
    if (!s || s.error) return { state: "unresolved", why: s ? String(s.error) : "no answer", code: null, out: out, ms: s && s.ms || 0, sig: "", cut: false, log: null };
    if (s.timedOut) return { state: "unresolved", why: "the Sandbox's time ran out", code: 124, out: out, ms: s.ms, sig: "", cut: !!s.cut, log: null, timedOut: true };
    var code = Number(s.exit);
    if (!isFinite(code)) return { state: "unresolved", why: "the Sandbox gave no exit code", code: null, out: out, ms: s.ms, sig: "", cut: !!s.cut, log: null };
    return { state: code === 0 ? "pass" : "fail", code: code, out: out, ms: s.ms, sig: signature(code, out), cut: !!s.cut, log: null };
  }
  function inSandbox(b, fs) { return W.MeridianEngines.code({ lang: "bash", files: fs, cmd: b.cmds.map(function (c) { return "sh -c " + sq(c); }).join(" && "), limit: Math.min(600, secsOf(b.secs) * b.cmds.length) }, { from: "repro" }); }
  function sandboxOnce(b) {
    return files(b).then(function (fs) {
      return inSandbox(b, fs);
    }).then(sandboxRun, function (e) { return sandboxRun({ error: String(e && e.message || e) }); });
  }

  /* ---------------------------------------------------------------- proven: an evidence protocol */
  /* proofOf(b): what is missing before a proof can start ("" = nothing). For "fail" problems: a failure recorded by a resolved
     run, and a change since (a recipe linked to it, or an environment other than the one it failed in: the package's files
     never change, so only the phone around them can have fixed it). */
  function proofMissing(b, envHash) {
    if (!b) return "No such problem.";
    if (!(b.minimized ? b.minimized.paths : b.paths).length) return "The proof runs in the Sandbox, which needs the problem's files; this one has none.";
    if (expectOf(b.expect) === "pass") return "";
    var f = b.failedAt || (b.sig && b.observed && b.observed.code ? { env: b.env && b.env.hash || "", sig: b.sig } : null);
    if (!f || !f.sig) return "No resolved run has recorded this failure, so there is nothing to prove gone.";
    if (!b.fixedBy && !(envHash && f.env && envHash !== f.env)) return "Nothing changed since it failed (no recipe linked, the same Termux and packages): replaying the same files in the same place proves nothing.";
    return "";
  }
  /* prove(id, onStep): PROOF_RUNS Sandbox runs and one Termux run, all resolved and all passing. Any failure: not proven
     (the verdict is settled as usual). Any unresolved run: no verdict at all. The proof goes to Core as an outcome with
     scope "sandbox" (OBSERVED at most). */
  function prove(idOrB, onStep) {
    var b = one(idOrB);
    if (!b) return Promise.resolve({ ok: false, why: "No such problem." });
    if (!W.MeridianEngines.has("run", "code")) return Promise.resolve({ ok: false, why: "The Sandbox is not in this app." });
    var refused = heavyRefused(); if (refused) return Promise.resolve({ ok: false, why: refused });
    /* 3.0.1.4: the whole environment at proof time (not only its hash): the training record's "after" side */
    return envOf(b.cmds).then(function (envAfter) {
      var h = envAfter ? envAfter.hash : "";
      var miss = proofMissing(b, h); if (miss) return { ok: false, why: miss };
      b.envNow = h;
      var runs = [], lastRun = null, step = function (i) {
        if (i >= PROOF_RUNS + 1) return Promise.resolve();
        var via = i < PROOF_RUNS ? "sandbox" : "termux";
        var p = via === "sandbox" ? sandboxOnce(b) : files(b).then(function (fs) { return replayWith(b, fs, null, logsOf(b, "proof")); });
        return p.then(function (r) {
          runs.push({ via: via, state: r.state, code: r.code, ms: r.ms, sig: r.sig || "", why: r.why || "" }); lastRun = r;
          if (onStep) try { onStep({ done: runs.length, of: PROOF_RUNS + 1, via: via, state: r.state }); } catch (e) { }
          if (r.state !== "pass") { runs.stopWith = r; return; }
          return step(i + 1);
        });
      };
      return step(0).then(function () {
        var cur = get(b.id) || b, bad = runs.stopWith;
        cur.envNow = h;
        if (bad) {
          var x = settle(cur, bad, runs[runs.length - 1].via);
          return { ok: true, proven: false, verdict: x.verdict, runs: runs, why: bad.state === "unresolved" ? "Unresolved: " + (bad.why || "the run did not finish") + ". Nothing is decided." : "A run did not pass: " + x.verdict + "." };
        }
        var last = settle(cur, lastRun, "termux");
        cur = last.bundle;
        cur.proven = { at: Date.now(), protocol: "repro-proof/1", sandbox: PROOF_RUNS, termux: 1, recipe: cur.fixedBy || "", env: h, was: (cur.failedAt || {}).sig || "", runs: runs,
          envAfter: envAfter ? cleanDeep(envAfter) : null };
        put(cur); toMind(cur);
        return outcome(cur, 1, "proof: " + PROOF_RUNS + "/" + PROOF_RUNS + " Sandbox + 1/1 Termux passes" + (cur.proven.was ? ", " + cur.proven.was + " gone" : "") + (cur.fixedBy ? ", recipe " + cur.fixedBy : ", after an update"), "sandbox").then(function (core) {
          /* the trust Core gave the card for this proof, as Core said it (never set here): a training export needs it */
          coreSaid(cur, core);
          tell("“" + cur.title + "” proven: " + PROOF_RUNS + " Sandbox runs and 1 Termux run pass");
          return { ok: true, proven: true, runs: runs, bundle: get(cur.id) || cur, core: core };
        });
      });
    });
  }

  /* ---------------------------------------------------------------- minimize: ddmin over the lines of the files */
  var stops = {}, running = {};
  function minimize(idOrB, onProgress) {
    var b = one(idOrB); if (!b) return Promise.resolve(null);
    if (running[b.id]) return Promise.resolve(null);
    /* 3.0.1.4: only a failure that is recorded, failing now and reproducible gets minimized (ClusterFuzz checks a testcase
       reproduces before it minimizes); without one every try would be "not the same failure" and the result meaningless */
    var target = expectOf(b.expect) === "pass" ? b.failSig : b.sig;
    if (!target || b.status !== "failing") return Promise.resolve({ ok: false, refused: true, why: "Only a problem that fails now, with a recorded failure, can be minimized (this one is " + (b.status || "unknown") + ")." });
    var refused = heavyRefused(); if (refused) return Promise.resolve({ ok: false, refused: true, why: refused });
    stops[b.id] = false; running[b.id] = true;
    var halted = function () { return !!stops[b.id]; }, t0 = Date.now();
    return readFiles(ROOT + "/" + b.id + "/files", b.paths).then(function (fs) {
      var units = []; fs.forEach(function (f, fi) { f.text.split("\n").forEach(function (l, li) { units.push({ f: fi, l: li, t: l }); }); });
      var tried = {}, runs = 0, best = units.slice(), unresolved = 0, inRow = 0;
      var build = function (set) { return fs.map(function (f, fi) { return { path: f.path, text: set.filter(function (u) { return u.f === fi; }).map(function (u) { return u.t; }).join("\n") }; }); };
      var key = function (set) { return set.map(function (u) { return u.f + ":" + u.l; }).join(","); };
      var fails = function (set) {
        var k = key(set); if (k in tried) return Promise.resolve(tried[k]);
        if (halted()) return Promise.resolve(false);
        runs++;
        return replayWith(b, build(set)).then(function (r) {
          /* Zeller's "?": an unresolved try is not a failure and is not remembered (a later try may resolve) */
          if (r.state === "unresolved") { unresolved++; inRow++; if (inRow >= UNRESOLVED_MAX) stops[b.id] = "runner"; if (onProgress) try { onProgress({ runs: runs, best: best.length, of: units.length, ms: Date.now() - t0, unresolved: unresolved }); } catch (e) { } return false; }
          inRow = 0;
          var same = r.state === "fail" && r.sig === target; tried[k] = same;
          if (same && set.length < best.length) best = set.slice();
          if (onProgress) try { onProgress({ runs: runs, best: best.length, of: units.length, ms: Date.now() - t0 }); } catch (e) { }
          return same;
        });
      };
      /* Zeller's ddmin: split into n parts; keep a part that fails alone, or a complement that fails; else split finer */
      var dd = function (set, n) {
        if (halted() || set.length < 2) return Promise.resolve(set);
        var size = Math.ceil(set.length / n), parts = [];
        for (var i = 0; i < set.length; i += size) parts.push(set.slice(i, i + size));
        var tryParts = function (i) {
          if (i >= parts.length) return tryComp(0);
          return fails(parts[i]).then(function (f) { return f ? dd(parts[i], 2) : tryParts(i + 1); });
        };
        var tryComp = function (i) {
          if (n === 2 || i >= parts.length) return n < set.length ? dd(set, Math.min(set.length, n * 2)) : Promise.resolve(set);
          var comp = [].concat.apply([], parts.filter(function (_, j) { return j !== i; }));
          return fails(comp).then(function (f) { return f ? dd(comp, Math.max(n - 1, 2)) : tryComp(i + 1); });
        };
        return tryParts(0);
      };
      /* the baseline: the whole case, once, must give the same failure now (stopped before it: nothing ran, nothing shrank) */
      if (halted()) return Promise.resolve(units).then(function () {
        var cur = get(b.id) || b; return { ok: true, lines: units.length, of: units.length, runs: 0, files: fs, stopped: true, unresolved: 0, ms: Date.now() - t0, untouched: !!cur };
      });
      return replayWith(b, build(units)).then(function (r0) {
        runs++;
        if (r0.state !== "fail" || r0.sig !== target) return { refused: true, why: r0.state === "unresolved" ? "The whole case did not finish a run now (" + (r0.why || "unresolved") + "), so there is nothing to compare with." : "The failure does not reproduce now (" + (r0.state === "pass" ? "it passes" : "a different failure: " + r0.sig) + "): nothing to minimize." };
        tried[key(units)] = true;
        return dd(units, 2);
      }).then(function (d) {
        if (d && d.refused) return { ok: false, refused: true, why: d.why, runs: runs };
        var min = best, stopped = halted();   /* stopped or not, the smallest set that still failed */
        var res = build(min).filter(function (f) { return f.text.length || min.some(function (u) { return fs[u.f].path === f.path; }); });
        return writeFiles(ROOT + "/" + b.id + "/minimal", res).then(function (there) {
          var cur = get(b.id);
          if (!there || !cur) return { ok: false, why: cur ? "The small case was found, but its files did not reach Termux. Try again." : "The problem was removed meanwhile.", runs: runs };
          cur.minimized = { lines: min.length, paths: res.map(function (f) { return f.path; }), runs: runs, stopped: stopped, unresolved: unresolved, ms: Date.now() - t0, excerpt: clean(res.map(function (f) { return "--- " + f.path + "\n" + f.text; }).join("\n")).slice(0, 2000), at: Date.now() };
          put(cur); toMind(cur);
          return { ok: true, lines: min.length, of: units.length, runs: runs, files: res, stopped: stopped, unresolved: unresolved, why: stops[b.id] === "runner" ? "Stopped: " + UNRESOLVED_MAX + " tries in a row did not finish (the runner, not the failure)." : "", ms: Date.now() - t0 };
        });
      });
    }).then(function (x) { delete running[b.id]; delete stops[b.id]; return x; }, function (e) { delete running[b.id]; delete stops[b.id]; throw e; });
  }
  /* stop one problem's minimizer (or every one, with no id); it keeps the best it found */
  function stop(rid) { Object.keys(running).forEach(function (k) { if (!rid || k === rid) stops[k] = true; }); }

  /* ---------------------------------------------------------------- after an update: everything again */
  function envNow() { return envOf([]).then(function (e) { return e ? e.hash : ""; }); }
  function needsRecheck() {
    return envNow().then(function (h) { return { hash: h, list: index().filter(function (b) { return b.env && b.env.hash && h && b.env.hash !== h && b.checkedAt !== h; }) }; });
  }
  /* ctl (optional, set by the page): { paused, cancelled }, read between two problems. onEach({ item, done, of, ms }) after each.
     The result keeps every problem rechecked so far; .cancelled says the rest was left */
  function recheckAll(onEach, ctl) {
    ctl = ctl || {};
    return needsRecheck().then(function (n) {
      var acc = [], t0 = Date.now(), done = 0;
      /* paused by the owner, or (as AutoFeed) while the Caretaker says a game is in front or the phone is busy */
      var hold = function () { var busy = !ctl.ignoreCare && careBusy(); ctl.waiting = busy && !ctl.paused; return (ctl.paused || busy) && !ctl.cancelled ? new Promise(function (res) { setTimeout(res, ctl.paused ? 250 : 2000); }).then(hold) : Promise.resolve(); };
      return n.list.reduce(function (p, m) {
        return p.then(hold).then(function () {
          if (ctl.cancelled) return;
          var b = get(m.id); if (!b) return;
          return recheckWith(b, n.hash).then(function (x) {
            done++;
            if (x) acc.push(x);
            if (onEach) try { onEach({ item: x, done: done, of: n.list.length, ms: Date.now() - t0 }); } catch (e) { }
          });
        });
      }, Promise.resolve()).then(function () {
        acc.cancelled = !!ctl.cancelled;
        if (acc.length) tell("rechecked " + acc.length + " problem" + (acc.length > 1 ? "s" : "") + " after an update" + (acc.cancelled ? " (cancelled before the rest)" : ""));
        return acc;
      });
    });
  }

  /* one problem rechecked in the environment with fingerprint h: a replay; only a real, finished observation stamps it checked
     (an unresolved one is offered again) and tells Core's learner (repro:recheck, no card: a recheck never changes trust) */
  function recheckWith(b, h) {
    b.envNow = h; var s0 = Date.now();
    return replay(b).then(function (r) {
      var x = r ? { id: b.id, title: b.title, verdict: r.verdict, state: stateOf(r.verdict), ms: Date.now() - s0, why: r.why || "" } : null;
      if (r && r.verdict !== "unresolved") {
        var cur = get(b.id) || r.bundle; cur.checkedAt = h; put(cur);
        judged({ action: "repro:recheck", ctx: "termux", reward: stateOf(r.verdict) === "PASS" ? 1 : 0, evidence: (r.verdict + " after update").slice(0, 200) });
      }
      return x;
    });
  }
  /* 3.0.1.4: recheck one problem now (Android Lab's Recheck), whether or not the environment moved */
  function recheck(rid) {
    var b = get(rid); if (!b) return Promise.resolve({ ok: false, why: "No such problem." });
    var refused = heavyRefused(); if (refused) return Promise.resolve({ ok: false, why: refused });
    return envNow().then(function (h) {
      if (!h) return { ok: false, unresolved: true, state: "UNRESOLVED", why: "Termux did not report its environment, so nothing was rechecked." };
      return recheckWith(get(rid) || b, h).then(function (x) { return x ? { ok: true, item: x, state: x.state, verdict: x.verdict, why: x.why } : { ok: false, why: "No such problem." }; });
    });
  }
  /* one word for a verdict, the same everywhere a run is shown: PASS (the run passed), FAIL (it failed), UNRESOLVED (no answer) */
  var STATE = { passes: "PASS", gone: "PASS", "not-reproduced": "PASS", same: "FAIL", regressed: "FAIL", reproduced: "FAIL", different: "FAIL", unresolved: "UNRESOLVED" };
  function stateOf(verdict) { return STATE[verdict] || "UNRESOLVED"; }

  /* 3.0.1.4: the workflow a host shows (Android Lab): Card, Replay, Recheck, Minimize, Prove, Evidence, Export, each with whether
     it is done, whether it can run now, and why not. The rules are Repro's own (proofMissing, minimize's gate), not the host's */
  function workflow(rid) {
    var b = get(rid); if (!b) return null;
    var hist = b.history || [], last = hist[hist.length - 1] || null, fail = expectOf(b.expect) !== "pass";
    var resolved = hist.some(function (h) { return h.verdict !== "unresolved"; }) || (b.observed && b.observed.state && b.observed.state !== "unresolved");
    var minWhy = b.minimized ? "" : !fail && !b.failSig ? "Nothing to minimize: it is expected to pass and has not failed." : b.status !== "failing" ? "Only a problem that fails now can be minimized (this one is " + b.status + ")." : !(b.paths || []).length ? "No files to minimize." : "";
    var proofWhy = b.proven ? "" : proofMissing(b, b.envNow || "");
    if (!proofWhy && fail && b.status === "failing") proofWhy = "It still fails: there is nothing to prove gone yet.";
    var coreTrust = b.proven && b.proven.core && b.proven.core.trust || "";
    return { id: b.id, card: cardId(b), title: b.title, status: b.status, expect: expectOf(b.expect), last: last ? { verdict: last.verdict, state: stateOf(last.verdict), via: last.via, at: last.at, why: last.why || "" } : null,
      steps: [
        { step: "card", done: !!(b.card && b.card.ok), can: true, why: b.card && b.card.ok ? "" : b.card && b.card.queued ? "Core has not taken the card yet (queued)." : "Core has no card for it yet." },
        { step: "replay", done: hist.some(function (h) { return h.via === "termux"; }), can: true, why: "" },
        { step: "recheck", done: !!b.checkedAt, can: !!resolved, why: resolved ? "" : "Replay it first: no run has finished yet." },
        { step: "minimize", done: !!b.minimized, can: !minWhy, applies: fail || !!b.failSig, why: minWhy },
        { step: "prove", done: !!b.proven, can: !b.proven && !proofWhy, why: b.proven ? "" : proofWhy },
        { step: "evidence", done: !!(b.proven && coreTrust), can: !!b.proven, why: !b.proven ? "Prove the fix first." : coreTrust ? "" : "Core has not recorded the proof's trust yet." },
        { step: "export", done: !!b.exported, can: !!b.proven && !!coreTrust, why: !b.proven ? "Only a proven fix is exported for training." : coreTrust ? "" : "Core has not recorded the proof's trust yet." }
      ],
      trust: coreTrust || (b.card && b.card.trust) || "", proven: !!b.proven };
  }
  /* 3.0.1.4: the evidence of one proven problem, as Repro keeps it, for the training export: the failure (the run that recorded
     it), what ran (commands and the files, the minimal ones when minimized), the change (recipe and environment before and
     after), the proof's runs and Core's trust. Masked here; the exporter masks and checks again. null fields stay null:
     the exporter decides what is incomplete, never this function */
  function evidenceOf(rid) {
    var b = get(rid); if (!b) return Promise.resolve({ ok: false, why: "No such problem." });
    /* the run that recorded the failure: failedAt keeps its output since 3.0.1.4; before that only the capture's run did,
       and it is used only when its own signature is the recorded one */
    var fa = b.failedAt || null, obs = b.observed || null, fromObs = fa && fa.out == null && obs && obs.state === "fail" && signature(obs.code, obs.out) === fa.sig;
    var recipe = null;
    if (b.fixedBy) { try { recipe = (W.MeridianRecipes && MeridianRecipes.list ? MeridianRecipes.list() : []).filter(function (r) { return r && r.id === b.fixedBy; })[0] || null; } catch (e) { recipe = null; } }
    return files(b).then(function (fs) {
      return { ok: true, id: b.id, card: cardId(b), title: clean(b.title || ""), source: b.source || "", capturedAt: b.at || null, cmds: (b.cmds || []).map(clean), expect: expectOf(b.expect),
        files: fs ? fs.map(function (f) { return { path: f.path, text: f.text }; }) : null, minimized: !!b.minimized, sha: b.sha || {},
        failure: fa ? { sig: clean(fa.sig || ""), at: fa.at || null, env: fa.env || "", code: fa.code != null ? fa.code : fromObs ? obs.code : null,
          out: fa.out != null ? clean(fa.out) : fromObs ? clean(obs.out || "") : null, via: fa.via || (fromObs ? "termux" : "") } : null,
        recipe: recipe ? { id: recipe.id, intent: clean(String(recipe.intent || "")), text: clean(W.MeridianRecipes.describe(recipe)), steps: (recipe.steps || []).map(function (s) { return clean(String(s.cmd || "")); }) } : (b.fixedBy ? { id: b.fixedBy, missing: true } : null),
        envBefore: b.env ? cleanDeep(b.env) : null, envAfter: b.proven && b.proven.envAfter || null, proven: b.proven || null, status: b.status, regressedSince: b.status !== "fixed" && b.status !== "passing" };
    }, function (e) { return { ok: false, why: "The problem's files could not be read: " + String(e && e.message || e) }; });
  }

  /* 3.0.1.4: the training export's file (the records are built and checked by meridian-repro-train.js). Written next to the
     packages first, then the same sed mask the logs use runs over it: a line it would change still holds a secret, so the
     file is deleted and nothing is exported (fail closed, as without a working sed). Then moved to Downloads/meridian-train
     (or ~/meridian-repro/train without storage), with its SHA-256 and line count read back for the caller to compare */
  function writeTraining(name, text) {
    if (!/^[a-z0-9][a-z0-9._-]{0,80}\.jsonl$/.test(String(name || ""))) return Promise.resolve({ ok: false, why: "Not a training file name." });
    var refused = heavyRefused(); if (refused) return Promise.resolve({ ok: false, why: refused });
    var tmp = ROOT + "/.train";
    return writeFiles(tmp, [{ path: name, text: String(text) }]).then(function (ok) {
      if (!ok) return { ok: false, why: "Termux did not take the training file." };
      return termux(maskSh() + "f=\"" + tmp + "/" + name + "\"\n"
        + "[ -n \"$M\" ] || { rm -f \"$f\"; echo __NOMASK; exit 0; }\n"
        + "sed -E -f \"$M\" \"$f\" | cmp -s - \"$f\" || { rm -f \"$f\"; echo __SECRET; exit 0; }\n"
        + "if [ -d \"$HOME/storage/downloads\" ]; then d=\"$HOME/storage/downloads/meridian-train\"; else d=\"" + ROOT + "/train\"; fi\n"
        + "mkdir -p \"$d\" && mv -f \"$f\" \"$d/" + name + "\" && echo \"__AT=$d/" + name + "\" && echo \"__H=$(sha256sum \"$d/" + name + "\" | cut -c1-64)\" && echo \"__L=$(wc -l < \"$d/" + name + "\" | tr -d ' ')\"");
    }).then(function (o) {
      if (o && o.ok === false) return o;
      o = String(o || "");
      if (o.indexOf("__NOMASK") >= 0) return { ok: false, why: "Termux's sed did not take the secret mask, so nothing is exported." };
      if (o.indexOf("__SECRET") >= 0) return { ok: false, why: "The secret mask still changed the file, so it was deleted and nothing is exported." };
      var at = o.match(/__AT=(.+)/), h = o.match(/__H=([0-9a-f]{64})/), l = o.match(/__L=(\d+)/);
      if (!at || !h || !l) return { ok: false, why: "Termux did not confirm the training file." };
      return { ok: true, path: at[1].trim(), sha256: h[1], lines: Number(l[1]) };
    });
  }

  /* ---------------------------------------------------------------- export, and the model's reading */
  function exportOne(rid) {
    var b = get(rid), name = "meridian-repro-" + rid + ".tar.gz";
    if (!b || !/^[a-z0-9]+$/.test(rid)) return Promise.resolve({ ok: false, why: "No such problem." });
    var refused = heavyRefused(); if (refused) return Promise.resolve({ ok: false, why: refused });
    /* 3.0.1.4: the manifest again (masked), the logs masked in place (logs kept before 3.0.1.4 were raw), and the package's
       own files checked with the same rules: they stay as captured (a replay needs them), so the export names the ones
       that hold a secret instead of hiding it. No working sed: no export (fail closed). */
    return manifest(b).then(function () {
      return termux(maskSh() + "[ -n \"$M\" ] || { echo __NOMASK; exit 0; }\ncd \"" + ROOT + "\" || exit 0\n"
        + "for f in " + sq(rid) + "/logs/*.log; do [ -f \"$f\" ] || continue; sed -E -i -f \"$M\" \"$f\" || { echo __NOMASK; exit 0; }; done\n"
        + "find " + sq(rid + "/files") + " " + sq(rid + "/minimal") + " -type f 2>/dev/null | while IFS= read -r f; do sed -E -f \"$M\" \"$f\" | cmp -s - \"$f\" || echo \"__SEC=${f#*/}\"; done\n"
        + "if [ -d \"$HOME/storage/downloads\" ]; then o=\"$HOME/storage/downloads/" + name + "\"; else o=\"" + ROOT + "/" + name + "\"; fi\n"
        + "tar czf \"$o\" --exclude='work-*' " + sq(rid) + " && gzip -t \"$o\" && echo \"__AT=$o\" && echo \"__B=$(wc -c < \"$o\" | tr -d ' ')\" && echo \"__H=$(sha256sum \"$o\" | cut -c1-64)\""
        + " && echo \"__N=$(tar tzf \"$o\" | grep -v '/$' | wc -l | tr -d ' ')\" && { tar tzf \"$o\" | grep -qx " + sq(rid + "/manifest.json") + " && echo __MAN=1 || echo __MAN=0; }");
    }).then(function (o) {
      o = String(o || ""); var m = o.match(/__AT=(.+)/), g = function (k) { var x = o.match(new RegExp("__" + k + "=(\\w+)")); return x ? x[1] : ""; };
      if (o.indexOf("__NOMASK") >= 0) return { ok: false, why: "Termux's sed did not take the secret mask, so nothing is exported (a log could hold a secret)." };
      if (!m) return { ok: false, why: "tar did not finish" };
      var secrets = (o.match(/__SEC=.+/g) || []).map(function (l) { return l.slice(6).trim(); });
      var r = { ok: true, path: m[1].trim(), bytes: Number(g("B")) || 0, sha256: g("H"), files: Number(g("N")) || 0, manifest: g("MAN") === "1", at: Date.now(), secretsIn: secrets };
      if (!r.manifest) { r.ok = false; r.why = "The archive has no manifest.json"; }
      if (secrets.length) r.warn = "These files of the problem hold what looks like a secret and are in the archive as captured: " + secrets.join(", ");
      var cur = get(rid); if (cur && r.ok) { cur.exported = { path: r.path, bytes: r.bytes, sha256: r.sha256, files: r.files, at: r.at, secretsIn: secrets }; put(cur); }
      return r;
    });
  }
  /* the likely cause: Chat's model through the Fixer's slot (MeridianCodegen.ask with the language's code slot, or
     fixer-shell, the adapter Diagnose's line 1 uses), with what the Knowledge engine finds for this failure (library and learned
     cards, proven fixes, a verified worked example) and the Reasoner's hypotheses as context. A failed or empty answer is an error. The text is a hypothesis: kept on the
     problem, shown as unverified, never written to Core as knowledge. */
  var LANG_OF = { py: "python", js: "javascript", mjs: "javascript", sh: "bash", c: "c", cc: "cpp", cpp: "cpp", rs: "rust", go: "go", lua: "lua", rb: "ruby" };
  function langOf(b) {
    var ps = b.minimized ? b.minimized.paths : b.paths || [];
    for (var i = 0; i < ps.length; i++) { var m = /\.([a-z0-9]+)$/i.exec(ps[i]); if (m && LANG_OF[m[1].toLowerCase()]) return LANG_OF[m[1].toLowerCase()]; }
    return "bash";
  }
  function familyOf(b, out) {
    var m = String(out || "").match(/\b([A-Z][A-Za-z]*(?:Error|Exception))\b/) || String(out || "").match(/(segmentation fault|undefined reference|syntax error|command not found|permission denied|no such file)/i);
    return langOf(b) + ":" + (m ? m[1].toLowerCase().replace(/\s+/g, "-") : "exit-" + ((b.last && b.last.code) || (b.observed && b.observed.code) || "?"));
  }
  function context(b, ev) {
    var lang = langOf(b), q = clean((b.sig || "") + " " + String(ev ? ev.out : "").slice(-600)), used = { cards: 0, fixes: 0, examples: 0, reasoner: 0 }, parts = [];
    return W.MeridianEngines.ask("knowledge", "find", { q: q, task: true, room: "small", app: "parallel", proven: { lang: lang, error: { text: clean(String(ev ? ev.out : "").slice(-1500)), signature: clean(b.sig || "") }, max: 3 }, examples: 1, slot: slotOf(lang) }, { from: "repro" }).then(function (r) {
      if (r.output && r.output.text) parts.push(clean(r.output.text));
      ((r.output || {}).cards || []).forEach(function (c) { used[c.from === "proven" ? "fixes" : c.from === "examples" ? "examples" : "cards"]++; });
      try {
        var rs = W.MeridianMind && MeridianMind.reason ? MeridianMind.reason({ family: familyOf(b, ev && ev.out), text: q.slice(0, 2000) }) : null;
        if (rs && rs.ok && rs.top && rs.top.length) { used.reasoner = rs.top.length; parts.push("Core Reasoner (" + rs.status + "):\n" + rs.top.slice(0, 3).map(function (h, i) { return (i + 1) + ". " + Math.round(h.p * 100) + "% " + h.why; }).join("\n")); }
      } catch (e) { }
      return { text: parts.join("\n\n"), used: used, lang: lang };
    });
  }
  function slotOf(lang) { return W.MeridianSlots.code(lang) || "fixer-shell"; }
  function explain(idOrB) {
    var b = one(idOrB), C = W.MeridianCodegen;
    if (!b) return Promise.resolve({ ok: false, why: "No such problem." });
    if (!C || !C.ask) return Promise.resolve({ ok: false, why: "No model: the minimal case and the failure are shown as they are." });
    var kase = b.minimized ? b.minimized.excerpt : "(not minimized yet)", ev = b.last && b.last.code ? b.last : b.observed;
    return context(b, ev).then(function (cx) {
      var slot = slotOf(cx.lang);
      var msgs = [{ role: "system", content: "A failure on an Android phone in Termux, reduced to its smallest case. Say the most likely cause in two sentences, then one concrete fix. If unsure, say so. Use the proven fixes and examples only when they match." },
        { role: "user", content: clean("Commands: " + b.cmds.join(" ; ") + "\nExit " + (ev ? ev.code : "?") + "\nOutput tail:\n" + (ev ? String(ev.out).slice(-1500) : "") + "\nMinimal case:\n" + kase + "\nEnvironment: " + JSON.stringify(b.env && { android: b.env.android, termux: b.env.termux, tools: b.env.tools }) + (cx.text ? "\n\nWhat this phone already knows:\n" + cx.text : "")) }];
      return Promise.resolve(C.ask(msgs, { slot: slot, maxTokens: 600, temperature: 0.2 })).then(function (a) {
        var text = String(a && a.text || "").trim();
        if (!a || !a.ok || !text) return { ok: false, why: "The model gave no cause: " + (a && (a.err || a.why) || "an empty answer") + ".", model: a && a.model || "" };
        var cur = get(b.id) || b;
        cur.hypothesis = { text: clean(text).slice(0, 1200), model: a.model || "", slot: slot, used: cx.used, at: Date.now(), from: cur.minimized ? "smallest case" : "the whole output", trust: "INFERRED" };
        put(cur); return { ok: true, text: cur.hypothesis.text, model: cur.hypothesis.model, slot: slot, used: cx.used };
      }, function (e) { return { ok: false, why: "The model gave no cause: " + String(e && e.message || e) + "." }; });
    });
  }
  /* a recipe whose run made the failure stop: linked, and the problem is fixed */
  function linkFix(rid, recipeId) {
    var b = get(rid); if (!b) return Promise.resolve(null);
    return replay(b).then(function (r) { if (r && (r.verdict === "gone" || r.verdict === "passes")) { var cur = get(rid) || r.bundle; cur.fixedBy = recipeId; put(cur); toMind(cur); } return r; });
  }
  /* where the debugger opens a problem: its first file the debugger handles (Python, JavaScript, C, C++), at the line the
     output names for one of them; the package's own copy, so the owner's files are not touched */
  function debugTarget(idOrB) {
    var b = one(idOrB), D = W.MeridianDebug; if (!b || !D || typeof D.langOf !== "function") return null;
    var ok = (b.paths || []).filter(function (p) { return !!D.langOf(p); }); if (!ok.length) return null;
    var out = String(((b.last && b.last.code !== 0 ? b.last : b.observed) || {}).out || ""), file = ok[0], line = 0;
    /* a Python traceback ends with the line that raised (its last mention); a compiler or Node names it first (file:line) */
    ok.some(function (p) {
      var q = p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), py = out.match(new RegExp(q + "\", line (\\d+)", "g")), m = py ? /(\d+)$/.exec(py[py.length - 1]) : out.match(new RegExp(q + ":(\\d+)"));
      if (m) { file = p; line = Number(m[1]); } return !!m;
    });
    return { file: "~/meridian-repro/" + b.id + "/files/" + file, line: line || null, path: file };
  }
  /* a Forge build that did not pass: its files and the command that runs them, per language */
  var RUNS = { python: function (m) { return "python3 " + m; }, javascript: function (m) { return "node " + m; }, bash: function (m) { return "bash " + m; }, lua: function (m) { return "lua " + m; }, ruby: function (m) { return "ruby " + m; },
    cpp: function () { return "clang++ -std=c++17 -O1 $(find . -name '*.cpp') -o app && ./app"; }, c: function () { return "clang $(find . -name '*.c') -o app -lm && ./app"; },
    rust: function (m, fs) { return fs.some(function (f) { return /Cargo\.toml$/.test(f.path); }) ? "cargo run -q" : "rustc -O " + m + " -o app && ./app"; }, go: function () { return "go run ."; } };
  var MAIN = { python: /(^|\/)main\.py$/, javascript: /(^|\/)(main|index)\.js$/, bash: /\.sh$/, lua: /(^|\/)main\.lua$/, ruby: /(^|\/)main\.rb$/, rust: /(^|\/)main\.rs$/ };
  function fromForge(rep) {
    var fs = rep && rep.product && rep.product.files || [], lang = rep && rep.lang;
    if (!fs.length || !RUNS[lang]) return Promise.resolve({ ok: false, why: "This build has no files or no known way to run them." });
    var main = (fs.filter(function (f) { return MAIN[lang] && MAIN[lang].test(f.path); })[0] || fs[0]).path;
    return capture({ title: "Forge: " + String(rep.prompt || "build").slice(0, 80), source: "forge", files: fs, cmds: [RUNS[lang](main, fs)], secs: 300, expect: "fail" });
  }
  function remove(rid) {
    var b = get(rid); keep(index().filter(function (x) { return x.id !== rid; }));
    /* 3.0.1.4: its card in Core is retired (restorable for 90 days, Caretaker > Retired), never deleted silently */
    if (b) { tell("deleted “" + b.title + "”"); send({ id: cardId(b), kind: "card", retire: true, reason: "the owner deleted the problem in Repro Lab" }); }
    return /^[a-z0-9]+$/.test(String(rid)) ? termux("rm -rf \"" + ROOT + "/" + rid + "\"") : Promise.resolve(null);
  }

  W.MeridianRepro = { use: function (run) { RUN = run; }, sh: termux,   /* 3.0.17: Labs runs its sandbox work through the same Termux runner */
    capture: capture, replay: replay, sandbox: sandbox, minimize: minimize, stop: stop,
    minimizing: function (rid) { return !!running[rid]; }, readHome: function (paths) { return readFiles("$HOME", (paths || []).map(normPath).filter(okPath)); },
    checkPaths: checkPaths, browse: browse, fromForge: fromForge, update: update, readLog: readLog, debugTarget: debugTarget,
    needsRecheck: needsRecheck, recheckAll: recheckAll, export: exportOne, explain: explain, linkFix: linkFix, list: index, get: get, files: files,
    recheck: recheck, stateOf: stateOf, errorLine: errorLine, workflow: workflow, evidenceOf: evidenceOf, writeTraining: writeTraining,
    remove: remove, signature: signature, prove: prove, proofMissing: proofMissing, cardId: cardId, flush: flushq, queued: function () { return mindq().length; },
    clean: clean, survival: survival, limits: { fileMax: FILE_MAX, allMax: ALL_MAX, logs: LOGS, tail: TAIL, proofRuns: PROOF_RUNS } };
})(typeof window !== "undefined" ? window : globalThis);
