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
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
