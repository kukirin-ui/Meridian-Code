/* Every data-* control emitted by the Chat conversation UI must have a matching event binding.
   node tools/check/test_stations.js front/chat */
"use strict";
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..", "..");
const source = fs.readFileSync(path.join(root, "front/chat/web/chat-front-chat.js"), "utf8");
let fails = 0;
const ok = (condition, name, detail) => { console.log((condition ? "ok   " : "FAIL ") + name + (!condition && detail ? " | " + detail : "")); if (!condition) fails++; };
const emitted = new Set([...source.matchAll(/data-([a-z][a-z0-9-]*)=/g)].map((m) => m[1]));
const bound = new Set([...source.matchAll(/querySelectorAll\(["']\[data-([a-z][a-z0-9-]*)/g)].map((m) => m[1]));
/* the system map's button is bound for every app in one place (front/shell) */
[...fs.readFileSync(path.join(root, "front/shell/web/meridian-sysmap.js"), "utf8").matchAll(/closest\("\[data-([a-z][a-z0-9-]*)\]"\)/g)].forEach((m) => bound.add(m[1]));
const missing = [...emitted].filter((name) => !bound.has(name));
ok(emitted.size >= 25, "Chat emits its expected conversation and settings control set", String(emitted.size));
ok(missing.length === 0, "every emitted data-* control has a matching binding", missing.join(", "));
ok(source.includes('getElementById("send")'), "the Send control is bound");
ok(source.includes('getElementById("stop")'), "the Stop control is bound");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
