/* bus/ports (MeridianReach): an ask for an engine this page lacks goes through Core to the app that has it and comes home in
   the same form. Two real pages (the kernel, the clock, the masker, the bus) and a stand-in for Core's provider and desk; the
   desk's own rules are AskDeskTest's (Java).   node bus/ports/test/reachtest.js */
"use strict";
const K = require("../../../tools/check/testkit.js"), fs = require("fs"), vm = require("vm");
let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 500) : "")); if (!c) fails++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = {}, pages = {}; let seq = 0, crossed = "", leases = 0, leaseOn = null, open = true, started = [], cancelled = [];
const put = (port, k, from, data) => { (rows[port] = rows[port] || {})[k] = JSON.stringify({ seq: ++seq, at: Date.now(), from: from, data: data }); Object.values(pages).forEach((w) => { if (w.__meridianData) w.__meridianData("port." + port); }); };
function page(app, masker, doc) {
  const w = { setTimeout, clearTimeout, setInterval, clearInterval, AbortController, Date, Promise, JSON, console, MERIDIAN_APP: app, document: doc || { hidden: false, addEventListener() { } } }; w.window = w; w.globalThis = w;
  w.MeridianData = { available: () => "1", get: (ns, k) => (rows[ns.replace("port.", "")] || {})[k] || "", list: (ns) => JSON.stringify(rows[ns.replace("port.", "")] || {}), watch: () => "ok",
    send: (port, j) => { const m = JSON.parse(j); if (port === "cmd.ask.core") { home(app, m); return '{"ok":true}'; } put(port, String(++seq).padStart(12, "0"), app, m); return '{"ok":true}'; },
    take: (port, k) => { if (k) delete (rows[port] || {})[k]; return '{"ok":true}'; } };
  if (app !== "core") w.MeridianWork = { available: () => "1", start: (kind, id, j) => { started.push(kind); core(app, id, JSON.parse(j).body); return "ok"; }, cancel: (id) => { cancelled.push(id); Object.keys(asked).forEach((a) => { if (asked[a].id === id) put("cmd.ask.parallel", "x" + seq, "core", { kind: "ask-stop", id: a }); }); put("tlm.work." + app, id, "core", { state: "cancelled" }); return "ok"; }, lease: (on) => { leases++; leaseOn = on; return "ok"; } };
  vm.createContext(w); ["meridian-page.js", "meridian-clock.js"].concat(masker === false ? [] : ["meridian-secrets.js"], "meridian-bus.js").forEach((f) => vm.runInContext(fs.readFileSync(K.web(f), "utf8"), w));
  return (pages[app] = w);
}
/* the stand-in for Core: hands the ask to Parallel's port, brings the answer to the asker's job record */
const asked = {};
function core(app, id, body, cb) {
  crossed = body; const a = "a" + (++seq), q = JSON.parse(body); asked[a] = { app, id, cb };
  setTimeout(() => {
    if (!open) return done(a, { state: "refused", output: null, why: "Parallel does this, and it is not open. Open Parallel, then ask again." });
    put("cmd.ask.parallel", String(++seq).padStart(12, "0"), "core", { kind: "ask", id: a, body: JSON.stringify(Object.assign(q, { from: app })) });
  }, 5);
}
function done(a, r) { const x = asked[a]; delete asked[a]; if (x.cb) x.cb(JSON.stringify(r)); else put("tlm.work." + x.app, x.id, "core", { state: "done", text: JSON.stringify(r) }); }
function home(from, m) { if (asked[m.id] && from === "parallel") done(m.id, JSON.parse(m.body)); }

(async () => {
  const chat = page("chat"), par = page("parallel"), ctxs = []; let stopped = 0;
  par.MeridianEngines.answer("repair", "fix", (i, ctx) => { ctxs.push({ far: ctx.far, from: ctx.from }); if (i.slow) return new Promise(() => ctx.signal.addEventListener("abort", () => { stopped++; }));
    if (i.bad) throw new Error("there are no files to fix"); return { verdict: "pass", evidence: "it ran", used: ["f1"], files: i.files.map((f) => ({ path: f.path, text: f.text.replace("prnt", "print") })) }; });
  const KEY = "hf_" + "aB3".repeat(9), PEM = "-----BEGIN RSA PRIVATE KEY-----\nMIIabc\nxyz\n-----END RSA PRIVATE KEY-----";
  const text = "import x\ntoken = \"" + KEY + "\"\nprnt(token)\nurl = 'https://me:pa55word@host/x'\npem = '''" + PEM + "'''\nh = 'Cookie: sid=abcdef; b'\n";
  let r = await chat.MeridianEngines.ask("repair", "fix", { files: [{ path: "a.py", text }], password: "longsecret1" }, { from: "aurora", run: "r7", seconds: 9 });
  ok(r.state === "done" && r.verdict === "pass" && r.evidence === "it ran" && r.used[0] === "f1" && r.run === "r7", "the reply of the other app has the same form, under the asker's run", r);
  ok(started.join() === "ask" && !/"wake"/.test(JSON.stringify(rows)), "one job of Core's work service; no app is started");
  ok(!crossed.includes(KEY) && !crossed.includes("pa55word") && !crossed.includes("MIIabc") && !crossed.includes("sid=abc") && !crossed.includes("longsecret1") && /<SECRET-1>/.test(crossed), "no secret leaves the app that asks", crossed);
  ok(r.output.files[0].text === text.replace("prnt", "print"), "and the repaired file comes home with them in place", r.output);
  ok(ctxs[0].far === true && ctxs[0].from === "chat" && leases > 0, "the engine knows the ask is another app's; its app says it is at work", ctxs);
  r = await chat.MeridianEngines.ask("repair", "fix", { bad: 1 });
  ok(r.state === "failed" && r.why === "there are no files to fix" && r.output === null, "the other engine's own reason comes home", r);
  const ac = new AbortController(), p = chat.MeridianEngines.ask("repair", "fix", { slow: 1 }, { signal: ac.signal }); await wait(60); ac.abort();
  r = await p; await wait(30); ok(r.state === "stopped" && stopped === 1 && cancelled.length === 1, "a stop reaches the engine in the other app", { r, stopped });
  await wait(1700); ok(leaseOn === false, "a moment after the last answer the app says that it is done: Core does not show it at work for minutes");
  r = await chat.MeridianEngines.ask("repair", "fix", { slow: 1 }, { seconds: 1 }); await wait(30);
  ok(r.state === "failed" && /no answer in 1 s/.test(r.why) && stopped === 2, "the time limit holds and ends the work over there", { r, stopped });
  crossed = ""; r = await chat.MeridianEngines.ask("repair", "fix", { files: [{ path: "a", text: "x".repeat(210000) }] });
  ok(r.state === "refused" && /too large/.test(r.why) && crossed === "", "too large: said, and not sent", r.why);
  r = await chat.MeridianEngines.ask("run", "job", {}); ok(r.state === "refused" && crossed === "", "an ask that is not in Core's table stays here", r);
  r = await chat.MeridianEngines.ask("repair", "fix", { files: [{ path: "a", text: "Bearer\tabcdef9hijkl" }] });
  ok(r.state === "refused" && /could not be set aside/.test(r.why), "a file whose secret cannot be put back is not sent", r);
  open = false; r = await chat.MeridianEngines.ask("repair", "fix", { files: [] }); ok(r.state === "refused" && /^Parallel does this, and it is not open/.test(r.why), "a closed app: one plain sentence", r); open = true;
  /* the side with the engine */
  const n = ctxs.length; put("cmd.ask.parallel", "z1", "chat", { kind: "ask", id: "q1", body: '{"engine":"repair","ask":"fix","input":{"files":[]}}' });
  rows["cmd.ask.parallel"].z2 = JSON.stringify({ seq: 1, at: Date.now() - 60000, from: "core", data: { kind: "ask", id: "q2", body: '{"engine":"repair","ask":"fix","input":{"files":[]}}' } }); par.MeridianReach._take(); await wait(20);
  ok(ctxs.length === n && !Object.keys(rows["cmd.ask.parallel"]).length, "an ask not from Core, and one whose asker is long gone, are cleared and not run");
  /* an ask that comes while the page is still being read waits until every engine has signed up */
  { const kept = pages.parallel, ready = [], doc = { hidden: false, readyState: "loading", addEventListener: (e, f) => { if (e === "DOMContentLoaded") ready.push(f); } }, late = page("parallel", true, doc); let ran = 0;
    put("cmd.ask.parallel", "z3", "core", { kind: "ask", id: "q3", body: '{"engine":"repair","ask":"fix","input":{}}' }); await wait(20);
    const waits = !!rows["cmd.ask.parallel"].z3; late.MeridianEngines.answer("repair", "fix", () => { ran++; return { verdict: "pass" }; });
    doc.readyState = "interactive"; ready.forEach((f) => f()); await wait(20);
    ok(waits && ran === 1 && !rows["cmd.ask.parallel"].z3, "an ask that comes while the page loads is run when its engines are there", { waits, ran }); pages.parallel = kept; }
  /* Core's own page asks through its bridge; without Core one sentence */
  const c = page("core"); c.MeridianCore = { start: (m, j, cb) => { const a = JSON.parse(j); core("core", a.id, a.body, (s) => c[cb](s)); }, call: () => "" };
  r = await c.MeridianEngines.ask("repair", "fix", { files: [{ path: "a", text: "prnt(1)" }] }); ok(r.state === "done" && r.output.files[0].text === "print(1)", "Core's own page asks the same way", r);
  const g = page("gaming"); g.MeridianWork.available = () => "0"; r = await g.MeridianEngines.ask("repair", "fix", {}); ok(r.state === "refused" && /Open Meridian Core once/.test(r.why), "no Core: said in one sentence", r);
  /* every ask that may travel exists, and the real pages have the carrier */
  const keys = Object.keys(chat.MeridianEngines.ASKS); ok(chat.MeridianReach.asks().length > 5 && chat.MeridianReach.asks().every((k) => keys.includes(k)), "conf/ports.json names only asks that exist");
  for (const app of ["chat", "core", "gaming", "nullcloud"]) ok(K.app(app).run('!!window.MeridianReach && MeridianPage.has("secrets") && !MeridianEngines.has("repair", "fix") && MeridianReach.asks().indexOf("repair.fix") >= 0'), app + ": its real page can send an ask on, with its own masker");
  ok(K.app("parallel").run('["repair.fix", "repair.diagnose", "build.project", "build.program", "knowledge.keep", "knowledge.find"].every(function (k) { k = k.split("."); return MeridianEngines.has(k[0], k[1]); })'), "parallel: its real page has the engines the others ask for");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL crashed: " + (e && e.stack || e)); process.exit(1); });
