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
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
