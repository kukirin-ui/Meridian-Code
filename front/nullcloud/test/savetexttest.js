/* NcBridge.saveText (Android only, so read as source): the file is published only when the IS_PENDING update changed
   exactly its row, an unpublished row is removed with an error, and the reported path uses the name MediaStore gave.
   node tools/check/test_stations.js front/nullcloud */
"use strict";
const fs = require("fs"), path = require("path");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const src = fs.readFileSync(path.join(__dirname, "..", "src", "android", "java", "com", "meridian", "nullcloud", "NcBridge.java"), "utf8");
const body = src.slice(src.indexOf("public String saveText("), src.indexOf("// ---------------------------------------------------------------- Meridian family"));
ok(/if \(a\.getContentResolver\(\)\.update\(u, done, null, null\) != 1\) \{/.test(body), "the publish update must change exactly one row");
ok(/!= 1\) \{[\s\S]*?delete\(u, null, null\)[\s\S]*?return "err:the file was not published";/.test(body), "an unpublished row is removed and an error is returned");
ok(/MediaStore\.MediaColumns\.DISPLAY_NAME/.test(body) && /return "Download\/NullCloud\/" \+ saved;/.test(body), "the path names the file as MediaStore saved it");
ok(/openOutputStream\(u\)[\s\S]*?catch \(java\.io\.IOException \| RuntimeException e\) \{[\s\S]*?delete\(u, null, null\)/.test(body), "a failed write still removes the pending row");

const K = require("../../../tools/check/testkit.js");
(async function () {
  const n = K.app("nullcloud");
  const wrote = n.run("(function () {\n"
    + "var calls = 0;\n"
    + "window.pickRoute = function () { return { ctx: 8192 }; };\n"
    + "window.llmStream = function () {\n"
    + "  calls++;\n"
    + "  if (calls === 1) return Promise.resolve({ ok: true, text: '## Intro: one\\n## Body: two' });\n"
    + "  if (calls === 2) return Promise.resolve({ ok: true, text: 'The phone uses four threads with the GPU [1].' });\n"
    + "  return Promise.resolve({ ok: false, error: 'model down' });\n"
    + "};\n"
    + "window.MeridianMind = { available: function () { return true; }, query: function () { return { hits: [{ id: 'd1', title: 'Doc', url: 'http://x', text: 'The phone uses four threads with the GPU when the layers are offloaded.' }] }; }, putDoc: function () { return { id: 'doc' }; } };\n"
    + "return NcStudio.plan('threads', 'report').then(function (p) {\n"
    + "  if (!p.ok) return { plan: p };\n"
    + "  return NcStudio.write(p.plan).then(function (w) {\n"
    + "    var st = NcStudio.state();\n"
    + "    var topic = st.topics.filter(function (t) { return t.kind === 'write'; }).pop();\n"
    + "    return { planOk: true, ok: w.ok, why: w.why, status: topic && topic.status, text: w.text || '' };\n"
    + "  });\n"
    + "});\n"
    + "})()");
  const w = await wrote;
  ok(w && w.planOk === true && w.ok === false && /section 2/.test(String(w.why)) && w.status === "stopped" && /## Intro/.test(w.text),
    "a section the model did not write is not a finished report", JSON.stringify(w));
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch(function (e) { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });

