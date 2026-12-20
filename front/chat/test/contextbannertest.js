/* Context-budget banner appears when the rough token estimate is high.
   node tools/check/test_stations.js front/chat */
"use strict";
const fs = require("fs");
const path = require("path");
let fails = 0;
const ok = (c, n) => { console.log((c ? "ok   " : "FAIL ") + n); if (!c) fails++; };
const src = fs.readFileSync(path.join(__dirname, "../web/chat-front-chat.js"), "utf8");
ok(/Context ~/.test(src) && /consider a new chat/.test(src), "banner text is present");
ok(/est > 6000/.test(src), "threshold check is present");
process.exit(fails ? 1 : 0);
