/* M5 What's new after an update: once, up to three highlights from docs/highlights/<version>.md (tools/build/whatsnew_card.py,
   put in the APK by tools/build/build-app.sh). node tools/check/test_stations.js front/shell */
"use strict";
const fs = require("fs"), path = require("path"), cp = require("child_process");
const root = path.join(__dirname, "..", "..", "..");
globalThis.window = globalThis;
require(path.join(root, "front/shell/web/meridian-whatsnew.js"));
const N = globalThis.MeridianWhatsNew;
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
const card = { version: "4.1.0", lines: ["One", "Two", "Three"] };
ok(N.decide(card, null) === "", "the very first open only remembers the version: there was no update");
ok(N.decide(card, "4.0.0") === card, "the first open after an update shows the card");
ok(N.decide(card, "4.1.0") === null, "shown once: the same version shows nothing again");
ok(N.decide({ version: "4.1.0", lines: [] }, "4.0.0") === "", "a version without highlights shows nothing (and is remembered)");
ok(N.decide(null, "4.0.0") === null, "no card file: nothing");
ok(/New in 4\.1\.0/.test(N.html(card)) && (N.html({ version: "1", lines: ["<b>x</b>"] }).indexOf("<b>x") < 0), "the card names the version, and its words are text, not markup");
const py = (v) => JSON.parse(cp.execFileSync("python3", [path.join(root, "tools/build/whatsnew_card.py"), v], { encoding: "utf8" }));
const f = fs.readdirSync(path.join(root, "docs/highlights")).filter((x) => /^\d[\d.]*\.md$/.test(x))[0].replace(/\.md$/, "");
const got = py(f);
ok(got.version === f && got.lines.length >= 1 && got.lines.length <= 3 && got.lines.every((l) => !/\*\*/.test(l)), "the card's lines are the release's own highlights, at most three, plain", got);
ok(py("99.9.9").lines.length === 0, "no highlights file: no lines");
ok(/python3 tools\/build\/whatsnew_card\.py "\$VNAME" > "\$W\/apk\/assets\/www\/whatsnew\.json"/.test(fs.readFileSync(path.join(root, "tools/build/build-app.sh"), "utf8")), "the build puts the version's card in each app");
for (const app of ["chat", "parallel", "gaming", "nullcloud", "core"])
  { const j = JSON.parse(fs.readFileSync(path.join(root, "front", app, "web", "assets.json"), "utf8")); ok((j.include || j.www)["meridian-whatsnew.js"] === "front/shell/web/meridian-whatsnew.js", app + " shows it"); }
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
