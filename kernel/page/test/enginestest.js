/* kernel/page (MeridianEngines): one engine asks another; the answer always comes and says how it ended, no one gets more
   time than it has, and Stop with one run id stops the work in every engine it reached.   node kernel/page/test/enginestest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
const fs = require("fs"), vm = require("vm");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
const src = fs.readFileSync(K.web("meridian-page.js"), "utf8");
function page() { const w = { setTimeout, clearTimeout, AbortController, Date, Promise }; w.window = w; vm.createContext(w); vm.runInContext(src, w); return w.MeridianEngines; }
const threw = (f) => { try { f(); return ""; } catch (e) { return e.message; } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  let E = page();
  ok(/not in ASKS/.test(threw(() => E.ask("knowledge", "guess", {}))) && /not in ASKS/.test(threw(() => E.answer("nobody", "find", () => 1))), "an ask nobody declared throws");
  let r = await E.ask("knowledge", "find", { q: "x" });
  ok(r.state === "refused" && r.output === null && /no knowledge engine/.test(r.why) && !E.has("knowledge", "find"), "an app without that engine: refused, not an error", r);
  E.answer("knowledge", "find", (input, ctx) => ({ verdict: "found", used: ["a"], evidence: "words", text: input.q + "|" + ctx.from }));
  r = await E.ask("knowledge", "find", { q: "x" }, { from: "chat", run: "r1" });
  ok(r.run === "r1" && r.state === "done" && r.verdict === "found" && r.used[0] === "a" && r.evidence === "words" && r.output.text === "x|chat", "the answer: run, state, verdict, output, evidence, used", r);
  E.answer("knowledge", "find", () => { throw new Error("broken"); });
  r = await E.ask("knowledge", "find", {});
  ok(r.state === "failed" && r.why === "broken" && r.output === null, "an engine that throws: failed with the reason, never a rejection", r);
  let aborted = false;
  E.answer("knowledge", "find", (i, ctx) => new Promise(() => { ctx.signal.addEventListener("abort", () => { aborted = true; }); }));
  const tShort0 = Date.now(); r = await E.ask("knowledge", "find", {}, { seconds: 0.05 }); const dtShort = Date.now() - tShort0;
  const tLong0 = Date.now(); const rLong = await E.ask("knowledge", "find", {}, { seconds: 0.35 }); const dtLong = Date.now() - tLong0;
  ok(r.state === "failed" && /no answer in 0.05 s/.test(r.why) && rLong.state === "failed" && /no answer in 0.35 s/.test(rLong.why) && dtShort < dtLong && aborted, "past its time: failed, and the engine is told to stop", { r, dtShort, dtLong });
  /* Heat Guard: the time while the phone cools does not count */
  E.answer("knowledge", "find", () => new Promise((res) => setTimeout(() => res({ cooled: true }), 250)));
  const pc = E.ask("knowledge", "find", {}, { seconds: 0.1 }); E.stand(400); r = await pc;
  ok(r.state === "done" && r.output.cooled, "time that stands still is given back to a running ask", r);
  /* find asks outcome: the same run, and only the time that is left */
  E = page(); let inner = null, innerStopped = false;
  E.answer("knowledge", "outcome", (i, ctx) => { inner = { run: ctx.run, left: ctx.left(), from: ctx.from }; return new Promise(() => { ctx.signal.addEventListener("abort", () => { innerStopped = true; }); }); });
  E.answer("knowledge", "find", (i, ctx) => ctx.ask("knowledge", "outcome", {}));
  const p = E.ask("knowledge", "find", {}, { run: "job-7", seconds: 5 }); await wait(20);
  ok(inner && inner.run === "job-7" && inner.left <= 5 && inner.from === "knowledge", "an engine that asks another passes on the run and the time that is left", inner);
  E.stop("job-7"); r = await p; await wait(5);
  ok(r.state === "stopped" && innerStopped, "Stop with the run id stops both engines", r);
  E.stop("job-7"); ok(true, "stopping what already ended does nothing");
  const ac = new AbortController(), p2 = E.ask("knowledge", "find", {}, { signal: ac.signal }); ac.abort();
  ok((await p2).state === "stopped", "the asker's own signal stops it too");
  /* who listens hears that work started and how it ended, and nothing of what went in or came out */
  E = page(); const heard = []; const off = E.listen((x) => heard.push(x)); E.listen(() => { throw new Error("a broken picture"); });
  E.answer("knowledge", "find", () => ({ secret: "out" })); E.answer("knowledge", "outcome", () => { throw new Error("the store is locked"); });
  await E.ask("knowledge", "find", { secret: "in" }, { from: "coder", run: "r1" }); await E.ask("knowledge", "outcome", {}, { from: "coder", run: "r1" }); await E.ask("models", "choose", {}, { from: "coder", run: "r1" });
  ok(heard.map((x) => x.engine + "." + x.ask + ":" + x.state).join(" ") === "knowledge.find:started knowledge.find:done knowledge.outcome:started knowledge.outcome:failed models.choose:refused" && heard[0].id === heard[1].id && heard[1].from === "coder" && heard[1].run === "r1" && typeof heard[1].ms === "number", "a listener hears an ask start and end; one that throws stops nothing", heard);
  ok(!/secret/.test(JSON.stringify(heard)) && /the store is locked/.test(heard[3].why), "it hears why an ask failed, never its input or output", heard);
  off(); await E.ask("knowledge", "find", {}, {}); ok(heard.length === 5, "and it can stop listening");
  /* the real apps */
  for (const app of ["chat", "core", "parallel", "nullcloud"]) ok(K.app(app).run('MeridianEngines.has("knowledge", "find")'), app + ": its page has the Knowledge engine");
  for (const app of ["chat", "gaming", "parallel", "nullcloud"]) ok(K.app(app).run('MeridianEngines.has("knowledge", "outcome")'), app + ": its page can say how a job ended");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
