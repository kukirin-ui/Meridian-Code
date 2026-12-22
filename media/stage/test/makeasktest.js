/* media.make on the assembled pages, with the real painter and a stand-in for the media model (MeridianJobs.model) and for the
   library: a request is painted, checked against its own words and handed back bounded; the cards and competencies in the prompt are
   named as used; the verdict goes to the cards and to the model that gave each answer.   node media/stage/test/makeasktest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 700) : "")); if (!c) fails++; };
const page = (app) => {
  const a = K.app(app, { window: { AbortController, atob, btoa } });
  a.run("Image = undefined; document = undefined;");   /* the page has started; from here the painter works without a canvas */
  a.run("(function (f, c) { setTimeout = f; clearTimeout = c; })")(setTimeout, clearTimeout);
  a.run(`var ANSWERS = [], ASKED = [], TOLD = [], MODEL = [], FIND = null, CANCELLED = [];
    MeridianJobs.model = function (job, path, body, o) { ASKED.push(body.messages[1].content); o.onStart("j" + ASKED.length); var x = ANSWERS.shift();
      if (x === "wait") return new Promise(function () { }); o.onEnd("j" + ASKED.length); return Promise.resolve(x || { ok: false, err: "no model is running" }); };
    MeridianJobs.cancel = function (id) { CANCELLED.push(id); };
    MeridianEngines.answer("knowledge", "find", function (q) { FIND = q; return { verdict: "found", text: "CARD c1\\n\\nCOMP k1: contrast before colour", used: ["c1", "G-12", "k1"], cards: [{ id: "c1", title: "Icons", from: "library" }, { id: "G-12", title: "Icon and symbol design", from: "skill" }, { id: "k1", title: "Visual design", from: "career" }] }; });
    MeridianEngines.answer("knowledge", "outcome", function (o) { TOLD.push(o); return { verdict: "kept" }; });
    MeridianEngines.answer("models", "outcome", function (o) { MODEL.push(o); return { verdict: "kept" }; });`);
  a.J = (c) => JSON.parse(a.run("JSON.stringify(" + c + ")") || "null");
  a.make = async (q, o) => { a.run("ASKED = []; TOLD = []; MODEL = []; FIND = null; R = null;"); await a.run(`MeridianEngines.ask("media", "make", ${JSON.stringify(q)}, ${JSON.stringify(o || {})}).then(function (r) { R = r; })`); return a.J("R"); };
  return a;
};
const said = (scene, model) => ({ ok: true, text: "SCENE:\n" + JSON.stringify(scene) + "\nCODE:\n\nDRAW:\nNONE", route: { job: "media", measure: "media", model, port: 8080 } });
const disc = (fill, more) => Object.assign({ w: 64, h: 64, bg: [0, 0, 0], ops: [{ op: "disc", x: 32, y: 32, r: 20, fill }] }, more);
(async () => {
  const a = page("chat");
  let r = await a.make({ task: "draw a red circle" });
  ok(r.verdict === "painted" && r.output.png && a.J("ASKED").length === 0 && /No model was asked/.test(r.output.evidence), "words the stage knows exactly are painted at once, no model", r);

  a.run("ANSWERS = " + JSON.stringify([said(disc([220, 30, 30]), "Qwen-4B")]));
  r = await a.make({ task: "an icon of a red ball for my game", kind: "icon" });
  ok(r.verdict === "passed" && r.output.kind === "graphics" && r.output.png && /colour red/.test(r.output.evidence) && r.output.model === "Qwen-4B", "a request with more in it goes to the model; the picture is checked against its words", r);
  ok(a.J("FIND").career === 3 && a.J("FIND").skills.length === 1 && /COMP k1/.test(a.J("ASKED")[0]) && ["c1", "G-12", "k1", "Qwen-4B"].every((x) => r.used.includes(x)), "the competencies reach the prompt and are named in used, with the cards and the model", [a.J("FIND"), r.used]);
  ok(a.J("TOLD").some((o) => o.cards && o.cards.join() === "c1,G-12" && o.reward === 1), "the verdict goes to the cards that were in the prompt, not to a competency", a.J("TOLD"));
  ok(a.J("MODEL").length === 1 && a.J("MODEL")[0].pass === true && a.J("MODEL")[0].route.model === "Qwen-4B", "and to the model that answered", a.J("MODEL"));

  a.run("ANSWERS = " + JSON.stringify([said(disc([30, 30, 220]), "Qwen-4B")]));
  r = await a.make({ task: "a red planet in the dark" });
  ok(r.verdict === "failed" && /colour red/.test(r.output.evidence) && a.J("MODEL")[0].pass === false && a.J("TOLD").some((o) => o.cards && o.reward === 0), "a scene that paints but is not what was asked is a failure, for the model too", [r.output && r.output.evidence, a.J("MODEL")]);

  a.run("ANSWERS = " + JSON.stringify([said({ w: 64, h: 64, ops: [{ op: "glow" }] }, "First-4B"), said(disc([220, 30, 30]), "Second-2B")]));
  r = await a.make({ task: "a red lamp in the fog" });
  const m = a.J("MODEL").map((x) => x.route.model + ":" + x.pass).join();
  ok(m === "First-4B:false,Second-2B:true" && r.output.model === "Second-2B" && r.verdict === "passed", "the second try is judged for the model that gave it", [m, r.output && r.output.model]);

  a.run("ANSWERS = []"); r = await a.make({ task: "a castle on a hill" });
  ok(r.verdict === "not-made" && !r.output.png && /no model is running/.test(r.output.why) && r.state === "done", "no model: it says so, and hands over no stand-in picture", r);
  a.run("ANSWERS = " + JSON.stringify([{ ok: true, text: "CODE:\n<svg viewBox='0 0 8 8'><rect width='8' height='8' fill='red'/></svg>\nDRAW:\nNONE", route: { job: "media", measure: "media", model: "Q" } }]));
  r = await a.make({ task: "a logo for a bakery" });
  ok(r.verdict === "passed" && /^<svg xmlns=/.test(r.output.svg) && a.J("MODEL")[0].pass === true, "Chat has no Sandbox page: a clean SVG is checked there and handed over as a whole file", r);

  r = await a.make({ scene: disc([10, 200, 10], { frames: 40, w: 256, h: 256 }), task: "a green circle, 40 frames", max: 9000 });
  ok(r.output.png && r.output.frames.length < 40 && /frames/.test(r.output.left) && JSON.stringify(r.output.frames).length <= 9200, "what goes back is bounded, and what was left out is said", [r.output && r.output.frames.length, r.output && r.output.left]);
  r = await a.make({ card: { title: "LABS", big: "12 of 14", unit: "passed", lines: ["This phone"] } });
  ok(r.output.ok && r.output.png && Buffer.from(r.output.png, "base64").readUInt32BE(16) === 1080, "a card is drawn by the score card", r.why);
  r = await a.make({ file: { name: "a.blend", data: "AAAA" } });
  ok(r.verdict === "not-made" && /Export Wavefront/.test(r.output.why), "a file that cannot be opened says what to do", r);

  a.run("ANSWERS = ['wait']; AC = new AbortController(); R = null; ASKED = []; MeridianEngines.ask('media', 'make', { task: 'a long story in pictures' }, { signal: AC.signal }).then(function (r) { R = r; })");
  for (let i = 0; i < 50 && !a.J("ASKED").length; i++) await new Promise((f) => setTimeout(f, 5));
  a.run("AC.abort()"); await new Promise((f) => setTimeout(f, 5));
  ok(a.J("R").state === "stopped" && a.J("CANCELLED").join() === "j1", "Stop ends the model's job too", [a.J("R"), a.J("CANCELLED")]);

  /* the Media page: the app draws the page again while the model works; the answer lands on the page the owner sees */
  const p = page("parallel");
  p.run(`function El() { this.style = {}; this.a = {}; this.kids = []; this.textContent = ""; this.hidden = false; } El.prototype = { setAttribute: function (k, v) { this.a[k] = v; }, getAttribute: function (k) { return this.a[k]; }, appendChild: function (x) { this.kids.push(x); } };
    function Box() { this.m = {}; } Box.prototype = { querySelector: function (q) { return this.m[q] = this.m[q] || new El(); }, querySelectorAll: function () { return []; } };
    var BOX = null, FREE = null; document = { getElementById: function (id) { return id === "mediastage" ? BOX : null; }, createElement: function () { return new El(); } };
    function open() { BOX = new Box(); var b = BOX; MeridianMedia.wire({ querySelector: function () { return b; } }); return b; }
    MeridianJobs.model = function (j, pa, b, o) { o.onStart("j1"); return new Promise(function (r) { FREE = r; }); };
    var B1 = open(), GO = B1.querySelector("[data-media-go]"); GO.onclick();`);
  ok(/Write what to make/.test(p.run('B1.querySelector("[data-media-note]").textContent')), "Solve with nothing written says what to do");
  p.run('B1.querySelector("[data-media-ask]").value = "a red kite over the sea"; GO.onclick();');
  for (let i = 0; i < 100 && !p.run("!!FREE"); i++) await new Promise((f) => setTimeout(f, 5));
  p.run("var B2 = open();");
  ok(p.run('B2.querySelector("[data-media-stop]").hidden') === false && /Working/.test(p.run('B2.querySelector("[data-media-note]").textContent')), "back on the page: it still works, and Stop is there");
  p.run("FREE(" + JSON.stringify(said(disc([220, 30, 30]), "Q")) + ")"); for (let i = 0; i < 20; i++) await new Promise((f) => setTimeout(f, 5));
  ok(p.run('B2.querySelector("[data-media-stage]").kids.length') === 1 && p.run('B1.querySelector("[data-media-stage]").kids.length') === 0, "the answer is on the page the owner sees, not on the old one");
  p.run("var B3 = open();"); ok(p.run('B3.querySelector("[data-media-stage]").kids.length') === 1, "and it is still there the next time the page opens");

  /* Chat's turn: the picture and its report come from the ask */
  a.run("ANSWERS = []; pendingFacts = ''; userStop = false; DONE = false; chatMedia('draw a blue square', [], [], true).then(function () { DONE = true; })");
  for (let i = 0; i < 100 && !a.run("DONE"); i++) await new Promise((f) => setTimeout(f, 5));
  ok(a.run("DONE") && a.J("turnMedia").png && /Media already ran/.test(a.run("pendingFacts")), "Chat draws through media.make", a.J("turnMedia"));
  a.run("ANSWERS = ['wait']; ASKED = []; CANCELLED = []; DONE = false; MeridianPhone = { cancelFetches: function () { } }; chatMedia('draw a house by the sea', [], [], true).then(function () { DONE = true; })");
  for (let i = 0; i < 100 && !a.J("ASKED").length; i++) await new Promise((f) => setTimeout(f, 5));
  a.run("cancelPageFetches()"); await new Promise((f) => setTimeout(f, 10));
  ok(a.run("DONE") && a.J("CANCELLED").length === 1, "Chat's Stop stops the drawing and its job", a.J("CANCELLED"));
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
