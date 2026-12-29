/* Core's Heat Guard page: what it shows is what Core says, and each tap asks for exactly one change */
"use strict";
globalThis.MeridianTW = { title: (a, b, c) => a + "|" + b + (c || ""), toggle: (a, on) => "<input " + a + (on ? " checked" : "") + ">" };
const H = require("../web/core-heat.js");
let bad = 0; function ok(c, n, d) { if (!c) { bad++; console.log("FAIL " + n, d === undefined ? "" : JSON.stringify(d)); } else console.log("ok   " + n); }
const S = (o) => Object.assign({ on: true, now: 37.4, limit: 55, cool: 40, waitMin: 5, top: 60, work: [{ id: "coder", name: "Coder", limit: 55, own: false, held: false }, { id: "media", name: "Media", limit: 48, own: true, held: true }] }, o);
const B = (o) => ({ hasAttribute: (n) => n in o, getAttribute: (n) => o[n], checked: o.checked, value: o.value, parentNode: null });
let h = H.page(S());
ok(/37\.4 °C/.test(h) && /As Heat Guard/.test(h) && /Paused for heat/.test(h) && /48 °C/.test(h), "the true temperature, and each work's state", h);
ok(/no reading/.test(H.page(S({ now: null }))) && !/0\.0 °C/.test(H.page(S({ now: null }))), "no reading is said, never a zero");
ok(/pauses in 3 min/.test(H.page(S({ work: [{ id: "coder", name: "Coder", limit: 55, stopsInSec: 170 }] }))), "a hot phone says when the work pauses");
ok(/45 °C/.test(H.page(S({ on: false }))) && /disabled/.test(H.page(S({ on: false }))), "switched off it says what still holds, and the sliders rest");
ok(JSON.stringify(H.tap(B({ "data-heat": "limit|1" }), S())) === '{"limit":56}' && JSON.stringify(H.tap(B({ "data-heat": "limit|1" }), S({ limit: 60 }))) === '{"limit":60}', "the limit ends at 60");
ok(JSON.stringify(H.tap(B({ "data-heat": "wait|-1" }), S({ waitMin: 0 }))) === '{"wait":0}' && JSON.stringify(H.tap(B({ "data-heat-as": "media" }), S())) === '{"work":"media","own":0}', "minutes stop at 0; the arrow gives the common limit back");
ok(H.tap(B({ other: "1" }), S()) === null && H.slide(B({ other: "1" }), true) === null, "other buttons are not its own");
ok(H.slide(B({ "data-heat-own": "coder", value: "44" }), false) === null && JSON.stringify(H.slide(B({ "data-heat-own": "coder", value: "44" }), true)) === '{"work":"coder","own":44}', "a slider asks when the finger lifts");
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
