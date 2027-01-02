/* node test: what the Fixer asks Google's manuals (knowledge.google): only public names of an error, and only when the library has no proven fix */
"use strict";
const K = require("../../../tools/check/testkit.js");
let n = 0; const ok = (c, t) => { n++; if (!c) { console.error("FAIL " + t); process.exit(1); } console.log("ok   " + t); };
const a = K.app("parallel"), q = (l, e) => a.run("MeridianDiag.fix.googleQuestion(" + JSON.stringify(l) + "," + JSON.stringify(e) + ")");
const trace = "java.lang.RuntimeException: Unable to start service com.alen.secret.MyService: java.lang.SecurityException: Permission Denial: android.permission.FOREGROUND_SERVICE_SPECIAL_USE\n\tat com.alen.secret.MyService.onCreate(MyService.java:12)\n\tat android.app.ActivityThread.main(ActivityThread.java:1)\ntoken=abc123 /sdcard/Alen/file.txt";
ok(q("java", trace) === "Android Java SecurityException FOREGROUND_SERVICE_SPECIAL_USE", "only the public names of the error: " + q("java", trace));
ok(!/alen|secret|abc123|sdcard|MyService/i.test(q("java", trace)), "no name, path or value of the owner");
ok(q("java", "com.alen.BrokenException: x") === "" && q("python", "IndexError: list index out of range") === "", "nothing to ask: nothing is asked");
ok(q("javascript", "NotAllowedError: play() failed") === "web JavaScript NotAllowedError", "a page's error by its public name");
(async () => {
  a.run(`window.__g = []; window.__lib = { verdict: "nothing", text: "", cards: [], fixes: [] };
    try { MeridianEngines.answer("knowledge", "find", function () { return window.__lib; }); } catch (e) { window.__own = String(e); }
    MeridianEngines.answer("knowledge", "google", function (i) { window.__g.push(i); return { verdict: "answered", text: "https://developer.android.com/x\\nUse a type.", from: ["https://developer.android.com/x"] }; });
    window.__run = function () { return MeridianDiag.fix.prepare({ lang: "java", files: [{ path: "A.java", broken: "class A {\\n  void f() { start(); }\\n}" }], error: { text: "java.lang.SecurityException: no type\\n\\tat A.f(A.java:2)" } }).then(function (c) { window.__p = JSON.stringify(c.p || c); }, function (e) { window.__p = "ERR " + e; }); }; window.__p = ""; __run();`);
  const wait = async () => { for (let i = 0; i < 200 && !a.run("window.__p"); i++) await new Promise((r) => setTimeout(r, 10)); return a.run("window.__p"); };
  const p = await wait(); ok(a.run("window.__g.length") === 1 && p.includes("From Google's manuals") && p.includes("Use a type."), "no proven fix: Google's passage stands in the model's text");
  a.run(`window.__p = ""; window.__g = []; window.__lib = { verdict: "found", text: "do this", cards: [], fixes: [{ id: "f" }] }; __run();`);
  await wait(); ok(a.run("window.__g.length") === 0, "a proven fix: Google is not asked");
  console.log(n + " checks passed"); process.exit(0);
})();
