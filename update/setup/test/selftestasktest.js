/* assurance.selftest and assurance.health (meridian-selftest.js, meridian-health.js) in the apps' real pages, with Core's data
   played by a table: start, live steps, Stop, the result told once; an engine that gives no answer becomes a Health row and
   the row goes when it answers. node tools/check/test_stations.js update/setup */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function page(app) {
  const a = K.app(app, { window: { setTimeout, clearTimeout, setInterval, clearInterval, Date, AbortController } });
  a.run(`window.__d = {}; window.MeridianData = { available: function () { return "1"; }, get: function (ns, k) { return (window.__d[ns] || {})[k] || null; },
    put: function (ns, k, v) { (window.__d[ns] = window.__d[ns] || {})[k] = v; return "ok"; }, del: function (ns, k) { delete (window.__d[ns] || {})[k]; return "ok"; }, list: function (ns) { return JSON.stringify(window.__d[ns] || {}); } };
    window.__open = []; window.MeridianPhone = { openApp: function (p) { window.__open.push(p); }, appInstalled: function () { return true; } };
    window.__done = []; window.CustomEvent = function (n, o) { this.type = n; this.detail = o.detail; }; window.dispatchEvent = function (e) { window.__done.push(e); };
    window.__ticks = []; window.MeridianClock = Object.assign({}, window.MeridianClock); window.MeridianClock.every = function (s, f) { var x = { f: f, stop: function () { x.off = true; } }; window.__ticks.push(x); return x; };`);
  a.ask = async (e, n, i, o) => { a.run(`window.__r = null; MeridianEngines.ask("${e}", "${n}", ${JSON.stringify(i)}, ${JSON.stringify(o || {})}).then(function (r) { window.__r = r; })`); for (let t = 0; t < 500 && a.run("!window.__r"); t++) await sleep(10); return JSON.parse(a.run("JSON.stringify(window.__r)")); };
  a.set = (ns, k, v) => a.run(`MeridianData.put("${ns}", "${k}", ${JSON.stringify(JSON.stringify(v))})`);
  a.tick = () => a.run("window.__ticks.filter(function (x) { return !x.off; }).forEach(function (x) { x.f(); })");
  return a;
}
(async () => {
  const c = page("chat");
  let r = await c.ask("assurance", "selftest", { do: "state" });
  ok(r.verdict === "none" && /has not run yet/.test(r.output.text), "no run yet: said plainly", JSON.stringify(r));
  c.run(`window.__r = null; MeridianEngines.ask("assurance", "selftest", { do: "start", size: "quick", scope: "labs" }).then(function (r) { window.__r = r; })`);
  await sleep(30);
  const asked = JSON.parse(c.run("window.__d.selftest.ask"));
  ok(asked.size === "quick" && asked.scope === "labs" && c.run("window.__open.join()") === "com.meridian.core" && c.run("window.__r === null"), "from Chat: the request goes to Core, Core opens, and nothing has started yet", JSON.stringify(asked));
  const t = Date.now(); c.set("selftest", "state", { running: true, startedAt: t, size: "quick", scope: "labs", step: "labs.open", index: 1, total: 4, at: t });
  c.set("selftest", "answer", { id: asked.id, ok: true });
  for (let i = 0; i < 200 && c.run("!window.__r"); i++) await sleep(10);
  r = JSON.parse(c.run("JSON.stringify(window.__r)"));
  ok(r.verdict === "started" && /about 5 minutes/.test(r.output.text), "the owner's yes in Core: started, with how long it takes", JSON.stringify(r));
  const run = () => JSON.parse(c.run("JSON.stringify(MeridianSteps.runs()[0] || null)"));
  ok(run() && run().engine === "Self-Test" && /1 \/ 4 · 25 %/.test(run().steps[0].live), "live progress is on the steps sheet", JSON.stringify(run()));
  r = await c.ask("assurance", "selftest", { do: "stop" });
  ok(r.verdict === "stopping" && c.run("window.__d.selftest.stop") === String(t), "Stop names this run, so no other can be stopped by it", c.run("window.__d.selftest.stop"));
  c.set("selftest", "state", { running: false, startedAt: t, size: "quick", scope: "labs", result: "FAIL", words: "Self-Test Quick (labs) found something: 3 checks passed, 1 failed, 0 could not run. Failed: labs.avf.", downloadPath: "Download/Meridian/selftest-1.txt", at: Date.now() });
  c.tick(); c.tick();
  ok(c.run("window.__done.length") === 1 && /found something: 3 checks passed, 1 failed/.test(c.run("window.__done[0].detail.said")) && run().end && run().ok === false, "the end is told once, as it was: a fail stays a fail", c.run("JSON.stringify(window.__done)"));
  r = await c.ask("assurance", "selftest", { do: "state" }); ok(r.verdict === "fail", "the state reads the result back", r.verdict);
  c.set("selftest", "state", { running: true, startedAt: t, at: Date.now() - 60000 });
  r = await c.ask("assurance", "selftest", { do: "state" }); ok(r.verdict === "interrupted", "a run whose Core went silent is said to be cut short", r.verdict);
  c.run(`window.__r = null; MeridianEngines.ask("assurance", "selftest", { do: "start" }).then(function (r) { window.__r = r; })`); await sleep(30);
  c.set("selftest", "answer", { id: JSON.parse(c.run("window.__d.selftest.ask")).id, ok: false, why: "You chose not to start it." });
  for (let i = 0; i < 200 && c.run("!window.__r"); i++) await sleep(10);
  ok(c.run("window.__r.verdict") === "declined", "the owner's no is a no", c.run("JSON.stringify(window.__r)"));

  /* Health in words, and an engine that does not answer */
  c.set("health", "maint", { ok: true, summary: "One thing needs you.", needYou: 1, at: Date.now(), items: [{ id: "roster:gaming", level: 1, title: "Gaming is out of step with Core." }, { id: "search", level: 2, title: "Search by meaning could not be started.", fix: "Start it again in Termux" }],
    pulse: [{ id: "core.caretaker", state: "OFF", beat: { at: 1 } }, { id: "core.modelgate", state: "FAILING", beat: { at: Date.now() - 600000, err: "no model" } }] });
  r = await c.ask("assurance", "health", {});
  ok(r.verdict === "needs-you" && r.output.todo.id === "search" && /What to do first: Core, Health, Repair: Start it again in Termux/.test(r.output.text), "health: the worst first and the one thing to do", r.output.text);
  ok(r.output.failed.length === 1 && /failed 10 minutes ago: no model/.test(r.output.text) && r.output.off.length === 1, "health: what failed and what is off, from their own pulse", r.output.text);
  c.run(`MeridianEngines.answer("knowledge", "choose", function () { return new Promise(function () { }); }); MeridianEngines.ASKS["knowledge.choose"][2] = 0.05;`);
  await c.ask("knowledge", "choose", { what: "x", options: ["a"] }); await c.ask("knowledge", "choose", { what: "x", options: ["a"] });
  const down = JSON.parse(c.run(`(window.__d["engines.down"] || {})["chat:knowledge.choose"] || "null"`));
  ok(down && down.n === 2 && /no answer in/.test(down.why), "an engine that used its whole time without an answer is recorded for Health, counted", JSON.stringify(down));
  c.run(`MeridianEngines.answer("knowledge", "choose", function () { return { verdict: "defaults", order: ["a", "b"] }; });`);
  await c.ask("knowledge", "choose", { what: "x", options: ["a"] });
  ok(c.run(`!(window.__d["engines.down"] || {})["chat:knowledge.choose"]`), "and the record goes when it answers again");

  /* Self-Test's questions to the engines, on the page */
  r = JSON.parse(await c.run(`MeridianQA.run("engine.list").then(function (r) { return JSON.stringify(r); })`));
  ok(/here: .*knowledge\.find.*\| all: .*phone\.read/.test(r.said), "a page says which asks it answers", r.said);
  const q = async (k) => JSON.parse(await c.run(`MeridianQA.run("engine.ask", "${k}").then(function (r) { return JSON.stringify(r); })`));
  r = await q("knowledge.choose"); ok(r.ok, "a good answer passes", JSON.stringify(r));
  c.run(`MeridianEngines.answer("knowledge", "choose", function () { return { verdict: "defaults" }; });`);
  r = await q("knowledge.choose"); ok(!r.ok && /did not order/.test(r.said), "an answer without its form fails", JSON.stringify(r));
  r = await q("nobody.knows"); ok(r.ok && /not in this build/.test(r.said), "an ask this build does not have is said to be missing, not failed", JSON.stringify(r));
  /* every ask has a harmless question or a reason why not, and each question is really asked by the scenario (Java) */
  const all = JSON.parse(c.run("JSON.stringify(Object.keys(MeridianEngines.ASKS))")), probes = JSON.parse(c.run("JSON.stringify(Object.keys(MeridianSelfTest.probes))")), un = JSON.parse(c.run("JSON.stringify(MeridianSelfTest.unasked)"));
  const lost = all.filter((k) => probes.includes(k) === !!un[k]), stale = probes.concat(Object.keys(un)).filter((k) => !all.includes(k));
  ok(!lost.length && !stale.length && Object.values(un).every((w) => w.length > 20), all.length + " asks: " + probes.length + " have a question, " + Object.keys(un).length + " say why not", JSON.stringify([lost, stale]));
  const java = require("fs").readFileSync(K.root + "/update/setup/src/main/java/meridian/update/setup/SelfTest.java", "utf8"), asked2 = [...java.matchAll(/ask\("(\w+)", "([\w.]+)"\)/g)].map((m) => [m[1], m[2]]);
  ok(probes.every((k) => asked2.some((x) => x[1] === k)) && asked2.every((x) => probes.includes(x[1])), "Self-Test asks every question it has", JSON.stringify([probes, asked2]));
  const missing = asked2.filter(([app, k]) => !K.app(app).run(`MeridianEngines.has(...${JSON.stringify(k.split("."))})`));
  ok(!missing.length, "each on a page that has the engine", JSON.stringify(missing));
  /* the new ones, answered by the real engines on Chat's page; Core's work service is played for models.serve */
  const f = page("chat"), before = f.run("JSON.stringify([localStorage.length, window.__d])");
  f.run(`MeridianEngines.answer("run", "job", function (q) { window.__job = q; return { ok: false, text: "", err: "Core does not start 1: it is no model server Core may start.", route: { job: "1", port: 0, why: "Core does not start 1: it is no model server Core may start." } }; });`);
  const g = async (k) => JSON.parse(await f.run(`MeridianQA.run("engine.ask", "${k}").then(function (r) { return JSON.stringify(r); })`));
  for (const k of ["media.make", "media.diagram", "research.read", "models.serve"]) { r = await g(k); ok(r.ok, k + " answers its question", JSON.stringify(r)); }
  ok(f.run("window.__job.kind") === "wake" && f.run("window.__job.req.job") === "1", "models.serve asked Core for a port that is none, so nothing can start");
  ok(f.run("JSON.stringify([localStorage.length, window.__d])") === before, "nothing stays behind", f.run("JSON.stringify([localStorage.length, window.__d])") + " / " + before);
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
