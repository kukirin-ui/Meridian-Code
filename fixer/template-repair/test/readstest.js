/* The page's reader of compiler texts (meridian-repair.js) on what gcc, cargo, gradle and npm really printed for a hundred programs:
   the same file as fixer/error-facts' HundredErrorsTest, so the two readers stay one.   node fixer/template-repair/test/readstest.js */
"use strict";
const fs = require("fs"), path = require("path"), K = require("../../../tools/check/testkit.js"); let fails = 0, places = 0, names = 0;
globalThis.window = globalThis; require(K.web("meridian-repair.js"));
const R = globalThis.MeridianRepair.read, text = (b) => Buffer.from(b, "base64").toString("utf8");
for (const row of fs.readFileSync(path.join(K.root, "fixer/error-facts/src/test/resources/hundred-errors.tsv"), "utf8").trim().split("\n")) {
  const c = row.split("\t"), said = text(c[4]), prog = c.slice(5).map((f) => { const at = f.indexOf("="); return { path: f.slice(0, at), L: text(f.slice(at + 1)).split("\n") }; });
  if (c[2]) { places++; const l = R.locations(said, prog); if (!l.some((x) => x.file === c[1] && x.line === Number(c[2]))) { fails++; console.log("FAIL " + c[0] + " place " + c[1] + ":" + c[2] + ", got " + JSON.stringify(l[0] || null)); } }
  for (const n of c[3].split(",").filter(Boolean)) { names++; if (!R.namesIn(said).includes(n)) { fails++; console.log("FAIL " + c[0] + " name " + n + ", got " + R.namesIn(said)); } }
}
console.log(fails ? fails + " of " + (places + names) + " read wrong" : "all passed: " + places + " places and " + names + " names"); process.exit(fails ? 1 : 0);
