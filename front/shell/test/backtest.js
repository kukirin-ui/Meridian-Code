/* Android 13+'s predictive back: the page says whether Back has something to do (meridian-deck.js, each app's
   meridianCanBack), and Java registers its callback only then (BackGesture). node tools/check/test_stations.js front/shell */
"use strict";
const fs = require("fs"), path = require("path");
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const root = path.join(__dirname, "..", "..", "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
(async function () {
  for (const [name, screen] of [["parallel", "coder"], ["gaming", "tools"]]) {
    const a = K.app(name);
    ok(a.run("meridianCanBack()") === false, name + ": at the first screen Back has nothing to do (Android's own preview)");
    a.run("goNav({ view: '" + screen + "', more: 'menu', openCmd: '' })");
    ok(a.run("meridianCanBack()") === true, name + ": on another screen Back goes back in the app");
    ok(a.run("String(meridianBack())") === "true" && a.run("view") === "home" && a.run("meridianCanBack()") === false, name + ": Back goes home, and then has nothing left");
  }
  const deck = read("front/shell/web/meridian-deck.js");
  ok(/if \(D\.querySelector\("\.mdk-gv"\) \|\| veil \|\| topWindow\(\)\) return true;/.test(deck) && /typeof W\.meridianCanBack === "function" && !!W\.meridianCanBack\(\)/.test(deck), "a deck layer, or the app's own places, mean Back has something to do");
  ok(/if \(c === backSaid\) return;/.test(deck) && /attributeFilter: \["hidden"\]/.test(deck), "it is said only when it changes, after a change on the page");
  const j = read("front/shell/src/android/java/meridian/front/shell/BackGesture.java");
  ok(/SDK_INT < 33 \|\| yes == on/.test(j) && /PRIORITY_DEFAULT/.test(j) && /unregisterOnBackInvokedCallback/.test(j), "Java registers the callback only while the page can go back (Android 13+)");
  const ma = read("front/shell/src/android/java/com/meridian/shell/MainActivity.java");
  ok(/new BackGesture\(this, this::pageBack\), "MeridianBackState"/.test(ma) && /public void onBackPressed\(\) \{[\s\S]{0,120}pageBack\(\);/.test(ma), "one back for both: the gesture and older Android's onBackPressed");
  const ca = read("front/core/src/android/java/com/meridian/core/CoreActivity.java");
  ok(/BackGesture\(this, this::pageBack\), "MeridianBackState"/.test(ca) && /onBackPressed\(\) \{ pageBack\(\); \}/.test(ca), "Core's Back goes to its page too");
  const co = K.app("core");
  ok(co.run("String(meridianBack())") === "true" && co.run("meridianCanBack()") === false && co.run("String(meridianBack())") === "false", "Core: from Advanced to EZ Mode, and at its first screen Back is Android's");
  for (const app of ["chat", "parallel", "gaming", "nullcloud", "core"])
    ok(/android:enableOnBackInvokedCallback="true"/.test(read("front/" + app + "/src/android/AndroidManifest.xml")), app + " opts in to predictive back");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
