/* Aurora's front door (meridian-door.js): a request goes to the engine that does it, cheapest first. Rules where the
   words leave no doubt; a plain question never wakes the embedding model; meaning through Core's "embed" job, with the
   examples' vectors made once and kept; the model only when meaning is unsure, held to the route names; the examples'
   shared words without Core; the owner's correction learned; and the request sent to its page, filled in.
   node tools/check/test_stations.js voice/aurora */
"use strict";
const path = require("path");
globalThis.window = globalThis;
const store = {}; globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
globalThis.btoa = (s) => Buffer.from(s, "binary").toString("base64"); globalThis.atob = (s) => Buffer.from(s, "base64").toString("binary");
require(path.join(__dirname, "..", "web", "meridian-door.js"));
const D = globalThis.MeridianDoor;
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 500) : "")); if (!c) fails++; };

/* a stand-in embedding model: words hashed into 256 numbers, so sentences that share words are near */
function vec(t) { const v = new Array(256).fill(0); (String(t).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []).forEach((w) => { let h = 7; for (const ch of w) h = (h * 31 + ch.charCodeAt(0)) >>> 0; v[h % 256] += 1; }); return v; }
let embedCalls = 0, embedded = 0, modelCalls = [], flat = false, modelSays = "lab";
function core(available) {
  globalThis.MeridianJobs = { available: () => available, words: (t) => JSON.parse(t).choices[0].message.content,
    model: (job, p, body) => {
      if (job === "embed") { embedCalls++; embedded += body.input.length; return Promise.resolve({ ok: true, text: JSON.stringify({ data: body.input.map((t) => ({ embedding: flat ? new Array(256).fill(1) : vec(t) })) }) }); }
      modelCalls.push({ job, body }); return Promise.resolve({ ok: true, text: JSON.stringify({ choices: [{ message: { content: modelSays } }] }) });
    } };
}

(async function () {
  /* the stand-in model's sentences are less alike than a real one's: its operating point is lower (tune) */
  ok(D.tune(0.25, 0.03).threshold === 0.25 && D.THRESHOLD === 0.25, "the thresholds are set, not hard-wired");
  /* rules: no model at all */
  core(true);
  ok((await D.pick("add a --json flag to ~/projects/cli")).route === "coder" && (await D.pick("open ./app and fix the build")).by === "rule", "a project path is the Coder's");
  ok((await D.pick("why?\nTraceback (most recent call last):\n  File \"a.py\", line 3\nNameError: name 'x' is not defined")).route === "fixer", "code with its error is the Fixer's");
  ok((await D.pick("summarise https://example.com/news")).route === "web" && (await D.pick("make an apk with one button")).route === "lab", "a link is NullCloud's; an APK is the Lab's");
  ok(embedCalls === 0 && modelCalls.length === 0, "rules wake nothing");
  /* a question asks for nothing to be made: Chat's, and the embedding model sleeps on */
  const q = await D.pick("what is a binary tree");
  ok(q.route === "chat" && embedCalls === 0 && !D.wantsWork("how are you") && D.wantsWork("napravi mi web stranicu"), "a plain question never wakes the embedding model; Croatian work words count", q);
  /* meaning */
  const a = await D.pick("make a landing page for my gym");
  ok(a.route === "codegen" && a.by === "embed" && a.score >= D.THRESHOLD, "a request is sent where its meaning is nearest", a);
  const ex = Object.keys(D.EXAMPLES).reduce((n, r) => n + D.EXAMPLES[r].length, 0);
  ok(embedded === ex + 1 && embedCalls === Math.ceil(ex / 32) + 1, "the examples' vectors are made once, in batches of 32", { embedded, embedCalls, ex });
  const before = embedCalls;
  const dr = await D.pick("draw a picture of a cat"); ok(dr.route === "media" && embedCalls === before + 1, "the next request costs one embedding: the vectors are kept", [dr, embedCalls - before, modelCalls.length]);
  ok(JSON.parse(store["meridian-route-vectors-v1"]).v.length === ex, "kept on the page as int8, one per example");
  /* unsure: the model decides, held to the route names */
  flat = true; delete store["meridian-route-vectors-v1"]; D._reset && D._reset();
  const m = await D.pick("build me the thing");
  ok(m.route === "lab" && m.by === "model" && modelCalls.length >= 1 && /root ::= "codegen" \| "forge"/.test(modelCalls[0].body.grammar) && modelCalls[0].body.max_tokens === 8, "when meaning is unsure the model picks, held by a grammar to the route names", m);
  modelSays = "nonsense"; const m2 = await D.pick("build me the thing");
  ok(m2.by === "embed" && /not by much/.test(m2.why), "a model answer that is not a route is not taken: the closest meaning, said to be close", m2);
  flat = false;
  /* without Core: the examples' shared words, marked as a guess */
  core(false);
  const w = await D.pick("write a bash script to rename files");
  ok(w.route === "codegen" && w.by === "words" && /guess/.test(w.why), "without Core: a guess from shared words, and it says so", w);
  /* the owner's correction is learned */
  ok(D.learn("make the robot wave", "lab") && !D.learn("x", "nowhere"), "a correction is kept; an unknown route is not");
  ok((await D.pick("make the robot wave")).route === "lab", "the next request like it goes where the owner said");
  /* a verb chip: no guessing */
  ok((await D.pick("anything at all", { route: "media" })).by === "verb", "a verb chip decides");
  /* to its page, filled in */
  const sent = [], went = [];
  globalThis.MeridianBus = { send: (port, msg) => { sent.push({ port, msg }); return { ok: true }; }, me: () => "chat" };
  globalThis.MeridianPage = { need: (c) => (c === "shell.deck" ? { go: (app, page) => went.push([app, page]), ask: () => {} } : null) };
  const g = D.go("coder", "fix the parser in ~/projects/x");
  ok(g.ok && sent[0].port === "cmd.parallel" && sent[0].msg.kind === "route-task" && sent[0].msg.route === "coder" && sent[0].msg.from === "chat" && went[0][0] === "parallel" && went[0][1] === "Coder", "the request goes to its app's page, filled in, for the owner to start", { sent, went });
  ok(!D.go("nowhere", "x").ok, "an unknown place is said, not guessed");

  /* in Parallel's whole page: the door, and the Coder that takes a routed task */
  const K = require("../../../tools/check/testkit.js");
  const app = K.app("parallel");
  ok(app.run("typeof MeridianDoor.pick === 'function' && typeof MeridianCoder.prefill === 'function' && MeridianDoor.ROUTES.coder.app === 'parallel'"), "Parallel's page has the door and the Coder takes a routed task");
  app.run("MeridianCoder.prefill('project', 'add tests to ~/projects/x')");
  ok(app.run("MeridianCoder._page.tab === 'project' && MeridianCoder._page.task === 'add tests to ~/projects/x'"), "the routed task is filled in on the Coder's page");

  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL threw " + (e && e.stack || e)); process.exit(1); });
