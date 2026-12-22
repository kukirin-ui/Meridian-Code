/* models.state and models.serve (engine/router meridian-router.js) on the assembled pages, with a stand-in for Core's work
   service: what runs comes from Core, a start is told as done only when Core sees the port answer, and a refusal comes with
   its sentence.   node tools/check/test_stations.js engine/router */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
const core = `var STARTED = [], CANCELLED = [], RECS = {}, UP = {}, WHY = "", HANG = false, PORTS = null;
  window.MeridianWork = { available: function () { return "1"; }, app: function () { return window.MERIDIAN_APP; }, cancel: function (id) { CANCELLED.push(id); return "ok"; },
    start: function (kind, id, js) { var q = JSON.parse(js); STARTED.push({ kind: kind, q: q, id: id });
      if (kind === "ports") RECS[id] = { state: "done", text: PORTS || JSON.stringify({ ok: true, freeMb: 5100, ports: [8080, 8081].map(function (p) { return { port: p, state: UP[p] ? "loaded" : "stopped", running: UP[p] || "", ctxNow: UP[p] ? 8192 : 0, vision: UP[p] ? "no" : "", tps: UP[p] ? 18 : 0, why: "" }; }) }) };
      else if (HANG) RECS[id] = { state: "running", text: "" };
      else { var p = Number(q.job) || 8081; if (!WHY) { if (kind === "wake") UP[p] = "Qwen3.5-4B-Q4_K_M"; else delete UP[p]; }
        RECS[id] = { state: kind === "sleep" && WHY ? "error" : "done", err: kind === "sleep" ? WHY : "", text: WHY ? "NOFIT 4100 2500" : "READY " + p + " 8192", route: { job: q.job, port: p, why: WHY, tried: [] } }; }
      return "ok"; } };
  var read0 = MeridianBus.read; MeridianBus.read = function (p, id) { return /^tlm\\.work\\./.test(p) ? (RECS[id] ? { data: RECS[id] } : null) : read0.call(MeridianBus, p, id); };`;
const page = (app) => { const a = K.app(app, { window: { AbortController, DOMMatrixReadOnly: function () { this.e = this.f = 0; } } }); a.run(core); a.J = (c) => JSON.parse(a.run("JSON.stringify(" + c + ")") || "null");
  a.ask = async (n, q) => { a.run("R = null"); await a.run(`MeridianEngines.ask("models", "${n}", ${JSON.stringify(q)}).then(function (r) { R = r; })`); return a.J("R"); }; return a; };
(async () => {
  for (const app of ["chat", "nullcloud", "parallel"]) {
    const a = page(app); let r = await a.ask("state", {});
    ok(r.state === "done" && r.output.ports.length === 2 && r.output.freeMb === 5100 && !r.used.length, app + ": every port and the free memory", r);
    r = await a.ask("serve", { port: 8081 });
    ok(r.verdict === "pass" && r.output.port === 8081 && r.output.running === "Qwen3.5-4B-Q4_K_M" && r.output.ctxNow === 8192 && r.output.vision === "no" && r.output.tps === 18, app + ": started, and what runs there now", r);
    ok(a.J("STARTED").filter((x) => x.kind !== "ports").map((x) => x.kind + x.q.job + x.q.on).join() === "wake8081false", app + ": through Core's one wake job; a running model is not replaced", a.J("STARTED"));
    if (app !== "parallel") continue;
    r = await a.ask("serve", { job: "agent", fresh: true });
    ok(r.verdict === "pass" && r.output.port === 8081 && a.J("STARTED").filter((x) => x.kind === "wake").pop().q.on === true, "a job name: Core says which port; fresh takes the changed settings", r);
    r = await a.ask("serve", { port: 8081, on: false });
    ok(r.verdict === "pass" && r.output.state === "stopped" && a.J("STARTED").some((x) => x.kind === "sleep"), "stopped through Core", r);
    a.run('WHY = "Port 8081 was not started: its model needs about 4100 MB and 2500 MB are free."');
    r = await a.ask("serve", { port: 8081 });
    ok(r.state === "done" && r.verdict === "fail" && /4100 MB/.test(r.output.why) && r.evidence === "NOFIT 4100 2500", "the memory guard's no comes back as its sentence", r);
    a.run('WHY = "Port 8080 is set never to sleep: only you stop it."'); r = await a.ask("serve", { port: 8080, on: false });
    ok(r.verdict === "fail" && /only you stop it/.test(r.output.why), "the owner's choice stands", r);
    a.run('WHY = ""; HANG = true; R = null; STARTED = []; P = MeridianEngines.ask("models", "serve", { port: 8080 }, { run: "s1" }).then(function (r) { R = r; }); MeridianEngines.stop("s1")'); await a.run("P");
    ok(a.J("R").state === "stopped" && a.J("CANCELLED").length === 1 && a.J("CANCELLED")[0] === a.J("STARTED")[0].id, "Stop stops the start in Core too", [a.J("R"), a.J("CANCELLED")]);
    a.run('HANG = false; PORTS = "old"'); r = await a.ask("state", {});
    ok(r.state === "failed" && /same version/.test(r.why), "an answer that is no port list: a clear sentence", r);
    a.run("window.MeridianWork = null"); r = await a.ask("state", {});
    ok(r.state === "failed" && /Meridian Core is needed/.test(r.why), "without Core it says so", r);
  }
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL threw " + e.stack); process.exit(1); });
