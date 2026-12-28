/* Long work in a notification (meridian-steps.js → front/shell RunNotice): the newest run goes to Android as it changes,
   with the step now, a bar when the engine said how many steps, Stop when the engine can stop; the first run asks once.
   node tools/check/test_stations.js front/steps */
"use strict";
const path = require("path");
globalThis.window = globalThis;
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
const sent = [], asked = [], toasts = [], store = {};
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
globalThis.MeridianRunNotice = { run: (j) => sent.push(j ? JSON.parse(j) : null), ask: () => { asked.push(1); return "asked"; } };
require(path.join(__dirname, "..", "..", "..", "kernel", "page", "web", "meridian-page.js"));
globalThis.MeridianPage.provide("app.toast", () => (m) => toasts.push(m));
require(path.join(__dirname, "..", "web", "meridian-steps.js"));
const S = globalThis.MeridianSteps;
/* S26, 28 December: the Coder, the Fixer and Media stood still about ten seconds after the app was left: only the Auto feed kept
   the app awake */
const lease = []; let beat = null, stoppedBeat = 0; globalThis.MeridianWork = { lease: (on, why) => lease.push([on, why]) };
const clock0 = globalThis.MeridianClock; globalThis.MeridianClock = { every: (s, f, o) => { if (o && o.name === "steps.lease") { ok(s === 60 && o.hidden === true, "renewed every minute, also while the app is hidden", [s, o]); beat = f; } return { stop() { if (o && o.name === "steps.lease") stoppedBeat++; } }; } };
{
  const c = S.begin("Coder", "a word counter"), m = S.begin("Media", "a poster");
  ok(lease.length === 1 && lease[0][0] === true && lease[0][1] === "Coder: a word counter" || /^(Coder|Media): /.test(lease[0][1]) && lease.length === 1, "work begins: Core keeps the app awake and says for what", lease);
  c.end(true, "done"); ok(lease.length === 1, "one of two ends: it stays awake", lease);
  globalThis.MeridianBus = { reaching: () => 1 }; m.end(true, "done"); ok(lease.length === 1 && stoppedBeat === 1, "while another app waits for this one the lease is left alone", lease);
  globalThis.MeridianBus = null; const n1 = S.begin("Fixer", "exit 1"); n1.end(true, "done"); ok(lease.length === 3 && lease[2][0] === false, "the last one ends: let go", lease);
}
globalThis.MeridianClock = clock0; delete globalThis.MeridianWork; asked.length = 0; toasts.length = 0; delete store["meridian.steps.asked"];
let stopped = 0;
const r = S.begin("Coder", "add a --json option");
ok(asked.length === 1 && /So you can follow long work after you leave the app, Meridian asks to show notifications\./.test(toasts.join()), "the first run asks once, after one sentence why", toasts);
r.total(3).onStop(() => { stopped++; });
const a = r.step("file", "Read report.py", "");
let n = sent[sent.length - 1];
ok(n.engine === "Coder" && n.title === "add a --json option" && n.step === "Read report.py" && n.total === 3 && n.done === 0 && n.stop === true && n.ended === false, "the run as it works: the step now, the steps expected, Stop", n);
r.done(a, true, "");
ok(sent[sent.length - 1].done === 1, "a finished step moves the bar");
ok(S.stop() === true && stopped === 1, "Stop in the notification stops the newest run through its engine's own stop");
r.end(false, "The check still fails.");
n = sent[sent.length - 1];
ok(n.ended === true && n.ok === false && n.summary === "The check still fails." && n.stop === false, "a run that ended says how, with no Stop", n);
ok(S.stop() === false, "nothing working: Stop does nothing");
const b = S.begin("Media", "a poster");
ok(asked.length === 1, "asked only once on this phone");
ok(sent[sent.length - 1].engine === "Media" && sent[sent.length - 1].stop === false && sent[sent.length - 1].total === 0, "a new run is the one shown; an engine without stop has no Stop, without a count no bar");
b.end(true, "");
const fs = require("fs");
const j = fs.readFileSync(path.join(__dirname, "..", "..", "shell", "src", "android", "java", "meridian", "front", "shell", "RunNotice.java"), "utf8");
ok(/public void shown\(boolean on\) \{ visible = on; if \(on\) cancel\(\); else post\(\); \}/.test(j) && /if \(!visible\) act\.runOnUiThread\(this::post\)/.test(j), "Android shows it only while the app is not on screen");
ok(/SDK_INT < 36\) return false/.test(j) && /Notification\$ProgressStyle/.test(j) && /setProgress\(total > 0 \? total : 0/.test(j), "Android 16: the progress-centric style; before: a normal progress bar");
ok(/RECEIVER_NOT_EXPORTED/.test(j) && /setPackage\(act\.getPackageName\(\)\)/.test(j), "Stop reaches only this app");
for (const app of ["chat", "parallel", "gaming", "nullcloud", "core"])
  ok(/android\.permission\.POST_NOTIFICATIONS/.test(fs.readFileSync(path.join(__dirname, "..", "..", app, "src", "android", "AndroidManifest.xml"), "utf8")), app + " may ask to show notifications");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
