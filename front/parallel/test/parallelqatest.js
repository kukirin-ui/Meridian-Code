/* Parallel's Self-Test checks (front/parallel parallel-qa.js, CLAUDE2-TASKS-8) on the assembled page: the real painter and
   picture check; stand-ins for what needs Termux or a model (template repair, the Coder, the Labs engine, the VM bridge),
   so what each check concludes from their answers, and what it puts back, is tested here.
   node tools/check/test_stations.js front/parallel */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };

(async () => {
  const a = K.app("parallel");
  const run = (name, arg) => a.run("MeridianQA.run(" + JSON.stringify(name) + ", " + JSON.stringify(arg || "") + ").then(r => JSON.stringify(r))").then(JSON.parse);
  const names = JSON.parse(a.run("JSON.stringify(MeridianQA.names())"));
  ok(["fixer.diagnose", "fixer.template", "coder.fix", "labs.phone", "labs.avf", "labs.selfcheck", "media.disc", "media.colour", "ping"].every((n) => names.includes(n)), "Parallel registers its fixed checks", names.join(","));

  let r = await run("media.disc");
  ok(r.ok && /Disc painted \(96x96, .* KB PNG\) and the picture check passed; no model/.test(r.said), "media.disc: the ready picture paints and passes the picture check", JSON.stringify(r));
  r = await run("media.colour");
  ok(r.ok && /fails "a green disc" as expected \(colour green is named but not painted\)/.test(r.said), "media.colour: a named colour passes, a missing one fails (both expected)", JSON.stringify(r));

  /* Diagnose of a pasted error on the assembled page: dgRecheck read the fix ladder of a diagnosis (kind mbd), which has
     none, and threw before anything was painted. Self-Test found it in a browser; the report itself is checked there (this
     page's DOM is a stand-in, so its text is not). */
  let threw = "";
  try { a.run(`MeridianPage.need("parallel.pmDiagnose")({ cmd: "python3 total.py", out: "NameError: name undefined_total is not defined" })`); } catch (e) { threw = String(e.message); }
  ok(threw === "", "Diagnose of a pasted error starts without throwing", threw);

  /* template repair: what it answers decides PASS, FAIL or BLOCKED; the priors it would teach are put back */
  a.run(`localStorage.setItem("meridian-repair-priors", "BEFORE");
    window.MeridianRepair = { repair: function (c, o) { localStorage.setItem("meridian-repair-priors", "TAUGHT"); window.__case = c; window.__budget = o.budget;
      return Promise.resolve(window.__repairAnswer); } };`);
  a.run(`window.__repairAnswer = { ok: true, pattern: "unknown-name", desc: "totl -> total", tries: 2 }`);
  r = await run("fixer.template", "print(totl([1]))\n");
  ok(r.ok && r.said === "repaired by the template unknown-name (totl -> total), proven by the Sandbox in 2 run(s); no model", "fixer.template: a template proven in the Sandbox passes", JSON.stringify(r));
  ok(a.run(`localStorage.getItem("meridian-repair-priors")`) === "BEFORE", "the repair priors are put back: Self-Test teaches nothing");
  ok(a.run(`__case.lang + " " + __case.files[0].path + " " + JSON.stringify(__case.expect) + " " + __budget`) === 'python total.py "6\\n" 8', "the fixed snippet goes in as the broken file, with its expected output and a small budget");
  a.run(`window.__repairAnswer = { ok: false, tries: 0, error: "the Sandbox (Termux jobs) is not in this page" }`);
  r = await run("fixer.template", "x");
  ok(r.blocked && /To unblock: open Termux once/.test(r.said), "no Termux for the Sandbox is BLOCKED with its action", JSON.stringify(r));
  a.run(`window.__repairAnswer = { ok: false, tries: 8 }`);
  r = await run("fixer.template", "x");
  ok(!r.ok && !r.blocked && /no template made the Sandbox run pass in 8 run/.test(r.said), "no passing template is a FAIL", JSON.stringify(r));

  /* the Coder: automatic, no learning; the check must pass; Undo always puts the changes back */
  a.run(`window.__undos = 0; window.__checkCode = 0; window.__sessionOpts = null; window.__learned = 0;
    window.__coderEnd = { status: "done", summary: "a learned fix, no model edit: partz -> parts" };
    window.MeridianCoder = Object.assign({}, MeridianCoder, {
      pageEnv: function () { return { job: function (cmd) { window.__checkCmd = cmd; return Promise.resolve({ code: window.__checkCode, out: window.__checkCode ? "NameError" : "ok" }); },
        learn: function () { window.__learned++; }, outcome: function () { window.__learned++; } }; },
      session: function (opts, env) { window.__sessionOpts = opts; window.__env = env;
        return { start: function () { env.learn({}); env.outcome({}); return Promise.resolve(window.__coderEnd); }, undoAll: function () { window.__undos++; return Promise.resolve(); }, answer: function () { } }; } });`);
  r = await run("coder.fix", "~/selftest/calc");
  ok(r.ok && r.said === "fixed by a learned fix, no model edit: partz -> parts; the check passed; Undo put every change back", "coder.fix: fixed, checked, put back", JSON.stringify(r));
  ok(a.run(`__sessionOpts.mode + " " + __sessionOpts.cards + " " + __sessionOpts.repro + " " + __sessionOpts.root`) === "all false false ~/selftest/calc", "the session is automatic, with no cards and no extra reproduction, on Self-Test's project");
  ok(a.run(`__learned`) === 0, "the run saves no card and sends no outcome");
  ok(a.run(`__undos`) === 1 && a.run(`__checkCmd`) === 'cd "$HOME"/selftest/calc && python3 test_calc.py', "Undo runs once, after the project's own check");
  a.run(`window.__checkCode = 1`);
  r = await run("coder.fix", "~/selftest/calc");
  ok(!r.ok && /but the check still fails/.test(r.said) && a.run(`__undos`) === 2, "done but failing check is a FAIL, still put back", JSON.stringify(r));
  a.run(`window.__coderEnd = { status: "failed", note: "no-model: no server for the agent job" }`);
  r = await run("coder.fix", "~/selftest/calc");
  ok(r.blocked && /add a chat model for 8080 in Core › Models/.test(r.said) && a.run(`__undos`) === 3, "no model and no passing learned fix is BLOCKED with its action", JSON.stringify(r));

  /* Labs */
  a.run(`window.MeridianLabsEngine = { phoneCheck: function () { return Promise.resolve(window.__labs); } };
    window.__labs = [{ id: "dev.identity", name: "Identity", status: "PASS", detail: "" }, { id: "dev.avf", name: "AVF", status: "PASS", detail: "" }, { id: "svc.init", name: "Init", status: "UNKNOWN", detail: "no services" }];`);
  r = await run("labs.phone");
  ok(r.ok && r.said === "3 read-only checks ran (2 PASS, 1 UNKNOWN): dev.identity PASS, dev.avf PASS, svc.init UNKNOWN", "labs.phone: the read-only checks ran", JSON.stringify(r));
  a.run(`window.__labs2 = __labs; window.__labs = __labs.map(x => Object.assign({}, x, { status: "BLOCKED", detail: "Needs Termux: it did not answer." }))`);
  r = await run("labs.phone");
  ok(r.blocked && /none of the 3 read-only checks could read the phone: Needs Termux/.test(r.said), "every check blocked is BLOCKED, not a pass", JSON.stringify(r));
  a.run(`window.__labs = __labs2`);
  a.run(`__labs[2].detail = "No answer in 30 s: the result is unknown, not a failure."`);
  r = await run("labs.phone");
  ok(!r.ok && /1 of 3 did not run: Init/.test(r.said), "a check that did not answer is a FAIL", JSON.stringify(r));
  a.run(`window.MeridianVm = { probe: function () { return JSON.stringify({ supported: true, protectedVm: false, api: 35 }); } }`);
  r = await run("labs.avf");
  ok(r.ok && r.said === "AVF read: supported true, protectedVm false, api 35", "labs.avf: the VM bridge's facts are read", JSON.stringify(r));
  a.run(`delete window.MeridianVm`);
  r = await run("labs.avf");
  ok(r.blocked && /no VM bridge/.test(r.said), "no VM bridge is BLOCKED", JSON.stringify(r));

  r = await run("labs.selfcheck");
  ok(r.ok && /Android Lab self-check passed/i.test(r.said), "labs.selfcheck: runs real MeridianAndroidLab.selfCheck() and passes", JSON.stringify(r));
  a.run(`window.__origLab = window.MeridianAndroidLab; window.MeridianAndroidLab = { selfCheck: function () { return { ok: false, failed: ["sandbox.check"] }; } };`);
  r = await run("labs.selfcheck");
  ok(!r.ok && !r.blocked && /sandbox\.check/.test(r.said), "labs.selfcheck: failing selfCheck returns deterministic FAIL", JSON.stringify(r));
  a.run(`window.MeridianAndroidLab = window.__origLab;`);

  /* Aurora's front door: the real router picks; the Coder's box is filled by the page's own routeTask (stand-in bus delivery) */
  a.run(`window.__sent = null; MeridianCoder._page.task = "the owner's own task"; localStorage.setItem("m-coder", "OWNER");
    MeridianDoor.go = function (route, text) { window.__sent = route; MeridianCoder.prefill("project", text); return { ok: true, fills: true }; };`);
  r = await run("door.route", "fix the parser in ~/selftest/calc");
  ok(r.ok && /went to the Coder \(by \w+\) and arrived filled in; "how are you" stays Chat's/.test(r.said), "door.route: the request reaches the Coder filled in; small talk stays Chat's", JSON.stringify(r));
  ok(a.run(`MeridianCoder._page.task`) === "the owner's own task" && a.run(`localStorage.getItem("m-coder")`) === "OWNER", "the Coder's box is put back as the owner left it");
  a.run(`MeridianDoor.go = function () { return { ok: false, why: "Core did not take it: open Coder and paste it" }; }`);
  r = await run("door.route", "fix the parser in ~/selftest/calc");
  ok(!r.ok && /the Coder did not take it: Core did not take it/.test(r.said), "a request Core did not take is a FAIL", JSON.stringify(r));

  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
