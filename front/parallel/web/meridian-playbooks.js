/* meridian-playbooks.js (3.0.15): thirteen engineering playbooks as a knowledge pack in Core, and the owner's one check.

   The texts are the built-in playbooks of the Meridian Unlimited Diagnostics Coder draft (diagnostics_coder/methods.py),
   word for word. Nothing new is stored anywhere: no database, engine, trust system or server of their own.
     seed()   puts each one into Core's Mind with MeridianMind.put under a stable id (pb-<name>), kind "skill", trust SOURCE
              (Mind.put caps an app at SOURCE anyway). Again only when the pack version changes; an update keeps the
              trust Core already gave the card.
     check()  the owner's tap (Core's first card sends {kind: "playbook-check"} to cmd.parallel with wake). A playbook is
              prose: there is no command in it to run. So the check runs what can honestly run: four of them carry a small
              worked drill (Python) that performs the method once (reproduce, red then green, first causal error, the fix
              with its neighbours). Each drill runs in Parallel's Sandbox through MeridianSandbox.verify: exit 0 and stdout
              byte for byte as expected. A pass goes to Core as an outcome on the card with the run as evidence and scope
              "sandbox", the route every Sandbox proof takes: Core raises the card to OBSERVED (CardRules: a Sandbox pass is
              never phone-VERIFIED). A failure is recorded as an outcome without the card, so the card stays at SOURCE.
              The nine review methods have no drill and stay at SOURCE, and say so.
   A drill shows that the method's procedure ran on this phone, not that the method is right for every problem.
   window.MeridianPlaybooks = { PACK, VERSION, seed(), check(opts?) -> Promise<[{id, title, result, trust?, why, out?, err?, exit?, phase?, ms?}]>,
     stop(), last(), lab(runNow?) }   (3.0.16: lab() is the Playbook Lab, a run you can watch) */
(function (W) {
  "use strict";
  if (W.MeridianPlaybooks) return;
  var D = W.document;
  var VERSION = "3.0.15-1", KEY = "meridian-playbooks-seeded";
  var PACK = [
 {
  "id": "pb-evidence-first-debugging",
  "title": "Evidence-first debugging",
  "kind": "method",
  "tags": [
   "debug",
   "root-cause"
  ],
  "text": "1. Capture exact error, exit code, logs, versions and environment. 2. Reproduce or establish a minimal failing case. 3. Separate observed facts from hypotheses. 4. Test hypotheses one at a time. 5. Confirm root cause with a discriminating test. 6. Apply the smallest repair. 7. Re-run the reproduction and relevant regression checks.",
  "drill": {
   "text": "# Evidence-first debugging, worked once: capture, reproduce minimally, fix the smallest thing, re-run the reproduction.\ndef mean(xs):\n    return sum(xs) / len(xs)\ndef reproduce(f):\n    try:\n        f([])\n        return \"no failure\"\n    except Exception as e:\n        return type(e).__name__\nseen = reproduce(mean)\nprint(\"captured: \" + seen)\nassert seen == \"ZeroDivisionError\"\ndef mean_fixed(xs):\n    return sum(xs) / len(xs) if xs else 0.0\nprint(\"after fix: \" + reproduce(mean_fixed))\nassert mean_fixed([2, 4]) == 3.0\nprint(\"regression: ok\")\n",
   "expect": "captured: ZeroDivisionError\nafter fix: no failure\nregression: ok\n"
  }
 },
 {
  "id": "pb-test-first-repair",
  "title": "Test-first repair",
  "kind": "workflow",
  "tags": [
   "tdd",
   "tests"
  ],
  "text": "Write a failing test that captures the defect. Confirm it fails for the expected reason. Implement the smallest change. Confirm the test passes. Run nearby and regression tests. Refactor only while behavior remains covered.",
  "drill": {
   "text": "# Test-first repair, worked once: the test fails first for the expected reason, then passes after the smallest change.\ndef slug(s):\n    return s.lower().replace(\" \", \"-\")\ndef test(f):\n    try:\n        assert f(\"  Hello World \") == \"hello-world\", f(\"  Hello World \")\n        return \"pass\"\n    except AssertionError as e:\n        return \"fail: \" + str(e)\nprint(\"red: \" + test(slug))\nassert test(slug).startswith(\"fail\")\ndef slug_fixed(s):\n    return s.strip().lower().replace(\" \", \"-\")\nprint(\"green: \" + test(slug_fixed))\nassert slug_fixed(\"a b\") == \"a-b\"\n",
   "expect": "red: fail: --hello-world-\ngreen: pass\n"
  }
 },
 {
  "id": "pb-build-failure-triage",
  "title": "Build failure triage",
  "kind": "workflow",
  "tags": [
   "build",
   "ci",
   "compiler"
  ],
  "text": "Collect complete build command, first causal error, toolchain versions and environment. Ignore downstream cascade errors until the earliest actionable failure is understood. Classify dependency, configuration, source, resource, toolchain or environment. Fix one cause; rebuild; compare logs.",
  "drill": {
   "text": "# Build failure triage, worked once: the first causal error decides; the cascade after it is ignored.\nLOG = \"\"\"main.c:3:10: fatal error: config.h: No such file or directory\nmain.c:9:5: error: unknown type name 'cfg_t'\nmain.c:12:3: error: 'cfg' undeclared\nmake: *** [Makefile:4: main.o] Error 1\"\"\"\nlines = [l for l in LOG.splitlines() if \"error\" in l]\nfirst = lines[0]\nkind = \"dependency/configuration\" if \"No such file\" in first else \"source\"\nprint(\"first: \" + first.split(\": \", 1)[1])\nprint(\"class: \" + kind)\nprint(\"cascade ignored: \" + str(len(lines) - 1))\n",
   "expect": "first: fatal error: config.h: No such file or directory\nclass: dependency/configuration\ncascade ignored: 2\n"
  }
 },
 {
  "id": "pb-minimal-change-review",
  "title": "Minimal-change review",
  "kind": "method",
  "tags": [
   "review",
   "diff",
   "regression"
  ],
  "text": "Review the diff against the stated objective. Check scope, call sites, contracts, null/error paths, threading, resource ownership, security, compatibility and accidental edits. Reject unrelated changes. Verify with tests and report evidence."
 },
 {
  "id": "pb-root-cause-hypothesis-loop",
  "title": "Root-cause hypothesis loop",
  "kind": "workflow",
  "tags": [
   "hypothesis",
   "diagnosis"
  ],
  "text": "List confirmed observations. Form a small set of falsifiable hypotheses. Rank by evidence and cost of testing. Run a test that distinguishes hypotheses. Update confidence. Do not treat correlation or a symptom as cause."
 },
 {
  "id": "pb-regression-guard",
  "title": "Regression guard",
  "kind": "method",
  "tags": [
   "regression",
   "validation"
  ],
  "text": "Identify behaviors and contracts touched by the fix. Run targeted tests, neighboring tests, integration checks and build validation where available. Record skipped checks and why. Do not label unexecuted tests as passed.",
  "drill": {
   "text": "# Regression guard, worked once: the fix runs with its neighbours, and a check that did not run is reported as skipped.\ndef clamp(x, lo, hi):\n    return max(lo, min(hi, x))\nchecks = {\n    \"target: clamp(15,0,10)==10\": lambda: clamp(15, 0, 10) == 10,\n    \"neighbour: clamp(-1,0,10)==0\": lambda: clamp(-1, 0, 10) == 0,\n    \"neighbour: clamp(5,0,10)==5\": lambda: clamp(5, 0, 10) == 5,\n}\nfor name in sorted(checks):\n    print((\"pass \" if checks[name]() else \"FAIL \") + name)\nprint(\"skipped device check: no device here, not counted as passed\")\n",
   "expect": "pass neighbour: clamp(-1,0,10)==0\npass neighbour: clamp(5,0,10)==5\npass target: clamp(15,0,10)==10\nskipped device check: no device here, not counted as passed\n"
  }
 },
 {
  "id": "pb-safe-refactor",
  "title": "Safe refactor",
  "kind": "workflow",
  "tags": [
   "refactor",
   "maintainability"
  ],
  "text": "Define behavior to preserve. Establish tests or baseline evidence. Change one structural concern at a time. Keep public contracts stable unless explicitly changing them. Review diff and run tests after each step."
 },
 {
  "id": "pb-dependency-and-call-path-tracing",
  "title": "Dependency and call-path tracing",
  "kind": "method",
  "tags": [
   "dependency",
   "call-graph",
   "context"
  ],
  "text": "Trace entry point to failing operation and back through dependencies. Inspect declarations, call sites, ownership, initialization and shutdown paths. Use actual repository evidence; never invent missing callers or files."
 },
 {
  "id": "pb-security-review-baseline",
  "title": "Security review baseline",
  "kind": "method",
  "tags": [
   "security",
   "review"
  ],
  "text": "Inspect input validation, permissions, secrets, unsafe execution, path traversal, injection, network boundaries, dependency trust, data exposure and failure behavior. Report findings with evidence and severity; avoid speculative claims."
 },
 {
  "id": "pb-android-lifecycle-and-resource-review",
  "title": "Android lifecycle and resource review",
  "kind": "method",
  "tags": [
   "android",
   "lifecycle",
   "resources"
  ],
  "text": "Inspect Activity/Service lifecycle, background restrictions, process death, permissions, thread dispatch, memory pressure, cleanup, cancellation and ownership. Verify device-specific behavior on target hardware when possible."
 },
 {
  "id": "pb-c-memory-and-concurrency-review",
  "title": "C++ memory and concurrency review",
  "kind": "method",
  "tags": [
   "cpp",
   "native",
   "memory",
   "threading"
  ],
  "text": "Inspect ownership and lifetime, bounds, error paths, synchronization, data races, deadlocks, JNI references and ABI assumptions. Prefer tests, sanitizers or static checks when available; distinguish unavailable checks."
 },
 {
  "id": "pb-context-preservation",
  "title": "Context preservation",
  "kind": "method",
  "tags": [
   "context",
   "handoff"
  ],
  "text": "Before work: summarize objective, evidence, files, constraints, decisions, attempted changes and next tests. Keep a compact state record so continuation does not rely on guesswork."
 },
 {
  "id": "pb-repair-postmortem",
  "title": "Repair postmortem",
  "kind": "workflow",
  "tags": [
   "learning",
   "postmortem"
  ],
  "text": "After verification, record failure signature, confirmed cause, fix pattern, applicable versions, test evidence, limitations and confidence. Deduplicate. Keep unverified lessons pending review; promote only after evidence and approval."
 }
];

  function mind() { var M = W.MeridianMind; return M && typeof M.put === "function" && typeof M.outcome === "function" ? M : null; }
  function bodyOf(p) {
    return p.text + "\n\nMeridian engineering playbook (" + p.kind + "; " + p.tags.join(", ") + "). Source: the Meridian Unlimited Diagnostics Coder's built-in playbooks, shipped with 3.0.15."
      + (p.drill ? " Check: a worked drill in Parallel's Sandbox; a pass makes it OBSERVED." : " Check: none that can run (a review method); it stays SOURCE.");
  }
  function seed(force) {
    var M = mind(); if (!M) return { ok: false, why: "Meridian Core is not reachable" };
    var done = ""; try { done = W.localStorage.getItem(KEY) || ""; } catch (e) { }
    if (done === VERSION && !force) return { ok: true, skipped: true };
    var bad = [];
    PACK.forEach(function (p) {
      var r = M.put({ id: p.id, kind: "skill", title: p.title, body: bodyOf(p), url: "meridian:playbook/" + p.id, trust: "SOURCE" });
      if (!r || !r.ok) bad.push(p.id + ": " + ((r && r.why) || "no answer"));
    });
    if (!bad.length) try { W.localStorage.setItem(KEY, VERSION); } catch (e) { }
    return { ok: !bad.length, put: PACK.length - bad.length, why: bad.join("; ") };
  }
  function caseOf(p) {
    return { id: p.id, lang: "python", files: [{ path: "drill.py", broken: "" }], run: { cmd: "python3 drill.py", timeoutS: 30, memMB: 128 }, expect: p.drill.expect };
  }
  /* 3.0.16 check(opts): opts may be the old onStep(p, i, n) or { onStep, onPhase(p, phase, text), onRow(row), only: id }.
     Every row carries what the Sandbox gave back (stdout, stderr, exit, phase, ms, diff), so the Lab can show it all.
     stop() ends the run after the drill that is running (a Termux job is not cut in the middle). */
  var running = null, LAST = "meridian-playbooks-last";
  function stop() { if (running) running.stopped = true; return !!running; }
  function check(opts) {
    if (typeof opts === "function") opts = { onStep: opts };
    opts = opts || {};
    var M = mind(), S = W.MeridianSandbox;
    if (running) return Promise.resolve([{ id: "", result: "not run", why: "a check is already running" }]);
    if (!M) return Promise.resolve([{ id: "", result: "not run", why: "Meridian Core is not reachable" }]);
    var s = seed(true); if (!s.ok) return Promise.resolve([{ id: "", result: "not run", why: "the pack could not be stored: " + s.why }]);
    var list = opts.only ? PACK.filter(function (p) { return p.id === opts.only; }) : PACK;
    var out = [], i = 0, run = running = { stopped: false, at: Date.now() };
    function phase(p, k, t) { if (opts.onPhase) try { opts.onPhase(p, k, t); } catch (e) { } }
    function push(row) { out.push(row); if (opts.onRow) try { opts.onRow(row); } catch (e) { } }
    function step() {
      if (i >= list.length || run.stopped) {
        if (run.stopped) list.slice(i).forEach(function (p) { push({ id: p.id, title: p.title, result: "not run", trust: "", why: "stopped before it ran" }); });
        running = null;
        try { W.localStorage.setItem(LAST, JSON.stringify({ at: run.at, end: Date.now(), rows: out })); } catch (e) { }
        return Promise.resolve(out);
      }
      var p = list[i++], t0 = Date.now();
      if (!p.drill) { push({ id: p.id, title: p.title, result: "no check", trust: "SOURCE", why: "a review method: it is prose, there is no code in it to run" }); return step(); }
      if (!S || typeof S.verify !== "function") { push({ id: p.id, title: p.title, result: "not run", trust: "SOURCE", why: "Parallel's Sandbox is not loaded" }); return step(); }
      if (opts.onStep) try { opts.onStep(p, i, list.length); } catch (e) { }
      phase(p, "run", "sending drill.py to Termux and running python3 drill.py (30 s limit, 128 MB)");
      return Promise.resolve(S.verify(caseOf(p), [{ path: "drill.py", text: p.drill.text }])).then(function (v) {
        v = v || {};
        var got = { out: String(v.out == null ? "" : v.out), err: String(v.err == null ? "" : v.err), exit: v.exit == null ? null : v.exit, phase: v.phase || "", ms: v.ms || (Date.now() - t0), timedOut: !!v.timedOut, diff: String(v.diff || ""), error: String(v.error || "") };
        if (v.pass) {
          phase(p, "core", "passed; giving the result to Core");
          var r = M.outcome({ learner: "parallel", action: "playbook:check", ctx: "sandbox", scope: "sandbox", reward: 1, card: p.id,
            evidence: ("sandbox drill " + p.id + " passed: exit 0, stdout as expected, " + (v.ms || 0) + " ms").slice(0, 200) }) || {};
          /* A Sandbox pass is not a recorded pass unless Core accepts the reward. Trust stays where Core left it. */
          var kept = !!(r && r.ok);
          push(Object.assign({ id: p.id, title: p.title, result: kept ? "pass" : "not recorded", trust: kept ? (r.trust || "") : "SOURCE", why: kept ? "" : (r.why || "Core did not take the result") }, got));
        } else {
          var why = String(v.error || v.diff || "failed").slice(0, 300);
          /* not on the card: a failed drill leaves the playbook at SOURCE */
          var rec = M.outcome({ learner: "parallel", action: "playbook:check", ctx: "sandbox", reward: 0, evidence: ("sandbox drill " + p.id + " failed: " + why).slice(0, 200) }) || {};
          if (!rec.ok) why = (why + " Core did not keep that failure: " + (rec.why || "no answer")).slice(0, 300);
          push(Object.assign({ id: p.id, title: p.title, result: "fail", trust: "SOURCE", why: why }, got));
        }
        return step();
      }, function (e) { push({ id: p.id, title: p.title, result: "not run", trust: "SOURCE", why: String(e && e.message || e).slice(0, 300), ms: Date.now() - t0 }); return step(); });
    }
    return step();
  }
  function last() { try { return JSON.parse(W.localStorage.getItem(LAST) || "null"); } catch (e) { return null; } }

  /* ---------- 3.0.16 the Playbook Lab: a controlled run you can watch ----------
     One opaque window in Parallel. Above: what the run needs (Core, the Sandbox, Python in Termux, free Sandbox sessions).
     Then the thirteen playbooks, each with what it is (a drill with code, or a review method with none), its state
     (waiting, running with the seconds counting, passed, failed, not run, no check) and the trust Core holds for it. A row
     opens to the whole run: the command, the limits, the drill's code, the expected output, what came out (stdout,
     stderr, exit code, phase, time), the first difference and what Core recorded. Below: a log of every step with its time.
     Run all, run one, Stop. The last run is kept (this page's own storage) and shown when the Lab opens again. */
  var lab = null, rows = {}, logLines = [], tick = 0;
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function hhmmss(t) { var d = new Date(t); return [d.getHours(), d.getMinutes(), d.getSeconds()].map(function (n) { return (n < 10 ? "0" : "") + n; }).join(":"); }
  function log(t) { logLines.push(hhmmss(Date.now()) + "  " + t); if (logLines.length > 300) logLines.shift(); var el = lab && lab.querySelector(".pbl-log"); if (el) { el.textContent = logLines.join("\n"); el.scrollTop = el.scrollHeight; } }
  function trustOf() {
    var m = {}, M = W.MeridianMind; if (!M || typeof M.query !== "function") return m;
    try { var r = M.query("Meridian engineering playbook", { kinds: ["skill"], limit: 40 }); r = typeof r === "string" ? JSON.parse(r) : r; ((r && r.hits) || []).forEach(function (h) { if (/^pb-/.test(String(h.id))) m[h.id] = h.stored || h.trust; }); } catch (e) { }
    return m;
  }
  var CSS = "#pblab{position:fixed;inset:0;z-index:2147482400;display:flex;flex-direction:column;background:#070a12;color:#e9eef8;font:14px/1.45 system-ui,sans-serif;isolation:isolate;contain:layout paint}"
    + "#pblab *{box-sizing:border-box}#pblab .pbl-h{display:flex;align-items:center;gap:10px;padding:calc(env(safe-area-inset-top,0px) + 12px) 14px 10px;border-bottom:1px solid #1d2436;background:#0b0f1a}"
    + "#pblab .pbl-h b{flex:1;font-size:16px}#pblab button{min-height:38px;padding:0 14px;border-radius:12px;border:1px solid #2c3550;background:#131a2b;color:#e9eef8;font:inherit}"
    + "#pblab button.go{background:linear-gradient(135deg,#3aa0ff,#6a46e0);border-color:#5d7cff;font-weight:600}#pblab button:disabled{opacity:.45}"
    + "#pblab .pbl-env{display:flex;flex-wrap:wrap;gap:6px;padding:10px 14px;border-bottom:1px solid #1d2436}#pblab .pbl-env span{padding:4px 10px;border-radius:999px;background:#111827;border:1px solid #243049;font-size:12px}"
    + "#pblab .pbl-env .ok{border-color:#1f7a4d;color:#7ff0b4}#pblab .pbl-env .no{border-color:#8a2c3a;color:#ff9aa8}"
    + "#pblab .pbl-act{display:flex;gap:8px;padding:10px 14px}#pblab .pbl-list{flex:1;overflow:auto;padding:0 10px 10px;overscroll-behavior:contain}"
    + "#pblab .pbl-r{border:1px solid #1d2436;border-radius:14px;margin:6px 0;background:#0c111d}#pblab .pbl-r>.pbl-row{display:flex;align-items:center;gap:8px;padding:10px 12px}"
    + "#pblab .pbl-n{width:22px;opacity:.55;font-variant-numeric:tabular-nums}#pblab .pbl-t{flex:1;min-width:0}#pblab .pbl-t small{display:block;opacity:.6;font-size:12px}"
    + "#pblab .pbl-s{font-size:12px;padding:3px 9px;border-radius:999px;border:1px solid #2c3550;white-space:nowrap;font-variant-numeric:tabular-nums}"
    + "#pblab .s-pass{border-color:#1f7a4d;color:#7ff0b4}#pblab .s-fail,#pblab .s-notrun{border-color:#8a2c3a;color:#ff9aa8}#pblab .s-run{border-color:#5d7cff;color:#b9c7ff}#pblab .s-nocheck{opacity:.7}"
    + "#pblab .pbl-r>.pbl-d{display:none;padding:0 12px 12px;border-top:1px solid #1d2436}#pblab .pbl-r.open>.pbl-d{display:block}"
    + "#pblab .pbl-d small{display:block;opacity:.6;margin-top:10px}#pblab pre{margin:4px 0 0;padding:8px 10px;border-radius:10px;background:#05070d;border:1px solid #1a2133;white-space:pre-wrap;word-break:break-word;font:12px/1.4 ui-monospace,monospace;max-height:40vh;overflow:auto}"
    + "#pblab .pbl-log{margin:0 10px calc(env(safe-area-inset-bottom,0px) + 10px);height:22vh;min-height:110px;overflow:auto}";
  function rowHtml(p, n, r, trust) {
    var st = r ? r.result : "waiting", cls = { pass: "s-pass", fail: "s-fail", "not run": "s-notrun", "not recorded": "s-notrun", "no check": "s-nocheck", running: "s-run" }[st] || "";
    var label = st === "running" ? "running " + Math.round((Date.now() - r.t0) / 1000) + " s" : st === "pass" ? "passed" : st === "fail" ? "failed" : st;
    var d = '<small>What it is</small><div>' + (p.drill ? "A worked drill (Python). The Sandbox runs it once; it passes when it exits 0 and prints exactly the expected lines." : "A review method: prose with no code in it, so nothing runs. It stays SOURCE in Core.") + '</div>';
    if (p.drill) {
      d += '<small>What runs</small><pre>python3 drill.py   (Termux, ~/meridian-sandbox, 30 s limit, 128 MB, no input, folder wiped after)</pre>'
        + '<small>drill.py</small><pre>' + esc(p.drill.text) + '</pre><small>Expected output</small><pre>' + esc(p.drill.expect) + '</pre>';
      if (r && r.result !== "running" && r.result !== "waiting") {
        d += '<small>What came out</small><pre>' + esc(r.out || "(nothing on stdout)") + '</pre>'
          + (r.err ? '<small>stderr</small><pre>' + esc(r.err) + '</pre>' : '')
          + '<small>Exit · phase · time</small><pre>' + esc((r.exit == null ? "none" : r.exit) + " · " + (r.phase || "?") + " · " + (r.ms != null ? (r.ms / 1000).toFixed(1) + " s" : "?") + (r.timedOut ? " · timed out" : "")) + '</pre>'
          + (r.why ? '<small>' + (r.result === "pass" ? "Core said" : "Why") + '</small><pre>' + esc(r.why) + '</pre>' : '')
          + '<small>In Core</small><div>' + esc(r.result === "pass" ? (r.trust || trust || "?") + (r.trust === "OBSERVED" ? " (a Sandbox pass, not a phone check)" : "") : "stays " + (trust || "SOURCE")) + '</div>';
      }
      d += '<div style="margin-top:10px"><button type="button" data-pbl="one" data-id="' + esc(p.id) + '">Run this one</button></div>';
    }
    return '<div class="pbl-row" data-pbl="toggle" data-id="' + esc(p.id) + '"><span class="pbl-n">' + n + '</span><span class="pbl-t">' + esc(p.title) + '<small>' + (p.drill ? "drill" : "review method") + " · in Core: " + esc(trust || "not stored yet") + '</small></span><span class="pbl-s ' + cls + '">' + esc(label) + '</span></div><div class="pbl-d">' + d + '</div>';
  }
  function paintRows() {
    if (!lab) return; var list = lab.querySelector(".pbl-list"), tr = trustOf(), open = {};
    Array.prototype.forEach.call(list.querySelectorAll(".pbl-r.open"), function (e) { open[e.getAttribute("data-id")] = 1; });
    list.innerHTML = PACK.map(function (p, i) { return '<div class="pbl-r' + (open[p.id] ? " open" : "") + '" data-id="' + esc(p.id) + '">' + rowHtml(p, i + 1, rows[p.id], tr[p.id]) + '</div>'; }).join("");
    var busy = !!running; Array.prototype.forEach.call(lab.querySelectorAll('[data-pbl="all"],[data-pbl="one"]'), function (b) { b.disabled = busy; });
    var sb = lab.querySelector('[data-pbl="stop"]'); if (sb) sb.disabled = !busy;
  }
  function env() {
    var el = lab && lab.querySelector(".pbl-env"); if (!el) return;
    var S = W.MeridianSandbox, core = !!mind(), ss = null; try { ss = S && S.sessions ? S.sessions() : null; } catch (e) { }
    var chips = [[core, core ? "Core: reachable" : "Core: not reachable"], [!!S, S ? "Sandbox: loaded" : "Sandbox: not loaded"]];
    if (ss) chips.push([true, "Sandbox sessions: " + ss.running + " running, " + ss.queued + " waiting, limit " + ss.limit]);
    el.innerHTML = chips.map(function (c) { return '<span class="' + (c[0] ? "ok" : "no") + '">' + esc(c[1]) + '</span>'; }).join("") + '<span class="pbl-py">Python in Termux: checking…</span>';
    if (S && S.installed) Promise.resolve(S.installed()).then(function (inst) { var e = lab && lab.querySelector(".pbl-py"); if (!e) return; var y = !!(inst && inst.python); e.className = "pbl-py " + (y ? "ok" : "no"); e.textContent = y ? "Python in Termux: installed" : "Python in Termux: missing (pkg install python)"; if (!y) log("Python is not installed in Termux: every drill will fail until it is (pkg install python)."); }, function (e) { var x = lab && lab.querySelector(".pbl-py"); if (x) { x.className = "pbl-py no"; x.textContent = "Python in Termux: could not check (" + String(e && e.message || e).slice(0, 60) + ")"; } });
  }
  function start(only) {
    if (running) return;
    PACK.forEach(function (p) { if (!only || p.id === only) delete rows[p.id]; });
    log(only ? "Run one: " + only : "Run all: 13 playbooks, 4 with a drill, 9 review methods");
    check({ only: only,
      onPhase: function (p, k, t) { rows[p.id] = { result: "running", t0: (rows[p.id] && rows[p.id].t0) || Date.now() }; log(p.title + ": " + t); paintRows(); },
      onRow: function (r) { rows[r.id] = r; log(r.title + ": " + (r.result === "pass" ? "passed in " + ((r.ms || 0) / 1000).toFixed(1) + " s, Core holds it " + (r.trust || "?") : r.result + (r.why ? " · " + r.why : ""))); paintRows(); }
    }).then(function (res) {
      var pass = res.filter(function (r) { return r.result === "pass"; }).length, held = res.filter(function (r) { return r.result === "fail" || r.result === "not run" || r.result === "not recorded"; }).length;
      log("Done: " + pass + " passed, " + held + " failed, not run, or not recorded, " + res.filter(function (r) { return r.result === "no check"; }).length + " review methods without code."); paintRows(); env();
    });
    paintRows();
  }
  function open(runNow) {
    if (!D.getElementById("pblab-css")) { var st = D.createElement("style"); st.id = "pblab-css"; st.textContent = CSS; D.head.appendChild(st); }
    if (!lab) {
      var L = last(); if (L && L.rows && !Object.keys(rows).length) { L.rows.forEach(function (r) { if (r.id) rows[r.id] = r; }); logLines.push(hhmmss(L.end || L.at) + "  (the last run, kept on this phone)"); }
      lab = D.createElement("div"); lab.id = "pblab"; lab.setAttribute("role", "dialog"); lab.setAttribute("aria-label", "Playbook Lab");
      lab.innerHTML = '<div class="pbl-h"><b>Playbook Lab · Sandbox check</b><button type="button" data-pbl="close">Close</button></div><div class="pbl-env"></div>'
        + '<div class="pbl-act"><button type="button" class="go" data-pbl="all">Run all</button><button type="button" data-pbl="stop" disabled>Stop</button></div>'
        + '<div class="pbl-list"></div><pre class="pbl-log"></pre>';
      lab.addEventListener("click", function (e) {
        var b = e.target.closest ? e.target.closest("[data-pbl]") : null; if (!b) return;
        var a = b.getAttribute("data-pbl");
        if (a === "close") { lab.remove(); lab = null; if (tick && tick.stop) tick.stop(); tick = 0; return; }
        if (a === "all") return start();
        if (a === "one") { e.stopPropagation(); return start(b.getAttribute("data-id")); }
        if (a === "stop") { if (stop()) log("Stop asked: the drill that runs now finishes, the rest does not start."); return; }
        if (a === "toggle") { var r = b.parentNode; r.classList.toggle("open"); }
      });
      D.body.appendChild(lab);
      tick = W.MeridianClock.every(1, function () { if (running && lab) Array.prototype.forEach.call(lab.querySelectorAll(".s-run"), function (e) { var id = e.closest(".pbl-r").getAttribute("data-id"), r = rows[id]; if (r && r.t0) e.textContent = "running " + Math.round((Date.now() - r.t0) / 1000) + " s"; }); }, { name: "parallel.playbook" });
      env(); paintRows(); log("Playbook Lab open.");
    }
    if (runNow) start();
    return lab;
  }
  W.MeridianPlaybooks = { PACK: PACK, VERSION: VERSION, seed: seed, check: check, stop: stop, last: last, lab: open };
  try { setTimeout(function () { seed(false); }, 2500); } catch (e) { }
  /* Tools > Playbook Lab opens it without running */
  try { D.addEventListener("click", function (e) { var b = e.target && e.target.closest ? e.target.closest("[data-pblab]") : null; if (b) open(false); }); } catch (e) { }
})(window);
