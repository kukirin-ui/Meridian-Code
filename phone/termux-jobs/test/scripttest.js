/* run.script: a Termux script of an engine, whole, on Chat's own page with a Core that runs it in a real bash.
   node phone/termux-jobs/test/scripttest.js */
"use strict";
const K = require("../../../tools/check/testkit.js"), cp = require("child_process");
const a = K.app("chat"), w = a.ctx.window || a.ctx; let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 600) : "")); if (!c) fails++; };
const live = {}, cancelled = []; let core = true;
const set = (n, v) => { a.ctx[n] = v; w[n] = v; };
set("AbortController", AbortController); set("setTimeout", (f, ms) => setTimeout(f, ms > 2000 ? ms : ms / 20)); set("clearTimeout", clearTimeout);
set("MeridianClock", { every: (s, f) => { const t = setInterval(f, s * 50); return { stop: () => clearInterval(t) }; }, after() { }, roster: () => [] });   /* a second is 50 ms here */
set("MeridianJobs", { available: () => true, cancel: (id) => { cancelled.push(id); if (live[id]) live[id].kill("SIGKILL"); }, run: (kind, req, o) => new Promise((res) => {
  const id = "c" + (Object.keys(live).length + 1); if (o.onStart) o.onStart(id);
  if (!core) { live[id] = null; res({ ok: false, text: "", err: "Meridian Core did not take the request.", code: 0 }); return; }
  const p = live[id] = cp.spawn("bash", ["-c", req.script]); let out = ""; p.stdout.on("data", (d) => { out += d; }); p.on("close", (code) => res({ ok: true, text: out, code: code == null ? 137 : code })); }) });
const script = (s, sec, o) => w.MeridianEngines.script(s, sec, Object.assign({ from: "models" }, o));
(async () => {
  let r = await script("echo one; echo two; exit 3", 600); ok(r.ok && r.state === "ran" && r.code === 3 && /^one\ntwo\n/.test(r.out), "what it printed and its own exit code; not zero is still an answer", r);
  const e = await w.MeridianEngines.ask("run", "script", { script: "true" }, { from: "models", seconds: 30 }); ok(e.state === "done" && e.verdict === "ran" && /exit 0/.test(e.evidence), "the ask itself has the one form of every engine", e);
  r = await script("sleep 60; echo late", 2); ok(!r.ok && r.state === "late" && /2 seconds/.test(r.why) && cancelled.length === 1, "past its seconds it is stopped in Termux and says so", [r, cancelled]);
  const ac = new AbortController(); setTimeout(() => ac.abort(), 200); r = await script("echo begun; sleep 60", 600, { signal: ac.signal }); ok(!r.ok && r.state === "stopped" && cancelled.length === 2, "Stop stops the job itself, not only the wait", [r, cancelled]);
  core = false; r = await script("echo x", 30); ok(!r.ok && r.state === "refused" && r.code === null && r.out === "Meridian Core did not take the request.", "a job Core never started is no exit and no output", r); core = true;
  const two = await Promise.all([script("sleep 0.1; echo first", 600), script("echo second", 600)]); ok(/^first/.test(two[0].out) && /^second/.test(two[1].out), "two at once each get their own answer", two);
  const seen = []; w.MeridianEngines.listen((x) => seen.push(x.engine + "." + x.ask + " " + x.state)); await script("true", 600); ok(seen.join() === "run.script started,run.script done", "the system map sees it", seen);
  r = await w.termuxRun("echo page", 1200); ok(r.ok && /^page/.test(r.out), "the app's own pages use the same job", r);
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL crashed: " + (e && e.stack || e)); process.exit(1); });
