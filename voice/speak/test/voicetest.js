/* Meridian's voice in the apps (meridian-voice.js) with a stand-in Core (Auralis through MeridianData): what she says is
   plain words (no code, no links, no markdown), she is ready only when Core says her voice is on the phone, the microphone
   is a tap and every outcome reaches the caller, and without Core it says Core is needed.
   node voice/speak/test/voicetest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
const fs = require("fs"), vm = require("vm");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
function page(core) {
  const calls = [], w = { console, JSON, Math, Date, setTimeout, clearTimeout, CustomEvent: function (t, o) { this.type = t; this.detail = o && o.detail; },
    addEventListener() {}, document: { readyState: "loading", addEventListener() {}, hidden: false, events: [], dispatchEvent(e) { this.events.push(e.detail && e.detail.state); } } };
  w.window = w;
  if (core) w.MeridianData = {
    auralis: (op, j) => { calls.push([op, JSON.parse(j)]); return JSON.stringify(core.answer(op, JSON.parse(j))); },
    get: (ns, k) => (core.heard ? JSON.stringify(core.heard()) : "null"),
    auralisListen: () => { calls.push(["listen-screen"]); }, auralisResume: () => "null"
  };
  vm.createContext(w);
  vm.runInContext(fs.readFileSync(K.web("meridian-voice.js"), "utf8"), w);
  return { w, V: w.MeridianVoice, calls };
}
(async () => {
  /* plain words */
  let st = { models: { voice: { ready: true } }, on: false };
  let p = page({ answer: (op) => (op === "state" ? st : op === "ptt" ? { ok: true } : { ok: true }) });
  p.V.say("**Done.** Run `ls -la` or see [the docs](https://x.example/a).\n```sh\nrm -rf x\n```\n- one\n# Title");
  const said = p.calls.find((c) => c[0] === "say");
  ok(said && !/[*`#\[\]]/.test(said[1].text) && /Run ls -la/.test(said[1].text) && /the docs/.test(said[1].text) && /\(code\)/.test(said[1].text) && !/rm -rf/.test(said[1].text) && !/https/.test(said[1].text),
    "what she says is plain: code becomes (code), links their words, no markdown", said && said[1].text);
  ok(p.V.ready() === true, "ready when Core says her voice is on the phone");
  st = { models: { voice: { ready: false } } };
  p = page({ answer: (op) => (op === "state" ? st : { ok: true }) });
  ok(p.V.ready() === false, "not ready while her voice is missing");
  /* without Core: listening says Core is needed */
  const none = page(null);
  let got = null; const r = none.V.listen((t, e) => { got = [t, e]; });
  ok(r === "idle" && got && got[0] === "" && /Meridian Core is needed/.test(got[1]), "without Core the microphone says Core is needed", JSON.stringify(got));
  ok(none.V.ready() === false, "without Core she is not ready");
  /* a tap, a sentence, a pause: the sentence reaches the caller once */
  let heardNow = null;
  p = page({ answer: (op) => (op === "state" ? { on: true, models: { voice: { ready: true } } } : { ok: true }), heard: () => heardNow });
  let out = null; const s1 = p.V.listen((t, e) => { out = [t, e]; });
  ok(s1 === "listening" && p.calls.some((c) => c[0] === "hush"), "a tap stops her voice first, then listens");
  heardNow = { final: true, at: Date.now() + 10, text: "open gaming", addressed: true };
  await new Promise((res) => setTimeout(res, 700));
  ok(out && out[0] === "open gaming" && out[1] === null, "the sentence said after the tap reaches the caller when Core ends the turn", JSON.stringify(out));
  ok(p.w.document.events.includes("listening") && p.w.document.events.includes("idle"), "the button hears listening, then idle");
  /* the ears go off again with the sentence when the tap itself turned them on (seen on a phone: one tap, and she listened
     for a quarter of an hour), and stay on when the owner had them on */
  for (const [name, start, stops] of [["off before the tap", { on: false, wanted: false }, true], ["on before the tap", { on: true, wanted: true }, false], ["wanted, ended by Android", { on: false, wanted: true }, false]]) {
    const ear = Object.assign({ models: {} }, start); heardNow = null;
    p = page({ answer: (op) => { if (op === "stop") { ear.on = false; ear.wanted = false; } return op === "state" ? ear : { ok: true }; }, heard: () => heardNow });
    p.w.MeridianData.auralisListen = () => { ear.on = true; ear.wanted = true; };
    p.V.listen(() => {}); heardNow = { final: true, at: Date.now() + 10, text: "open gaming", addressed: true };
    await new Promise((res) => setTimeout(res, 500));
    ok(p.calls.some((c) => c[0] === "stop") === stops && ear.on === !stops, "the ears " + (stops ? "go off again" : "stay on") + " after the sentence: " + name, JSON.stringify(ear));
  }
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
