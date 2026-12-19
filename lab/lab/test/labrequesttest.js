/* Labs takes a typed request (CLAUDE2-TASKS-4 step 1), in Parallel's real page: MeridianLabs.prefill keeps it, Labs shows
   it at the top in its own box (escaped), opens the tab its words fit (Material, Build, Test, or the tab the owner had)
   and runs nothing; routeTask fills Labs in and says so only when it did.   node lab/lab/test/labrequesttest.js */
"use strict";
const fs = require("fs"), path = require("path");
const K = require("../../../tools/check/testkit.js");
const a = K.app("parallel");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(typeof x === "string" ? x : JSON.stringify(x)).slice(0, 400) : "")); if (!c) fails++; };
const J = (code) => JSON.parse(a.run("JSON.stringify(" + code + ")"));

/* every shell command Labs would run goes through MeridianRepro.sh: count them */
a.run("var LBX_RUNS = []; window.MeridianRepro = window.MeridianRepro || {}; MeridianRepro.sh = function (s) { LBX_RUNS.push(String(s)); return Promise.resolve(''); };");

/* the tab its words fit */
const T = (t) => J("MeridianLabs._tabFor(" + JSON.stringify(t) + ")");
ok(T("fix the device tree so the panel is found") === "build" && T("selinux denies my daemon") === "build" && T("write an init rc service for my daemon") === "build"
  && T("my camera HAL crashes") === "build" && T("compile the kernel driver for my sensor") === "build" && T("popravi device tree za ekran") === "build",
  "a kernel, driver, HAL, device tree, SELinux or init request opens Build");
ok(T("test the battery on this phone") === "test" && T("check the wifi") === "test" && T("does it work on android 15") === "test" && T("testiraj senzore") === "test",
  "test, check, does it work: Test");
ok(T("bring in my kernel source") === "material" && T("inspect the vendor files from my backup") === "material" && T("unpack this boot image") === "material" && T("look at system.img") === "material",
  "a kernel source, vendor files, an image: Material (before Build, though it says kernel)");
ok(T("hello there") === "" , "anything else: no tab of its own");

/* the owner was on Android VM; a Build request moves to Build, shows the request escaped, runs nothing */
a.run("MeridianLabs.prefill('x'); LBX_RUNS.length = 0;");
a.run("MeridianPage.need('parallel.setMore')('vm')");   /* the owner's own tab, as Parallel keeps it */
const p = J("MeridianLabs.prefill('fix the <b>device tree</b> & \"panel\" in ~/x')");
ok(p.ok && p.tab === "build" && J("LBX_RUNS.length") === 0, "prefill keeps it and picks Build, and runs nothing", p);
const h = a.run("MeridianLabs.html()");
ok(/<section class="lbx-req"/.test(h) && h.indexOf("fix the &lt;b&gt;device tree&lt;/b&gt; &amp; &quot;panel&quot; in ~/x") > 0 && h.indexOf("<b>device tree</b>") < 0, "the request is shown at the top, escaped", h.slice(0, 300));
ok(h.indexOf('class="lbx-req"') < h.indexOf('class="lbx-bar"') && /nothing runs until you tap/.test(h), "it sits above the target bar and says nothing runs until you tap");
ok(/data-lbxtab="build" aria-selected="true"/.test(h) && J("MeridianLabs.request()") === "fix the <b>device tree</b> & \"panel\" in ~/x", "the Build tab is the one open", h.match(/data-lbxtab="\w+" aria-selected="true"/));
ok(J("LBX_RUNS.filter(function (s) { return !/^echo __E/.test(s); }).length") === 0, "showing it runs no Lab command (only the target bar's own read of Termux, as on every visit)", J("LBX_RUNS"));

/* anything else keeps the tab the owner had */
a.run("MeridianPage.need('parallel.setMore')('library')");
const q = J("MeridianLabs.prefill('hello there')");
ok(q.ok && q.tab === "library" && J("MeridianLabs.request()") === "hello there" && J("MeridianLabs.tab()") === "library",
  "a request with no words of a tab keeps the tab the owner had", q);
ok(J("MeridianLabs.prefill('   ').ok") === false, "an empty request is not kept");

/* Parallel's routeTask: Labs is filled in, its tab opened, and the owner is told only then */
const page = fs.readFileSync(path.join(__dirname, "../../../front/parallel/web/index.html"), "utf8");
const rt = page.slice(page.indexOf("function routeTask(m)"), page.indexOf("function routeTask(m)") + 2000);
ok(/m\.route === "lab" && W\.MeridianLabs && MeridianLabs\.prefill\) \{ var lp = MeridianLabs\.prefill\(text\); if \(lp && lp\.ok\) \{ filled = true; labTab = lp\.tab/.test(rt) && /more: labTab \|\| "menu"/.test(rt),
  "routeTask calls MeridianLabs.prefill, says filled in only when it took, and opens its tab");

console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
