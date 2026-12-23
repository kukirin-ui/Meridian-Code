/* The owner's Stop reaches a Termux job: MeridianSandbox.job(cmd, maxMs, cancelled) asks cancelled() each second and,
   when it says yes, cancels the job in Termux and rejects with "Stopped by the owner." Without cancelled, a job runs
   to its end as before.   node tools/check/test_stations.js fixer/sandbox */
"use strict";
const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
const fs = require("fs"), vm = require("vm"), crypto = require("crypto");
let failures = 0;
function check(ok, name, detail) { console.log((ok ? "ok   " : "FAIL ") + name + (detail ? " | " + detail : "")); if (!ok) failures++; }
function makeWindow() {
  const ticks = [], cancelled = [], opened = [];
  const w = { crypto: crypto.webcrypto, TextEncoder, Buffer, setTimeout, clearTimeout, console, localStorage: { getItem: () => null, setItem() {} },
    btoa: (s) => Buffer.from(s, "binary").toString("base64"), atob: (s) => Buffer.from(s, "base64").toString("binary") };
  w.window = w; w.globalThis = w;
  w.MeridianClock = { every: (s, fn) => { const t = { fn, stop() { t.stopped = true; } }; ticks.push(t); return t; } };
  vm.runInNewContext(__K.page + "\n" + fs.readFileSync(__K.web("meridian-jobs.js"), "utf8") + "\n" + fs.readFileSync(__K.web("meridian-sandbox-run.js"), "utf8") + "\n" + fs.readFileSync(__K.web("meridian-sandbox.js"), "utf8"), w, { filename: "meridian-sandbox.js" });
  let done = false;
  w.MeridianPage.provide("parallel.jobOpen", () => (cmd) => { opened.push(cmd); return { id: opened.length }; });
  w.MeridianPage.provide("parallel.jobPoll", () => () => JSON.stringify(done ? { done: true, out: "ok\n", code: 0 } : { done: false }));
  w.MeridianPage.provide("parallel.jobCancel", () => (h) => { cancelled.push(h.id); });
  return { w, ticks, cancelled, opened, finish() { done = true; }, tick() { ticks.filter((t) => !t.stopped).forEach((t) => t.fn()); } };
}
/* a job that never settles is a failure here, not a silent exit */
const settle = (p) => Promise.race([p.then((r) => ({ r }), (e) => ({ e: String(e && e.message) })), new Promise((res) => setTimeout(() => res({ e: "never settled" }), 2000))]);
(async () => {
  /* a running job, then Stop */
  let T = makeWindow(), stop = false;
  let p = settle(T.w.MeridianSandbox.job("sleep 60", 60000, () => stop));
  T.tick(); stop = true; T.tick();
  let got = await p;
  check(got.e === "Stopped by the owner." && T.cancelled.length === 1, "Stop cancels the running job in Termux and says so", JSON.stringify([got, T.cancelled]));
  /* Stop before the job opens: nothing starts */
  T = makeWindow();
  got = await settle(T.w.MeridianSandbox.job("echo hi", 30000, () => true));
  check(got.e === "Stopped by the owner." && T.opened.length === 0, "a run already stopped starts no job", JSON.stringify([got, T.opened]));
  /* no Stop given: the job runs to its end */
  T = makeWindow();
  p = settle(T.w.MeridianSandbox.job("echo ok", 30000));
  T.tick(); T.finish(); T.tick();
  got = (await p).r || {};
  check(got.out === "ok\n" && got.code === 0 && T.cancelled.length === 0, "without Stop a job ends as before", JSON.stringify(got));
  console.log(failures ? failures + " failed" : "all passed"); process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
