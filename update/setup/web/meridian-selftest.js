/* MERIDIAN_SELFTEST  meridian-selftest.js (update/setup): the ask assurance.selftest, in all five apps, and the page's side of
   Self-Test's engine checks.

     MeridianEngines.ask("assurance", "selftest", { do, size, scope }) -> output { verdict, text, state }
       do      start   Core asks the owner in its own dialog (in Core's page NativeConfirm, from another app Core is opened and
                       asks there); the answer comes when the run has begun, or not: verdict started | running | declined | failed
               state   how it stands, or how the last run ended: verdict running | pass | fail | blocked | stopped | interrupted | none
               stop    stops the run and lets it undo what it made: verdict stopping | none
       size    quick (about 5 min, default) | full (about 50 min);  scope: part names with commas, empty for all
   A run lasts longer than an ask, so the page that started it follows it: one run on the family's steps sheet with live words
   and Stop, and once at the end the event "meridian-selftest-done" (detail: the state), also when the page was away or was
   opened again meanwhile (on window). Core (SelfTestRun) writes the state; the verdict is Core's checks', never a model's.

   Self-Test's hooks here (MeridianQA): engine.list says which asks this page answers, engine.ask asks one of them something
   harmless and real (PROBES) and checks the form of the answer. */
(function (W) {
  "use strict";
  var E = W.MeridianEngines; if (!E) return;
  var D = W.document, APP = String(W.MERIDIAN_APP || "core"), NS = "selftest", MINE = "m-selftest-mine", DEAD_MS = 40000, ASK_MS = 120000;
  function J(s) { try { return JSON.parse(String(s || "null")); } catch (e) { return null; } }
  function core() { return APP === "core" && W.MeridianCore && typeof W.MeridianCore.call === "function" ? W.MeridianCore : null; }
  function data() { var d = W.MeridianData; try { return d && typeof d.get === "function" && String(d.available()) === "1" ? d : null; } catch (e) { return null; } }
  function later(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function cap(s) { s = String(s || ""); return s.charAt(0).toUpperCase() + s.slice(1); }

  /* the state in one form for all: Core's own answer in Core's page, the record Core writes in the others; null: nobody can say */
  function state() {
    var c = core(), s;
    if (c) { try { s = J(c.call("selftest.state", "{}")); } catch (e) { s = null; } if (s && s.interrupted) s.result = "INTERRUPTED"; return s; }
    if (APP === "core") return null;
    var d = data(); if (!d) return null;
    s = J(d.get(NS, "state")) || { running: false, result: "" };
    if (s.running && Date.now() - s.at > DEAD_MS) { s.running = false; s.result = "INTERRUPTED"; }
    return s;
  }
  function named(s) { return "Self-Test" + (s.size ? " " + cap(s.size) : "") + (s.scope ? " (" + s.scope + ")" : ""); }
  function words(s) {
    if (!s) return APP === "core" ? "Core does not answer, so I can't say how Self-Test stands." : "I can't read Self-Test: Meridian Core is not here. Install or open Core.";
    if (s.running) return named(s) + " is running" + (s.total ? ": check " + s.index + " of " + s.total + (s.step ? ", " + s.step : "") : "") + ". Keep the phone unlocked and do not touch it.";
    if (s.result === "INTERRUPTED") return "The last Self-Test was cut short: Core stopped in the middle of it. Start it again.";
    if (!s.result) return "Self-Test has not run yet on this phone.";
    if (s.words) return s.words + (s.downloadPath ? " The report is in " + s.downloadPath + "." : "");
    return "The last Self-Test ended with " + s.result + "." + (s.downloadPath ? " The report is in " + s.downloadPath + "." : "");
  }
  function answer(verdict, text, s) { return { verdict: verdict, text: text, state: s || null, evidence: s && s.result ? "Core's checks: " + s.result : "Core's Self-Test" }; }

  function startCore(q) {
    return new Promise(function (done) {
      var cb = "__mSelfTest_" + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
      W[cb] = function (raw) { try { delete W[cb]; } catch (e) { W[cb] = undefined; } done(J(raw) || {}); };
      var a = { size: q.size }; if (q.scope) a.scope = q.scope;
      try { W.MeridianCore.start("selftest.start", JSON.stringify(a), cb); } catch (e) { W[cb](JSON.stringify({ why: String(e && e.message || e) })); }
    }).then(function (r) {
      if (r.ok && r.started) return { ok: true };
      if (r.alreadyRunning) return { ok: false, running: true };
      return { ok: false, why: String(r.why || r.err || "you cancelled it"), declined: !r.why && !r.err || /cancel|declin|denied/i.test(String(r.why || r.err)) };
    });
  }
  /* from another app: the request goes into Core's data, Core is opened and asks there; the page waits for the owner's answer */
  function startFar(q, ctx) {
    var d = data(), P = W.MeridianPhone, id = APP + "-" + Date.now().toString(36);
    if (!d || typeof d.put !== "function") return Promise.resolve({ ok: false, why: "Meridian Core is not here. Install or open Core" });
    if (!P || typeof P.openApp !== "function") return Promise.resolve({ ok: false, why: "this page cannot open Core; start it in Core, Health, Self-Test" });
    d.put(NS, "ask", JSON.stringify({ id: id, size: q.size, scope: q.scope, app: APP, at: Date.now() }));
    P.openApp("com.meridian.core");
    var t0 = Date.now();
    return (function look() {
      var a = J(d.get(NS, "answer"));
      if (a && a.id === id) return a.ok ? { ok: true } : { ok: false, why: String(a.why || "").replace(/\.$/, ""), declined: /You chose/.test(a.why) };
      if (ctx.signal && ctx.signal.aborted) return Promise.resolve({ ok: false, why: "stopped" });
      if (Date.now() - t0 > ASK_MS) return { ok: false, why: "Core did not ask you. Open Core, Health, Self-Test and start it there" };
      return later(700).then(look);
    })();
  }

  function selftest(input, ctx) {
    var what = String(input.do || "state"), s = state();
    if (what === "state") return answer(!s ? "none" : s.running ? "running" : s.result ? String(s.result).toLowerCase() : "none", words(s), s);
    if (what === "stop") {
      if (!s) return answer("none", words(s), s);
      if (!s.running) return answer("none", "No Self-Test is running.", s);
      stopRun(s);
      return answer("stopping", "Stopping Self-Test. It first undoes what it made.", s);
    }
    if (what !== "start") throw new Error("Self-Test can start, stop or say its state");
    var q = { size: input.size === "full" ? "full" : "quick", scope: String(input.scope || "").trim() };
    if (q.scope && !/^[a-zA-Z0-9_, -]{1,120}$/.test(q.scope)) throw new Error("Self-Test's parts are names with commas");
    if (s && s.running) return answer("running", words(s), s);
    if (!s) return answer("failed", words(s), s);
    var before = Number(s.startedAt) || 0;
    return Promise.resolve(core() ? startCore(q) : startFar(q, ctx)).then(function (r) {
      if (r.running) return answer("running", "Self-Test is already running.", state());
      if (!r.ok) return answer(r.declined ? "declined" : "failed", "Self-Test did not start: " + r.why + ".", state());
      try { W.localStorage.setItem(MINE, JSON.stringify({ after: before, at: Date.now() })); } catch (e) { }
      follow();
      return answer("started", "Self-Test " + cap(q.size) + (q.scope ? " (" + q.scope + ")" : "") + " started. It takes about " + (q.size === "full" ? "30" : "5") + " minutes; keep the phone unlocked and do not touch it. I tell you the result when it ends.", state());
    });
  }
  function stopRun(s) {
    var c = core();
    try { if (c) c.call("selftest.stop", "{}"); else data().put(NS, "stop", String(s.startedAt)); } catch (e) { }
  }

  /* ---------- the run this page started, followed to its end ---------- */
  var on = false;
  function mine() { try { return J(W.localStorage.getItem(MINE)); } catch (e) { return null; } }
  function follow() {
    var m = mine(); if (on || !m) return; on = true;
    var run = null, sid = "", shown = "", tick;
    function sheet() { try { var S = W.MeridianPage.need("steps.sheet"); return S && S.begin ? S : null; } catch (e) { return null; } }
    function end(s) {
      on = false; if (tick && tick.stop) tick.stop();
      try { W.localStorage.removeItem(MINE); } catch (e) { }
      if (run) { if (sid) run.done(sid, s.result === "PASS", ""); run.end(s.result === "PASS", words(s)); }
      try { W.dispatchEvent(new W.CustomEvent("meridian-selftest-done", { detail: Object.assign({ said: words(s) }, s) })); } catch (e) { }
    }
    function look() {
      var s = state(), age = Date.now() - m.at;
      if (!s) { if (age > 3600000) end({ result: "INTERRUPTED" }); return; }
      var fresh = Number(s.startedAt) > m.after || s.running || !!core();
      if (s.running) {
        /* its own finger checks are on screen now: nothing of ours may lie over what it taps */
        if (/^touch\./.test(String(s.step))) { if (run) { run.end(true, "Self-Test goes on with its touch checks; Core's notification shows them."); sheet() && sheet().forget && sheet().forget(run.id); run = null; } return; }
        if (!run) { var S = sheet(); if (!S) return; run = S.begin("Self-Test", (s.size === "full" ? "Full" : "Quick") + (s.scope ? ": " + s.scope : "")); if (run.onStop) run.onStop(function () { var x = state(); if (x && x.running) stopRun(x); }); }
        if (run.total && s.total) run.total(s.total);
        if (s.step && s.step !== shown) { if (sid) run.done(sid, true, ""); shown = s.step; sid = run.step("check", s.step, ""); }
        if (sid && s.total) run.progress(sid, s.index + " / " + s.total + " · " + Math.round(s.index * 100 / s.total) + " %", s.index / s.total);
      } else if (s.result && fresh) end(s);
      else if (age > 180000) end({ result: "INTERRUPTED" });
    }
    tick = W.MeridianClock.every(2, look, { name: "update.selftest", hidden: true });
    look();
  }
  function start() { if (mine()) follow(); }
  if (D && D.readyState === "loading") D.addEventListener("DOMContentLoaded", start); else start();

  W.MeridianEngines.answer("assurance", "selftest", selftest);

  /* ---------- Self-Test's engine checks on this page ----------
     what is asked, and why the answer is not a good one ("" when it is). Nothing here writes, starts or downloads. An ask that
     ends with its engine's own reason (no model runs) was answered: the engine is connected. */
  var says = function (r) { return r.output && typeof r.output.text === "string" && r.output.text ? "" : "it gave no words"; };
  var PROBES = {
    "knowledge.find": [{ q: "phone gets hot", room: "small", learned: false }, function (r) { return r.output && Array.isArray(r.output.cards) && typeof r.output.text === "string" ? r.output.cards.length ? "" : "it found no card, so the library is empty or not read" : "the answer has no cards and no text"; }],
    "knowledge.choose": [{ what: "selftest", options: ["a", "b"], ctx: "selftest" }, function (r) { return r.output && Array.isArray(r.output.order) && r.output.order.length === 2 ? "" : "it did not order the two options"; }],
    "models.choose": [{ job: "chat" }, function (r) { return r.output && r.output.port > 0 || /model/i.test(r.why) ? "" : "it named no port and no reason"; }],
    "models.state": [{}, function (r) { return r.output && Array.isArray(r.output.ports) && r.output.ports.length ? "" : "it listed no ports"; }],
    "run.job": [{ kind: "route", req: { job: "chat" } }, function (r) { var o = r.output; return o && typeof o.ok === "boolean" && !/Core is needed|did not take/.test(o.err) ? "" : "Core's work service did not answer: " + (o && o.err || r.why); }],
    "run.script": [{ script: "echo four; exit 3", quiet: true }, function (r) { var o = r.output; return o && o.state === "ran" && o.code === 3 && /^four/.test(o.out) ? "" : o && o.why || r.why || "Termux did not give the script's own output and exit code"; }],
    "run.model": [{ job: "chat", steps: false, body: { messages: [{ role: "user", content: "Say hi." }], max_tokens: 8 } }, function (r) { var o = r.output; return o && (o.ok && o.text || !o.ok && /model/i.test(o.err)) ? "" : "Core gave neither a model's answer nor a reason: " + (o && o.err || r.why || "no answer"); }],
    "run.tools": [{ fresh: true }, function (r) { var o = r.output; return o && o.langs && typeof o.langs.python === "boolean" ? "" : r.why || "it did not say what Termux can run programs with"; }],
    "run.code": [{ lang: "python", files: [{ path: "main.py", text: "print(2 + 2)\n" }], cmd: "python3 main.py", expect: "4\n" }, function (r) { return r.verdict === "pass" ? "" : (r.output && r.output.why || r.why || "the Sandbox did not print 4"); }],
    "build.look": [{ op: "error", error: "all is well" }, function (r) { return r.verdict === "nothing" ? "" : r.why || "it found something in a text that names nothing"; }],
    "aurora.tools": [{}, function (r) { return r.output && Array.isArray(r.output.tools) && r.output.tools.length > 5 && r.output.tools.every(function (t) { return t.name && t.inputSchema && t.annotations; }) ? "" : r.why || "it gave no list of tools"; }],
    "aurora.tool": [{ tool: "calculate", args: { expression: "2^64" }, visit: "selftest" }, function (r) { return r.output && r.output.ok && /18446744073709551616/.test(r.output.text) ? "" : r.output && r.output.text || r.why || "no answer"; }],
    "repair.diagnose": [{ error: "NameError: name 'totl' is not defined" }, function (r) { return r.output && typeof r.output.summary === "string" && r.output.summary ? "" : "it gave no summary"; }],
    /* benchmark: nothing is learned from it; the template finds the wrong name, so no model is asked */
    "repair.fix": [{ files: [{ path: "main.py", text: "total = 4\nprint(totl)\n" }], run: { cmd: "python3 main.py" }, lang: "python", expect: "4\n", benchmark: true }, function (r) { return r.verdict === "pass" && r.output && /print\(total\)/.test(((r.output.files || [])[0] || {}).text) ? "" : r.output && r.output.why || r.why || "it did not repair one misspelt name"; }],
    "models.ready": [{ look: true }, function (r) { return r.verdict === "ready" || r.verdict === "none" ? "" : r.why || "it did not say which model is loaded"; }],
    "models.answer": [{ seat: "helper", tokens: 8, messages: [{ role: "user", content: "Say hi." }] }, function (r) { return r.verdict === "answered" || r.verdict === "not-here" ? "" : r.output && r.output.message || r.why || "no answer"; }],
    "models.better": [{ model: { id: "none" }, reply: "x" }, function (r) { return r.verdict === "enough" ? "" : r.why || "it swapped a model for an answer that stands"; }],
    "models.adapter": [{ url: "http://127.0.0.1:1", slot: "code-py", get: function () { return Promise.resolve({ ok: false }); } }, function (r) { return r.verdict ? "" : r.why || "no answer"; }],
    "models.serve": [{ port: 1 }, function (r) { return r.verdict === "fail" && /no model server/.test(r.why || r.output && r.output.why) ? "" : "it did not refuse a port that is no model port"; }],
    "media.make": [{ task: "a blue disc", model: false, scene: { w: 48, h: 48, bg: [12, 12, 14], ops: [{ op: "disc", x: 24, y: 24, r: 14, fill: [50, 100, 220] }] } }, function (r) { return r.verdict === "passed" && r.output && r.output.png ? "" : r.output && (r.output.why || r.output.evidence) || r.why || "it painted nothing"; }],
    "media.diagram": [{ title: "Self-Test", work: [{ line: "Read the file" }, { line: "Run the check" }, { line: "The check passed" }] }, function (r) { return r.output && r.output.boxes >= 3 && /Run the check/.test(r.output.text) && r.output.shown === false ? "" : "three lines of work gave no diagram of three boxes"; }],
    "knowledge.brief": [{ app: "chat", size: "mini" }, function (r) { return r.output && /Meridian/.test(r.output.text) ? "" : "no line about Meridian"; }],
    "knowledge.reply": [{ reply: "Nothing to keep here.", lessons: false }, function (r) { return r.verdict === "nothing" && r.output.clean === "Nothing to keep here." ? "" : r.why || "it changed a reply that keeps nothing"; }],
    "knowledge.translate": [{ text: "Hello", to: "model" }, function (r) { return r.output && r.output.text === "Hello" ? "" : r.why || "it changed an English text"; }],
    "repair.doctor": [{ text: "the phone gets hot and the battery drains" }, function (r) { return r.verdict === "problem" && r.output.recipes ? "" : r.why || "it did not see a phone problem"; }],
    "research.web": [{ text: "hello", local: true, decide: true }, function (r) { return r.verdict === "wanted" ? "it would search the web for a greeting" : r.verdict ? "" : r.why || "no answer"; }],
    "research.keep": [{ question: "Self-Test", answer: "An answer that cites nothing.", sources: [] }, function (r) { return /cites none/.test(r.why) ? "" : "it did not refuse an answer without a source"; }],
    "research.read": [{ file: { name: "selftest.html", text: "<!doctype html><title>Palagruza</title><script>var hidden = 1;</script><p>The lighthouse was built in 1875.</p>" } }, function (r) { return r.verdict === "read" && r.output && r.output.title === "Palagruza" && /built in 1875/.test(r.output.text) && !/hidden/.test(r.output.text) ? "" : "a given page was not read as clean text"; }],
    "phone.read": [{ what: "memory" }, function (r) { return r.verdict === "read" ? "" : r.output && r.output.text || "no reading"; }],
    "phone.do": [{ do: "list" }, says],
    "assurance.health": [{}, function (r) { return r.verdict && r.verdict !== "unreadable" ? says(r) : r.output && r.output.text || "no answer"; }],
    "assurance.selftest": [{ do: "state" }, function (r) { return r.verdict === "running" ? "" : "Self-Test runs now, but the answer is \"" + r.verdict + "\""; }]
  };
  /* asks with no harmless question, and why; every other ask of the table has one above (selftestasktest.js compares them) */
  var UNASKED = {
    "knowledge.outcome": "it always writes what it is told into the library's learning",
    "knowledge.keep": "it always stores a card",
    "knowledge.google": "Core answers it, not a page, and it goes out to Google; Core keeps the list of what went",
    "aurora.say": "she would speak aloud in the middle of the test",
    "models.outcome": "it always writes a verdict about a model",
    "models.online": "it always sends a message to an online provider",
    "build.project": "it changes a project folder; Self-Test's part Coder does it with a project of its own and removes it",
    "build.program": "it writes a whole program with a model, which takes many minutes",
    "run.keep": "it always stores a proven program",
    "lab.case": "it always opens a case in the owner's list; Self-Test's part Labs runs the Lab's own self-check"
  };
  function answered() { return Object.keys(E.ASKS).filter(function (k) { var p = k.split("."); return E.has(p[0], p[1]); }); }
  var QA = W.MeridianPage ? W.MeridianPage.need("shell.qa") : null;   /* Core has no page hook: Core asks the others */
  if (QA) {
    QA.add("engine.list", function () { return { ok: true, said: "here: " + answered().join(" ") + " | all: " + Object.keys(E.ASKS).join(" ") }; });
    QA.add("engine.ask", function (k) {
      if (!Object.prototype.hasOwnProperty.call(E.ASKS, k)) return { ok: true, said: k + " is not in this build" };
      var p = PROBES[k], n = k.split("."); if (!p) return { ok: false, said: "Self-Test has no harmless question for " + k + (UNASKED[k] ? ": " + UNASKED[k] : "") };
      return E.ask(n[0], n[1], p[0], { from: "selftest", seconds: Math.min(60, E.ASKS[k][2]) }).then(function (r) {
        var bad = r.state === "refused" ? "this page has no such engine" : p[1](r);
        if (bad && k === "run.code" && !r.verdict) return { blocked: true, said: "the Sandbox could not run it: " + bad + ". To unblock: open Termux once and allow Meridian to run commands in it." };
        return bad ? { ok: false, said: k + ": " + bad + (r.why && bad.indexOf(r.why) < 0 ? " (" + r.why + ")" : "") } : { ok: true, said: k + " answered" + (r.verdict ? ": " + r.verdict : r.why ? ": " + r.why : "") };
      });
    }, { maxMs: 65000 });
  }
  W.MeridianSelfTest = { probes: PROBES, unasked: UNASKED, answered: answered, _follow: follow };
})(typeof window !== "undefined" ? window : globalThis);
