/* Parallel's engines without its screen (engine.html): the page's own files in their own order, a Core that runs every
   Termux job with a real bash in a folder of its own, a model that answers from a script, and asks as another app's.
   node front/parallel/test/enginepagetest.js */
"use strict";
const path = require("path"), fs = require("fs"), os = require("os"), vm = require("vm"), cp = require("child_process"), K = require(path.join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
const www = JSON.parse(fs.readFileSync(path.join(K.root, "front/parallel/web/assets.json"), "utf8")).www, html = fs.readFileSync(path.join(K.root, www["engine.html"]), "utf8");
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), "engine-page-")); let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 900) : "")); if (!c) fails++; };
const store = new Map(), rows = {}, jobs = [], sent = [], asked = [], said = []; let seq = 0, may = "1", yes = true, script = () => "";
const el = () => ({ style: {}, dataset: {}, classList: { add() { }, remove() { }, toggle() { } }, setAttribute() { }, appendChild() { }, addEventListener() { }, querySelector: () => null, querySelectorAll: () => [] });
const w = { console, URL, TextEncoder, TextDecoder, AbortController, crypto: globalThis.crypto, btoa, atob, performance, queueMicrotask, clearTimeout, setTimeout: (f, ms) => setTimeout(f, ms > 2000 ? ms : (ms || 0) / 12),   /* the page's beat, faster; a time limit stays what it is: a phone needs it */
  localStorage: { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }, navigator: { userAgent: "test", language: "en" }, location: { href: "https://appassets.androidplatform.net/www/engine.html", search: "", hash: "" },
  document: { readyState: "complete", hidden: false, documentElement: el(), body: el(), head: el(), addEventListener() { }, removeEventListener() { }, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: el },
  addEventListener() { }, removeEventListener() { }, dispatchEvent() { }, fetch: () => Promise.reject(new Error("no network here")) };
w.window = w.self = w; w.globalThis = w;
const note = (ns) => setTimeout(() => w.__meridianData && w.__meridianData(ns), 0);
const put = (ns, k, d, from) => { (rows[ns] = rows[ns] || {})[k] = JSON.stringify({ seq: ++seq, at: Date.now(), from, data: d }); note(ns); };
w.MeridianData = { available: () => "1", get: (n, k) => (rows[n] || {})[k] || "", put: () => "ok", del: () => "ok", list: (n) => JSON.stringify(rows[n] || {}), watch: () => "ok", unwatch: () => "ok", since: () => "",
  pub: (p, j) => { put("port." + p, "v", JSON.parse(j), "parallel"); return JSON.stringify({ ok: true, seq }); }, send: (p, j) => { put("port." + p, "k" + (++seq), JSON.parse(j), "parallel"); return JSON.stringify({ ok: true, seq }); }, log: () => "{\"ok\":true}",
  take: (p, k) => { if (k) delete (rows["port." + p] || {})[k]; else delete rows["port." + p]; return "{\"ok\":true}"; }, lib: () => "{\"ok\":false,\"why\":\"test\"}", mind: () => "{\"ok\":false,\"why\":\"test\"}", call: () => "", mirrorIndex: () => "", mirrorSection: () => "", lang: () => "" };
w.MeridianWork = { available: () => "1", app: () => "parallel", lease: () => "ok", cancel: () => "ok", start: (kind, id, json) => {
  const r = JSON.parse(json), done = (d) => put("port.tlm.work.parallel", id, d, "core"); jobs.push(kind); sent.push(String(json));
  if (kind === "termux") { put("port.tlm.work.parallel", id, { state: "running" }, "core"); const c = cp.spawn("bash", ["-c", r.script], { env: Object.assign({}, process.env, { HOME }) }); let o = "", e = ""; c.stdout.on("data", (x) => { o += x; }); c.stderr.on("data", (x) => { e += x; }); c.on("close", (code) => done({ state: "done", text: o, err: e, code, ms: 1 })); }   /* as Core's TermuxDone: the output, the error and the code apart */
  else if (r.job) { const t = JSON.parse(r.body || "{}").messages.map((m) => m.content).join("\n"); said.push(r.job); setTimeout(() => done({ state: "done", code: 200, text: JSON.stringify({ choices: [{ message: { content: script(r.job, t) } }] }), route: { port: 8080, job: r.job } }), 0); }
  else setTimeout(() => done({ state: "error", err: "no " + kind + " here", code: 0 }), 0);
  return "ok"; } };
w.MeridianEngineHost = { can: () => may, drop() { }, ask: (id, kind, title, text) => { asked.push([kind, title, text]); setTimeout(() => w.__meridianOwner(id, yes, "yes"), 0); } };
const order = [...html.matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g)].map((m) => m[1] || { inline: m[2] });
vm.createContext(w);
const ask = async (engine, name, input, seconds, from) => { const id = "a" + (++seq); put("port.cmd.ask.parallel", "k" + id, { kind: "ask", id, body: JSON.stringify({ engine, ask: name, input, from: from || "chat", run: "r", seconds: seconds || 60 }) }, "core");
  for (const t = Date.now(); Date.now() - t < 60000;) { const o = rows["port.cmd.ask.core"] || {}; for (const k in o) { const d = JSON.parse(o[k]).data; if (d.id === id) { delete o[k]; return JSON.parse(d.body); } } await new Promise((r) => setTimeout(r, 10)); } return null; };
(async () => {
  for (const f of order) vm.runInContext(f.inline !== undefined ? f.inline : fs.readFileSync(path.join(K.root, www[f]), "utf8"), w, { filename: f.inline !== undefined ? "inline" : f });
  const asks = w.MeridianBus.ports().asks, mine = Object.keys(asks).filter((k) => asks[k] === "parallel");
  ok(mine.length >= 4 && mine.every((k) => w.MeridianEngines.has(...k.split("."))), "every ask that Parallel answers for another app is answered here", mine);
  await new Promise((r) => setTimeout(r, 300)); ok(jobs.length === 0, "nothing starts by itself", jobs);
  const index = fs.readFileSync(path.join(K.root, "front/parallel/web/index.html"), "utf8"), engines = order.slice(order.indexOf("meridian-engine-host.js") + 1), at = engines.map((f) => index.indexOf('src="' + f + '"')).filter((n) => n >= 0);
  ok(at.length > 30 && at.every((n, i) => !i || n > at[i - 1]), "the engines' files stand in the order of Parallel's own page", engines);

  const BUG = "def total(xs):\n    s = 0\n    for x in xs:\n        s += x\n    return ss\n\nprint(total([1, 2, 3]))\n";
  let r = await ask("repair", "fix", { files: [{ path: "main.py", text: BUG }], expect: "6\n" });
  ok(r && r.state === "done" && r.verdict === "pass" && /return s\n/.test(r.output.files[0].text) && jobs.length > 2, "Repair fixes a real program, through real Termux jobs", r);

  /* an agent outside the phone: Core's gate (peer/online) hands its calls to aurora.tools and aurora.tool */
  const T = (tool, args, allowed, from) => ask("aurora", "tool", { tool, args, client: "Claude", visit: "v1", allowed }, 60, from || "core");
  r = await ask("aurora", "tools", {}, 20, "core"); const tools = r && r.output && r.output.tools || [], of = (n) => tools.find((t) => t.name === n) || { annotations: {} };
  ok(tools.length === 14 && tools.every((t) => t.title && t.description && t.inputSchema.type === "object"), "the list has every tool in MCP's form", r);
  ok(["look_up", "calculate", "look_in_project"].every((n) => of(n).annotations.readOnlyHint === true) && ["run_command", "write_file", "build_program", "run_code", "fix_code", "phone_action"].every((n) => of(n).annotations.readOnlyHint === false), "only reading tools are marked as reading", tools.map((t) => [t.name, t.annotations.readOnlyHint]));
  r = await T("calculate", { expression: "2^64 + 1" }); ok(r && r.output.ok && /18446744073709551617/.test(r.output.text), "a reading tool answers", r);
  r = await T("calculate", { expression: "1+1" }, true, "chat"); ok(r && r.state !== "done" && /Only Meridian Core/.test(r.why), "another app cannot speak for an outside agent", r);
  r = await T("read_page", { url: "http://127.0.0.1:1/" }); ok(r && r.output && !r.output.ok && r.output.text, "a page that cannot be read says why", r);
  r = await T("draw_diagram", { title: "Work", mermaid: "flowchart TD\n A[Read the file] --> B[Fix it]\n B --> C[Check it]" }); ok(r && r.output && r.output.ok && /Fix it/.test(r.output.text) && Buffer.from(r.output.png, "base64").slice(1, 4).toString() === "PNG", "a diagram is drawn from its text without a model, and the picture comes with it", r);
  r = await T("make_picture", { description: "a blue disc" }); ok(r && r.output && /not made: .{10,}/i.test(r.output.text), "a picture that no model answered for says so", r);
  for (const [t, a] of [["phone_status", { what: "memory" }], ["system_health", {}]]) { r = await T(t, a); ok(r && r.state === "done" && /Meridian Core/.test(r.output.text), t + " without Core's readings says what is missing", r); }
  r = await T("run_command", { command: "echo not-allowed-7" }); await new Promise((x) => setTimeout(x, 300)); ok(r && r.state !== "done" && /has not allowed/.test(r.why) && !sent.some((x) => x.includes("not-allowed-7")),   /* this command, not a count: a reading before it may still ask Termux something of its own */
     "without the owner's Allow nothing runs", r);
  r = await T("run_command", { command: "echo hi; exit 3" }, true); ok(sent.some((x) => x.includes("echo hi; exit 3")) && r && r.output.ok === false && /hi[\s\S]*exit 3/.test(r.output.text), "with it the command runs, and its exit code comes back", r);
  r = await T("run_command", { nothing: 1 }, true); ok(r && r.output.ok === false && /Not run/.test(r.output.text), "a call without what the tool needs is refused with the reason", r);
  const OUT = HOME + "/outside.py"; fs.writeFileSync(OUT, "print(1)\n"); r = await T("write_file", { path: "~/outside.py", content: "print(2)\n" }, true);
  ok(r && r.output.ok && fs.readFileSync(OUT, "utf8") === "print(2)\n", "a file is written through the family's checked way", r);
  r = await T("write_file", { path: "~/outside.py", content: "print((\n" }, true); ok(r && !r.output.ok && fs.readFileSync(OUT, "utf8") === "print(2)\n", "a file that does not parse is not put in place", r);
  r = await T("run_code", { language: "python", code: "print(6*7)" }, true); ok(r && r.output.ok && /42/.test(r.output.text), "code runs in the Sandbox", r);

  fs.mkdirSync(HOME + "/proj"); const MAIN = HOME + "/proj/main.py"; fs.writeFileSync(MAIN, "print(1)\n");
  const model = (job, t) => /numbered steps/.test(t) ? "1. change main.py" : job === "judge" ? "OK" : /reproduces a coding task/.test(t) ? "PATH: meridian_repro.py\n<<<<<<< CONTENT\nimport subprocess, sys\no = subprocess.run([sys.executable, 'main.py'], capture_output=True, text=True).stdout\nassert o == '2\\n', o\n>>>>>>> END" : "TOOL: finish\nSUMMARY: done";
  script = model; put("port.prm.engine", "v", { port: 8080, ctx: 16384, name: "test-model", on: true, url: "http://127.0.0.1:8080" }, "chat");
  r = await ask("build", "project", { root: "~/proj", task: "make main.py print 2", mode: "all" });
  ok(r && r.state === "done" && r.verdict === "pass" && fs.readFileSync(MAIN, "utf8") === "print(2)\n", "Build changes a project and proves it by its reproduction", [r, fs.readFileSync(MAIN, "utf8")]);
  ok(asked.length >= 2 && asked.every((a) => a[0] === "allow") && asked.some((a) => /print\(2\)/.test(a[2])), "the owner is asked before every change, whatever mode the asker names, and sees it", asked);

  fs.writeFileSync(MAIN, "print(1)\n"); yes = false; r = await ask("build", "project", { root: "~/proj", task: "make main.py print 2" });
  ok(r && r.verdict !== "pass" && fs.readFileSync(MAIN, "utf8") === "print(1)\n", "Don't allow changes nothing", [r, fs.readFileSync(MAIN, "utf8")]);
  for (let q = -1; q !== jobs.length;) { q = jobs.length; await new Promise((x) => setTimeout(x, 400)); }   /* what the calls before left behind has ended */
  may = "0"; const n = jobs.length; r = await ask("build", "project", { root: "~/proj", task: "make main.py print 2" });
  ok(r && r.state === "failed" && /asks you before every change/.test(r.why) && jobs.length === n, "without a way to ask, nothing begins and it says why", [r, jobs.slice(n)]);

  w.MeridianReach.aside(true); let took = false; ask("repair", "fix", { files: [{ path: "main.py", text: "print(6)\n" }], expect: "6\n" }).then(() => { took = true; }); await new Promise((x) => setTimeout(x, 400));
  ok(!took && Object.keys(rows["port.cmd.ask.parallel"] || {}).length === 1, "when Parallel's screen opens, new asks are left for it");
  w.MeridianReach.aside(false); for (let i = 0; i < 800 && !took; i++) await new Promise((x) => setTimeout(x, 10)); ok(took, "and taken here again when it closes");
  fs.rmSync(HOME, { recursive: true, force: true }); console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL crashed: " + (e && e.stack || e)); process.exit(1); });
