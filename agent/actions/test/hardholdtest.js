/* Hard-hold: a tool whose arguments came from fetched or file text never auto-runs.
   node tools/check/test_stations.js agent/actions */
"use strict";
const fs = require("fs");
const path = require("path");
let fails = 0;
const ok = (c, n) => { console.log((c ? "ok   " : "FAIL ") + n); if (!c) fails++; };
const src = fs.readFileSync(path.join(__dirname, "../web/chat-agent-actions.js"), "utf8");
ok(/fromUntrusted/.test(src), "fromUntrusted flag is checked");
ok(/hard-hold/.test(src) && /never auto-run/.test(src), "hard-hold comment and logic present");
ok(/untrusted/.test(src) && /free = !untrusted/.test(src), "free path is gated by untrusted");
process.exit(fails ? 1 : 0);
