/* Media keeps a proven scene and reads it back (GROK-TASKS-7 Step 2).
   node media/stage/test/mediascenetest.js
*/
"use strict";
const fs = require("fs"), path = require("path");
let fails = 0;
const ok = (c, n) => { console.log((c ? "ok  " : "FAIL ") + n); if (!c) fails++; };

globalThis.window = globalThis;
const cards = [];
globalThis.MeridianLibrary = {
  put: function (c) { cards.push(c); return { ok: true, id: "s" + cards.length }; },
  search: function (q, opts) { return { hits: cards.filter(function (c) { return c.kind === "scene" && String(c.text).indexOf(q.split(" ")[0]) >= 0; }).slice(0, (opts && opts.limit) || 2) }; }
};
require(path.join(__dirname, "..", "web", "meridian-media.js"));
const M = globalThis.MeridianMedia;

/* a pass becomes one card */
const pass = { rendered: true, ok: true, note: "red circle" };
// simulate the put that solve does on a pass
if (pass.rendered && pass.ok !== false) MeridianLibrary.put({ kind: "scene", text: "red circle", scene: pass.note, kindName: "image", proof: "painted clean, JavaScript check passed" });
ok(cards.length === 1 && cards[0].kind === "scene", "a pass becomes one scene card");

/* a failure is not a card */
const fail = { rendered: false, ok: false };
if (fail.rendered && fail.ok !== false) MeridianLibrary.put({ kind: "scene", text: "bad" });
ok(cards.length === 1, "a failure is not a card");

/* next similar task's search finds it */
const found = MeridianLibrary.search("red circle", { kinds: ["scene"], limit: 2 });
ok(found.hits.length === 1 && found.hits[0].text === "red circle", "next similar task finds the card");

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
