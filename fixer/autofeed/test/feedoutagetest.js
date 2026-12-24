/* The feed when things break around it: Termux goes away while a case is made, no language has its tools, the Coder's
   folder cannot be written, a run is stopped in the middle. None of that is a verdict on a program, nothing may spin and
   nothing may stay open.   node fixer/autofeed/test/feedoutagetest.js */
"use strict";
const fs = require("fs"), path = require("path");
const K = require(path.join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (c || x === undefined ? "" : "  | " + JSON.stringify(x).slice(0, 500))); if (!c) fails++; };
const GEN = path.join(__dirname, "..", "..", "..", "front", "parallel", "web", "gen");
const mem = {}; global.window = globalThis;
Object.defineProperty(globalThis, "localStorage", { value: { getItem: (k) => k in mem ? mem[k] : null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } }, configurable: true });
let sandbox, tools = {}, fresh = 0, script, project, kept = "done", asks = [];
globalThis.MeridianEngines = {
  code: (q) => { asks.push(q); return Promise.resolve(sandbox(q)); },
  ask: (e, n, q, o) => {
    if (e === "run" && n === "tools") { if (q.fresh) fresh++; return Promise.resolve({ output: { langs: typeof tools === "function" ? tools(q) : tools, versions: {} } }); }
    if (e === "build" && n === "project") return project(q, o);
    if (e === "knowledge" && n === "keep") return Promise.resolve(kept === "done" ? { state: "done", output: { id: "k1" } } : { state: "failed", why: "Core refused it" });
    return Promise.resolve({ state: "done", output: {}, verdict: n === "keep" ? "kept" : "" });
  },
  script: (cmd) => script(cmd), has: () => true, answer: () => { }, stop: () => { }
};
const clocks = new Set(); globalThis.MeridianClock = { every: (s, f) => { const c = { stop: () => clocks.delete(c) }; clocks.add(c); return c; } };
const open = {}; globalThis.MeridianPage = { provide() { }, need: (n) => n === "steps.sheet" ? { begin: (a, t) => { open[t] = 1; return { end: (p, w) => { open[t] = w || "ended"; }, note() { }, step: () => "s", done() { } }; } } : null };
const Gen = require("../web/meridian-gen.js");
["python", "c", "bash", "typescript"].forEach((l) => Gen.load(l, JSON.parse(fs.readFileSync(path.join(GEN, l + ".json"), "utf8"))));
const run = (out, more) => Object.assign({ ok: true, pass: false, unsure: false, error: "", exit: 0, out, err: "", timedOut: false, phase: "run", cut: false }, more || {});
const gone = () => ({ ok: false, unsure: true, error: "Termux did not answer", why: "Termux did not answer", exit: null, out: "", err: "", timedOut: false, phase: "build", cut: false });
const text = (q) => q.files.map((f) => f.text).join("\0");
const caught = (p) => p.then((x) => ({ value: x }), (e) => e);

(async () => {
  /* ---- the generator ---- */
  let n = 0, clean = "";
  sandbox = (q) => { n++; if (n === 1) { clean = text(q); return run("7\n"); } return gone(); };
  let r = await caught(Gen.make({ lang: "python", size: 25, seed: 5 }));
  ok(r instanceof Error && r.outage === true, "Termux goes away while the broken copy runs: no case is made (it was taken for a real failure)", r.value ? r.value.error : r.message);
  n = 0; sandbox = () => (++n === 1 ? gone() : n === 2 ? run("7\n") : run("8\n"));
  r = await caught(Gen.make({ lang: "python", size: 25, seed: 5 }));
  ok(r.value && r.value.expect === "7\n", "one lost answer is asked again", r.message);
  sandbox = gone; r = await caught(Gen.make({ lang: "python", size: 25, seed: 5 }));
  ok(r instanceof Error && r.outage && !/generator bug/.test(r.message), "the clean program did not run because Termux is away: not a \"generator bug\"", r.message);
  sandbox = gone; r = await caught(Gen.make({ lang: "typescript", size: 25, seed: 5 }));
  ok(r instanceof Error && r.outage && !/needs tsc/.test(r.message), "Termux away is not \"TypeScript needs tsc\" (that dropped the language for the whole run)", r.message);
  n = 0; sandbox = () => run(++n === 1 ? "č".repeat(9000) + "\n" : "x");
  r = await caught(Gen.make({ lang: "python", size: 25, seed: 5 }));
  ok(r instanceof Error && /18001 bytes/.test(r.message), "the output is measured in bytes, not in letters", r.message);
  n = 0; sandbox = () => ++n === 1 ? run("7\n") : n < 4 ? run("7\n7\n", { cut: true, unsure: true }) : run("9\n");
  r = await caught(Gen.make({ lang: "python", size: 100, seed: 5 }));
  ok(r.value && n >= 4, "a broken copy whose output was cut could never be verified: another fault is taken", [n, r.message]);
  const lim = asks[asks.length - 1]; ok(lim.buildLimit > lim.limit, "the build has its own, longer time limit", [lim.limit, lim.buildLimit]);
  fresh = 0; tools = (q) => ({ python: q.fresh === true }); sandbox = (() => { let k = 0; return () => run(k++ ? "8\n" : "7\n"); })();
  r = await caught(Gen.make({ lang: "python", size: 25, seed: 6 }));
  ok(r.value && fresh === 1, "a tool installed a minute ago is found: asked again before the language is given up", r.message);
  tools = {};
  { /* three faults: choosing them is no failed try */
    let bad = 0; for (let s = 1; s <= 12; s++) { let k = 0; sandbox = () => run(k++ ? "8\n" : "7\n"); const x = await caught(Gen.make({ lang: "python", size: 250, faults: 3, seed: s })); if (!x.value || x.value.faults.length !== 3) bad++; }
    ok(bad === 0, "three faults are always found when every one matters", bad); }
  const q = Gen._quoted;
  ok(q("print(\"a \\\" b\", x_1)", 9, "python") && !q("print(\"a \\\" b\", x_1)", 17, "python"), "an escaped quote does not end the string");
  ok(q("y = 1  # don't use x_1", 19, "python") && !q("fn f<'a>(x_1: &'a str)", 9, "rust") && q("a = 1 // it's x_1", 14, "c") && !q("a = b // 2 + x_1".replace("//", "%"), 11, "python"), "comments and Rust's lifetimes are told apart from strings");

  /* ---- the feed ---- */
  globalThis.MeridianDiag = { fixCase: () => Promise.resolve({ changed: false }), fix: { roles: () => ({}) } };
  globalThis.MeridianRepair = { check: () => Promise.resolve({ pass: true, diff: "" }), repair: () => Promise.resolve({ ok: false }) };
  require(K.web("meridian-autofeed.js"));
  const AF = globalThis.MeridianAutoFeed, seen = []; ["error", "idle", "verdict", "try", "fix", "judged"].forEach((e) => AF.on(e, (d) => seen.push(Object.assign({ e }, d))));
  const until = async (f, ms) => { const t = Date.now(); while (!f() && Date.now() - t < ms) await new Promise((d) => setTimeout(d, 5)); return f(); };
  tools = { python: false, c: false };
  AF.start({ langs: ["python", "c"], size: 25, intervalS: 0, cycles: 0 });
  const ended = await until(() => seen.some((x) => x.e === "idle"), 3000), cyc = AF.status().started; AF.stop();
  ok(ended && seen.filter((x) => x.e === "idle")[0].reason === "nolang", "no language has its tools: the run ends and says why (it went round for ever)", { cyc, idle: seen.filter((x) => x.e === "idle") });
  tools = {}; seen.length = 0; sandbox = gone;
  AF.start({ langs: ["python"], size: 25, intervalS: 0, cycles: 0 });
  await new Promise((d) => setTimeout(d, 400)); const spun = AF.status().started; AF.stop();
  ok(spun <= 3 && seen.some((x) => x.e === "error"), "Termux is away and no pause is set: the feed waits, it does not hammer", spun);
  await until(() => seen.some((x) => x.e === "idle"), 2000);
  { /* an error after the case began, and a stop: the steps card closes */
    seen.length = 0; Object.keys(open).forEach((k) => delete open[k]);
    let k = 0; sandbox = () => run(k++ % 2 ? "8\n" : "7\n"); globalThis.MeridianRepair.repair = () => { throw new Error("boom"); };
    AF.start({ langs: ["python"], size: 100, intervalS: 0, cycles: 1 }); await until(() => seen.some((x) => x.e === "idle"), 4000);
    const cards = Object.keys(open).filter((x) => /^Case/.test(x)); ok(cards.length === 1 && open[cards[0]] !== 1, "a case that ends with an error closes its card", open);
    globalThis.MeridianRepair.repair = () => Promise.resolve({ ok: false }); }
  { const c = AF.status().counters; ok(["byFixer", "byHelper", "byJudge", "byCoder"].every((x) => typeof c[x] === "number") && !("byModelReader" in c), "the counters name the seats that are counted", c); }

  /* ---- the Coder's rung ---- */
  const kase = () => ({ id: "g1", lang: "python", files: [{ path: "a.py", broken: "x" }, { path: "b.py", broken: "y" }], expect: "5\n", run: { cmd: "python3 a.py" }, error: { text: "e" } });
  const b64 = (t) => Buffer.from(t).toString("base64");
  script = (cmd) => Promise.resolve(/rm -rf/.test(cmd) ? { ok: true, out: "", code: 0 } : { ok: true, out: "", code: 3 }); project = () => Promise.resolve({ output: { changes: 0 } });
  let cf = await AF._coderFix({ on: true }, 1, kase());
  ok(cf && cf.v.error && /could not be written/.test(cf.v.error), "a folder that cannot be written is an error that is said, not \"nothing happened\"", cf);
  const put = []; script = (cmd) => { put.push(cmd); return Promise.resolve({ ok: true, code: 0, out: /@@F/.test(cmd) ? "@@F a.py\n=" + b64("") + "\n@@F b.py\n" : "" }); };
  cf = await AF._coderFix({ on: true }, 1, kase(), { files: [{ path: "a.py", text: "HALF" }] });
  ok(cf.v.pass && cf.fix.files[0].text === "" && cf.fix.files[1].text === "y", "a file the Coder emptied is empty; one it removed keeps its text", cf.fix);
  ok(put.some((c) => c.includes(b64("HALF"))), "the Coder goes on from what the templates already fixed");
  ok(seen.some((x) => x.e === "judged" && x.by === "coder"), "the Coder's patch and its verdict are shown like the others'");
  project = () => Promise.reject(new Error("closed")); cf = await AF._coderFix({ on: true }, 1, kase());
  ok(cf.v.error && clocks.size === 0, "the Coder's ask failed: its clock is stopped", clocks.size);
  { const rr = { on: true }; project = () => { rr.on = false; return Promise.resolve({ why: "stopped" }); }; const s = await caught(AF._coderFix(rr, 1, kase())); ok(s && s.stopped === true && clocks.size === 0, "stopped by the owner is no failed Coder", s); }

  ok(AF._mainOf && AF._mainOf({ run: { cmd: "python3 -u -X dev=1 main.py" } }) === "main.py", "python3 -u main.py has a main file");
  { const c = AF._caseOf({ files: [{ path: "A.PY", text: "print(5)\n" }], expect: "5\r\n" }); ok(c.lang === "python" && c.expect === "5\n", "A.PY is Python, and Windows line ends in what is expected are plain ones", c); }
  { const c = AF._caseOf({ files: [{ path: "a.py", text: "" }, { path: "t.py", text: "" }], run: { cmd: "x" }, editable: ["a.py", "t.py"], locked: ["t.py"] }); ok(c.editable.join() === "a.py" && c.locked.includes("t.py"), "a file named editable and locked is locked", c); }
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
