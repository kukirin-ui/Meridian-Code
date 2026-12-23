/* Aurora's Turbo button in an app's page (meridian-aurora.js): it asks Core whether Turbo is on, offers the other way, and
   asks Core to switch it (kind "turbo"); her own calls stay off the work-steps sheet; without Core she says Core is needed.
   node tools/check/test_stations.js voice/aurora */
"use strict";
const fs = require("fs"), path = require("path");
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
(async function () {
  const a = K.app("parallel");
  const tick = () => new Promise((r) => setTimeout(r, 30));
  const said = () => a.run("window.__said[window.__said.length - 1] || ''");
  a.run("window.MeridianData = { available: function () { return '1'; }, get: function (ns, k) { return ns === 'auralis' && k === 'enabled' ? '1' : null; }, put: function () { return 'ok'; } }");
  a.run("function DOMMatrixReadOnly(){ this.e = 0; this.f = 0; } window.DOMMatrixReadOnly = DOMMatrixReadOnly; window.__said = []; window.MeridianVoice = { ready: function () { return true; }, say: function (t) { window.__said.push(t); }, stop: function () { }, speaking: function () { return false; } }");
  a.run("window.__tj = []; window.__on = false; window.MeridianJobs = { available: function () { return true; }, cap: function (n) { return n; }, run: function (k, req, o) { window.__tj.push({ k: k, req: req, steps: o && o.steps }); "
    + "if (req.job === 'state') return Promise.resolve({ ok: true, text: window.__on ? 'on 8080' : 'off' }); window.__on = !!req.on; "
    + "return Promise.resolve({ ok: true, text: req.on ? 'Turbo is on. Port 8080: 10 threads on cores 0-9, all layers on the GPU, context 32768.' : 'Turbo is off: port 8080 runs with its own preset again.' }); } }");
  a.run("MeridianAurora.turbo()"); await tick();
  ok(/Turn it on\?/.test(said()) && /65,536/.test(said()) && /1 to 4 minutes/.test(said()), "she asks Core first, then offers Turbo on, says what it does and how long", said());
  ok(a.run("JSON.stringify(window.__tj[0])") === JSON.stringify({ k: "turbo", req: { job: "state" }, steps: false }), "the question goes to Core as a turbo job, off the steps sheet", a.run("JSON.stringify(window.__tj)"));
  a.run("MeridianAurora.turboSet(true)"); await tick(); await tick();
  ok(a.run("JSON.stringify(window.__tj[1])") === JSON.stringify({ k: "turbo", req: { on: true }, steps: false }), "Turn Turbo on asks Core to switch it on", a.run("JSON.stringify(window.__tj)"));
  ok(/Turbo is on\. Port 8080/.test(said()), "she says what Core set", said());
  a.run("MeridianAurora.turbo()"); await tick();
  ok(/Turn it off\?/.test(said()), "with Turbo on she offers to turn it off", said());
  a.run("window.MeridianJobs.run = function () { return Promise.resolve({ ok: false, text: '', err: 'Meridian Core is needed for this (install or open Core).' }); }; MeridianAurora.turbo()"); await tick();
  ok(/Turbo needs Meridian Core/.test(said()), "without Core she says Core is needed", said());
  const src = fs.readFileSync(path.join(__dirname, "..", "web", "meridian-aurora.js"), "utf8");
  ok(/class="mau-w mau-turbo" aria-label="Turbo"/.test(src) && /\.mau-turbo"\)\.onclick = function \(\) \{ turbo\(\); \}/.test(src) && /run: function \(\) \{ turboSet\(!on\); \}/.test(src),
    "her window's Turbo button opens the question, and its first reply switches Turbo the other way");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
