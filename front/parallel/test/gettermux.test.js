/* Test for Get Termux buttons: with Core present opens Core's Setup, without opens F-Droid.
   Runs the real openGetTermux from the page. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const html = fs.readFileSync(path.join(__dirname, "../web/index.html"), "utf8");
// Extract the function
const m = html.match(/function openGetTermux\(\) \{[\s\S]*?\n\}/);
if (!m) { console.log("FAIL function not found"); process.exit(1); }
const code = m[0];
let fails = 0;
const ok = (c, n) => { console.log((c ? "ok   " : "FAIL ") + n); if (!c) fails++; };
function run(hasCore) {
  const calls = [];
  const ctx = {
    window: {},
    MeridianPhone: {
      appInstalled: (pkg) => hasCore && pkg === "com.meridian.core",
      open: (url) => calls.push("open:" + url)
    },
    MeridianDeck: {
      go: (app, page) => calls.push("go:" + app + ":" + page)
    }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  const r = ctx.openGetTermux();
  return { r, calls };
}
const withCore = run(true);
ok(withCore.r === "core-setup" && withCore.calls[0] === "go:core:setup", "with Core present the button opens Core's Setup");
const without = run(false);
ok(without.r === "fdroid" && without.calls[0] === "open:https://f-droid.org/packages/com.termux/", "without Core it opens the F-Droid page");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
