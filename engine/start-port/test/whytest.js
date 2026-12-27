/* Why a model did not start, in words a person can act on (S26, 27 December: "TIGHT 5484 5711 exit 0" stood on the screen).
   node tools/check/test_stations.js engine/start-port */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
const W = {}; W.window = W; vm.createContext(W);
vm.runInContext(fs.readFileSync(path.join(__dirname, "../web/engine-start.js"), "utf8"), W);
const why = (out) => W.MeridianEngine.why(8081, "Qwen3.5-4B", out);
ok(why("TIGHT 5484 5711\nexit 0") === "Qwen3.5-4B needs 5.4 GB of the 5.6 GB that is free, and the phone would have too little left. Stop another model or close some apps, then try again.", "tight", why("TIGHT 5484 5711\nexit 0"));
ok(/needs 5\.4 GB and 4\.5 GB is free\. Port 8080 is answering now/.test(why("NOFIT 5484 4559 BUSY=8080\nexit 0")), "no room, and who holds it", why("NOFIT 5484 4559 BUSY=8080"));
ok(why("READY 8081 4096\nexit 0") === "" && why("") === "", "a start that worked, or no word at all, has no reason");
/* every word the start scripts can end with has its sentence: none of them reaches the screen as it is */
const words = ["NOFIT", "TIGHT", "UNKNOWN", "NOWAKE", "MISSING", "BADPRESET", "BADFLAG", "NOBUILD", "ARCH_UNKNOWN", "BADMODEL", "SLOW", "FAIL", "NOCORE"];
const bare = words.filter((w) => { const t = why(w + " 1 2"); return !t || t.indexOf(w) >= 0 || !/\.$/.test(t) && w !== "NOCORE"; });
ok(!bare.length, "every word has a sentence", bare);
/* short of memory: other apps move to virtual RAM, then one more try; nothing is asked when too much is missing */
(async () => {
  const seen = [], answers = [];
  W.MeridianEngineSetup = { install: () => Promise.resolve(true) }; W.btoa = (s) => Buffer.from(s, "binary").toString("base64");
  W.MeridianJobs = { available: () => true, run: (k) => { seen.push(k); return Promise.resolve({ ok: true, text: k === "wake" ? answers.shift() : "WROTE", err: "" }); } };
  let moved = { ok: true, n: 12, before: 5711, after: 6600, moved: 1500 };
  W.MeridianStopApps = { move: (mb) => { seen.push("move " + mb); return Promise.resolve(moved); } };
  const go = async (list) => { seen.length = 0; answers.push(...list); const r = await W.MeridianEngine.start(8081, "MODEL=x"); answers.length = 0; return r; };
  let r = await go(["TIGHT 5484 5711\n", "READY 8081 4096\n"]);
  ok(r.ok && seen.join() === "termux,wake,move 6124,termux,wake", "230 MB short: room is made and it starts", seen);
  r = await go(["READY 8081 4096\n"]); ok(r.ok && seen.join() === "termux,wake", "with room nothing moves", seen);
  r = await go(["NOFIT 9500 4000\n"]); ok(!r.ok && seen.join() === "termux,wake", "far too big: nothing moves for nothing", seen);
  r = await go(["NOFIT the Governor: it needs 5.4 GB RAM and 4.8 GB is free (other apps use the rest)\n", "READY 8081 4096\n"]);
  ok(r.ok && seen[2] === "move 6222", "the Governor's word counts too", seen);
  r = await go(["NOFIT the Governor: the phone is too hot (46 °C); it waits until it cools below 42 °C\n"]); ok(!r.ok && seen.join() === "termux,wake", "heat is not a matter of room", seen);
  r = await go(["NOFIT the Governor: it needs 5.4 GB RAM and 1.8 GB is free (port 8080 3.0 GB)\n"]); ok(!r.ok && seen.join() === "termux,wake", "nor is a model of our own", seen);
  r = await go(["TIGHT 5484 5711\n", "TIGHT 5484 5900\n"]); ok(!r.ok && seen.filter((x) => x === "wake").length === 2, "still short: it says so and does not go round", seen);
  moved = { ok: false, n: 0 }; r = await go(["TIGHT 5484 5711\n"]); ok(!r.ok && r.end === "TIGHT 5484 5711" && seen.length === 3, "no virtual RAM: the first answer stands", seen);
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
