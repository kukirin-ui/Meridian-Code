/* One class may open a connection. Any other is a failed test. */
"use strict";
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..");
const roots = ["src/main/java", "src/android/java", "src/fakecore/java"];
const banned = [/java\.net\./, /HttpURLConnection/, /\bSocket\b/, /okhttp/];
let bad = [];
function walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (name.endsWith(".java")) {
      const text = fs.readFileSync(p, "utf8");
      if (banned.some((re) => re.test(text)) && !p.endsWith("AndroidHttp.java")) bad.push(path.relative(root, p));
    }
  }
}
for (const rel of roots) walk(path.join(root, rel));
const http = fs.readFileSync(path.join(root, "src/android/java/meridian/reach/AndroidHttp.java"), "utf8");
const has = /HttpURLConnection/.test(http);
if (!has) bad.push("AndroidHttp does not open a connection");
if (bad.length) { console.log("FAIL " + bad.join(", ")); process.exit(1); }
console.log("PASS only AndroidHttp opens a connection");
console.log("1 passed, 0 failed");
