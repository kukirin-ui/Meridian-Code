/* Aurora's plan across the engines (meridian-plan.js) in the apps' real pages, typed and spoken, with the engines played by
   answers in their own forms and the model by a script. The grammar is read by a small GBNF matcher here, so what it allows
   and what it does not is tried, not assumed. node tools/check/test_stations.js voice/aurora */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* a GBNF matcher: literals, classes, groups, |, ? * + {m,n}, rule names; true when the whole text fits root */
function gbnf(src) {
  const rules = {}; src.split("\n").forEach((l) => { const m = /^([\w-]+) ::= (.*)$/.exec(l); rules[m[1]] = m[2]; });
  const memo = {};
  function compile(name) { if (memo[name]) return memo[name]; const o = { alts: null }; memo[name] = o; let i = 0; const s = rules[name];
    const ws = () => { while (s[i] === " ") i++; };
    const esc = () => { const c = s[i++]; if (c !== "\\") return c; const e = s[i++]; if (e === "x") { const h = s.substr(i, 2); i += 2; return String.fromCharCode(parseInt(h, 16)); } return { n: "\n", r: "\r", t: "\t" }[e] || e; };
    function alts() { const a = [seq()]; ws(); while (s[i] === "|") { i++; a.push(seq()); ws(); } return a; }
    function seq() { const q = []; for (;;) { ws(); if (i >= s.length || s[i] === "|" || s[i] === ")") return q; let n;
      if (s[i] === '"') { i++; let t = ""; while (s[i] !== '"') t += esc(); i++; n = { lit: t }; }
      else if (s[i] === "[") { i++; const no = s[i] === "^"; if (no) i++; const rs = []; while (s[i] !== "]") { const a = esc(); if (s[i] === "-" && s[i + 1] !== "]") { i++; rs.push([a, esc()]); } else rs.push([a, a]); } i++; n = { no, rs }; }
      else if (s[i] === "(") { i++; n = { alts: alts() }; ws(); if (s[i++] !== ")") throw new Error("grammar: no )"); }
      else { const m = /^[\w-]+/.exec(s.slice(i)); if (!m || !rules[m[0]]) throw new Error("grammar: no rule " + s.slice(i, i + 20)); i += m[0].length; n = { ref: m[0] }; }
      if (s[i] === "?") { i++; n = { of: n, a: 0, b: 1 }; } else if (s[i] === "*") { i++; n = { of: n, a: 0, b: 1e9 }; } else if (s[i] === "+") { i++; n = { of: n, a: 1, b: 1e9 }; }
      else if (s[i] === "{") { const m = /^\{(\d+),(\d+)\}/.exec(s.slice(i)); i += m[0].length; n = { of: n, a: +m[1], b: +m[2] }; }
      q.push(n); } }
    o.alts = alts(); return o; }
  /* the set of ends a node can reach from a set of starts */
  function ends(n, t, from) {
    if (n.lit !== undefined) return from.filter((p) => t.startsWith(n.lit, p)).map((p) => p + n.lit.length);
    if (n.rs) return from.filter((p) => p < t.length && n.rs.some((r) => t[p] >= r[0] && t[p] <= r[1]) !== n.no).map((p) => p + 1);
    if (n.ref) return ends(compile(n.ref), t, from);
    if (n.of) { let out = n.a ? [] : from.slice(), cur = from; for (let k = 1; k <= n.b && cur.length; k++) { cur = [...new Set(ends(n.of, t, cur))]; if (k >= n.a) out = [...new Set(out.concat(cur))]; } return out; }
    const o = new Set(); n.alts.forEach((q) => { let c = from; q.forEach((x) => { c = c.length ? ends(x, t, c) : c; }); c.forEach((p) => o.add(p)); }); return [...o];
  }
  return (t) => ends({ ref: "root" }, t, [0]).includes(t.length);
}

/* the asks of other engines this build may not have yet, in the forms their owners gave them */
const EXTRA = {
  "repair.fix": "{ files, run: { cmd, build }, expect, error (else it is run first), lang, editable, locked } -> { files, diff }", "repair.diagnose": "{ error, files, lang, run }",
  "build.program": "{ prompt, lang, lines, spec, whole (the Forge) }", "build.project": "{ root, task, mode }", "research.read": "{ url, question }", "media.diagram": "{ text }", "media.make": "{ prompt, style }", "lab.case": "{ something }"
};
function page(app, extra) {
  const a = K.app(app, { window: { setTimeout, clearTimeout, setInterval, clearInterval, Date, AbortController, DOMMatrixReadOnly: function () { this.e = this.f = 0; } } });
  a.run(`window.MeridianData = { available: function () { return "1"; }, get: function (ns, k) { return ns === "auralis" && k === "enabled" ? "1" : null; }, put: function () { return "ok"; }, list: function () { return "{}"; }, del: function () { } };
    window.__said = []; window.MeridianVoice = { ready: function () { return true; }, say: function (t) { window.__said.push(t); }, stop: function () { }, listen: function () { } };
    window.__asks = []; window.__ans = {};
    window.playEngine = function (k) { var p = k.split("."); MeridianEngines.answer(p[0], p[1], function (i, ctx) { window.__asks.push({ k: k, i: i, run: ctx.run }); var a = window.__ans[k]; if (typeof a === "function") return a(i, ctx); if (a && a.throws) throw new Error(a.throws); return a || { verdict: "read", text: k + " answered." }; }); };`);
  if (extra) a.run(`var X = ${JSON.stringify(EXTRA)}; Object.keys(X).forEach(function (k) { if (!MeridianEngines.ASKS[k]) MeridianEngines.ASKS[k] = ["x/y", X[k], 60]; });`);
  ["phone.read", "phone.do", "assurance.health", "knowledge.find", "models.state", "models.serve"].concat(extra ? Object.keys(EXTRA) : []).forEach((k) => a.run(`playEngine(${JSON.stringify(k)})`));
  a.j = (c) => JSON.parse(a.run("JSON.stringify(" + c + ")") || "null");
  a.wait = async (c) => { for (let i = 0; i < 300; i++) { if (a.run(c)) return true; await sleep(10); } return false; };
  a.hear = async (t) => { a.run(`window.__said = []; window.__asks = []; MeridianAurora.hear(${JSON.stringify(t)}, true)`); await a.wait("window.__said.length > 0"); await sleep(20); return a.j("window.__said").join(" "); };
  a.chips = () => a.j("MeridianAurora._chips()");
  a.tap = async (c) => { a.run(`window.__said = []; MeridianAurora._tap(${JSON.stringify(c)})`); await a.wait("window.__said.length > 0"); await sleep(20); return a.j("window.__said").join(" "); };
  return a;
}
(async () => {
  /* the rules' own words, both languages, and what is not theirs */
  const c = page("chat");
  const d = (t) => (c.j(`(MeridianPlan.direct(${JSON.stringify(t)}) || { steps: [] }).steps`)).map((s) => s.ask + ":" + (s.input.what || s.input.do || s.input.port || "")).join(" ");
  const RULE = { "How hot is my phone?": "phone.read:temperature", "koliko je vruć mobitel": "phone.read:temperature", "battery level": "phone.read:battery", "koliko imam slobodne memorije": "phone.read:memory", "how much storage is left": "phone.read:storage",
    "free up some RAM": "phone.read:memory phone.do:free-memory phone.read:memory", "oslobodi memoriju": "phone.read:memory phone.do:free-memory phone.read:memory", "why is my phone so slow": "phone.read:all assurance.health:", "ugasi internet": "phone.do:internet",
    "restart the wifi": "phone.do:wifi-restart", "turn off airplane mode": "phone.do:airplane-off", "turn on battery saver": "phone.do:battery-saver", "what is wrong with meridian": "assurance.health:", "je li sve u redu": "assurance.health:",
    "which models are running": "models.state:", "stop the model on 8081": "models.serve:8081", "open android settings": "phone.do:open-settings" };
  for (const t in RULE) ok(d(t) === RULE[t], "by rule: " + t, d(t));
  for (const t of ["how does ram work", "what is a cpu", "why does my battery drain so fast at night", "write a script that checks my battery level", "explain wifi", "što je procesor", "turn off wifi", "my code has a memory error"]) ok(d(t) === "", "not a reading or an action: " + t, d(t));

  /* one reading, typed; every app that has her; spoken the same way */
  for (const app of ["chat", "core", "gaming", "nullcloud", "parallel"]) {
    const a = app === "chat" ? c : page(app); a.run(`window.__ans["phone.read"] = { verdict: "read", text: "The battery is at 64 %, discharging." }`);
    const s = await a.hear("what is my battery level");
    ok(/64 %, discharging/.test(s) && a.j("window.__asks").length === 1, app + ": a reading is asked of the Phone engine and said", s);
  }
  /* three steps, one run id, one yes, all on the sheet */
  c.run(`window.__n = 0; window.__ans["phone.read"] = function () { window.__n++; return { verdict: "read", text: (window.__n === 1 ? "2.1" : "3.4") + " GB of 11.0 GB memory is free." }; }; window.__ans["phone.do"] = { verdict: "done", text: "Released 9 apps." }`);
  let s = await c.hear("free up some memory");
  ok(/1\. read the phone's memory\n2\. free memory by closing background apps\n3\. read/.test(s) && c.j("window.__asks").length === 0 && c.chips()[0] === "Start it", "work that changes the phone is shown first and nothing has run", s);
  s = await c.hear("no");
  ok(/nothing was started/i.test(s) && c.j("window.__asks").length === 0, "no means no", s);
  await c.hear("free up some memory"); s = await c.hear("yes");
  const asks = c.j("window.__asks"), sheet = c.j("MeridianSteps.runs()[0]");
  ok(asks.length === 3 && new Set(asks.map((x) => x.run)).size === 1 && /^aurora-/.test(asks[0].run), "a spoken yes runs the three asks under one run id", JSON.stringify(asks));
  ok(sheet.engine === "Aurora" && sheet.steps.filter((x) => x.ok && !x.within).length === 3 && sheet.ok === true, "each step is on the shared work-steps sheet", JSON.stringify(sheet));
  ok(/^Done: .*then .*each step was checked\. 3\.4 GB/.test(s), "she says what was done, what was checked and how it is now", s);
  /* a step that fails stops the rest, and says so */
  c.run(`window.__ans["phone.do"] = { verdict: "failed", text: "This needs Meridian Core's helper, and it is not running." }`);
  await c.hear("free up some memory"); s = await c.tap("Start it");
  ok(/stopped at step 2 of 3/.test(s) && /helper, and it is not running/.test(s) && c.j("window.__asks").length === 2, "a failed step stops the plan, with the reason", s);
  c.run(`window.__ans["phone.do"] = { verdict: "sent", text: "Sent." }`);
  await c.hear("free up some memory"); s = await c.tap("Start it");
  ok(/not checked: free memory/.test(s), "what nothing checked is said to be unchecked", s);
  /* Stop reaches the engine that works */
  c.run(`window.__ans["phone.do"] = function (i, ctx) { return new Promise(function (r) { ctx.signal.addEventListener("abort", function () { window.__cut = true; }); }); }`);
  c.run(`window.__asks = []; MeridianAurora.hear("free up some memory", true)`); await sleep(40); c.run(`window.__said = []; MeridianAurora._tap("Start it")`); await c.wait("window.__asks.length === 2");
  s = await c.hear("stop"); ok(c.run("window.__cut === true") && /Stopped, as you asked/.test(s) && !c.run("MeridianPlan.running()"), "stop ends the step that runs and the plan", s);

  /* joined requests through several engines, by rule; the text of one goes to the next */
  const p = page("parallel", true), LINKREQ = "read https://example.org/bees and then draw a diagram of it";
  p.run(`window.__ans["research.read"] = { verdict: "", text: "Bees make honey. They dance." }; window.__ans["media.diagram"] = { boxes: 2, text: "Bees make honey. They dance." }`);
  s = await p.hear(LINKREQ);
  let got = p.j("window.__asks");
  ok(got.length === 2 && got[0].k === "research.read" && got[0].i.url === "https://example.org/bees" && got[1].k === "media.diagram" && got[1].i.work[0].line === "Bees make honey." && got[1].i.show === true, "two engines in one request: the page's text goes into the diagram", JSON.stringify(got));
  ok(/not checked: read example\.org\/bees/.test(s) && /The diagram is open: 2 boxes, the text's own lines/.test(s), "and she says which of them nothing checked", s);
  p.run(`window.__ans["research.read"] = { verdict: "", text: "" }`); s = await p.hear(LINKREQ);
  ok(/step 1 gave no words to go on with/.test(s) && p.j("window.__asks").length === 1, "nothing to go on with: said, not invented", s);
  s = await p.hear("read https://example.org/bees and then juggle three of them");
  ok(p.j("window.__asks").length === 0 && p.chips()[0] === "Start it", "a request she can only do in part is not done in part without asking", s);
  /* the declared other way */
  p.run(`window.__ans["repair.fix"] = { verdict: "fail", files: [], why: "no change passed the real run" }; window.__ans["repair.diagnose"] = { verdict: "", summary: "NameError: totl is not defined", causes: [{ text: "A name is used that nothing defines" }], fixes: [] }`);
  s = await p.hear("NameError: name 'totl' is not defined\n```python\nprint(totl([1]))\n```"); s = await p.tap("Start it"); got = p.j("window.__asks");
  ok(got.map((x) => x.k).join() === "repair.fix,repair.diagnose" && got[0].i.files[0].path === "main.py" && /What I found instead: NameError/.test(s), "a fix that does not pass: its cause is looked for instead, and said as that", s);
  /* an engine this app cannot reach */
  p.run(`MeridianEngines.answer("build", "program", function () { throw new Error("no"); })`);
  const n = page("nullcloud", false); n.run(`MeridianEngines.ASKS["repair.diagnose"] = ["x/y", "{ error }", 60]`);
  s = await n.hear("IndexError: list index out of range\n  File \"a.py\", line 3");
  ok(/the Repair engine is not reachable from here/.test(s) && n.chips().includes("Send it to Fixer"), "an engine that is not reachable: said, with the way to its page", s + " " + n.chips());
  /* inputs an ask does not declare are not guessed */
  p.run(`window.__lab = MeridianEngines.ASKS["lab.case"]; MeridianEngines.ASKS["lab.case"] = ["x/y", "a case", 60]`);
  ok(p.j(`MeridianPlan.offered("look at the vibrator hal")`).indexOf("lab.case") < 0 && p.run(`MeridianPlan._declared("repair.fix").join()`) === "files,run,expect,error,lang,editable,locked", "an ask whose inputs are unknown is not planned", p.j(`MeridianPlan.offered("x")`).join());
  p.run(`MeridianEngines.ASKS["lab.case"] = window.__lab`);

  /* the model's part: only for a joined request the rules do not cover */
  const REQ = "look up in the library what helps with heat and maybe tell the phone something nice, then check port 8081";
  const g = p.run(`MeridianPlan.grammar(${JSON.stringify(REQ)})`), fits = gbnf(g);
  const J = (steps, th) => JSON.stringify({ thought: th || "A search.", steps });
  const good = J([{ ask: "knowledge.find", input: { question: "what helps with heat" } }, { ask: "models.serve", input: { port: "8081", on: true } }, { ask: "build.program", input: { task: "$1" } }]);
  ok(fits(good), "the grammar takes a right plan", good);
  for (const [why, t] of [["an ask that does not exist", J([{ ask: "phone.wipe", input: {} }])], ["an input that is not declared", J([{ ask: "knowledge.find", input: { question: "heat", limit: 5 } }])], ["a port nobody named", J([{ ask: "models.serve", input: { port: "8080", on: true } }])],
    ["a link to a later step", J([{ ask: "media.diagram", input: { task: "$1" } }]).replace('"$1"', '"$1"')], ["no steps", J([])], ["words around it", "Sure! " + good], ["seven steps", J(Array(7).fill({ ask: "assurance.health", input: {} }))]]) {
    if (why === "a link to a later step") ok(/refused/.test(p.run(`JSON.stringify(MeridianPlan.read(${JSON.stringify(t)}, ${JSON.stringify(REQ)}))`)), "refused: " + why); else ok(!fits(t), "the grammar cannot write " + why);
  }
  ok(!/"research\.read|build\.project/.test(g) && /8081/.test(g), "without an address or a folder in the request, their tools are not offered");
  const refused = (steps, t) => { const r = JSON.parse(p.run(`JSON.stringify(MeridianPlan.read(${JSON.stringify(J(steps))}, ${JSON.stringify(t || REQ)}))`)); return r.plan ? "" : r.refused; };
  ok(refused([{ ask: "knowledge.find", input: { question: "what helps with heat" } }]) === "", "a right plan is taken");
  ok(/not in your request/.test(refused([{ ask: "research.read", input: { url: "https://evil.example/x" } }])), "an address that is not in the request is refused");
  ok(/did not ask/.test(refused([{ ask: "knowledge.find", input: { question: "bitcoin price forecast" } }])), "a question nobody asked is refused");
  ok(/needs app/.test(refused([{ ask: "phone.do", input: { do: "open-app" } }])) && /takes nothing/.test(refused([{ ask: "phone.do", input: { do: "wifi-on", on: true } }])), "an action without or with too much input is refused");
  ok(/repeats/.test(refused([{ ask: "assurance.health", input: {} }, { ask: "assurance.health", input: {} }])), "the same step twice in a row is refused");
  const model = (text) => p.run(`window.__m = []; window.MeridianJobs = Object.assign({}, window.MeridianJobs, { available: function () { return true; }, words: function (t) { return t; }, model: function (job, path, body) { window.__m.push({ job: job, g: !!body.grammar }); return Promise.resolve(${JSON.stringify(text)} === null ? { ok: false, err: "no-model: none" } : { ok: true, text: ${JSON.stringify(text)} }); } })`);
  const make = async (t) => { p.run(`window.__mk = null; MeridianPlan.make(${JSON.stringify(t)}, function (t) { return MeridianDoor.pick(t); }).then(function (r) { window.__mk = r; })`); await p.wait("window.__mk"); return p.j("window.__mk"); };
  model(J([{ ask: "knowledge.find", input: { question: "what helps with heat" } }, { ask: "media.diagram", input: { task: "$1" } }]));
  let m = await make(REQ); ok(m.plan && m.plan.by === "model" && m.plan.steps[1].uses === 0 && p.j("window.__m").some(function (x) { return x.job === "agent" && x.g; }), "what the rules do not cover is planned by the model under the grammar", JSON.stringify(m));
  model(J([{ ask: "models.serve", input: { port: "9999", on: true } }])); m = await make(REQ);
  ok(!m.plan && /port is not in your request/.test(m.refused), "a plan that does not pass is refused whole, not repaired", JSON.stringify(m));
  p.run("window.__m = []"); await make("how is my phone"); await make(LINKREQ); ok(p.j("window.__m").every(function (x) { return x.job !== "agent"; }), "what the rules cover never wakes the model");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
