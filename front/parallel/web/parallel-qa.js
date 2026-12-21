/* Parallel's Self-Test checks (CLAUDE2-TASKS-8): the fixed checks Core may ask this page for through MeridianQA
   (front/shell meridian-qa.js). Each calls the owner's own public way, the one the page itself uses, and leaves no trace:
   - fixer.diagnose  Diagnose (pmDiagnose) on a fixed error; its report must appear. Diagnose's history is put back.
   - fixer.template  template repair (MeridianRepair.repair) of a fixed broken snippet, proven in the Sandbox; no model.
                     The repair priors it would teach are put back.
   - coder.fix       a Coder session on Self-Test's project (made by Core): learned fixes first, the model only if they do
                     not pass; every change automatic; no card, no outcome, no library entry. When the check passes,
                     Undo puts every change back.
   - labs.phone      the Labs Test tab's read-only phone checks that any app may run (MeridianLabsEngine.phoneCheck).
   - labs.avf        the Android VM tab's "this phone" step: AVF's facts from the VM bridge.
   - media.disc      the ready picture Disc painted (MeridianRender) and the model-free picture check passes for it.
   - media.colour    a scene with a named colour passes the check; the same check fails for a colour it lacks.
   - door.route      Aurora's front door sends a fixed request to the Coder, filled in; small talk stays Chat's.
   A check answers {ok, said} or {blocked: true, said: what is missing and the one action that unblocks it}. */
(function (W) {
  "use strict";
  var Q = W.MeridianQA, D = W.document;
  if (!Q) return;
  function need(name) { try { return W.MeridianPage && MeridianPage.need ? MeridianPage.need(name) : null; } catch (e) { return null; } }
  function keep(key) { var v = null; try { v = W.localStorage.getItem(key); } catch (e) { } return function () { try { if (v == null) W.localStorage.removeItem(key); else W.localStorage.setItem(key, v); } catch (e) { } }; }
  function wait(test, ms, every) {
    return new Promise(function (done) {
      var t0 = Date.now();
      (function look() { var r = null; try { r = test(); } catch (e) { } if (r || Date.now() - t0 >= ms) done(r || null); else setTimeout(look, every || 500); })();
    });
  }
  function noTermux(why) { return /sandbox|termux|not in this page|run-command|no run command|allow-external|cancelled|MeridianPhone/i.test(String(why || "")); }
  var UNBLOCK = "To unblock: open Termux once and allow Meridian to run commands in it.";

  Q.add("fixer.diagnose", function (arg) {
    var run = need("parallel.pmDiagnose");
    if (typeof run !== "function") return { ok: false, said: "Parallel's Diagnose is not in this page" };
    var putBack = keep("md-diag-v1"), mark = /PARALLEL (DIAGNOSIS|DIAGNOSTIC|CODE CHECK) #([A-Z]{2}-\d{4}|\d+)/;
    try { run({ cmd: "python3 total.py", out: String(arg || "") }); } catch (e) { putBack(); return { ok: false, said: "Diagnose threw: " + String(e && e.message || e).slice(0, 300) }; }
    return wait(function () { var m = String(D.body && D.body.textContent || "").match(mark); return m ? m[0] : null; }, 60000).then(function (m) {
      putBack();
      return m ? { ok: true, said: "Diagnose wrote its report (" + m + ") for the fixed error" } : { ok: false, said: "Diagnose showed no report within 60 s" };
    });
  }, { maxMs: 80000 });

  Q.add("fixer.template", function (arg) {
    var R = W.MeridianRepair;
    if (!R || typeof R.repair !== "function") return { ok: false, said: "template repair is not in this page" };
    var putBack = keep("meridian-repair-priors");
    return Promise.resolve(R.repair({ lang: "python", files: [{ path: "total.py", broken: String(arg || "") }], expect: "6\n" }, { budget: 8 })).then(function (r) {
      putBack();
      if (r && r.ok) return { ok: true, said: "repaired by the template " + (r.pattern || "?") + (r.desc ? " (" + r.desc + ")" : "") + ", proven by the Sandbox in " + r.tries + " run(s); no model" };
      var err = String(r && r.error || ""), why = err || "no template made the Sandbox run pass in " + (r ? r.tries : 0) + " run(s)";
      return err && noTermux(err) ? { blocked: true, said: "the Sandbox could not run in Termux (" + why.slice(0, 200) + "). " + UNBLOCK }
        : { ok: false, said: why.slice(0, 400) };
    }, function (e) { putBack(); return { ok: false, said: "template repair threw: " + String(e && e.message || e).slice(0, 300) }; });
  }, { maxMs: 110000 });

  Q.add("coder.fix", function (root) {
    var C = W.MeridianCoder;
    if (!C || typeof C.session !== "function" || typeof C.pageEnv !== "function") return { ok: false, said: "the Coder is not in this page" };
    var none = function () { return null; }, env = Object.assign({}, C.pageEnv(), { outcome: none, learn: none, fix: function () { return Promise.resolve(null); } });
    var s = C.session({ root: String(root || ""), task: "Fix the parser so the project's check passes. Change nothing else.", mode: "all", cards: false, repro: false, maxTurns: 12,
      onChange: function (st) { if (st.status === "asking") setTimeout(function () { s.answer("Make the project's check pass; change nothing else."); }, 0); } }, env);
    return s.start().then(function (st) {
      if (st.status !== "done") {
        var why = String(st.note || st.status);
        return s.undoAll().then(function () {
          if (noTermux(why)) return { blocked: true, said: "the Coder could not run in Termux (" + why.slice(0, 160) + "). " + UNBLOCK };
          if (/no.?model|no server|no chat model|does not fit|not started/i.test(why)) return { blocked: true, said: "no model for the Coder and no learned fix passed (" + why.slice(0, 160) + "). To unblock: add a chat model for 8080 in Core › Models." };
          return { ok: false, said: "the Coder ended " + st.status + ": " + why.slice(0, 300) };
        });
      }
      var how = String(st.summary || st.note || "done");
      return env.job("cd " + String(root).replace(/^~\//, "\"$HOME\"/") + " && python3 test_calc.py", 30000).then(function (c) {
        var passed = c && Number(c.code) === 0;
        return s.undoAll().then(function () {
          return passed ? { ok: true, said: "fixed by " + how.slice(0, 200) + "; the check passed; Undo put every change back" }
            : { ok: false, said: "the Coder said done (" + how.slice(0, 120) + ") but the check still fails: " + String(c && c.out || "").slice(-200) };
        });
      });
    }, function (e) { return s.undoAll().then(function () { return { ok: false, said: "the Coder threw: " + String(e && e.message || e).slice(0, 300) }; }); });
  }, { maxMs: 175000 });

  Q.add("labs.phone", function () {
    var L = W.MeridianLabsEngine;
    if (!L || typeof L.phoneCheck !== "function") return { ok: false, said: "the Labs test engine is not in this page" };
    return L.phoneCheck().then(function (rs) {
      if (!rs.length) return { ok: false, said: "Labs found no read-only phone check to run" };
      var n = {}, stuck = rs.filter(function (r) { return /No answer in|failed to run/.test(r.detail); });
      rs.forEach(function (r) { n[r.status] = (n[r.status] || 0) + 1; });
      var counts = Object.keys(n).map(function (k) { return n[k] + " " + k; }).join(", ");
      if (rs.every(function (r) { return r.status === "BLOCKED"; })) return { blocked: true, said: "none of the " + rs.length + " read-only checks could read the phone: " + rs[0].detail.slice(0, 160) + " " + UNBLOCK };
      return stuck.length ? { ok: false, said: stuck.length + " of " + rs.length + " did not run: " + stuck.map(function (r) { return r.name; }).join("; ") }
        : { ok: true, said: rs.length + " read-only checks ran (" + counts + "): " + rs.map(function (r) { return r.id + " " + r.status; }).join(", ") };
    });
  }, { maxMs: 85000 });

  Q.add("labs.selfcheck", function () {
    var L = W.MeridianAndroidLab;
    if (!L || typeof L.selfCheck !== "function") return { ok: false, said: "the Android Lab self-check (MeridianAndroidLab.selfCheck) is not in this page" };
    var r = L.selfCheck();
    var failed = (r && Array.isArray(r.failed)) ? r.failed : [];
    if (r && r.ok) {
      var n = (r.passed && typeof r.passed === "number") ? r.passed : (Array.isArray(r.checks) ? r.checks.length : 0);
      return { ok: true, said: "Android Lab self-check passed" + (n ? " (" + n + " checks)" : "") + "; deterministic, no model" };
    }
    return { ok: false, said: "Android Lab self-check failed: " + (failed.length ? failed.join(", ") : "unknown failure").slice(0, 300), failed: failed };
  });

  Q.add("labs.avf", function () {
    var V = W.MeridianVm;
    if (!V || typeof V.probe !== "function") return { blocked: true, said: "this build of Parallel has no VM bridge (lab/vm). To unblock: update Parallel." };
    var p; try { p = JSON.parse(V.probe()); } catch (e) { return { ok: false, said: "the VM bridge's probe gave no answer it could read" }; }
    var facts = Object.keys(p || {}).slice(0, 8).map(function (k) { return k + " " + (typeof p[k] === "object" ? JSON.stringify(p[k]).slice(0, 40) : String(p[k]).slice(0, 40)); });
    return { ok: !!p, said: "AVF read: " + facts.join(", ") };
  });

  /* Aurora's front door (voice/aurora meridian-door.js): the fixed request goes to the Coder and arrives filled in; small
     talk stays Chat's. The Coder's box is put back as it was. */
  Q.add("door.route", function (text) {
    var Dr = W.MeridianDoor, C = W.MeridianCoder, P = C && C._page;
    if (!Dr || typeof Dr.pick !== "function") return { ok: false, said: "Aurora's front door is not in this page" };
    var putBack = keep("m-coder"), was = P ? { tab: P.tab, task: P.task } : null;
    function restore() { putBack(); if (P && was) { P.tab = was.tab; P.task = was.task; } }
    return Promise.resolve(Dr.pick(text)).then(function (p) {
      if (!p || p.route !== "coder") { restore(); return { ok: false, said: "\"" + text + "\" went to " + (p ? p.route + " (by " + p.by + (p.why ? ": " + p.why : "") + ")" : "nowhere") + ", not to the Coder" }; }
      var g = Dr.go("coder", text);
      if (!g || !g.ok) { restore(); return { ok: false, said: "the Coder did not take it: " + String(g && g.why || "") }; }
      return wait(function () { return P && P.task === String(text) ? true : null; }, 10000).then(function (filled) {
        restore();
        if (!filled) return { ok: false, said: "routed to the Coder (by " + p.by + ") but its box was not filled in within 10 s" };
        return Promise.resolve(Dr.pick("how are you")).then(function (s) {
          var chat = s && s.route === "chat" && !Dr.wantsWork("how are you");
          return chat ? { ok: true, said: "\"" + text + "\" went to the Coder (by " + p.by + ") and arrived filled in; \"how are you\" stays Chat's" }
            : { ok: false, said: "the request reached the Coder, but small talk went to " + (s ? s.route : "nowhere") };
        });
      });
    }, function (e) { restore(); return { ok: false, said: "the front door threw: " + String(e && e.message || e).slice(0, 300) }; });
  }, { maxMs: 40000 });

  var DISC = { w: 96, h: 96, bg: [12, 12, 14], ops: [{ op: "disc", x: 48, y: 48, r: 28, fill: [220, 60, 50] }] };
  Q.add("media.disc", function () {
    var R = W.MeridianRender, M = W.MeridianMedia;
    if (!R || typeof R.render !== "function") return { ok: false, said: "the painter (MeridianRender) is not in this page" };
    var d = M && M.ready ? M.ready().filter(function (x) { return x.name === "Disc"; })[0] : null, scene = d ? d.scene : DISC;
    var pic = R.render(scene), chk = R.checkAgainst("a red disc", scene, pic);
    if (!pic || !pic.ok || !pic.png) return { ok: false, said: "Disc did not paint: " + String(pic && pic.why || "no picture") };
    return chk.ok ? { ok: true, said: "Disc painted (" + scene.w + "x" + scene.h + ", " + Math.round(String(pic.png).length * 0.75 / 1024) + " KB PNG) and the picture check passed; no model" }
      : { ok: false, said: "Disc painted but the picture check failed: " + chk.why };
  });

  Q.add("media.colour", function () {
    var R = W.MeridianRender;
    if (!R || typeof R.checkAgainst !== "function") return { ok: false, said: "the picture check is not in this page" };
    var scene = { w: 48, h: 48, bg: [12, 12, 14], ops: [{ op: "disc", x: 24, y: 24, r: 14, fill: [50, 100, 220] }] }, pic = R.render(scene);
    var has = R.checkAgainst("a blue disc", scene, pic), lacks = R.checkAgainst("a green disc", scene, pic);
    if (has.ok && !lacks.ok) return { ok: true, said: "a blue disc passes \"a blue disc\"; it fails \"a green disc\" as expected (" + lacks.why + ")" };
    return { ok: false, said: (has.ok ? "" : "the blue disc failed \"a blue disc\": " + has.why + ". ") + (lacks.ok ? "the blue disc passed \"a green disc\", which it lacks." : "") };
  });
})(window);
