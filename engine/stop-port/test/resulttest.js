/* What the page reads from a stop: the script's own word, also with Termux's "exit 0" after it (S26, 27 December: a stopped
   model stayed "running" on the screen).   node tools/check/test_stations.js engine/stop-port */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
const src = fs.readFileSync(path.join(__dirname, "../web/chat-engine-stop-port.js"), "utf8"), W = {}; vm.createContext(W);
vm.runInContext(src.match(/function portStopResult[\s\S]*?\n\}/)[0], W);
const r = (p, o) => W.portStopResult(p, o);
ok(r(8080, "STOPPED 8080\nexit 0").gone && r(8080, "NONE 8080\n").gone && r("all", "STOPPED all\nexit 0").gone, "stopped, with or without Termux's last line");
ok(!r(8080, "STILL 8080\nexit 1").gone && r(8080, "STILL 8080\nexit 1").line === "STILL 8080", "still there says so");
ok(!r(8080, "STOPPED 8081\nexit 0").gone, "another port's stop is not this one's");
ok(!r(8080, "exit 0").gone && !r(8080, "").gone && r(8080, "sh: no such file\nexit 127").line === "sh: no such file", "no word: not stopped, and the reason stays");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
