/* A port card says what the phone says: a model Chat believes to be running, with no server on its port, is off
   (S26, 27 December).   node tools/check/test_stations.js front/chat */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
const tick = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const a = K.app("chat"); a.ctx.setTimeout = setTimeout;   /* the stand-in browser drops timers */
  a.run(`X.mesh = X.mesh || {}; X.mesh.models = [{ id: "a", name: "Big", file: "Big-15B-Q4_K_M.gguf", tune: {} }, { id: "b", name: "Four", file: "Four-4B-Q8_0.gguf", tune: {} }];
    X.mesh.loaded = "a"; pipeState().fixer = "a"; pipeState().helper = "b"; pipeState().up.helper = "b"; pipeState().nctx.helper = 8192;
    OUT = ""; termuxFree = function () { return true; }; termuxRun = function (s) { ASKED = s; return Promise.resolve({ ok: true, out: OUT, code: 0 }); };`);
  const read = async (out) => { a.run("OUT = " + JSON.stringify(out)); a.run("MeridianPortWin.refresh()"); await tick(500); };
  await read("PORT|8080|package|system||||;|\nPORT|8081|package|system|4242|||;|\nexit 0");
  ok(a.run("X.mesh.loaded") === "a", "a reading that was cut short changes nothing");
  await read("PORT|8080|package|system|4141|||;|\nPORT|8081|package|system|4242|||;|\nTIME|100\nexit 0");
  ok(a.run("X.mesh.loaded") === "a" && a.run("pipeState().up.helper") === "b", "both servers are there: both run");
  await read("PORT|8080|package|system||||;|\nPORT|8081|package|system|4242|||;|\nTIME|101\nexit 0");
  ok(a.run("X.mesh.loaded") === "" && a.run("pipeState().up.helper") === "b", "8080 has no server: it is off, 8081 stays", a.run("X.mesh.loaded"));
  await read("PORT|8080|package|system||||;|\nPORT|8081|package|system||||;|\nTIME|102\nexit 0");
  ok(a.run("pipeState().up.helper") === "" && a.run("pipeState().nctx.helper") === 0, "8081 too");
  /* a server somebody else started (Core, Termux, an agent the owner let in): its file says which model it is, and it answers there */
  const M = (f, x) => "R=1 RssAnon=2000 RssFile=3000 model=" + f + " " + (x || "");
  a.run("X.mesh.lock = 'a'");
  await read("PORT|8080|package|system|51|" + M(a.run("meshPath('Four-4B-Q8_0.gguf')"), "ctx=16384 np=2") + "|;|\nPORT|8081|package|system||||;|\nTIME|103\nexit 0");
  ok(a.run("X.mesh.loaded") === "b" && a.run("pipeState().fixer") === "b" && a.run("X.mesh.lock") === "b" && a.run("X.mesh.models[1].nctx") === 8192, "8080 runs another model than Chat thought: that one is loaded now, with its context", a.run("X.mesh.loaded"));
  await read("PORT|8080|package|system|51|" + M(a.run("meshPath('Four-4B-Q8_0.gguf')")) + "|;|\nPORT|8081|package|system|52|" + M("/data/data/com.termux/files/home/models/New-4B-Q4_K_M.gguf", "ctx=8192") + "|;|\nTIME|104\nexit 0");
  ok(a.run("MeridianPortWin.modelOf(8081).file").endsWith("New-4B-Q4_K_M.gguf") && a.run("pipeState().up.helper === MeridianPortWin.modelOf(8081).id") && a.run("X.mesh.loaded") === "b", "a file that is not in the list joins it, because it runs", a.run("X.mesh.models.length"));
  await read("PORT|8080|package|system||||;|\nPORT|8081|package|system||||;|\nTIME|105\nexit 0");
  ok(a.run("X.mesh.loaded") === "" && a.run("pipeState().up.helper") === "", "both end: both are off");
  const W = (f) => "PORT|8080|package|system||||;|\nPORT|8081|package|system||want=" + f + "|;|\nTIME|107\nexit 0", NEW = "/data/data/com.termux/files/home/models/Four-4B-MTP-Q4_K_M.gguf";
  await read(W(NEW));
  ok(/Four-4B-MTP/.test(a.run("MeridianPortWin.modelOf(8081).file")) && a.run("pipeState().up.helper") === "", "a sleeping port whose preset names another file has that model, and still sleeps");
  a.run("pipeState().helper = 'b'"); await read(W(NEW));
  ok(a.run("pipeState().helper") === "b", "the owner's own later choice in Chat stays");
  a.run("X.mesh.loaded = ''; pipeState().fixer = 'a'; X.mesh.lock = ''");
  /* a model that loads can be stopped, and its late end does not write over the stop */
  a.run(`meshModels = function () { return X.mesh.models; }; mustWait = function () { return ""; }; GO = []; meshLoad = function () { return new Promise(function (r) { GO.push(r); }); }; ASKED = "";
    termuxRun = function (s) { ASKED += s + "\\n"; return Promise.resolve({ ok: true, out: /stop\.sh/.test(s) ? "STOPPED 8080\\nexit 0" : "PORT|8080|package|system||||;|\\nTIME|103\\nexit 0", code: 0 }); };`);
  a.run("MeridianPortWin.load(8080)"); await tick(400);
  const st = () => JSON.parse(a.run("JSON.stringify(MeridianPortWin.state(8080))"));
  ok(st().k === "busy" && /^loading \d+ s$/.test(st().t) && st().stop === true && a.run("GO.length") === 1, "it loads, with the seconds, and Stop is open", st());
  a.run("MeridianPortWin.stop(8080)"); await tick(700);
  ok(/stop\.sh/.test(a.run("ASKED")) && st().k === "off", "stopped while it was loading", st());
  a.run('X.mesh.loaded = ""; GO[0]({ ok: true })'); await tick(300);
  ok(st().k === "off", "the late end of that start says nothing", st());
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL threw " + e.stack); process.exit(1); });
