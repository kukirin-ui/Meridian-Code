/* The page is local, says what is not built, and does not invent a success. */
"use strict";
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..");
let pass = 0, fail = 0;
function ok(c, name) { if (c) { pass++; console.log("PASS " + name); } else { fail++; console.log("FAIL " + name); } }
const html = fs.readFileSync(path.join(root, "web/index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "web/reach.css"), "utf8");
const js = fs.readFileSync(path.join(root, "web/reach.js"), "utf8");
const modelSrc = fs.readFileSync(path.join(root, "web/reach-model.js"), "utf8");
const name = fs.readFileSync(path.join(root, "src/main/java/meridian/reach/Name.java"), "utf8");
const version = fs.readFileSync(path.join(root, "conf/version.properties"), "utf8");
const model = require(path.join(root, "web/reach-model.js"));
ok(model.TITLE === "Reach" && name.includes('TITLE = "Reach"'), "the page uses the one name");
ok(version.includes("versionName=0.1.0") && name.includes('VERSION = "0.1.0"'), "the version matches");
ok(html.includes(">working<") && js.includes('"working"'), "a wait says working");
ok(css.includes("min-height: 48px"), "a control is at least 48px");
ok(/animation:\s*travel/.test(css) && /prefers-reduced-motion/.test(css), "one travelling light, still when asked");
const web = html + css + js + modelSrc;
ok(!/https?:\/\//.test(web) && !/fetch\s*\(/.test(web) && !/XMLHttpRequest/.test(web) && !/WebSocket/.test(web), "the page has no remote address and no second client");
const lines = model.lines({
  screen: "home", title: "Reach", banner: "Offline by your choice", lead: "",
  rows: [{ name: "Accounts", words: "Sign-in is not built yet." }],
  journal: [], self: [], actions: [{ id: "self", label: "Self-Test" }]
});
ok(lines.indexOf("Offline by your choice") >= 0 && lines.indexOf("Accounts Sign-in is not built yet.") >= 0, "the page shows the real sentence");
const noted = model.lines({
  screen: "home", title: "Reach", journalNote: "The last 20 lines. Reach keeps 10,000 lines, or 90 days.",
  journal: [{ when: "2026-12-27 21:09", caller: "chat", host: "example.com", up: 3, down: 9, result: "200" }],
  rows: [], self: [], actions: []
});
ok(noted.join("\n").indexOf("2026-12-27 21:09") >= 0 && noted.join("\n").indexOf("chat") >= 0 && noted.join("\n").indexOf("example.com") >= 0 && noted.join("\n").indexOf("3") >= 0 && noted.join("\n").indexOf("9") >= 0 && noted.join("\n").indexOf("200") >= 0, "the journal shows time, caller, host, bytes and result");
ok(noted.join("\n").indexOf("10,000 lines") >= 0, "the screen says how long the journal is kept");
ok(lines.join("\n").indexOf("alice@") < 0, "the page does not invent an account");
const alone = model.offlinePage();
ok(alone.lead.indexOf("only runs inside") >= 0 && alone.rows.length === 0, "without the bridge the page says so");
console.log(pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
