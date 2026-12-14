/* NullCloud's own Content-Security-Policy lets the page read its own whatsnew.json (connect-src 'self'), and nothing
   else: default-src stays 'none'. node tools/check/test_stations.js front/nullcloud */
"use strict";
const fs = require("fs"), path = require("path");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const root = path.join(__dirname, "..", "..", "..");
const html = fs.readFileSync(path.join(__dirname, "..", "web", "index.html"), "utf8");
const m = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/);
ok(!!m, "the page has its own policy");
const rules = Object.fromEntries(m[1].split(";").map((r) => r.trim()).filter(Boolean).map((r) => r.split(/\s+/)).map((r) => [r[0], r.slice(1)]));
ok(JSON.stringify(rules["default-src"]) === JSON.stringify(["'none'"]), "default-src stays 'none'", m[1]);
ok(JSON.stringify(rules["connect-src"]) === JSON.stringify(["'self'"]), "connect-src is the page's own origin only (whatsnew.json)", m[1]);
const card = fs.readFileSync(path.join(root, "front", "shell", "web", "meridian-whatsnew.js"), "utf8");
ok(/W\.fetch\("whatsnew\.json"\)/.test(card) && /meridian-whatsnew\.js/.test(html), "the What's new card reads whatsnew.json next to the page, so 'self' covers it");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
