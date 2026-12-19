/* meridian-steps.js: a run and its steps, the one working run, the sheet's words, and MeridianJobs' calls as steps.
   node tools/check/test_stations.js front/steps */
"use strict";
const path = require("path");
const fs = require("fs");
globalThis.window = globalThis;
require(path.join(__dirname, "..", "..", "..", "kernel", "clock", "web", "meridian-clock.js"));
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
require(path.join(__dirname, "..", "..", "..", "kernel", "page", "web", "meridian-page.js"));
require(path.join(__dirname, "..", "web", "meridian-steps.js"));
const S = globalThis.MeridianSteps;

/* a run, a step, its end */
const a = S.begin("Coder", "fix the <b> tag");
const s1 = a.step("file", "Read app.py", "12 lines");
a.done(s1, true, "read");
const s2 = a.step("weird", "Something", "");
let r = S.runs()[0];
ok(r.engine === "Coder" && r.steps.length === 2 && r.steps[0].ok === true && r.steps[0].end >= r.steps[0].t0 && r.steps[0].detail === "12 lines\nread", "a step has a kind, a time and its words; done adds what happened", r.steps[0]);
ok(r.steps[1].kind === "note" && r.steps[1].end === 0, "an unknown kind is a note; an open step is running", r.steps[1]);
ok(S.current() && S.current().id === a.id, "the one working run is the current run (MeridianJobs adds its calls to it)");
const b = S.begin("Media", "draw a cube");
ok(S.current() === null, "two working runs: no current run, so a call is not put in the wrong one");
b.note("Tool: MeridianRender", "", true, "tool"); b.end(true, "Painted.");
ok(S.current() && S.current().id === a.id, "an ended run is not working");
a.end(false, "The check failed.");
r = S.runs().find((x) => x.id === a.id);
ok(r.ok === false && r.summary === "The check failed." && r.steps[1].cut === true && r.steps[1].ok === null, "a run's end closes a step that was still open, as not finished", r.steps[1]);
ok(a.step("file", "late") === "" && S.runs().find((x) => x.id === a.id).steps.length === 2, "an ended run takes no more steps");
r.steps[0].detail = "x"; ok(S.runs().find((x) => x.id === a.id).steps[0].detail !== "x", "runs() gives copies; the page's runs are not changed from outside");

/* the sheet's words */
const h = S.html(S.runs().find((x) => x.id === a.id));
ok(/failed · 2 steps/.test(h) && /mst-row ok/.test(h) && /mst-row cut/.test(h) && /Did not finish: the run ended first\./.test(h), "the sheet says failed, the step count, which step passed and which did not finish", h.slice(0, 400));
ok(!/<b>\s*tag/.test(h) && S.html(S.runs().find((x) => x.id === a.id)).indexOf("fix the <b>") < 0, "words are escaped");
ok(/Nothing has run/.test(S.html(null)), "no run: the sheet says so");
const stepsSrc = fs.readFileSync(path.join(__dirname, "..", "web", "meridian-steps.js"), "utf8");
ok(/data-mst-diagram/.test(stepsSrc) && /fromRun/.test(stepsSrc) && /The diagram is not on this page\. Nothing was drawn\./.test(stepsSrc), "the sheet can draw the run it already shows");
ok(S.html(S.runs()[0]).indexOf("data-mst-diagram") < 0, "the diagram button is the sheet's, not a row of the run");
ok(globalThis.MeridianPage.need("steps.sheet") === S, "handed down under steps.sheet (kernel/page), so the engines below the front reach it");
ok(JSON.stringify(S.KINDS) === JSON.stringify(["model", "tool", "check", "file", "search", "core", "note"]), "the step kinds");
for (let i = 0; i < 14; i++) S.begin("Lab", "run " + i).end(true, "");
ok(S.runs().length === 12, "the page keeps the last 12 runs", S.runs().length);

/* MeridianJobs: a call made while one run works is one of its steps, with the port and the time */
const started = [], recs = {};
globalThis.MeridianWork = { available: () => "1", app: () => "parallel", start: (k, id, req) => { started.push({ k, id, req: JSON.parse(req) }); return "ok"; }, cancel: () => "ok" };
globalThis.MeridianBus = { read: (port, id) => (recs[id] ? { data: recs[id] } : null), subscribe: () => () => {} };
require(path.join(__dirname, "..", "..", "..", "phone", "termux-jobs", "web", "meridian-jobs.js"));
const J = globalThis.MeridianJobs;
(async function () {
  const c = S.begin("Fixer", "Fix main.py");
  const p = J.model("fixer", "/v1/chat/completions", { messages: [] }, { prefix: "t" });
  setTimeout(() => { recs[started[0].id] = { state: "done", code: 200, ms: 2400, text: "{}", route: { job: "fixer", port: 8081, tried: [8080, 8081], why: "8080 busy" } }; }, 20);
  await p;
  let st = S.runs().find((x) => x.id === c.id).steps;
  ok(st.length === 1 && st[0].kind === "model" && st[0].title === "Model: Core's job fixer" && st[0].ok === true && /Port 8081 \(tried 8080, 8081\): 8080 busy\. Answered in 2\.4 s\./.test(st[0].detail), "a model call is a step: the job, the port Core chose and why, the time", st[0]);
  const q = J.model("fixer", "/v1/chat/completions", {}, { prefix: "t", steps: false });
  setTimeout(() => { recs[started[1].id] = { state: "error", err: "no-model: none" }; }, 20);
  await q;
  ok(S.runs().find((x) => x.id === c.id).steps.length === 1, "steps: false keeps a call out of the sheet");
  const f = J.run("termux", { script: "true" }, { prefix: "t" });
  setTimeout(() => { recs[started[2].id] = { state: "error", err: "Termux is not set up" }; }, 20);
  await f;
  st = S.runs().find((x) => x.id === c.id).steps;
  ok(st[1].kind === "core" && st[1].title === "Termux job" && st[1].ok === false && /Termux is not set up/.test(st[1].detail), "a failed Core call is a failed step with Core's reason", st[1]);
  c.end(true, "");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
