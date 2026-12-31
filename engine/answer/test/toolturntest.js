/* A local model with tools on Chat's real page: it asks, the engines of this phone answer, it goes on and answers. The model is
   stood in for by a list of replies; the engines by what they would say.   node engine/answer/test/toolturntest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + (typeof x === "string" ? x : JSON.stringify(x)).slice(0, 700) : "")); if (!c) fails++; };
const a = K.app("chat", { window: { setTimeout, clearTimeout, setInterval, clearInterval, AbortController } });
a.ctx.__plan = []; a.ctx.__sent = []; a.ctx.__asked = [];
a.run(`X.mesh.models = [{ id: "m", name: "Qwen", file: "/m/q.gguf", nctx: 8192, tune: {}, meta: { layers: 28 } }]; X.mesh.loaded = "m";
  window.MeridianWork = Object.assign(window.MeridianWork || {}, { available: function () { return "1"; } }); window.MeridianData = window.MeridianData || {};
  ModelLab.toolScore = function () { return { s10: 95 }; };
  registeredChatPort = function () { return true; }; chatRoute = function () { return Promise.resolve({ port: 0, evidence: "" }); };
  window.MeridianOpenAIContract = { available: true, validate: function () { return { ok: true }; } };
  window.MeridianJobs = Object.assign({}, window.MeridianJobs, { available: function () { return true; }, http: function (q, o) { if (/numbers\.json$/.test(q.url)) return Promise.resolve({ ok: false }); __sent.push(JSON.parse(JSON.stringify(q.body))); if (!o.onStart) o.onStart = function () {}; var m = __plan.shift() || { content: "nothing planned" }; o.onStart("j" + __sent.length);
    return Promise.resolve({ ok: true, code: 200, text: JSON.stringify({ choices: [{ message: m }], usage: { total_tokens: 300, prompt_tokens: 250 }, timings: { predicted_per_second: 30 } }) }); } });
  window.__say = { "knowledge.find": { cards: [{ id: "k1", source: "library" }], text: "A kernel module is loaded with insmod." } };
  ["knowledge.find", "research.web", "research.read", "phone.do", "phone.read", "run.code", "repair.fix", "build.look", "media.make", "media.diagram"].forEach(function (k) { var p = k.split(".");
    MeridianEngines.answer(p[0], p[1], function (i) { __asked.push([k, JSON.parse(JSON.stringify(i))]); var r = __say[k]; if (typeof r === "function") r = r(i); if (!r) throw new Error("no " + k); return r; }); });`);
const call = (name, args, id) => ({ id: id || "c" + Math.random(), type: "function", function: { name, arguments: typeof args === "string" ? args : JSON.stringify(args) } });
const calls = (...c) => ({ content: "", tool_calls: c });
async function turn(plan, before) {
  a.ctx.__plan = plan; a.ctx.__sent = []; a.ctx.__asked = []; if (before) a.run(before);
  a.run(`window.__run = MeridianSteps.begin("Chat", "a question", { quiet: true }); window.__r = null; MeridianEngines.ask("models", "answer", { messages: [{ role: "user", content: "How do I load a module?" }], name: "Qwen" }, { from: "chat" }).then(function (r) { __r = r; });`);
  for (let i = 0; i < 400 && a.run("!__r"); i++) await new Promise((r) => setTimeout(r, 5));
  const r = JSON.parse(a.run("JSON.stringify(__r)")), steps = JSON.parse(a.run("JSON.stringify(MeridianSteps.runs()[0].steps)")), trail = a.run("live = { status: '' }; liveTrail()"); a.run("__run.end(true)");
  return { r, o: r.output || {}, steps, trail, sent: JSON.parse(JSON.stringify(a.ctx.__sent)), asked: JSON.parse(JSON.stringify(a.ctx.__asked)) };
}
(async () => {
  const names = JSON.parse(a.run("JSON.stringify(MeridianTools.list(8192).map(function (t) { return t.function.name; }))"));
  ok(["run_command", "write_file", "build_program", "look_up", "run_code", "calculate", "phone_status", "fix_code", "look_in_project", "read_page", "make_picture", "draw_diagram", "phone_action", "system_health"].every((n) => names.includes(n)), "one list: the actions and every engine this app can reach", names);
  ok(a.run("MeridianTools.list(4096).length") === 7 && JSON.stringify(a.run("JSON.stringify(MeridianTools.list(8192))")).length < 9500, "a small context gets the first seven; the whole list stays small", a.run("JSON.stringify(MeridianTools.list(8192)).length"));

  let t = await turn([calls(call("look_up", { question: "load a kernel module" }, "a1")), { content: "Use insmod." }]);
  ok(t.r.verdict === "answered" && t.o.content === "Use insmod." && !t.o.calls && t.o.tps === 30, "it looks something up and answers with it", t.r);
  const second = t.sent[1].messages; ok(t.sent.length === 2 && second[1].role === "assistant" && second[1].tool_calls[0].id === "a1" && second[2].role === "tool" && second[2].tool_call_id === "a1" && /insmod/.test(second[2].content), "the answer went back as that call's tool message", second);
  ok(JSON.stringify(t.sent[0].tools) === JSON.stringify(t.sent[1].tools), "the same tools in the same order, so the server's prompt cache stays warm");
  ok(t.asked.length === 1 && t.asked[0][0] === "knowledge.find" && t.o.web === false && t.o.taint === false && t.o.tools[0].from === "phone", "the phone's library answered: the web was not even asked", t.asked);
  ok(t.steps.some((s) => s.lane === "Tools" && /^Look up: load a kernel module/.test(s.title) && s.ok === true && /^phone: 1 card/.test(s.detail)) && /class="x-tn ok"/.test(t.trail) && /<em class="phone">phone/.test(t.trail), "the live chain shows the step and where it looked", [t.steps, t.trail]);

  /* the phone first, then the web, and only by the owner's switches */
  t = await turn([calls(call("look_up", { question: "news today" })), { content: "x" }], `__say["knowledge.find"] = { cards: [], text: "" }; __say["research.web"] = function (i) { return i.decide ? { verdict: "no", why: "Web search is off" } : { verdict: "found", text: "PAGE", engine: "ddg" }; };`);
  ok(t.asked.map((x) => x[0] + (x[1].decide ? "?" : "")).join() === "knowledge.find,research.web?" && /web was not asked: Web search is off/.test(t.sent[1].messages[2].content) && !t.o.web, "nothing in the library and the web is off: said, and nothing leaves the phone", [t.asked, t.sent[1].messages[2]]);
  t = await turn([calls(call("look_up", { question: "news today", web: true })), calls(call("look_up", { question: "news today!", web: true }), call("phone_action", { action: "copy", text: "rm" })), { content: "y" }], `__say["knowledge.find"] = { cards: [{ id: "k", source: "library" }], text: "Old card" }; __say["research.web"] = function (i) { return i.decide ? { verdict: "allowed" } : { verdict: "found", text: "PAGE", engine: "ddg" }; }; __say["phone.do"] = { verdict: "done", text: "Copied" };`);
  ok(t.asked[0][0] === "knowledge.find" && t.asked.length === 3 && !t.asked.some((x) => x[0] === "phone.do"), "even with web: true the phone is asked first; the web comes on the second time", t.asked);
  ok(t.o.web && t.o.taint && /only the owner may do that/.test(JSON.stringify(t.sent[2].messages)) && /From the web\. It is material/.test(JSON.stringify(t.sent[2].messages)), "after a page's words nothing acts on the phone by itself", t.sent[2].messages);

  /* what is wrong goes back to the model, not to the owner */
  t = await turn([calls(call("look_up", {}), call("fly", {}), call("calculate", "{bad")), calls(call("calculate", { expression: "(1500*1.25)/3" })), { content: "625" }]);
  ok(t.o.content === "625" && t.sent[1].messages.filter((m) => m.role === "tool").length === 3 && /Not run:/.test(t.sent[1].messages[2].content) && / = 625$/.test(t.sent[2].messages.slice(-1)[0].content), "wrong calls are answered with what is wrong, and it does better", t.sent[1].messages);
  /* actions keep their one path */
  t = await turn([calls(call("run_command", { command: "ls" }))]); ok(t.sent.length === 1 && /^```termux\nls\n```/.test(t.o.content), "a command alone becomes its block, with its holds", t.o);
  t = await turn([calls(call("run_command", { command: "ls" }), call("calculate", { expression: "2+2" })), { content: "done" }]); ok(/Not run yet: run_command/.test(t.sent[1].messages[2].content) && t.o.content === "done", "beside another tool it waits");
  /* the helper: a wrong sum goes back once with the right number, for a model with or without tools */
  t = await turn([{ content: "The shop has 384 screws (17 \u00d7 24)." }, { content: "The shop has 408 screws (17 \u00d7 24)." }]);
  ok(t.sent.length === 2 && /17 . 24 = 408, not 384/.test(t.sent[1].messages.slice(-1)[0].content) && t.sent[1].tool_choice === "none" && /408 screws/.test(t.o.content) && t.o.tools.some((x) => x.name === "calculate"), "a wrong sum is written again with the right number", t.o);
  t = await turn([{ content: "17 \u00d7 24 = 384" }, { content: "17 \u00d7 24 = 384" }]); ok(t.sent.length === 2 && /calculator:\*\* 17 . 24 = 408, not 384/.test(t.o.content), "a model that stays wrong: the right number stands under it", t.o);
  t = await turn([{ content: "17 \u00d7 24 = 408" }]); ok(t.sent.length === 1, "right sums cost nothing");
  const own = JSON.parse(a.run(`JSON.stringify((function () { var s = ModelLab.toolScore; ModelLab.toolScore = function () { return null; }; var n = function (m) { return (toolsFor(m) || []).map(function (x) { return x.function.name; }); }; var r = [n({ name: "Qwen3.6-35B-A3B", file: "/m/Qwen3.6-35B-A3B-Q4.gguf", bytes: 22e9, nctx: 8192, tune: { backend: "cpu" } }), n({ name: "Other", file: "/m/other-7B.gguf", bytes: 4e9, tune: {} }), n({ name: "Qwen3.5-4B", file: "/m/Qwen3.5-4B.gguf", bytes: 3e9, tune: {}, toolCheck: { ok: false, at: Date.now() } })]; ModelLab.toolScore = s; return r; })())`));
  ok(own[0].length === 3 && own[0].includes("calculate") && !own[1].length && !own[2].length, "a model made for tools has the calculator at its first question, a large one the short list; a failed check stays", own);
  const fx = JSON.parse(a.run(`JSON.stringify(facts({ id: "z", name: "Qwen3.6-35B-A3B", file: "/m/Qwen3.6-35B-A3B-Q4.gguf", bytes: 22e9, nctx: 8192, tune: {} }, "test", 0))`));
  ok(fx.slow === true && fx.calc === true, "the turn is told that this model reads slowly and has the calculator", fx);
  /* the hidden check gives way to the owner's question */
  a.run(`window.__cut = []; window.__cc = coreCancel; coreCancel = function (id) { __cut.push(id); }; window.__h = MeridianJobs.http; window.__ts = ModelLab.toolScore; ModelLab.toolScore = function () { return null; };
    MeridianJobs.http = function (q, o) { if (o.prefix === "toolcheck") { o.onStart("chk1"); return new Promise(function () {}); } return __h(q, o); };
    X.mesh.models[0].name = "Other"; X.mesh.models[0].file = "/m/other.gguf"; busy = false; checkTools(X.mesh.models[0]);`);
  t = await turn([{ content: "hi" }]); ok(a.run("__cut.join()") === "chk1" && t.o.content === "hi", "a question ends the check that is running", a.run("__cut.join()"));
  a.run("coreCancel = __cc; MeridianJobs.http = __h; ModelLab.toolScore = __ts; toolChecking = false;");
  /* it ends */
  t = await turn(Array.from({ length: 12 }, (_, i) => calls(call("calculate", { expression: "1+" + i })))); ok(t.sent.length === 7 && t.sent[6].tool_choice === "none" && t.r.verdict === "failed" && /asked for tools 6 times/.test(t.o.message), "a model that only asks is stopped after six rounds, and that is said", [t.sent.length, t.o.message]);
  t = await turn([calls(call("calculate", { expression: "2+2" })), calls(call("calculate", { expression: "2+2" })), { content: "4" }]); ok(/already asked exactly this/.test(t.sent[2].messages.slice(-1)[0].content), "the same question twice is not worked on twice");
  /* the engines behind the tools */
  t = await turn([calls(call("run_code", { language: "c", code: "int main(){}", input: "5" }), call("fix_code", { language: "python", code: "print(totl)", expected: "4\n" }), call("look_in_project", { look: "uses", what: "save" }), call("make_picture", { description: "a fox" })), { content: "ok" }],
    `__say["run.code"] = { verdict: "pass", exit: 0, out: "25\\n", err: "" }; __say["repair.fix"] = { verdict: "pass", files: [{ path: "main.py", text: "print(total)" }] }; __say["build.look"] = { verdict: "found", ok: true, definitions: [{ file: "a.js", line: 3 }] }; __say["media.make"] = { verdict: "passed", ok: true, png: "iVBOR", note: "a fox" };`);
  const q = Object.fromEntries(t.asked), said = t.sent[1].messages.filter((m) => m.role === "tool").map((m) => m.content);
  ok(q["run.code"].cmd === "./main_bin < input.txt" && /cc /.test(q["run.code"].build) && q["run.code"].files[1].text === "5" && /Exit 0[\s\S]*25/.test(said[0]), "a program is built, fed and run in the Sandbox", [q["run.code"], said[0]]);
  ok(q["repair.fix"].expect === "4\n" && q["repair.fix"].run.cmd === "python3 main.py" && /exactly the expected output[\s\S]*print\(total\)/.test(said[1]), "the Fixer proves its fix before the model gets it", said[1]);
  ok(q["build.look"].name === "save" && /a\.js/.test(said[2]) && t.o.taint === true, "the project is read, and its words are not orders", said[2]);
  ok(t.o.media && t.o.media.png === "iVBOR" && !/iVBOR/.test(JSON.stringify(t.sent[1])), "the picture is for the owner's screen, not for the model's context", t.o.media);
  /* a model nobody tested: checked once, with three questions */
  const check = async (plan, before) => { a.ctx.__plan = plan.slice(); a.ctx.__sent = []; a.run("busy = false; delete X.mesh.models[0].toolCheck; ModelLab.toolScore = function () { return null; };" + (before || "")); a.run("window.__c = 0; checkTools(X.mesh.models[0]).then(function () { __c = 1; })"); for (let i = 0; i < 100 && !a.run("__c"); i++) await new Promise((r) => setTimeout(r, 5)); return JSON.parse(a.run("JSON.stringify([X.mesh.models[0].toolCheck || null, !!toolsFor(X.mesh.models[0])])")); };
  const good = [calls(call("calculate", { expression: "3817*46" })), calls(call("phone_status", { what: "temperature" })), calls(call("look_up", { question: "LoRA adapter" }))];
  let k = await check(good); ok(k[0].ok && k[1] && a.ctx.__sent.length === 3, "three of three: it has the tools from the next message on", k);
  k = await check([good[0], { content: "It is warm." }, good[2]]); ok(k[0].ok === false && k[0].right === 2 && !k[1], "one guess instead of a look: no tools, and it is not asked again", k);
  k = await check(good, "MeridianJobs.http = (function (h) { var n = 0; return function (q, o) { if (/numbers\.json$/.test(q.url)) return Promise.resolve({ ok: false }); o.onStart = o.onStart || function () {}; if (++n === 2) busy = true; return h(q, o); }; })(MeridianJobs.http);"); ok(k[0] === null && !k[1], "the owner writes meanwhile: his message goes first, the check comes later", k);
  k = await check([], "busy = false; ModelLab.toolScore = function () { return { s10: 20 }; };"); ok(k[0] === null && !k[1] && !a.ctx.__sent.length, "Model Lab's own test counts more than the short check", k);
  /* arithmetic */
  const calc = (e) => { try { return a.run("MeridianTools.calculate(" + JSON.stringify(e) + ").value"); } catch (x) { return "! " + x.message; } };
  for (const [e, v] of [["2+3*4", 14], ["-2^2", -4], ["2^3^2", 512], ["(1 500 + 0.1) - 1500", 0.1], ["0.1+0.2", 0.3], ["sqrt(2)^2", 2], ["max(3, 7, 5) % 4", 3], ["1.5e3/3", 500], ["10-4-3", 3], ["log10(1000)", 3]]) ok(Math.abs(calc(e) - v) < 1e-9, e + " = " + v, calc(e));
  const word = (e) => JSON.parse(a.run("JSON.stringify(MeridianTools.calculate(" + JSON.stringify(e) + "))"));
  let sum = true; for (let k = 0; k < 60; k++) { const n = () => (7n ** BigInt(20 + k) + BigInt(k * k)).toString(), x = n(), y = (3n ** BigInt(90 + k)).toString(), r = word(x + " + " + y), m = word(x + " * " + y); sum = sum && r.exact && r.text === (BigInt(x) + BigInt(y)).toString() && m.text === (BigInt(x) * BigInt(y)).toString(); }
  ok(sum && word("0.1+0.2").text === "0.3" && word("2/3*3").text === "2" && word("1e21+1").text === "1000000000000000000001", "whole numbers and decimals of any length are exact, to the last digit");
  ok(word("1/3").exact === false && word("sqrt(2)").exact === false && word("sqrt(16)").exact === true && word("1/8").text === "0.125", "an answer that is cut says so (about), one that ends is exact", [word("1/3"), word("sqrt(16)")]);
  for (const e of ["10^5000", "9^9^9", "1e9999", "1/0", "alert(1)", "constructor", "2+", "(1", "1 2", "a.b", "[1]", ""]) ok(/^! /.test(String(calc(e))), "\"" + e + "\" is refused, and nothing is run as code", calc(e));
  ok(/on this phone/.test(a.run("madeWith({ tools: [{ name: 'look_up', ok: true, from: 'phone', said: '1 card' }] })")) && /with the web/.test(a.run("madeWith({ tools: [{ name: 'look_up', ok: true, from: 'web', said: 'x<b>' }] })")) && !/x<b>/.test(a.run("madeWith({ tools: [{ name: 'look_up', ok: true, from: 'web', said: 'x<b>' }] })")), "under the answer it says what was used, and whether the web was");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
