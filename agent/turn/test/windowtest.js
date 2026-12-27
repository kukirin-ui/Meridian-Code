/* What of a chat a model reads again.   node tools/check/test_stations.js agent/turn */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
const W = {}; vm.createContext(W);
vm.runInContext(fs.readFileSync(path.join(__dirname, "../web/chat-agent-turn.js"), "utf8").match(/function turnWindow[\s\S]*?\n\}/)[0], W);
/* n messages, a question last */
const chat = (n, len) => Array.from({ length: n }, (_, i) => ({ role: (n - i) % 2 ? "user" : "assistant", content: i + ":" + "x".repeat(len || 20) }));
const first = (w) => Number(w[0].content.split(":")[0]);
ok(W.turnWindow(chat(5), 20, 14000).length === 5, "a short chat goes whole");
for (const most of [6, 20]) {
  const starts = []; let bad = 0;
  for (let n = 1; n < 80; n += 2) { const w = W.turnWindow(chat(n), most, 1e6); starts.push(first(w)); if (w.length > most || w[0].role !== "user" || w[w.length - 1] !== undefined && Number(w[w.length - 1].content.split(":")[0]) !== n - 1) bad++; }
  const moves = starts.filter((x, i) => i && x !== starts[i - 1]).length;
  ok(!bad, "at most " + most + ", from a question to the newest one", bad);
  ok(moves <= starts.length * (most > 6 ? 0.25 : 0.6), most + ": the beginning stays for several turns", [moves, starts.length]);
}
const big = W.turnWindow(chat(15, 3000), 20, 14000);
ok(big.reduce((n, m) => n + m.content.length, 0) <= 14000 + 3010 && big.length >= 1, "long messages: about the letters that are allowed", big.length);
ok(W.turnWindow(chat(1, 90000), 6, 6000).length === 1, "the question itself is never cut away");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
