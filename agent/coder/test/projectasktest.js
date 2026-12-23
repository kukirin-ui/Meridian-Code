/* build.project: the Coder for another engine or app. Who allows what does not change; the owner sees the run on the page.
   The real session runs in codertest.js and, through this ask, in fixer/autofeed/test/codernighttest.js; here a stand-in session shows what
   it was given.   node agent/coder/test/projectasktest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
globalThis.window = globalThis; const store = {}; globalThis.localStorage = { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; } };
require(K.web("meridian-clock.js")); require(K.web("meridian-tools.js")); require(K.web("meridian-coder.js"));
const C = globalThis.MeridianCoder, E = globalThis.MeridianEngines; let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 500) : "")); if (!c) fails++; };
const real = C.session, got = []; let hold = null, end = {}, stops = 0;
C.session = (o) => { const s = real(o, { job: () => Promise.reject(new Error("no Termux here")) }); got.push(o); s.start = () => (hold || Promise.resolve()).then(() => Object.assign(s.state, { status: "done", note: "Done", steps: 1, turns: [{ turn: 1 }], check: "sh t.sh", lastCheck: { ok: true }, changed: { "a.py": "-x\n+y" } }, end)); s.stop = () => { stops++; }; return s; };
const ask = (i, o) => E.ask("build", "project", i, Object.assign({ from: "x" }, o));
(async () => {
  let r = await ask({ root: "~/projects/a", task: "do it", mode: "all" });
  ok(r.verdict === "pass" && r.output.changes === 1 && r.output.changed["a.py"] && /sh t\.sh passes/.test(r.evidence), "the check proved the change: pass, with the diff", r);
  ok(got[0].mode === "ask" && C._page.s && C._page.root === "~/projects/a" && C._page.tab === "project", "an asker cannot switch the owner's Allow off; the run is the page's own run", got[0].mode);
  C._page.mode = "all"; await ask({ root: "~/projects/a", task: "t", mode: "edits" }); await ask({ root: "~/projects/a", task: "t", mode: "all" }, { far: true });
  ok(got[1].mode === "edits" && got[2].mode === "ask", "as far as the owner chose here; never for an ask of another app", got.map((g) => g.mode));
  const page = C._page.s; await ask({ root: "~/meridian-sandbox/coder/c1", task: "t", mode: "all", keep: false });
  ok(got[3].mode === "all" && got[3].cards === false && C._page.s === page, "the overnight feed's scratch copy runs as it always did, off the page", got[3]);
  await ask({ root: "~/meridian-sandbox/coder/../../projects/a", task: "t", mode: "all" }, { far: true }); ok(got[4].mode === "ask", "a path out of the scratch folder is no scratch copy");
  end = { lastCheck: null, check: "", repro: null }; r = await ask({ root: "~/p", task: "t" }); ok(r.state === "done" && r.verdict === "" && /nothing could check it/.test(r.evidence), "nothing checked it: no verdict", r);
  end = { judgeTouched: ["t.sh"] }; r = await ask({ root: "~/p", task: "t" }); ok(r.verdict !== "pass", "a run that changed its own check proves nothing", r);
  end = {}; r = await ask({ task: "t" }); ok(r.state === "failed" && /Name the project folder/.test(r.why), "no folder: said", r);
  hold = new Promise(() => { }); const ac = new AbortController(), p = ask({ root: "~/p", task: "t" }, { signal: ac.signal }); C._page.s.state.status = "working";
  r = await ask({ root: "~/q", task: "t" }); ok(r.state === "failed" && /working on ~\/p now/.test(r.why), "one project at a time on the page", r);
  ac.abort(); r = await p; ok(r.state === "stopped" && stops === 1, "Stop reaches the session", { r, stops });
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL crashed: " + (e && e.stack || e)); process.exit(1); });
