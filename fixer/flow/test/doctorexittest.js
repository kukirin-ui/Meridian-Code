/* A Doctor step whose runner did not report an exit code is not done.
   node /tmp/run-cjs.cjs fixer/flow/test/doctorexittest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
globalThis.window = globalThis;
const store = {};
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
require(K.web("meridian-doctor.js"));
const D = globalThis.MeridianDoctor;
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const id = "net-check-dns";
function once(out) {
  return new Promise((res) => D.runRecipe(id, { termux: (script, cb) => cb(out) }, res));
}
(async () => {
  let r = await once("the command printed this and nothing else\n");
  ok(r && r.ok === false, "no exit line is not a finished check", JSON.stringify(r));
  r = await once("lookup failed\nexit 1");
  ok(r && r.ok === false && /lookup failed/.test(r.out), "exit 1 is not done", JSON.stringify(r));
  r = await once("ok\nexit 0");
  ok(r && r.ok === true, "exit 0 is done", JSON.stringify(r));
  r = await once(null);
  ok(r && r.ok === false && r.unavailable === true, "no answer is not done", JSON.stringify(r));

  /* A plan result is what Chat and NullCloud call "fixed". The area passing is not enough when a step failed. */
  const sent = [];
  globalThis.MeridianBus = {
    send: function (port, msg) { sent.push({ port: port, msg: msg }); return { ok: true }; },
    read: function () { return null; },
    inbox: function () { return []; },
    take: function () {},
    me: function () { return ""; }
  };
  const listeners = {};
  const host = {
    innerHTML: "",
    addEventListener: function (t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
    querySelector: function () { return null; }
  };
  function click(attr, id) {
    (listeners.click || []).forEach(function (fn) {
      fn({ target: { closest: function () {
        return { hasAttribute: function (k) { return k === attr; }, getAttribute: function (k) { return k === attr ? id : null; } };
      } } });
    });
  }
  function last() { return sent.length ? sent[sent.length - 1].msg : null; }
  function mount(plan, run) {
    listeners.click = [];
    D.mount(host, { plan: plan, run: run });
  }

  var reads = 0;
  globalThis.MeridianTelemetry = {
    fresh: function () { reads++; return { disk: { dataFree: (reads === 1 ? 100 : 4000) * 1024 } }; },
    next: function (cb) { cb(this.fresh()); }
  };
  mount({ id: "p1", from: "nullcloud", ids: ["storage-apt-clean"] }, {
    termux: function (script, cb) { cb(/apt-get clean/.test(script) ? "no\nexit 1" : "APT_CACHE_MB=0\nUSER_CACHE_MB=0\nexit 0"); }
  });
  click("data-mdocgo", "storage-apt-clean");
  ok(last() && last().ok === false && /The checks pass\. A step did not\./.test(last().text) && /✗/.test(last().text),
    "a failed step is not fixed just because the checks then pass", JSON.stringify(last()));

  sent.length = 0; reads = 0;
  mount({ id: "p2", from: "nullcloud", ids: ["storage-apt-clean"] }, {
    termux: function (script, cb) { cb(/apt-get clean/.test(script) ? "cleaned\nexit 0" : "APT_CACHE_MB=0\nUSER_CACHE_MB=0\nexit 0"); }
  });
  click("data-mdocgo", "storage-apt-clean");
  ok(last() && last().ok === true && /fixed it/.test(last().text),
    "a step that exits 0 and whose checks then pass is fixed", JSON.stringify(last()));

  sent.length = 0;
  var reach = 0;
  mount({ id: "p3", from: "chat", ids: ["net-check-dns"] }, {
    op: function (name, args, cb) { cb("WIFI=1\nDATA=1\nAIRPLANE=0\nexit 0"); },
    termux: function (script, cb) {
      reach++;
      cb(reach === 1 ? "IP1=ok\nIP2=ok\nDNS=ok\nWEB=204\nexit 0" : "lookup failed\nexit 1");
    }
  });
  click("data-mdocgo", "net-check-dns");
  ok(last() && last().ok === false && /A step did not/.test(last().text),
    "a check that fails is not fixed just because the area was already OK", JSON.stringify(last()));

  sent.length = 0; reads = 0;
  globalThis.MeridianTelemetry.fresh = function () { return { disk: { dataFree: 4000 * 1024 } }; };
  mount({ id: "p4", from: "nullcloud", ids: ["storage-apt-clean"] }, {
    termux: function (script, cb) { cb("APT_CACHE_MB=0\nUSER_CACHE_MB=0\nexit 0"); }
  });
  click("data-mdocskip", "storage-apt-clean");
  ok(last() && last().ok === true && !/A step did not/.test(last().text || ""),
    "skipping when the checks already pass is still the area being OK", JSON.stringify(last()));

  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
