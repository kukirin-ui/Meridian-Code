/* phone.read and phone.do (hardware/system meridian-phone-read.js, meridian-phone-do.js) in the apps' real pages: readings
   come from Core, what nobody gave is said to be unreadable, an action runs the way its button does and is read back.
   node tools/check/test_stations.js phone/device-actions */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const READING = { heat: 36.4, cpu: 48.1, gpu: 41, battery: 33.2, status: 1, batt: { level: 64, status: 3, health: 2 }, memTotal: 11534336, memAvail: 4194304, cpuPct: 21, load1: 3.4, gpuBusy: 12, disk: { sharedTotal: 240000000, sharedFree: 60000000 } };
const page = (app) => { const a = K.app(app, { window: { setTimeout, clearTimeout, Date, AbortController } }); a.ask = async (e, n, i) => { a.run("window.__r = null; MeridianEngines.ask(" + JSON.stringify(e) + "," + JSON.stringify(n) + "," + JSON.stringify(i) + ").then(function (r) { window.__r = r; })"); for (let t = 0; t < 450 && a.run("!window.__r"); t++) await new Promise((r) => setTimeout(r, 10)); return JSON.parse(a.run("JSON.stringify(window.__r)")); }; return a; };
(async () => {
  for (const app of ["chat", "core", "gaming", "nullcloud", "parallel"]) {
    const a = page(app);
    if (app === "core") a.run(`window.MeridianCore = { call: function (m) { return m === "tlm.phone" ? JSON.stringify(Object.assign({ at: Date.now() }, ${JSON.stringify(READING)})) : "{}"; } }`);
    else a.run(`window.MeridianTelemetry.fresh = function () { return Object.assign({ at: Date.now() }, ${JSON.stringify(READING)}); }`);
    let r = await a.ask("phone", "read", { what: "battery" });
    ok(r.verdict === "read" && /64 %, discharging/.test(r.output.text) && r.output.values.batteryC === 33.2, app + ": the battery in words and numbers", JSON.stringify(r));
    r = await a.ask("phone", "read", { what: "temperature" });
    ok(/36\.4 °C/.test(r.output.text) && /holding it back a little/.test(r.output.text), app + ": the phone's own temperature and Android's heat state", r.output && r.output.text);
    r = await a.ask("phone", "do", { do: "list" });
    ok(r.verdict === "done" && Array.isArray(r.output.actions), app + ": says what it can do, changing nothing", JSON.stringify(r));
  }
  const p = page("parallel");
  p.run(`window.MeridianTelemetry.fresh = function () { return { at: Date.now(), memTotal: 11534336, memAvail: 4194304 }; }`);
  let r = await p.ask("phone", "read", { what: "all" });
  ok(r.verdict === "partly" && r.output.missing.includes("the battery level") && /I could not read the battery level/.test(r.output.text) && !("batteryPct" in r.output.values), "a value that did not come is named, not made up", r.output.text);
  p.run("window.MeridianTelemetry.fresh = function () { return null; }; window.MeridianTelemetry.latest = function () { return null; }; window.MeridianTelemetry.next = function (f) { f(null); }");
  r = await p.ask("phone", "read", { what: "memory" });
  ok(r.verdict === "unreadable" && /could not read the memory: Meridian Core gave no reading/.test(r.output.text), "no reading at all: unreadable, with the reason", r.output.text);
  r = await p.ask("phone", "read", { what: "mood" });
  ok(r.state === "failed" && /no reading called mood/.test(r.why), "a reading the phone does not have is refused", r.why);

  const helper = (out, good) => p.run(`window.__ops = []; window.MeridianCap = { has: function () { return ${good !== false}; } }; window.MeridianExec = { opP: function (n, a) { window.__ops.push([n, a]); return Promise.resolve({ ok: true, code: 0, out: ${JSON.stringify(out)}, err: "", why: "" }); }, op: function (n, a, cb) { window.__ops.push([n, a]); cb({ ok: true, out: ${JSON.stringify(out)} }); } }`);
  helper("WIFI=1\n"); r = await p.ask("phone", "do", { do: "wifi-restart" });
  ok(r.verdict === "done" && p.run("JSON.stringify(window.__ops)") === '[["doctor.wifiCycle",[]]]' && /WIFI=1/.test(r.evidence), "Wi-Fi is restarted by the Doctor's own operation and read back", JSON.stringify(r));
  helper("WIFI=0\n"); r = await p.ask("phone", "do", { do: "wifi-restart" });
  ok(r.verdict === "failed" && /does not show the change/.test(r.output.text), "read back wrong: it says it failed", JSON.stringify(r));
  helper("", false); r = await p.ask("phone", "do", { do: "wifi-on" });
  ok(r.verdict === "failed" && /helper/.test(r.output.text), "no helper: said, nothing sent", JSON.stringify(r));
  p.run("window.MeridianTelemetry.now = function () { return { memAvail: 1000000 }; }; window.MeridianTelemetry.next = function (f) { f({ memAvail: 2000000 }); }");
  helper("STOPPED 7\n"); r = await p.ask("phone", "do", { do: "free-memory" });
  const own = await p.run('(async () => { const P = window.MeridianPhone, C = window.MeridianCore; try { window.MeridianPhone = null; window.MeridianCore = null; window.MeridianUpdate = { versions: () => JSON.stringify({ apps: { core: { version: "4.2.3" }, chat: {} } }) }; return JSON.stringify(await window.MeridianEngines.ask("phone", "read", { what: "apps" })); } finally { window.MeridianPhone = P; window.MeridianCore = C; } })()').catch((e) => String(e));
  ok(/of Meridian's own: Core; not installed: Chat/i.test(own), "a page without the shell's bridge asks Android through the updater", own);
  ok(r.verdict === "done" && /Released 7 apps/.test(r.output.text) && p.run("window.__ops[0][0] + window.__ops[0][1].join()") === "apps.stopkill,0,1,0", "memory is freed by the family's one way to stop apps", JSON.stringify(r));
  r = await p.ask("phone", "do", { do: "internet" });
  ok(r.state === "failed" && /needs on/.test(r.why), "an action without what it needs is refused, not guessed", r.why);
  const n = page("nullcloud"); r = await n.ask("phone", "do", { do: "free-memory" });
  ok(r.verdict === "not-here" && /Chat, Parallel or Gaming can/.test(r.output.text), "an app that may not do it says which one can", JSON.stringify(r));
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
