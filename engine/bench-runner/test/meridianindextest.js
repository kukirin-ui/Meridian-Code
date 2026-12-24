/* 3.0.32: the Meridian Index in Chat's Model Lab (apps/chat/web/model-lab.js) in a bare window (node vm). A stand-in model
   that is weak alone and does better with Meridian's help, in the ways a small model does:
     tools    with 40 tools it picks a distractor for 8 prompts; with the shortlist it is right (every right tool must be in
              the request's 6, chosen by plain word matching)
     code     its first answer fails its test; with the test's output it fixes it
     json     it wraps the JSON in words; with the schema it answers JSON
     follow   it breaks the rule; told the rule, it follows it
     context  with the whole long text it loses the code; with the 3 passages it finds it
   The index is the mean of the five pass rates: alone low, with Meridian 100; the report says what was measured and how.
   node tests/meridianindextest.js */
const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.resolve(__dirname, ".."); let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (x !== undefined && x !== "" && !c ? "  | " + x : "")); if (!c) fails++; };

const recs = {}, outcomes = [], seen = { schema: 0, fix: 0, retry: 0, short: 0, many: 0, py: 0 };
const el = () => ({ outerHTML: "", querySelectorAll: () => [], setAttribute() {}, appendChild() {} });
const answer = (body) => {
  const msgs = body.messages, last = msgs[msgs.length - 1].content, first = msgs.filter((m) => m.role === "user")[0].content;
  const L = w.ModelLab, cases = L.cases.tools;
  if (body.tools) {
    const tc = cases.find((c) => c[0] === last), idx = cases.indexOf(tc), many = body.tools.length === 40;
    if (many) seen.many++; else seen.short++;
    const has = body.tools.some((t) => t.function.name === tc[1]);
    const call = !has || (many && idx < 8) ? { name: "search_files", arguments: JSON.stringify({ query: "x" }) } : { name: tc[1], arguments: JSON.stringify(tc[2]) };
    return { content: "", tool_calls: [{ function: call }] };
  }
  if (/Write a Python function/.test(first)) {
    if (/Running it against the tests gave/.test(last)) { seen.fix++; return { content: "```python\n# fixed\n```" }; }
    return { content: "```python\n# first try\n```" };
  }
  if (body.response_format) { seen.schema++; const keys = (msgs[0].content.match(/keys: (.*)\./) || [])[1].split(", "), want = w.__json[last]; return { content: JSON.stringify(want) }; }
  if (/Reply with one JSON object only/.test(msgs[0].content)) return { content: "Sure: " + JSON.stringify(w.__json[last]) };
  if (/That broke the rule/.test(last)) { seen.retry++; const rule = w.__rule[first]; return { content: { caps: "RED, GREEN, BLUE", bullets3: "- a\n- b\n- c", n51: "51", "meridian!": "I love meridian!", max10: "The sea is wide and blue.", comma4: "apple, pear, plum, fig", two: "Chips work hard. Heat builds up.", yes: "yes", lines5: "1\n2\n3\n4\n5", noe: "RAM is a fast work pad." }[rule] }; }
  const mc = w.ModelLab.cases.math.find((c) => first.indexOf(c[0]) === 0);
  if (mc) { if (/Python program/.test(first)) { seen.py++; return { content: "```python\nprint(" + mc[1] + ")\n```" }; } return { content: "About " + (mc[1] + 7) }; }
  if (w.__rule[first]) return { content: "Here is my answer, which ignores the rule completely and goes on for far too many words to pass." };
  if (/secret code/.test(last)) return { content: last.length > 3000 ? "I could not find it." : "MERIDIAN-4827" };
  return { content: "?" };
};
const cmds = [];
const w = {
  document: { getElementById: () => null, createElement: el, head: el(), querySelectorAll: () => [] },
  MeridianBus: { read: (port, id) => (recs[id] ? { data: recs[id] } : null) },
  MeridianWork: { start: (kind, id, json) => { const o = JSON.parse(json), body = JSON.parse(o.body); recs[id] = { state: "done", code: 200, ms: 1000, text: JSON.stringify({ choices: [{ message: answer(body) }], usage: { completion_tokens: 20 }, timings: { predicted_per_second: 30, prompt_per_second: 300, prompt_ms: 400 } }) }; return "ok"; }, cancel() {} },
  termuxRun: (cmd) => { cmds.push(cmd); const b = (cmd.match(/printf %s '([^']+)' > "\$d\/0\.data"/) || cmd.match(/printf %s '([^']+)'/) || [])[1] || "", prog = Buffer.from(b, "base64").toString("utf8"); return Promise.resolve({ ok: true, out: /# fixed/.test(prog) ? "LABPASS\n" : !/LABPASS/.test(prog) && /^print\(/m.test(prog) ? prog.match(/^print\((.*)\)/m)[1] + "\n" : "AssertionError\n" }); },
  meshModels: () => [{ id: "m1", name: "Qwen3.5-0.8B-Q4_K_M", file: "/data/data/com.termux/files/home/models/Qwen3.5-0.8B-Q4_K_M.gguf", bytes: 6e8 }],
  meshLoad: () => Promise.resolve({ ok: true }),
  gpuName: () => "Samsung Xclipse 960",
  saveX() {}, setTimeout, clearTimeout, setInterval, clearInterval, Promise, JSON, Math, Date, Object, Array, String, Number, RegExp, console, btoa, unescape, encodeURIComponent,
  MeridianClock: { every(s, fn) { const id = setInterval(fn, Math.max(1, s) * 1000); return { stop() { clearInterval(id); }, setEvery() { return this; } }; }, roster() { return []; } }
};
w.window = w;
const ctx = vm.createContext(w);
vm.runInContext(__K.page, ctx);
w.MeridianEngines.answer("knowledge", "outcome", (o) => { outcomes.push(o); return { verdict: "kept" }; });
vm.runInContext("var X = { mesh: { loaded: 'm1' } };", ctx);
vm.runInContext(fs.readFileSync(__K.web("meridian-sandbox-run.js"), "utf8"), ctx, { filename: "meridian-sandbox-run.js" });
vm.runInContext(fs.readFileSync(__K.web("meridian-jobs.js"), "utf8"), ctx, { filename: "meridian-jobs.js" }); w.runStandIn();
vm.runInContext(fs.readFileSync(__K.web("meridian-router.js"), "utf8"), ctx, { filename: "meridian-router.js" });   /* models.outcome */
vm.runInContext(fs.readFileSync(__K.web("model-lab.js"), "utf8"), ctx, { filename: "model-lab.js" });
const L = w.ModelLab;
/* what the stand-in knows: the JSON cases and the rules, by their prompts */
w.__json = {}; w.__rule = {};
vm.runInContext("void 0", ctx);
const src = fs.readFileSync(__K.web("model-lab.js"), "utf8");
eval(src.slice(src.indexOf("var JSON_CASES = ["), src.indexOf("function checkJson")).replace("var JSON_CASES", "global.JC")).forEach;
eval(src.slice(src.indexOf("var FOLLOW_CASES = ["), src.indexOf("function checkFollow")).replace("var FOLLOW_CASES", "global.FC"));
global.JC.forEach((c) => { w.__json[c[0]] = c[1]; }); global.FC.forEach((c) => { w.__rule[c[0]] = c[1]; });

/* the shortlist: every request's right tool among its 6, by plain word matching */
const miss = L.cases.tools.filter((tc) => L.shortlist(tc[0], 6).map((t) => t.function.name).indexOf(tc[1]) < 0).map((tc) => tc[0]);
ok(!miss.length, "the shortlist holds the right tool for all 20 requests", miss.join(" | "));
ok(!/var SYN|everyday synonyms/.test(src), "plain word matching: no synonym list tuned to the test");

vm.runInContext("X.lab = { tab: 'index' };", ctx);
const startBtn = { getAttribute: () => "index", set onclick(f) { this.f = f; } };
w.document.getElementById = (id) => (id === "mlab" ? { outerHTML: "", querySelectorAll: (q) => (q === "[data-mlab-run]" ? [startBtn] : []) } : null);
L.wire();
startBtn.f();
(function wait(n) {
  const x = vm.runInContext("X.lab.index && X.lab.index['Qwen3.5-0.8B-Q4_K_M']", ctx);
  if (!x && n < 1500) return setTimeout(() => wait(n + 1), 50);
  ok(!!x, "the index ran and was kept for the model");
  if (x) {
    const c = x.cats;
    ok(c.tools.bare === 60 && c.tools.meridian === 100, "tools: 40 tools alone 60%, with the shortlist 100%", JSON.stringify(c.tools));
    ok(c.code.bare === 0 && c.code.meridian === 100 && seen.fix === 10, "code: alone 0%, with one fix round from the test output 100%", JSON.stringify(c.code));
    ok(c.json.bare === 0 && c.json.meridian === 100 && seen.schema === 10, "json: alone 0%, with the schema 100%", JSON.stringify(c.json));
    ok(c.follow.bare === 0 && c.follow.meridian === 100 && seen.retry === 10, "instructions: alone 0%, with the rule checked and named 100%", JSON.stringify(c.follow));
    ok(c.context.bare === 0 && c.context.meridian === 100, "long context: alone 0%, with the 3 passages 100%", JSON.stringify(c.context));
    ok(c.math.bare === 0 && c.math.meridian === 100 && seen.py === 8, "math (v1): a wrong number alone, the program Termux ran gives the right one", JSON.stringify(c.math));
    ok(x.bare === 10 && x.meridian === 100 && x.over === "6 of 6" && x.v === "v1", "the index v1: the mean of the six, alone 10, with Meridian 100", x.bare + " / " + x.meridian + " " + x.over);
    ok(x.eff && x.eff.answers > 100 && x.eff.tps === 30 && x.eff.ttft === 400 && x.eff.gb === 0.6 && x.eff.perGB === 167, "what it cost: answers, llama.cpp's speed and first token (medians), size, points per GB", JSON.stringify(x.eff));
    const md = L.report(x);
    ok(/Cost: \d+ answers/.test(md) && /30 t\/s/.test(md) && /167 Index points per GB/.test(md) && /# Meridian Index v1/.test(md), "the report says the version and the cost");
    const bd = L.board("Qwen3.5-0.8B-Q4_K_M");
    ok(/Leaderboard/.test(bd) && /suite v1/.test(bd) && /<circle/.test(bd) && /file size, GB/.test(bd), "the leaderboard and the Index vs size chart");
    ok(x.gpu === "Samsung Xclipse 960" && x.file === "Qwen3.5-0.8B-Q4_K_M.gguf" && /^\d{4}-\d\d-\d\d$/.test(x.at), "it says what was measured: model file, GPU, date");
    const rep = L.report(x);
    ok(/# Meridian Index v1: Qwen3\.5-0\.8B/.test(rep) && /Alone: 10 · With Meridian: 100/.test(rep) && /checked by code/.test(rep) && /6 of 40 tools/.test(rep), "the report to copy: the numbers, how they were checked, what Meridian added", rep.split("\n")[4]);
    ok(outcomes.some((o) => o.action === "model:index" && o.reward === 1 && o.ctx === "Qwen3.5-0.8B-Q4_K_M" && o.evidence === "Model Lab"), "Core hears the result under the model file's name, as the Lab's (learner chat, model:index)", JSON.stringify(outcomes));
    /* 3.0.32 programs run in a sandbox (Parallel's run.sh when installed, else a wiped folder with limits); Meridian full is
       there for Code and Math and equals Meridian when no helper or judge runs */
    const sb = cmds.filter((c) => /run mlab/.test(c));
    ok(sb.length > 0 && sb.every((c) => new RegExp("^# meridian-sandbox " + /VERSION = (\d+)/.exec(fs.readFileSync(__K.web("meridian-sandbox-run.js"), "utf8"))[1] + "$", "m").test(Buffer.from((c.match(/printf %s '([^']+)' \| base64 -d > "\$S\.\$\$"/) || [])[1] || "", "base64").toString()) && /sh "\$S" run mlab\w+ \w+ 0 20 512/.test(c)), "Code and Math programs always run in the Meridian Sandbox; Chat installs its run.sh when Termux lacks it", sb.length + " runs");
    ok(c.code.full === 100 && c.math.full === 100 && x.full === 100 && /Meridian full: 100/.test(rep) && /no helper or judge was running/.test(rep) && /programs in Meridian Sandbox/.test(rep), "Meridian full: a third number for Code and Math, the report says which seats ran and where the programs ran", JSON.stringify(c.code));
  }
  console.log(fails ? fails + " failed" : "all ok");
  process.exit(fails ? 1 : 0);
})(0);
