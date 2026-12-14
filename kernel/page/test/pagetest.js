/* kernel/page (meridian-page.js): a capability is handed in as a getter and asked for by name; an unknown name throws;
   a self-test's stub is undone to what the owner handed in, however many stubs came between; every app's real page hands
   capabilities in at start-up (which station may hand in which name is tools/check/jsdeps.py's check).   node kernel/page/test/pagetest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
const fs = require("fs"), vm = require("vm");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const src = fs.readFileSync(K.web("meridian-page.js"), "utf8");
const w = {}; w.window = w; vm.createContext(w); vm.runInContext(src, w);
const P = w.MeridianPage;
let v = 1;
P.provide("app.prefs", () => v);
ok(P.need("app.prefs") === 1 && (v = 2, P.need("app.prefs") === 2), "a getter: a value the owner replaces later is the current one when asked");
ok(P.need("app.go") === undefined && P.has("app.go") === false, "a capability nobody handed in is undefined (typeof checks keep working)");
ok(/not in CAPS/.test((() => { try { P.need("no.such"); } catch (e) { return e.message; } })()), "an unknown name throws");
ok(/a getter/.test((() => { try { P.provide("app.go", 5); } catch (e) { return e.message; } })()), "provide takes a getter only");
P.stub("app.prefs", "s1"); P.stub("app.prefs", "s2");
ok(P.need("app.prefs") === "s2", "a stub replaces what the owner handed in");
P.unstub("app.prefs");
ok(P.need("app.prefs") === 2, "unstub puts back the owner's getter, however many stubs came between");
P.stub("app.go", 1); P.unstub("app.go");
ok(P.has("app.go") === false, "unstub of a capability nobody had handed in leaves it absent");
ok(Object.isFrozen(P), "the module itself cannot be replaced or changed");
/* in each app's real page */
for (const app of ["chat", "core", "gaming", "parallel", "nullcloud"]) {
  const a = K.app(app);
  const n = a.run("Object.keys(MeridianPage.CAPS).filter(function (c) { return MeridianPage.has(c); }).length");
  ok(n > 0 || app === "core", app + ": its page hands capabilities in at start-up", n);
}
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
