/* Aurora-orchestrated Self-Check unification tests:
   - Aurora plans scoped/unscoped self-test in Core without auto-starting (respects NativeConfirm core.selftest)
   - Tapping "Start Self-Test" invokes MeridianCore.start("selftest.start", { size, scope }, cb)
   - Aurora summarizes selftest.state deterministically without overriding FAIL to PASS
   - Core › System › Self-Test renders "Run with Aurora" button alongside Quick/Full
   - Auralis.java pokes CoreBoard("voice/aurora") on state transitions
   node voice/aurora/test/selftest_orchestration_test.js */
"use strict";
const fs = require("fs");
const path = require("path");
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const tick = () => new Promise((r) => setTimeout(r, 30));

(async () => {
  /* 1. Aurora in Core: plan -> confirm chip -> MeridianCore.start("selftest.start", ...) */
  const core = K.app("core");
  core.run(`
    window.DOMMatrixReadOnly = window.DOMMatrixReadOnly || function () { return { e: 0, f: 0 }; };
    window.__stStarts = [];
    window.__stState = { ok: true, running: false, result: "FAIL", size: "quick", scope: "labs", summary: "Labs: FAIL (labs.selfcheck)", downloadPath: "Download/Meridian/selftest-1.txt" };
    var origCall = window.MeridianCore && window.MeridianCore.call;
    window.MeridianCore = {
      call: function (m, a) {
        if (m === "selftest.state") return JSON.stringify(window.__stState);
        return origCall ? origCall(m, a) : JSON.stringify({ ok: true });
      },
      start: function (m, a, cb) {
        window.__stStarts.push({ m: m, a: JSON.parse(a || "{}") });
        var resp = { ok: true, started: true, running: true, size: JSON.parse(a || "{}").size || "quick", scope: JSON.parse(a || "{}").scope || "", downloadPath: "Download/Meridian/selftest-now.txt" };
        if (typeof window[cb] === "function") window[cb](JSON.stringify(resp));
        return "1";
      }
    };
  `);

  core.run("MeridianAurora.open(); MeridianAurora.hear('run self-test', true);");
  await tick();
  const chips1 = JSON.parse(core.run("JSON.stringify(MeridianAurora._chips())"));
  ok(core.run("window.__stStarts.length") === 0, "hear('run self-test') does NOT auto-start before owner taps confirm chip", core.run("window.__stStarts.length"));
  ok(chips1.some((c) => /start self-test/i.test(c)), "hear('run self-test') offers Start Self-Test confirm chip", JSON.stringify(chips1));

  const startChip1 = chips1.find((c) => /start self-test/i.test(c));
  if (startChip1) core.run("MeridianAurora._tap(" + JSON.stringify(startChip1) + ")");
  await tick();
  const starts1 = JSON.parse(core.run("JSON.stringify(window.__stStarts)"));
  ok(starts1.length === 1 && starts1[0].m === "selftest.start" && starts1[0].a.size === "quick",
    "tapping Start Self-Test triggers MeridianCore.start('selftest.start', { size: 'quick' })", JSON.stringify(starts1));

  /* 2. Scoped self-test: "test chat and labs" */
  core.run("window.__stStarts = []; MeridianAurora.hear('test chat and labs', true);");
  await tick();
  const chips2 = JSON.parse(core.run("JSON.stringify(MeridianAurora._chips())"));
  ok(core.run("window.__stStarts.length") === 0, "scoped self-test waits for owner confirmation chip");
  const startChip2 = chips2.find((c) => /start self-test/i.test(c));
  if (startChip2) core.run("MeridianAurora._tap(" + JSON.stringify(startChip2) + ")");
  await tick();
  const starts2 = JSON.parse(core.run("JSON.stringify(window.__stStarts)"));
  ok(starts2.length === 1 && starts2[0].m === "selftest.start" && starts2[0].a.size === "quick" && starts2[0].a.scope === "chat,labs",
    "scoped request passes scope: 'chat,labs' to selftest.start", JSON.stringify(starts2));

  /* 3. Full scoped self-test: "run full self-test on aurora" */
  core.run("window.__stStarts = []; MeridianAurora.hear('run full self-test on aurora', true);");
  await tick();
  const chips3 = JSON.parse(core.run("JSON.stringify(MeridianAurora._chips())"));
  const startChip3 = chips3.find((c) => /start self-test/i.test(c));
  if (startChip3) core.run("MeridianAurora._tap(" + JSON.stringify(startChip3) + ")");
  await tick();
  const starts3 = JSON.parse(core.run("JSON.stringify(window.__stStarts)"));
  ok(starts3.length === 1 && starts3[0].a.size === "full" && starts3[0].a.scope === "aurora",
    "full scoped request passes size: 'full', scope: 'aurora'", JSON.stringify(starts3));

  /* 4. Deterministic status summary: FAIL stays FAIL */
  core.run("MeridianAurora.hear('self-test status', true);");
  await tick();
  const lastReply = core.run("((MeridianAurora.talk && MeridianAurora.talk()) || []).filter(function (x) { return x.r === 'aurora'; }).pop().t || ''");
  ok(/FAIL/.test(lastReply) && !/\bPASS\b/.test(lastReply),
    "self-test status summarizes deterministic FAIL without overriding to PASS", lastReply);

  /* 5. Core › System › Self-Test renders Run with Aurora button alongside Quick/Full */
  const pageNode = { innerHTML: "", querySelector: () => null, querySelectorAll: () => [] };
  const origDoc = core.ctx.document;
  core.ctx.document = new Proxy(origDoc, {
    get(target, prop) {
      if (prop === "getElementById") return (id) => id === "page" ? pageNode : target.getElementById(id);
      const v = target[prop];
      return typeof v === "function" ? v.bind(target) : v;
    }
  });
  core.ctx.requestAnimationFrame = (fn) => { fn(); return 1; };
  core.run("coreView('selftest')");
  await tick();
  ok(/data-selftest="quick"/.test(pageNode.innerHTML) && /data-selftest="full"/.test(pageNode.innerHTML) && /data-selftest-aurora="1"/.test(pageNode.innerHTML),
    "Core Self-Test panel keeps Quick/Full and adds Run with Aurora button (data-selftest-aurora)", pageNode.innerHTML.slice(0, 300));

  /* 6. Auralis.java pokes CoreBoard for voice/aurora on state transitions */
  const auralisSrc = fs.readFileSync(path.join(__dirname, "..", "src", "android", "java", "com", "meridian", "core", "auralis", "Auralis.java"), "utf8");
  const pokeMatches = auralisSrc.match(/CoreBoard\.poke\(\s*c\s*,\s*"voice\/aurora"\s*\)/g) || [];
  ok(pokeMatches.length >= 4, "Auralis.java calls CoreBoard.poke(c, \"voice/aurora\") on Aurora state transitions (" + pokeMatches.length + " call sites)", pokeMatches.length);

  /* 7. SelfTestRun.java accepts 3-arg run(Context, Size, String scope), forwards scope to st.run, and reports scope in state() */
  const selfTestRunSrc = fs.readFileSync(path.join(__dirname, "..", "..", "..", "update", "setup", "src", "android", "java", "com", "meridian", "core", "setup", "SelfTestRun.java"), "utf8");
  ok(/static\s+void\s+run\s*\(\s*final\s+Context\s+\w+\s*,\s*final\s+SelfTest\.Size\s+\w+\s*,\s*final\s+String\s+\w+\s*\)/.test(selfTestRunSrc),
    "SelfTestRun.java declares 3-arg run(Context, Size, String scope)");
  ok(/st\.run\(\s*size\s*,\s*scope\s*,\s*header\s*\)/.test(selfTestRunSrc),
    "SelfTestRun.java forwards scope into st.run(size, scope, header)");
  ok(/\.put\(\s*"scope"\s*,/.test(selfTestRunSrc),
    "SelfTestRun.state() exposes current scope");

  /* 8. Core Self-Test panel exposes Stop button (data-selftest-stop) and Aurora handles "stop self-test" */
  ok(/data-selftest-stop="1"/.test(pageNode.innerHTML),
    "Core Self-Test panel includes Stop Self-Test button (data-selftest-stop)", pageNode.innerHTML.slice(0, 300));
  let stopCalled = 0;
  const origCall = core.ctx.MeridianCore.call;
  core.ctx.MeridianCore.call = (m, a) => {
    if (m === "selftest.stop") { stopCalled++; return JSON.stringify({ ok: true, stopped: true, running: false }); }
    return origCall(m, a);
  };
  core.run("window.__stState.running = true;");
  core.ctx.MeridianAurora.hear("stop self-test", true);
  await tick();
  ok(stopCalled === 1, "Aurora 'stop self-test' calls MeridianCore.call('selftest.stop')", stopCalled);

  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})();
