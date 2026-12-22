/* lab.case in Parallel's real page, with the real Android Lab, its engineering layer, its static checks and the Fixer's error reader; the
   library and the page reader are stood in. A case is opened, read, continued; every finding says where it is from; nothing is built,
   approved or started.   node lab/lab/test/caseasktest.js */
"use strict";
const fs = require("fs"), path = require("path"), K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 900) : "")); if (!c) fails++; };
const FX = path.join(__dirname, "..", "..", "android", "test", "fixtures", "android"), F = (p) => ({ path: p, text: fs.readFileSync(path.join(FX, p), "utf8") });
const a = K.app("parallel", { window: { AbortController, URL } });
a.run("(function (f, c) { setTimeout = f; clearTimeout = c; })")(setTimeout, clearTimeout);
a.run(`var FIND = null, PAGE = [], STARTED = [], TOLD = [];
  MeridianEngines.answer("knowledge", "find", function (q) { FIND = q; return { verdict: "found", text: "CARD", used: ["c9", "k2"], cards: [{ id: "c9", title: "A HAL that does not start", status: "proven", from: "library" }, { id: "k2", title: "Android HAL engineering", status: "SOURCE", from: "career" }] }; });
  MeridianEngines.answer("knowledge", "outcome", function (o) { TOLD.push(o); return { verdict: "kept" }; });
  MeridianEngines.answer("research", "read", function (q) { PAGE.push(q.url); return { text: "The light HAL needs its rc file.", title: "HAL guide", url: q.url, date: "2026-10-01", verdict: "read" }; });
  window.MeridianWork = { available: function () { return "1"; }, app: function () { return "parallel"; }, start: function (k) { STARTED.push(k); return "ok"; }, cancel: function () { } };`);
const J = (c) => JSON.parse(a.run("JSON.stringify(" + c + ")") || "null");
const ask = async (q) => { a.run("R = null"); await a.run(`MeridianEngines.ask("lab", "case", ${JSON.stringify(q)}).then(function (r) { R = r; })`); return J("R"); };
const from = (r, w) => r.output.findings.filter((f) => f.from === w);
(async () => {
  let r = await ask({ text: "The light HAL does not start after boot, see https://x.example/hal.", log: "init: starting service 'light'...\ninit: error: vendor/etc/init/light.rc: 7: invalid keyword 'clas'\ninit: error: vendor/etc/init/light.rc: 8: invalid keyword 'clas'\nok\npassword=hunter2hunter2 failed" });
  ok(r.state === "done" && r.output.caseId && a.run(`MeridianAndroidLab.engine.get(${JSON.stringify(r.output.caseId)}).status`) === "NEW", "a description and a log open a case", r);
  ok(from(r, "given").some((f) => /invalid keyword 'clas'/.test(f.text) && f.line === 2) && from(r, "given").filter((f) => /clas/.test(f.text)).length === 1, "the log's error lines are findings that were given, each once, with their line", r.output.findings);
  ok(!/hunter2/.test(JSON.stringify(r)), "a secret in the log is not repeated");
  ok(from(r, "inferred").length >= 1 && from(r, "measured").length === 0 && r.verdict === "", "what is read out of the words is inferred; nothing was measured, so there is no verdict", r.output);
  ok(from(r, "library").length === 2 && from(r, "library")[0].status === "proven" && J("FIND").career === 3 && r.used.includes("c9") && r.used.includes("k2"), "the library's cards and competencies are named, with their own status", [r.used, J("FIND")]);
  ok(J("PAGE").join() === "https://x.example/hal" && from(r, "given").some((f) => /HAL guide/.test(f.text)), "the link in it was read", J("PAGE"));
  ok(/light\.rc/.test(r.output.next.text) && r.output.built === false && r.output.proven === false && /Nothing was checked, built or tried/.test(r.output.done), "the next step asks for the file the log names, and nothing is claimed", r.output.next);

  const id = r.output.caseId;
  r = await ask({ caseId: id, files: [F("dt/broken-semicolon.dts")] });
  ok(r.output.caseId === id && r.verdict === "fail" && from(r, "measured").some((f) => f.file === "dt/broken-semicolon.dts" && f.line === 7 && f.level === "error"), "the same case goes on with a file: its real check finds the error on its line", r.output);
  ok(/Ask the Fixer/.test(r.output.next.text) && r.output.next.owner === true && J(`MeridianAndroidEng.tasks.get(${JSON.stringify(r.output.taskId)})`).diffs.length === 0, "the change is the owner's to ask for: none was made", r.output.next);
  r = await ask({ text: "is this device tree right", files: [F("dt/acme-board.dts"), F("dt/acme-soc.dtsi")] });
  ok(r.verdict === "pass" && /Build it/.test(r.output.next.text) && /Only the static checks ran/.test(r.output.done), "clean files: the checks passed, and it says that is all that was done", r.output);
  const tasks = r.output.taskId;
  ok(J("STARTED").length === 0 && J(`MeridianAndroidEng.tasks.ladder(${JSON.stringify(tasks)})`).top === "STATIC_CHECKED" && !(J(`MeridianAndroidLab.engine.get(${JSON.stringify(id)})`).approvals || []).length, "no job was started, nothing was approved, no stage above the checks is claimed", J("STARTED"));
  r = await ask({}); ok(r.state === "failed" && /Say what is wrong/.test(r.why), "nothing given: it says what to give", r);
  r = await ask({ caseId: "engnone" }); ok(r.state === "failed" && /no case engnone/.test(r.why), "an unknown case is said", r);

  /* Labs' last test run on this phone is a measurement too; and its results go to Core under the app's own name */
  a.run(`MeridianLabsEngine.runs = function () { return [{ id: "r1", target: "phone", at: Date.now() - 1000, results: [{ id: "se.enforce", name: "SELinux is enforcing", status: "FAIL", detail: "permissive", at: 1 }, { id: "x", name: "ok", status: "PASS" }] }]; };`);
  r = await ask({ text: "the phone feels wrong" });
  ok(from(r, "measured").length === 1 && /SELinux is enforcing/.test(from(r, "measured")[0].text) && r.used.includes("labs run r1"), "a failed Labs test of this phone is a measured finding", r.output.findings);
  /* the page shows the answer in words */
  a.run(`E = MeridianAndroidEng.ui; `);
  const t = J("MeridianAndroidEng.tasks.list()")[0].id;
  await a.run(`E.act("ae-sel", ${JSON.stringify(t)}).then(function () { return E.act("ae-check"); })`);
  const html = a.run("E.html()"), out = /mal-ae-out">([\s\S]*?)<\/pre>/.exec(html);
  ok(out && !/[{}]|&quot;/.test(out[1]) && /error\(s\)/.test(out[1]), "a result on the Engineering page is written in words, not as JSON", out && out[1]);
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
