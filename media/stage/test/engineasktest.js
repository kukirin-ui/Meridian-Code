/* Media stage asks engines (run.code, repair.fix, knowledge.keep) instead of reaching into Sandbox, Codegen or Learn directly.
   Covers: SVG via run.code (pass, fail, Termux missing, page without Sandbox), JS via repair.fix (repaired code, program wrong vs
   Termux missing, ask refused), and knowledge.keep (async id kept in Check note, single card stored per pass, episode stored without
   duplicating the card).   node media/stage/test/engineasktest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 600) : "")); if (!c) fails++; };

const SVG_OK = '<svg width="32" height="32"><circle cx="16" cy="16" r="10" fill="red"/></svg>';
const JS_BAD = "const x = 1; console.log(x + y);";
const JS_FIXED = "const x = 1, y = 2; console.log(x + y);";

const mkPage = (appName) => {
  const a = K.app(appName || "chat");
  a.run([
    "window.MeridianSandbox = undefined;",
    "window.MeridianCodegen = undefined;",
    "window.MeridianLearn = undefined;",
    "var RUN_CALLS = [], FIX_CALLS = [], KEEP_CALLS = [], OUT_CALLS = [], MODEL_OUT = [];",
    "MeridianEngines.answer('knowledge', 'find', function () { return { verdict: 'found', text: '', used: [], cards: [] }; });",
    "MeridianEngines.answer('knowledge', 'outcome', function (o) { OUT_CALLS.push(o); return { verdict: 'kept' }; });",
    "MeridianEngines.answer('models', 'outcome', function (o) { MODEL_OUT.push(o); return { verdict: 'kept' }; });",
    "MeridianEngines.answer('knowledge', 'keep', function (i) {",
    "  KEEP_CALLS.push(i);",
    "  if (i.card) return Promise.resolve({ verdict: 'kept', id: 'L-card-' + KEEP_CALLS.length, merged: false });",
    "  if (i.episode) return Promise.resolve({ verdict: 'kept', id: 'EP-' + KEEP_CALLS.length, merged: false });",
    "  return Promise.resolve({ verdict: 'kept', id: 'K-' + KEEP_CALLS.length, merged: false });",
    "});"
  ].join("\n"));
  a.J = (c) => JSON.parse(a.run("JSON.stringify(" + c + ")") || "null");
  a.solve = async (kind, ask, reply) => {
    a.run("R = null;");
    await a.run("MeridianMedia.solve(" + JSON.stringify(kind) + ", " + JSON.stringify(ask) + ", { tree: function () { return []; }, model: function () { return { ok: true, text: " + JSON.stringify(reply) + ", route: { job: 'media', model: 'm1', port: 8080 } }; } }).then(function (r) { R = r; })");
    return a.J("R");
  };
  return a;
};

(async () => {
  const chat = mkPage("chat");
  let r = await chat.solve("image", "red circle svg", "CODE:\n" + SVG_OK + "\nDRAW:\nNONE");
  let keeps = chat.J("KEEP_CALLS");
  ok(r.svg && /<svg/.test(r.svg), "page without run.code still checks clean SVG locally", r);
  ok(keeps.length === 1 && keeps[0].card && /SVG checked on the page/.test(keeps[0].evidence), "SVG pass calls knowledge.keep once with card and evidence", keeps);
  ok(/L-card-1/.test(r.steps.find((s) => s.name === "Check").note), "async saved id from knowledge.keep appears in Check step note", r.steps);

  chat.run([
    "MODEL_OUT = [];",
    "var origAsk = MeridianEngines.ask;",
    "MeridianEngines = Object.assign({}, MeridianEngines, {",
    "  ask: function (e, n, i, o) {",
    "    if (e === 'repair' && n === 'fix') return Promise.resolve({ run: 'r1', state: 'refused', verdict: '', output: null, evidence: null, used: [], why: 'this app has no repair engine' });",
    "    return origAsk(e, n, i, o);",
    "  }",
    "});"
  ].join("\n"));
  r = await chat.solve("image", "js when refused", "CODE:\n" + JS_BAD + "\nDRAW:\nNONE");
  let chk = r.steps.find((s) => s.name === "Check");
  ok(chk && /no repair engine|not run/i.test(chk.note), "when repair.fix is refused, JS is reported as not run", chk);
  ok(chat.J("MODEL_OUT").length === 0, "a refused repair.fix is not judged against the model", chat.J("MODEL_OUT"));

  const p = mkPage("chat");
  p.run([
    "var NEXT_RUN = null, NEXT_FIX = null;",
    "MeridianEngines.answer('run', 'code', function (q) { RUN_CALLS.push(q); return Promise.resolve(NEXT_RUN()); });",
    "MeridianEngines.answer('repair', 'fix', function (q) { FIX_CALLS.push(q); return Promise.resolve(NEXT_FIX()); });"
  ].join("\n"));

  p.run("NEXT_RUN = function () { return { verdict: 'pass', exit: 0, out: 'ok', err: '' }; };");
  r = await p.solve("image", "svg sandbox pass", "CODE:\n" + SVG_OK + "\nDRAW:\nNONE");
  let rc = p.J("RUN_CALLS");
  ok(rc.length === 1 && rc[0].cmd === "node main.js" && rc[0].limit === 15 && rc[0].memMB === 256 && rc[0].files.length === 2, "SVG asks run.code with main.js + pic.svg, 15s, 256MB", rc);
  ok(r.svg && /<svg/.test(r.svg), "SVG accepted when run.code passes");

  p.run("MODEL_OUT = []; NEXT_RUN = function () { return { verdict: '', why: 'node is not installed in Termux, so this was not run.', exit: 127 }; };");
  r = await p.solve("image", "svg termux missing", "CODE:\n" + SVG_OK + "\nDRAW:\nNONE");
  ok(!r.svg && p.J("MODEL_OUT").length === 0, "when Termux is missing in run.code, SVG is not judged against the model", p.J("MODEL_OUT"));

  p.run("KEEP_CALLS = []; MODEL_OUT = []; NEXT_FIX = function () { return { verdict: 'pass', files: [{ path: 'main.js', text: " + JSON.stringify(JS_FIXED) + " }], by: 'template', trail: [{ step: 1 }] }; };");
  r = await p.solve("image", "js repaired", "CODE:\n" + JS_BAD + "\nDRAW:\nNONE");
  let fc = p.J("FIX_CALLS");
  ok(fc.length === 1 && fc[0].lang === "javascript" && fc[0].run && /^node --permission -r \.\/wall\.js main\.js$/.test(fc[0].run.cmd) && fc[0].files.some((f) => f.path === "wall.js") && fc[0].editable.join() === "main.js", "JS asks repair.fix behind Node's barrier, with only main.js editable", fc);
  ok(r.code === JS_FIXED && /after the repair/.test(r.note), "repaired code is returned and noted", r.code);
  ok(p.J("MODEL_OUT").length === 1 && p.J("MODEL_OUT")[0].pass === false, "repaired answer is judged as needing repair", p.J("MODEL_OUT"));

  keeps = p.J("KEEP_CALLS");
  ok(keeps.filter((k) => k.card).length === 1 && keeps.filter((k) => k.episode && k.episode.reply === JS_FIXED).length === 1, "a program the Sandbox passed is learned from: one card, one episode with the code that ran", keeps);

  p.run("KEEP_CALLS = []; MODEL_OUT = []; NEXT_FIX = function () { return { verdict: 'fail', files: [{ path: 'main.js', text: " + JSON.stringify(JS_BAD) + " }], why: 'ReferenceError: y is not defined', trail: [{ step: 1 }] }; };");
  r = await p.solve("image", "js wrong", "CODE:\n" + JS_BAD + "\nDRAW:\nNONE");
  ok(p.J("MODEL_OUT").length === 1 && p.J("MODEL_OUT")[0].pass === false, "program error in repair.fix is judged against the model", p.J("MODEL_OUT"));

  p.run("MODEL_OUT = []; NEXT_FIX = function () { throw new Error('The Sandbox could not run it: Termux did not answer'); };");
  r = await p.solve("image", "js termux missing", "CODE:\n" + JS_BAD + "\nDRAW:\nNONE");
  ok(p.J("MODEL_OUT").length === 0 && p.J("KEEP_CALLS").length === 0, "Termux missing in repair.fix is NOT judged against the model, and nothing is learned", p.J("MODEL_OUT"));

  p.run("KEEP_CALLS = []; R = null;");
  await p.run("MeridianMedia.solve('image', 'js hook pass', { tree: function () { return []; }, model: function () { return { ok: true, text: " + JSON.stringify("CODE:\n" + JS_FIXED + "\nDRAW:\nNONE") + " }; }, check: function () { return { ok: true }; } }).then(function (r) { R = r; })");
  r = p.J("R");
  keeps = p.J("KEEP_CALLS");
  ok(keeps.filter((k) => k.card).length === 1 && keeps.filter((k) => k.episode).length === 1, "one JS pass stores 1 card and 1 episode via knowledge.keep (not 2 cards)", keeps);
  ok(/L-card-1, EP-2/.test(r.steps.find((s) => s.name === "Check").note), "both card and episode ids appear in Check step note", r.steps);

  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
