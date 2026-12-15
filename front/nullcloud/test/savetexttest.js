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
    + "var calls = 0, puts = [], libs = [];\n"
    + "window.pickRoute = function () { return { ctx: 8192 }; };\n"
    + "window.llmStream = function () {\n"
    + "  calls++;\n"
    + "  if (calls === 1) return Promise.resolve({ ok: true, text: '## Intro: one\\n## Body: two' });\n"
    + "  if (calls === 2) return Promise.resolve({ ok: true, text: 'The phone uses four threads with the GPU [1].' });\n"
    + "  return Promise.resolve({ ok: false, error: 'model down' });\n"
    + "};\n"
    + "window.addToLibrary = function (d) { libs.push(d.title); };\n"
    + "window.MeridianMind = { available: function () { return true; }, query: function () { return { hits: [{ id: 'd1', title: 'Doc', url: 'http://x', text: 'The phone uses four threads with the GPU when the layers are offloaded.' }] }; }, putDoc: function (rec) { puts.push(rec); return { ok: true, id: 'doc' }; } };\n"
    + "function topic() { return NcStudio.state().topics.filter(function (t) { return t.kind === 'write'; })[0]; }\n"
    + "return NcStudio.plan('threads', 'report').then(function (p) {\n"
    + "  if (!p.ok) return { plan: p };\n"
    + "  return NcStudio.write(p.plan).then(function (w) {\n"
    + "    var partial = { planOk: true, ok: w.ok, why: w.why, status: topic() && topic().status, text: w.text || '', puts: puts.length, libs: libs.length, draft: !!(NcStudio.state().draft && NcStudio.state().draft.text) };\n"
    + "    calls = 0;\n"
    + "    window.llmStream = function () {\n"
    + "      calls++;\n"
    + "      if (calls === 1) return Promise.resolve({ ok: true, text: '## Intro: one\\n## Body: two' });\n"
    + "      return Promise.resolve({ ok: true, text: 'The phone uses four threads with the GPU [1].' });\n"
    + "    };\n"
    + "    return NcStudio.plan('threads', 'report').then(function (p2) {\n"
    + "      return NcStudio.write(p2.plan).then(function (done) {\n"
    + "        var full = { ok: done.ok, status: topic() && topic().status, puts: puts.length, libs: libs.length, trust: puts[0] && puts[0].trust };\n"
    + "        window.MeridianMind.putDoc = function () { return { ok: false, why: 'disk full' }; };\n"
    + "        calls = 0;\n"
    + "        return NcStudio.plan('threads', 'report').then(function (p3) {\n"
    + "          return NcStudio.write(p3.plan).then(function (bad) {\n"
    + "            return { partial: partial, full: full, bad: { ok: bad.ok, why: bad.why, status: topic() && topic().status, libs: libs.length, draft: !!(NcStudio.state().draft && /Intro/.test(NcStudio.state().draft.text || '')) } };\n"
    + "          });\n"
    + "        });\n"
    + "      });\n"
    + "    });\n"
    + "  });\n"
    + "});\n"
    + "})()");
  const w = await wrote;
  ok(w && w.partial && w.partial.planOk === true && w.partial.ok === false && /section 2/.test(String(w.partial.why)) && w.partial.status === "stopped" && /## Intro/.test(w.partial.text) && w.partial.puts === 0 && w.partial.libs === 0 && w.partial.draft === true,
    "a stopped write stays in the draft and is not stored as a finished report", JSON.stringify(w && w.partial));
  ok(w && w.full && w.full.ok === true && w.full.status === "done" && w.full.puts === 1 && w.full.libs === 1 && w.full.trust === "INFERRED",
    "a finished write is stored once, as an inferred document", JSON.stringify(w && w.full));
  ok(w && w.bad && w.bad.ok === false && /disk full/.test(String(w.bad.why)) && w.bad.status === "stopped" && w.bad.libs === 1 && w.bad.draft === true,
    "a Mind refusal is shown and the library is not given a report Mind refused", JSON.stringify(w && w.bad));
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch(function (e) { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });

