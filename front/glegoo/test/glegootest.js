#!/usr/bin/env node
/* GleGoo's real page script and its Colab steps, with a stand-in for Google that answers in Google's own forms. */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert"), A = path.join(__dirname, "..", "web"), TOOLS = JSON.parse(fs.readFileSync(path.join(__dirname, "google-tools.json"), "utf8"));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const key = (v, a, s) => ({ variant: "VARIANT_" + v, accelerator: a, shape: "SHAPE_" + (s || "STANDARD") });
function world(o) {
  const el = {}, on = {}, sent = [], store = {};
  const mk = (id) => el[id] || (el[id] = { id, innerHTML: "", hidden: id === "sheet", scrollTop: 0, focus() {}, querySelector: () => ({ focus() {} }) });
  const w = { document: { getElementById: mk, addEventListener: (k, f) => { on[k] = f; } }, localStorage: { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; } }, crypto: require("crypto").webcrypto, Blob, Uint8Array, console, setTimeout, Promise, JSON, Object, Number, String, Math, Date, RegExp };
  w.window = w; w.globalThis = w;
  w.GleGooHost = { start(id, m, a) { a = JSON.parse(a); sent.push([m, a]); Promise.resolve(o.host(m, a)).then((r) => w.GleGooBack(id, JSON.stringify(r))); }, open: () => true, core: () => false, source: () => true, show: () => true };
  vm.createContext(w); for (const f of ["glegoo-colab.js", "glegoo-ask.js", "glegoo-make.js", "glegoo.js"]) vm.runInContext(fs.readFileSync(path.join(A, f), "utf8"), w, { filename: f });
  const tap = async (html, t) => { const at = {}; for (const x of html.matchAll(/data-([a-z]+)(?:="([^"]*)")?/g)) at["data-" + x[1]] = x[2] || ""; const b = { hasAttribute: (k) => k in at, getAttribute: (k) => at[k] }; on.click({ target: { closest: () => b } }); await wait(t || 15); };
  return { w, el, sent, tap, type: (id, f, v) => on.input({ target: f ? { id: "", value: v, hasAttribute: () => true, getAttribute: () => f } : { id, value: v } }) };
}
const SERV = Object.keys(TOOLS).map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1), about: "x", url: "u", rule: "ask", group: "yours", open: false, signed: true })).concat([{ id: "gemini", name: "Gemini", about: "x", url: "u", rule: "ask", group: "gemini", open: false, signed: true }]);
const state = (x) => Object.assign({ core: true, online: true, client: true, signed: true, key: true, project: "p", services: SERV.map((s) => Object.assign({}, s)), seen: [] }, x);
const kindOf = (t) => { const a = t.annotations || {}; return a.readOnlyHint ? "read" : a.destructiveHint === false ? "change" : "delete"; };
const listOf = (id) => ({ tools: TOOLS[id].result.tools.map((t) => ({ name: t.name, title: t.name, about: "", kind: kindOf(t), hard: false, fields: Object.entries(t.inputSchema.properties || {}).filter(([, v]) => /string|integer|boolean/.test(v.type)).map(([n, v]) => ({ name: n, type: v.type, need: (t.inputSchema.required || []).includes(n), about: "" })) })) });
(async () => {
  let p = world({ host: () => ({ core: false, client: false, signed: false }) }); await wait(30);
  assert.ok(/Meridian Core is needed/.test(p.el.page.innerHTML) && /Core is needed/.test(p.el.head.innerHTML)); console.log("ok   without Core the page says so and offers nothing else");

  p = world({ host: () => state({ online: false }) }); await wait(30); await p.tap('data-go="colab"');
  assert.ok(/data-run disabled/.test(p.el.page.innerHTML) && /switched the internet off/.test(p.el.page.innerHTML)); console.log("ok   offline by the owner's choice: nothing can be run");

  let made = 0, execs = 0, runs = [];
  const google = (m, a) => {
    if (m === "state") return state();
    if (m !== "call") return {};
    if (a.tool === "list_runtimes") return { data: { runtimes: runs } };
    if (a.tool === "list_runtime_specs") return { data: { runtimeSpecs: [{ eligible: true, key: key("GPU", "A100") }, { eligible: false, key: key("CPU", "NONE", "HIGHMEM") }, { eligible: true, key: key("GPU", "T4") }, { eligible: true, key: key("CPU", "NONE") }] } };
    if (a.tool === "create_runtime") { made++; return made === 1 ? { why: "DEADLINE_EXCEEDED: still starting" } : (runs = [{ name: "runtimes/r1", runtimeSpec: a.args.runtime.runtimeSpec }], { data: runs[0] }); }
    if (a.tool === "execute_code") { execs++; return execs === 1 ? { why: "DEADLINE_EXCEEDED" } : { data: { stdout: "42\n", session: a.args.session } }; }
    return { why: "?" };
  };
  p = world({ host: google }); await wait(30); await p.tap('data-go="colab"'); p.type("code", null, "print(6*7)"); await p.tap("data-run");
  assert.ok(!p.el.sheet.hidden && /print\(6\*7\)/.test(p.el.sheet.innerHTML) && /colaboratory\.googleapis\.com/.test(p.el.sheet.innerHTML) && !p.sent.some((x) => x[0] === "call")); console.log("ok   the whole program is shown, and nothing was sent yet");
  await p.tap("data-no"); assert.ok(p.el.sheet.hidden && !p.sent.some((x) => x[0] === "call")); console.log("ok   Do not send sends nothing");
  await p.tap("data-run"); await p.tap("data-yes", 60);
  const calls = p.sent.filter((x) => x[0] === "call").map((x) => x[1]);
  assert.deepStrictEqual(calls.map((c) => c.tool), ["list_runtimes", "list_runtime_specs", "create_runtime", "create_runtime", "execute_code", "execute_code"]);
  assert.strictEqual(calls[2].args.requestId, calls[3].args.requestId); assert.strictEqual(calls[4].args.executionId, calls[5].args.executionId); assert.deepStrictEqual(calls[3].args.runtime.runtimeSpec, key("CPU", "NONE"));
  assert.ok(!("runtime" in calls[5].args) && calls[5].args.code === "print(6*7)\n" && /42/.test(p.el.page.innerHTML)); console.log("ok   a slow start and a cut-off answer are taken up again, and the answer is shown");
  await p.tap("data-again"); await p.tap('data-kind="cpu"'); await p.tap("data-run"); await p.tap("data-yes", 60);
  assert.strictEqual(made, 2); console.log("ok   the computer that runs already is used again");
  assert.deepStrictEqual({ ...p.w.GleGooColab.choose([{ eligible: true, key: key("GPU", "A100") }, { eligible: true, key: key("GPU", "T4", "HIGHMEM") }, { eligible: true, key: key("GPU", "T4") }], "gpu") }, key("GPU", "T4")); assert.strictEqual(p.w.GleGooColab.choose([{ eligible: false, key: key("GPU", "T4") }], "gpu"), null); console.log("ok   a graphics card the account may not have is not asked for");

  const sentTo = [];
  p = world({ host: (m, a) => m === "state" ? state() : m === "tools" ? listOf(a.service) : m === "call" ? a.owner ? (sentTo.push(a), { text: "<img src=x onerror=alert(1)> moved" }) : { ask: true, kind: kindOf(TOOLS.drive.result.tools.find((t) => t.name === a.tool)), title: a.tool, host: "drivemcp.googleapis.com", size: 90 } : {} });
  await wait(20); await p.tap('data-go="services"'); await p.tap('data-at="drive"'); assert.ok(/Reads/.test(p.el.page.innerHTML) && /Can delete/.test(p.el.page.innerHTML) && /trash_file/.test(p.el.page.innerHTML)); console.log("ok   a service shows what Google itself says it can do, sorted by what it does");
  await p.tap('data-tool="trash_file"'); await p.tap("data-do"); assert.ok(/Fill in/.test(p.el.page.innerHTML) && !sentTo.length); p.type("", "fileId", "abc123"); await p.tap("data-do");
  assert.ok(!sentTo.length && /abc123/.test(p.el.sheet.innerHTML) && /can delete or replace something/.test(p.el.sheet.innerHTML)); await p.tap("data-yes", 30);
  assert.strictEqual(JSON.stringify(sentTo[0].args), '{"fileId":"abc123"}'); assert.ok(!/<img/.test(p.el.page.innerHTML) && /&lt;img/.test(p.el.page.innerHTML)); console.log("ok   a deletion is shown with its words, goes only after the tap, and what comes back is text and not a page");
  /* the talk with Gemini */
  const MODELS = { kinds: { ask: ["gemini-helium"], picture: ["gemini-nano-banana-3"] }, first: { ask: "gemini-helium", picture: "gemini-nano-banana-3" } }, done = []; let round = 0, drives = 0;
  const gem = (m, a) => {
    if (m === "state") return state(); if (m === "models") return MODELS; if (m === "shared") return {};
    if (m === "talk.say") { round = 1; return { status: "requires_action", show: [], calls: [{ id: "c1", name: "open_service", args: { service: "drive" } }] }; }
    if (m === "talk.open") return a.owner ? { text: "Open now: drive." } : { ask: true, service: "drive" };
    if (m === "talk.more") { done.push(...(a.results || [])); round++; return round === 2 ? { show: [{ kind: "text", text: "I look.", from: [] }], calls: [{ id: "c2", name: "drive__trash_file", args: { fileId: "abc" } }, { id: "c3", name: "drive__get_file_metadata", args: { fileId: "abc" } }] } : { show: [{ kind: "text", text: "**Done** <img src=x onerror=alert(1)>\n- one\n\n```js\na<b\n```", from: [{ url: "https://x.hr/a", title: "x" }] }], calls: [] }; }
    if (m === "talk.call") { if (/trash/.test(a.name)) return a.owner ? (drives++, { text: "gone" }) : { ask: true, service: "drive", kind: "delete", title: "Trash file", host: "drivemcp.googleapis.com", size: 9 }; return { text: "name: report" }; }
    return {};
  };
  p = world({ host: gem }); await wait(40); assert.ok(/data-send/.test(p.el.page.innerHTML) && /What is on my calendar/.test(p.el.page.innerHTML)); p.type("say", null, "clean my Drive"); await p.tap("data-send", 30);
  assert.deepStrictEqual(p.sent.find((x) => x[0] === "talk.say")[1], { text: "clean my Drive", files: [], model: "gemini-helium", with: ["pages", "code"], mine: true });
  assert.ok(!p.el.sheet.hidden && /Let Gemini use Drive\?/.test(p.el.sheet.innerHTML)); await p.tap("data-yes", 40); console.log("ok   Gemini asks before it may use a service of the owner");
  assert.ok(!p.el.sheet.hidden && /Trash file/.test(p.el.sheet.innerHTML) && /fileId: abc/.test(p.el.sheet.innerHTML) && /can delete/.test(p.el.sheet.innerHTML) && !drives); await p.tap("data-no", 60);
  assert.ok(!drives && done.find((x) => x.id === "c2").fault && /said no/.test(done.find((x) => x.id === "c2").text) && done.find((x) => x.id === "c3").text === "name: report"); console.log("ok   a deletion Gemini wants is shown whole; No sends nothing, and Gemini is told the truth");
  const shown = p.el.page.innerHTML; assert.ok(/<b>Done<\/b>/.test(shown) && !/<img/.test(shown) && /&lt;img/.test(shown) && /<pre>a&lt;b<\/pre>/.test(shown) && /data-source="https:\/\/x.hr\/a"/.test(shown)); console.log("ok   what Gemini writes is text with its sources, never a page");
  await p.tap('data-go="make"'); assert.ok(/Paid at Google/.test(p.el.page.innerHTML)); p.type("words", null, "a lighthouse"); await p.tap("data-create", 30); assert.deepStrictEqual(p.sent.find((x) => x[0] === "make")[1].model, "gemini-nano-banana-3"); console.log("ok   what costs money says so before the tap");
  {   /* the answer while it is written, Stop, and an answer read aloud */
    let give, hushes = 0; const host = (m, a) => m === "state" ? state() : m === "models" ? { kinds: { ask: ["gemini-helium"] }, first: { ask: "gemini-helium" } } : m === "talk.say" ? new Promise((r) => { give = r; }) : {};
    p = world({ host }); await wait(40); p.w.GleGooHost.hush = () => { hushes++; give({ why: "Stopped by you.", stopped: true }); };
    p.type("say", null, "count"); await p.tap("data-send", 30); p.w.GleGooLive("**one** <img src=x>");
    assert.ok(/<b>one<\/b>/.test(p.el.live.innerHTML) && !/<img/.test(p.el.live.innerHTML)); console.log("ok   what Gemini writes is seen while it writes, as text and never as markup");
    give({ show: [{ kind: "text", text: "**one** `x`\n```\nlong program\n```\nsee https://a.dev/b", from: [] }], calls: [] }); await wait(40);
    await p.tap('data-aloud="1"', 30); const v = p.sent.filter((x) => x[0] === "voice"); assert.ok(v.length === 1 && /^one x\s+see$/.test(v[0][1].text) && /Stop reading/.test(p.el.page.innerHTML));
    await p.tap('data-aloud="1"', 30); assert.ok(p.sent.filter((x) => x[0] === "voice")[1][1].text === "" && /Read aloud/.test(p.el.page.innerHTML)); console.log("ok   an answer is read aloud without its signs and addresses, and stops at a tap");
    p.type("say", null, "again"); await p.tap("data-send", 30); await p.tap("data-halt", 40); assert.ok(hushes === 1 && /Stopped by you/.test(p.el.page.innerHTML) && /data-send/.test(p.el.page.innerHTML)); console.log("ok   Stop cuts the answer off at Google, and the page is ready again");
  }
  {   /* everything Google has, and what stays on the phone */
    const keepings = [], host = (m, a) => m === "state" ? state() : m === "places" ? { places: [{ group: "every", id: "photos", name: "Photos", about: "Your pictures" }, { group: "build", id: "workstations", name: "Cloud Workstations", about: "Workplaces" }] } : m === "models" ? { kinds: { ask: ["g"] }, first: { ask: "g" } } : m === "keep" ? (keepings.push(a), { kept: true }) : m === "talk.open" ? { text: "opened" }
      : m === "talk.say" ? { calls: a.text === "mine" ? [{ id: "1", name: "open_service", args: { service: "drive" } }] : [], show: a.text === "mine" ? [] : [{ kind: "text", text: "An answer.", from: [] }] } : m === "talk.more" ? { calls: [], show: [{ kind: "text", text: "From your file.", from: [] }] } : {};
    p = world({ host }); await wait(40); await p.tap('data-go="services"', 20); let h = p.el.page.innerHTML; assert.ok(/data-open="go-photos"/.test(h) && /data-open="go-workstations"/.test(h)); p.type("find", null, "workst"); assert.ok(!/go-photos/.test(p.el.list.innerHTML) && /go-workstations/.test(p.el.list.innerHTML)); console.log("ok   everything Google has stands in one place and can be searched");
    await p.tap('data-go="ask"', 20); p.type("say", null, "plain"); await p.tap("data-send", 40); assert.ok(keepings.length === 1 && keepings[0].mine === false && /An answer/.test(keepings[0].text) && /Kept in Meridian/.test(p.el.page.innerHTML));
    p.type("say", null, "mine"); await p.tap("data-send", 60); assert.ok(keepings.length === 2 && keepings[1].mine === true && /From your file/.test(keepings[1].text)); console.log("ok   an answer stays on the phone, and one from the owner's own files is marked as his");
    await p.tap('data-go="account"', 20); await p.tap("data-keeping", 20); await p.tap('data-go="ask"', 20); p.type("say", null, "plain again"); await p.tap("data-send", 40); assert.ok(keepings.length === 2); console.log("ok   switched off, nothing more is kept");
  }
  p = world({ host: (m) => m === "state" ? state({ key: false, signed: false, client: false }) : {} }); await wait(30); assert.ok(/data-key/.test(p.el.page.innerHTML) && !/data-send/.test(p.el.page.innerHTML) && !p.sent.some((x) => /talk|models/.test(x[0]))); console.log("ok   without a key nothing is asked of Gemini");

  p = world({ host: (m, a) => m === "state" ? state() : m === "tools" ? listOf(a.service) : {} }); await wait(30); await p.tap('data-go="services"'); await p.tap('data-at="drive"'); await p.tap('data-tool="trash_file"');
  assert.ok(p.w.GleGooBackKey() && p.w.GleGooBackKey() && p.w.GleGooBackKey() && !p.w.GleGooBackKey()); console.log("ok   Back goes up step by step and then leaves");
  console.log("all passed"); process.exit(0);
})().catch((e) => { console.log("FAIL " + e.stack); process.exit(1); });
