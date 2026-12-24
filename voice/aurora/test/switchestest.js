/* Aurora and the family's switches that have no button (core/settings Switches): she says what is off, switches one on when
   asked, asks before she switches one off, and offers it when Health's first finding is a switch. Core's side is a stand-in
   with the same answers.   node tools/check/test_stations.js voice/aurora */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 400) : "")); if (!c) fails++; };
const on = { internet: true, "core-internet": true, "helper-gaming": false, translator: false }, NAMES = { internet: "The internet for the whole family", "core-internet": "The internet for Core", "helper-gaming": "Gaming's helper", translator: "The Translator" };
const words = (id) => NAMES[id] + (on[id] ? " is on." : " is off: something waits.");
const calls = []; let maint = null;
const data = { available: () => "1", put: () => { }, get: (ns, k) => ns === "health" && k === "maint" ? JSON.stringify(maint) : null, auralis: (op, js) => {
  const a = JSON.parse(js); calls.push([op, a]);
  if (op === "switches") return JSON.stringify({ ok: true, list: Object.keys(on).map((id) => ({ id, name: NAMES[id], on: on[id], words: words(id) })) });
  if (op === "switch") { if (!(a.what in on)) return JSON.stringify({ ok: false, why: "there is no switch " + a.what }); on[a.what] = a.on; return JSON.stringify({ ok: true, words: words(a.what) }); }
  return JSON.stringify({ ok: true });
} };
(async () => {
  const a = K.app("chat", { window: { MeridianData: data } });
  a.run("function DOMMatrixReadOnly(){ this.e = 0; this.f = 0; }");
  const changed = () => calls.filter((c) => c[0] === "switch").map((c) => c[1]);
  const hear = (t) => a.run("MeridianAurora.hear(" + JSON.stringify(t) + ")");
  ok(hear("turn on the translator") === true && on.translator === true && changed().length === 1, "turn on the translator: it is on", changed());
  hear("Isključi prevoditelj");
  ok(on.translator === true, "off is asked first, nothing has changed yet");
  hear("yes");
  ok(on.translator === false, "her question answered with yes: it is off", changed());
  hear("uključi helper za gaming"); ok(on["helper-gaming"] === true, "Croatian, a helper by its app");
  hear("turn the internet for the family off"); hear("yes"); ok(on.internet === false, "the family's internet, off after a yes", changed());
  const n = changed().length;
  hear("turn off the wifi"); hear("turn on the lights"); ok(changed().length === n, "the phone's Wi-Fi and anything else is not one of these switches", changed());
  /* Health's first finding is a switch that is off: she offers to switch it on */
  maint = { ok: true, at: Date.now(), summary: "1 thing is worth a look", needYou: 0, pulse: [], items: [{ id: "board:care/maintenance:internet", level: 1, title: "The internet for the whole family is off: no app of the family goes online.", fix: "Switch it on again" }] };
  hear("is everything ok"); await new Promise((r) => setTimeout(r, 50));
  ok(on.internet === false, "asking how things are changes nothing");
  hear("yes"); ok(on.internet === true, "yes to her offer switches it on", changed());
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
