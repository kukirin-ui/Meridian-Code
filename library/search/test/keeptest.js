/* knowledge.keep: the one way something learned is stored. The real page (Parallel) with a stand-in for Core's stores: nothing
   unproven becomes proven, and the cards the work was made with are watched for the recheck.   node library/search/test/keeptest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 500) : "")); if (!c) fails++; };
(async () => {
  const a = K.app("parallel"), lib = [], mind = []; let core = true, keep = (i) => a.ctx.MeridianEngines.ask("knowledge", "keep", i, { from: "t" });
  a.ctx.window.MeridianData = Object.assign({}, a.ctx.window.MeridianData, { lib: (op, j) => { if (!core) return ""; if (op !== "put") return '{"ok":true}'; const c = JSON.parse(j); lib.push(c); return JSON.stringify(c.lang === "no" ? { ok: false, why: "a proven fix is exactly this change; the lesson is refused" } : { ok: true, id: "F-" + lib.length, merged: lib.length > 1 }); },
    mind: (op, j) => { mind.push([op, JSON.parse(j)]); return JSON.stringify(op === "put" || op === "episode" ? { ok: true, id: "m1", trust: "SOURCE" } : { ok: false, why: "no" }); } });
  if (a.ctx.MeridianData !== a.ctx.window.MeridianData) a.ctx.MeridianData = a.ctx.window.MeridianData;
  const fix = { lang: "python", error: { signature: "NameError: x", text: "t" }, wrong: "a", fixed: "b", test: { cmd: "python3 main.py" }, tools: { python3: "3.12" }, source: "code" };
  let r = await keep({ fix: fix, evidence: "the Sandbox ran it", cards: [{ id: "L-11", version: "aa", from: "skill" }, { id: "L-zz", version: "bb", from: "learned" }, { id: "F-9", version: "cc", from: "proven" }] });
  ok(r.verdict === "kept" && r.output.id === "F-1" && r.evidence === "the Sandbox ran it" && lib[0].tier === "proven", "a fix that ran is kept as proven", r);
  ok(lib[0].tools["card:L-11"] === "aa" && lib[0].tools["card:L-zz"] === "bb" && lib[0].tools.python3 === "3.12", "with the versions of the cards it was made with", lib[0].tools);
  const seen = JSON.parse(a.run('localStorage.getItem("m-router-seen")') || "{}");
  ok(seen["L-zz"] && seen["L-zz"].src === "learned" && seen["L-zz"].v === "bb" && seen["L-11"].src === "skill" && !seen["F-9"], "a learned card is watched as a learned card (accept() took every unseen one for a skill and dropped it)", seen);
  a.run('localStorage.setItem("m-router-seen", JSON.stringify({ "L-11": { v: "old", src: "skill" } }))');
  r = await keep({ fix: fix, evidence: "ran", cards: [{ id: "L-11", version: "new", from: "skill" }] });
  ok(r.verdict === "merged" && JSON.parse(a.run('localStorage.getItem("m-router-seen")'))["L-11"].v === "old", "a card that changed and waits for its recheck stays as it was", r);
  for (const [n, i] of [["no evidence", { fix: fix }], ["no test", { fix: Object.assign({}, fix, { test: null }), evidence: "looks right" }], ["a confirmed card nobody confirmed", { card: { title: "t", method: "m", confirm: true } }], ["a success nobody checked", { episode: { slot: "s", prompt: "p", reply: "r", reward: 1 } }], ["two things at once", { fix: fix, lesson: fix }], ["nothing", {}]]) {
    const b = lib.length + mind.length; r = await keep(i); ok(r.state === "failed" && /^Not kept: .+\.$/.test(r.why) && lib.length + mind.length === b, "refused: " + n, r); }
  r = await keep({ lesson: { lang: "no", error: { signature: "x" }, tried: "y" } }); ok(r.state === "failed" && /exactly this change/.test(r.why), "Core's own refusal is the reason", r);
  r = await keep({ note: { kind: "skill", title: "t", body: "b", trust: "SOURCE" } }); ok(r.output.id === "m1" && mind.some((m) => m[0] === "put"), "a note goes to Core's Mind", r);
  r = await keep({ episode: { slot: "s", prompt: "p", reply: "r", reward: 1, evidence: "sandbox: passed" } }); ok(r.verdict === "kept" && mind.some((m) => m[0] === "episode"), "work that passed is an episode", r);
  core = false; r = await keep({ fix: fix, evidence: "ran" }); ok(r.state === "done" && r.verdict === "waiting", "Core is away: the card waits, and that is what it says", r);
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL crashed: " + (e && e.stack || e)); process.exit(1); });
