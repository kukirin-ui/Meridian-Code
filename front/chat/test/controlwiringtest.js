/* Every data-* control emitted by Chat's conversation UI has a live binding in bind() / meridian-sysmap.js.
   node tools/check/test_stations.js front/chat */
"use strict";
const K = require("../../../tools/check/testkit.js");
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..", "..");
let fails = 0;
const ok = (c, n, d) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && d !== undefined ? " | " + d : "")); if (!c) fails++; };

const a = K.app("chat");
const probed = JSON.parse(a.run(
  "var __qsa = [], __ids = {};" +
  "var __origDoc = document;" +
  "function mkEl(id) { return { id: id, onclick: null, onchange: null, oninput: null, onkeydown: null, style: {}, addEventListener: function () {}, focus: function () {}, getAttribute: function () { return ''; }, querySelectorAll: function (sel) { __qsa.push(sel); return []; }, querySelector: function () { return null; } }; }" +
  "document = {" +
  "  getElementById: function (id) { return __ids[id] || (__ids[id] = mkEl(id)); }," +
  "  querySelector: function () { return null; }," +
  "  querySelectorAll: function (sel) { __qsa.push(sel); return []; }," +
  "  addEventListener: function () {}, body: __origDoc.body, documentElement: __origDoc.documentElement" +
  "};" +
  "try { busy = false; bind(); var sendFn = typeof __ids.send.onclick === 'function'; busy = true; bind(); var stopFn = typeof __ids.stop.onclick === 'function'; if (__ids.xengine && typeof __ids.xengine.onchange === 'function') __ids.xengine.onchange(); }" +
  "finally { document = __origDoc; }" +
  "JSON.stringify({ qsa: __qsa, sendFn: sendFn, stopFn: stopFn });"
));

const runtimeBound = new Set();
for (const sel of probed.qsa) {
  for (const m of sel.matchAll(/\[data-([a-z][a-z0-9-]*)/g)) runtimeBound.add(m[1]);
}
const source = fs.readFileSync(path.join(root, "front/chat/web/chat-front-chat.js"), "utf8");
const emitted = new Set([...source.matchAll(/data-([a-z][a-z0-9-]*)=/g)].map(m => m[1]));
/* system map button is bound globally in front/shell/web/meridian-sysmap.js */
[...fs.readFileSync(path.join(root, "front/shell/web/meridian-sysmap.js"), "utf8").matchAll(/closest\("\[data-([a-z][a-z0-9-]*)\]"\)/g)].forEach(m => runtimeBound.add(m[1]));
/* and the guide's in meridian-guide.js */
[...fs.readFileSync(path.join(root, "front/shell/web/meridian-guide.js"), "utf8").matchAll(/closest\("\[data-([a-z][a-z0-9-]*)\]"\)/g)].forEach(m => runtimeBound.add(m[1]));

const missing = [...emitted].filter(name => !runtimeBound.has(name));
ok(emitted.size >= 25, "Chat emits its expected conversation and settings control set", String(emitted.size));
ok(runtimeBound.size >= 20, "real bind() queries and wires data-* selectors at runtime", String(runtimeBound.size));
ok(missing.length === 0, "every emitted data-* control is actually bound by live bind() or sysmap", missing.join(", "));
ok(probed.sendFn, "the Send control gets a real onclick handler from bind()");
ok(probed.stopFn, "the Stop control gets a real onclick handler from bind()");

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
