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
require("../../../tools/check/testkit.js");   /* the engines; a model is the test's own MeridianJobs */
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
  const INSTRUCT = D.tune().instruct;
  /* the stand-in hashes words, so the query's instruction (meant for Qwen3-Embedding) is off here; it is checked on its own below */
  ok(D.tune(0.25, 0.03, "").threshold === 0.25 && D.THRESHOLD === 0.25 && /phone assistant/.test(INSTRUCT), "the thresholds are set, not hard-wired");
  /* rules: no model at all */
  core(true);
  ok((await D.pick("add a --json flag to ~/projects/cli")).route === "coder" && (await D.pick("open ./app and fix the build")).by === "rule", "a project path is the Coder's");
  ok((await D.pick("why?\nTraceback (most recent call last):\n  File \"a.py\", line 3\nNameError: name 'x' is not defined")).route === "fixer", "code with its error is the Fixer's");
  ok((await D.pick("summarise https://example.com/news")).route === "web" && (await D.pick("make an apk with one button")).route === "codegen", "a link is NullCloud's; a new APK is the code generator's");
  /* an Android app is an app's own code; Android's own parts are Labs' (by rule) */
  const rr = (t) => (D._rules(t) || {}).route;
  ok(rr("test my android app on the phone, it crashes") === "coder" && rr("install the app i made and run its ui tests") === "coder" && rr("apk mi se ruši odmah po otvaranju") === "coder",
    "testing, installing or fixing an existing Android app is the Coder's");
  ok(rr("napravi aplikaciju za android koja broji korake") === "codegen" && rr("build an apk for a flashlight") === "codegen", "making one is the code generator's");
  ok(rr("fix the device tree for the panel") === "lab" && rr("selinux denies my daemon") === "lab" && rr("my camera HAL crashes at boot") === "lab" && rr("kernel modul ne prolazi insmod") === "lab"
    && rr("start my daemon from init after boot") === "lab" && rr("unpack this boot image") === "lab" && rr("does the vibrator hal work on this phone") === "lab",
    "a HAL, the kernel, a driver, a device tree, SELinux, init or a boot image is Labs' by rule (Croatian too)");
  ok(!D._rules("what is a hal") && !D._rules("git init a new repo") && !D._rules("draw an icon for my apk") && !D._rules("what is an apk file"), "a plain question about one, git init, and a picture for an app are not");
  ok(embedCalls === 0 && modelCalls.length === 0, "rules wake nothing");
  /* a question asks for nothing to be made: Chat's, and the embedding model sleeps on */
  const q = await D.pick("what is a binary tree");
  ok(q.route === "chat" && embedCalls === 0 && !D.wantsWork("how are you") && D.wantsWork("napravi mi web stranicu"), "a plain question never wakes the embedding model; Croatian work words count", q);
  /* ROUTER-REVIEW 1-4: the rules and the gate, before meaning */
  const R = (t) => D._rules(t), rt = (t) => (R(t) || {}).route;
  ok(rt("this throws NullPointerException at line 4: String s = null; s.length();") === "fixer" && rt("segmentation fault when i run this C: int *p; *p = 5;") === "fixer"
    && rt("IndexError: list index out of range") === "fixer" && rt("main.c:12:5: error: expected ';' before '}' token") === "fixer" && !R("what is a TypeError"), "a pasted error is the Fixer's on one line too; naming an error is not pasting one");
  ok(rt("make an android app like the one on https://example.com/app") === "codegen" && !R("fix my project, the docs are at https://example.com/docs") && rt("tldr of example.com/report-2026") === "web", "a link is NullCloud's only when it is to be read");
  ok(!R("draw an icon for my apk") && !R("what is an apk file") && !R("explain what ./configure does") && rt("run ./build.sh and fix what fails") === "coder", "apk and ./ are words unless the request makes or works on them");
  ok(D._smalltalk("hvala!") && D._smalltalk("good morning aurora") && !D._smalltalk("python thing that sorts my camera pics into folders per month"), "small talk is Chat's by rule");
  ok(rt("Segmentation fault (core dumped)") === "fixer" && rt("Aborted (core dumped)") === "fixer" && rt("segmentation fault") === "fixer" && !R("what is a segmentation fault"), "the shell's crash line, pasted alone, is the Fixer's");
  /* ROUTER-REVIEW 14: code with its error, asked as a question, goes to the Fixer; a plain question without code stays Chat */
  ok(rt("zašto mi javlja undefined is not a function kod arr.mapp(x => x)") === "fixer" && rt("why does this say is not a function for arr.map(x => x)") === "fixer" && rt("Cannot read properties of undefined (reading 'length') in my code: console.log(obj.length)") === "fixer",
    "a question that carries code and its JS error goes to the Fixer (ROUTER-REVIEW 14)");
  ok(rt("what does undefined mean in JavaScript") === undefined && rt("zašto je undefined u javascriptu") === undefined && rt("explain what is not a function means") === undefined,
    "a plain question without code stays Chat, even if it mentions the words (ROUTER-REVIEW 14)");
  ok(rt("why does arr.mapp(x => x) throw undefined is not a function?") === "fixer" && rt("why am I getting cannot read properties of undefined on user.profile.name?") === "fixer"
    && rt("zašto dobivam NullPointerException na obj.getName()?") === "fixer" && rt("zašto mi baca cannot read properties of null kod items[0].name") === "fixer",
    "code and its runtime error asked as a question, English or Croatian, goes to the Fixer (ROUTER-REVIEW 14)");
  ok(rt("what is a segmentation fault") === undefined && rt("what is undefined is not a function") === undefined && rt("što je NullPointerException") === undefined
    && rt("why do I get cannot read properties of undefined") === undefined && rt("what does is not a function mean on example.com.hr") === undefined,
    "naming an error without the code it came from stays Chat (ROUTER-REVIEW 14)");
  ok(D._smalltalk("thanks a lot") && D._smalltalk("lol") && D._smalltalk("👍") && D._smalltalk("ok cool") && !D._smalltalk("👍 now make it blue"), "thanks, a laugh and emoji alone are small talk too (ROUTER-REVIEW 15)");
  ok(rt("što piše na example.com/upute") === "web" && D.wantsWork("želim aplikaciju koja broji korake"), "a word that starts or ends with a Croatian letter counts (ROUTER-REVIEW 13)");
  const before0 = embedCalls;
  ok((await D.pick("what is an apk file")).route === "chat" && (await D.pick("thanks")).by === "rule" && embedCalls === before0, "small talk and plain questions wake nothing");
  /* the live examples load: 8 routes, at least 40 sentences each (their wording is measured by tools/bench/router, not here) */
  const LIVE = D.EXAMPLES, routes = Object.keys(D.ROUTES);
  ok(routes.length === 8 && routes.every((r) => Array.isArray(LIVE[r]) && LIVE[r].length >= 40 && LIVE[r].every((t) => typeof t === "string" && t.trim())), "the live examples load: every route has at least 40", routes.map((r) => r + " " + (LIVE[r] || []).length));
  /* the routing checks below use a small fixed set of their own (the test hook), so rewording an example never breaks them */
  const FIXED = {
    codegen: ["make a landing page for my bakery", "write a bash script to back up files", "build a small web app to track expenses"],
    forge: ["build a whole system with a server, a database and a web client", "a big project of several programs working together", "full platform with api, workers and admin panel"],
    coder: ["fix the failing tests in my project folder", "add a feature to my existing repo", "refactor the parser in my project"],
    fixer: ["this code crashes with an error, here it is", "why does my snippet throw", "my function returns the wrong value, code below"],
    lab: ["build the power hal for this phone", "fix the device tree for the display", "selinux denies my service"],
    media: ["draw a picture of a dog", "animate a bouncing ball", "make an image of a sunset"],
    web: ["summarise this article", "read this page and tell me the main points", "what does this link say"],
    chat: ["what is recursion", "tell me a joke", "how are you today"]
  };
  ok(D._examples(FIXED) === FIXED, "the test hook routes by the fixed set");
  /* meaning */
  const a = await D.pick("make a landing page for my gym");
  ok(a.route === "codegen" && a.by === "embed" && a.score >= D.THRESHOLD, "a request is sent where its meaning is nearest", a);
  const ex = Object.keys(FIXED).reduce((n, r) => n + FIXED[r].length, 0);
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
  flat = false; delete store["meridian-route-vectors-v1"]; D._reset && D._reset();
  /* ROUTER-REVIEW 1: a request that names the thing, with no verb of the old gate, is embedded instead of sent to Chat */
  const n0 = embedCalls; await D.pick("python thing that sorts my camera pics into folders per month");
  ok(embedCalls > n0, "a request with no work verb is still weighed by meaning");
  /* ROUTER-REVIEW 7: the request carries Qwen3-Embedding's instruction; the examples do not */
  let lastInput = null; const real = globalThis.MeridianJobs.model;
  globalThis.MeridianJobs.model = (job, p, body) => { if (job === "embed") lastInput = body.input; return real(job, p, body); };
  D.tune(0.25, 0.03, INSTRUCT); await D.pick("one page site for a pizza place");
  ok(lastInput && lastInput.length === 1 && lastInput[0].indexOf("Instruct: " + INSTRUCT + "\nQuery: one page site") === 0, "the request is embedded with its instruction", lastInput);
  D.tune(0.25, 0.03, ""); globalThis.MeridianJobs.model = real;
  /* without Core: the examples' shared words, marked as a guess */
  core(false);
  const w = await D.pick("write a bash script to rename files");
  ok(w.route === "codegen" && w.by === "words" && /guess/.test(w.why), "without Core: a guess from shared words, and it says so", w);
  /* the owner's correction is learned */
  ok(D.learn("make the robot wave", "lab") && !D.learn("x", "nowhere"), "a correction is kept; an unknown route is not");
  core(true);
  await D.pick("build me the thing");   /* the earlier correction is embedded here, once */
  ok(D.learn("make the robot dance", "lab"), "a correction is kept");
  const c2 = embedCalls; const rw = await D.pick("make the robot dance");
  ok(rw.route === "lab" && embedCalls - c2 === 2, "the next request like it goes where the owner said, and the correction costs one embedding, not all the examples again (ROUTER-REVIEW 5)", [rw, embedCalls - c2]);
  core(false);
  /* a verb chip: no guessing */
  ok((await D.pick("anything at all", { route: "media" })).by === "verb", "a verb chip decides");
  /* to its page, filled in */
  const sent = [], went = [];
  globalThis.MeridianBus = { send: (port, msg) => { sent.push({ port, msg }); return { ok: true }; }, me: () => "chat" };
  globalThis.MeridianPage = { need: (c) => (c === "shell.deck" ? { go: (app, page) => went.push([app, page]), ask: () => {} } : null) };
  const g = D.go("coder", "fix the parser in ~/projects/x");
  ok(g.fills && D.go("lab", "fix the device tree for the panel").fills === true && /HALs, drivers, the kernel, device trees and SELinux/.test(D.ROUTES.lab.what), "the Lab is filled in too (MeridianLabs.prefill), and says what it really does: Android's own parts");
  ok(g.ok && sent[0].port === "cmd.parallel" && sent[0].msg.kind === "route-task" && sent[0].msg.route === "coder" && sent[0].msg.from === "chat" && went[0][0] === "parallel" && went[0][1] === "Coder", "the request goes to its app's page, filled in, for the owner to start", { sent, went });
  ok(!D.go("nowhere", "x").ok, "an unknown place is said, not guessed");

  /* ROUTER-REVIEW 6: one correction counts in every app. Two pages (their own window, localStorage and vectors) share
     one stand-in Core data store; a correction made on one is routed on the other */
  {
    const vm = require("vm"), fs = require("fs");
    const SRC = fs.readFileSync(path.join(__dirname, "..", "web", "meridian-door.js"), "utf8");
    const rows = {}; let up = true;
    const coreApi = { available: () => (up ? "1" : "0"), put: (ns, k, v) => { if (!up) return ""; rows[ns + "|" + k] = v; return "ok"; },
      del: (ns, k) => { delete rows[ns + "|" + k]; return "ok"; },
      list: (ns) => { const o = {}; Object.keys(rows).filter((k) => k.indexOf(ns + "|") === 0).forEach((k) => { o[k.slice(ns.length + 1)] = rows[k]; }); return JSON.stringify(o); } };
    const page = () => {
      const st = {}, ctx = { localStorage: { getItem: (k) => (k in st ? st[k] : null), setItem: (k, v) => { st[k] = String(v); }, removeItem: (k) => { delete st[k]; } },
        btoa: globalThis.btoa, atob: globalThis.atob, MeridianData: coreApi, Float32Array, JSON, Math, Date, Promise, console };
      ctx.setTimeout = setTimeout; ctx.clearTimeout = clearTimeout; ctx.window = ctx; vm.createContext(ctx); vm.runInContext(require("../../../tools/check/testkit.js").page, ctx); vm.runInContext(SRC, ctx);
      ctx.MeridianJobs = { available: () => true, words: (t) => JSON.parse(t).choices[0].message.content,
        model: (job, p2, body) => job === "embed" ? Promise.resolve({ ok: true, text: JSON.stringify({ data: body.input.map((t) => ({ embedding: vec(t) })) }) }) : Promise.resolve({ ok: true, text: JSON.stringify({ choices: [{ message: { content: "chat" } }] }) }) };
      ctx.MeridianDoor._examples(FIXED); ctx.MeridianDoor.tune(0.25, 0.03, "");
      return { D: ctx.MeridianDoor, st };
    };
    const A = page(), B = page();
    ok(A.D.learn("make the robot wave its arm", "lab") && Object.keys(rows).length === 1 && Object.keys(rows)[0].indexOf("aurora.door|") === 0 && !Object.keys(A.st).some((k) => /learned-v1$/.test(k)),
      "a correction goes to Core's shared data (namespace aurora.door), not to this page's storage", rows);
    const rb = await B.D.pick("make the robot wave its arm");
    ok(rb.route === "lab" && rb.by === "embed", "a second app sharing that Core routes the same request where the owner said", rb);
    up = false;
    ok(A.D.learn("tidy up the notes folder of mine", "coder") && JSON.parse(A.st["meridian-route-learned-v1"] || "[]").length === 1 && Object.keys(rows).length === 1, "Core away: the correction waits in this page's storage");
    up = true;
    await A.D.pick("anything");   /* the next look at the corrections moves it */
    ok(!("meridian-route-learned-v1" in A.st) && Object.keys(rows).length === 2, "Core back: it moves into Core and leaves this page", Object.keys(rows));
    const rb2 = await B.D.pick("tidy up the notes folder of mine");
    ok(rb2.route === "coder", "and the other app has it too", rb2);
    for (let i = 0; i < 505; i++) A.D.learn("correction number " + i, "chat");
    ok(Object.keys(rows).length === 500 && !rows["aurora.door|l" + "x"], "Core keeps the newest 500 corrections", Object.keys(rows).length);
  }

  /* the live examples back */
  ok(D._examples(null) === LIVE && D.EXAMPLES === LIVE, "_examples(null) puts the live examples back");

  /* in Parallel's whole page: the door, and the Coder that takes a routed task */
  const K = require("../../../tools/check/testkit.js");
  const app = K.app("parallel");
  ok(app.run("typeof MeridianDoor.pick === 'function' && typeof MeridianCoder.prefill === 'function' && MeridianDoor.ROUTES.coder.app === 'parallel'"), "Parallel's page has the door and the Coder takes a routed task");
  app.run("MeridianCoder.prefill('project', 'add tests to ~/projects/x')");
  ok(app.run("MeridianCoder._page.tab === 'project' && MeridianCoder._page.task === 'add tests to ~/projects/x'"), "the routed task is filled in on the Coder's page");
  /* ROUTER-REVIEW 10: the Fixer and Media take the text in their own boxes */
  ok(app.run("typeof pmDiagPrefill === 'function' && typeof MeridianMedia.prefill === 'function'"), "the Fixer and Media take a routed request");
  app.run("MeridianMedia.prefill('a red <circle> spinning')");
  ok(app.run("MeridianMedia.html().indexOf('a red &lt;circle> spinning</textarea>') > 0"), "a routed task waits in Media's task box, escaped");

  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL threw " + (e && e.stack || e)); process.exit(1); });
