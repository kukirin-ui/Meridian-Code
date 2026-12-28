/* The guide: what it promises is there. Every way leads to a button that is on that app's page, every profession of the Career
   Library can be chosen and gets questions, every sentence for Aurora is one she understands, and all five apps have it.
   node tools/check/test_stations.js front/shell */
"use strict";
const fs = require("fs"), path = require("path");
const K = require("../../../tools/check/testkit.js"), ROOT = K.root;
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 700) : "")); if (!c) fails++; };
const APPS = ["chat", "core", "gaming", "nullcloud", "parallel"], app = {}, read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
APPS.forEach((a) => { app[a] = K.app(a); });
const page = (a) => read("front/" + a + "/web/index.html") + fs.readdirSync(path.join(ROOT, "front", a, "web")).filter((f) => /\.js$/.test(f)).map((f) => read("front/" + a + "/web/" + f)).join("\n");
for (const a of APPS) {
  ok(/data-guide=|homeTile\("guide"/.test(page(a)), a + ": its own page opens the guide");
  const h = ["start", "how", "say"].map((t) => app[a].run("MeridianGuide.html(" + JSON.stringify(t) + ")"));
  if (a === "core") ok(h.every((x) => !/undefined|\[object/.test(x)) && /What do you want to get done\?/.test(h[0]) && /you are here/.test(h[1]), a + ": its three pages");
  else ok(h.every((x) => !/undefined|\[object/.test(x)) && /What you can do here/.test(h[0]) && /data-g-core/.test(h[0]) && !/What are you\?|How it works</.test(h[0]) && (h[0].match(/data-g-goal/g) || []).length <= 4 && (h[0].match(/data-g-goal/g) || []).length >= 1, a + ": its guide is about this app only, and leads to the whole one in Core", h[0].slice(0, 400));
}
const G = JSON.parse(app.parallel.run("JSON.stringify({ g: MeridianGuide.GOALS, w: MeridianGuide.WHO, s: MeridianGuide.SAY, h: MeridianGuide.HOW })")), ids = G.g.map((g) => g.id);
G.g.forEach((g) => g.s.forEach((s) => { if (s[1]) ok(page(s[0]).indexOf(s[1]) >= 0, g.t + ": " + s[0] + " has \"" + s[1] + "\""); }));
const lib = JSON.parse(read("library/career/data/professions/index.json")).packages.map((p) => p.id);
ok(lib.every((id) => G.w.some((w) => w[0] === id)), "every profession of the Career Library can be chosen", lib.filter((id) => !G.w.some((w) => w[0] === id)));
ok(G.w.every((w) => w[2].every((id) => ids.indexOf(id) >= 0) && w[3].length === 3), "each has goals that exist and three first questions");
ok(APPS.every((a) => G.h.some((h) => h[0] === a)), "every app is explained");
/* what she understands: a rule of the plan, a route of the door, or one of her own words */
const aur = read("voice/aurora/web/meridian-aurora.js"), P = app.parallel;
P.run("MeridianEngines.answer('models', 'state', function () { return {}; }); MeridianEngines.answer('models', 'serve', function () { return {}; }); MeridianEngines.answer('phone', 'read', function () { return {}; }); MeridianEngines.answer('phone', 'do', function () { return {}; });");
const own = /^(is everything okay|what should i do first|what is this screen|show me around|remember that|call me)/i;
G.s.forEach((k) => k[1].forEach((x) => [x[0], x[1]].filter(Boolean).forEach((t) => {
  const said = t.trim() + (/ $/.test(t) ? " my laptop has 16 GB of memory" : "");
  const plan = P.run("(function () { var p = MeridianPlan.direct(" + JSON.stringify(said) + "); return p ? p.steps.map(function (s) { return s.ask; }).join() : ''; })()");
  const door = P.run("(function () { var r = MeridianDoor._rules(" + JSON.stringify(said) + ") || MeridianDoor._words(" + JSON.stringify(said) + "); return JSON.stringify(r || ''); })()");
  ok(!!plan || own.test(said) || /codegen|fixer|coder|media/.test(door), "Aurora understands: " + said, [plan, door]);
})));
ok(["ok", "first", "what", "guide"].every((r) => new RegExp("RX\\." + r + "\\.test").test(aur)), "her own words are rules of hers");
/* a way is kept, goes on in the next app and ends */
const c = app.core; let kept = {};
c.run("window.MeridianData = { available: function () { return '1'; }, get: function (n, k) { return (window.__k || {})[k] || ''; }, put: function (n, k, v) { (window.__k = window.__k || {})[k] = v; }, list: function () { return '{}'; } }; window.MeridianApps = { installed: function () { return true; }, open: function (p, w) { window.__o = p + ' ' + w; return 'ok'; } };");
c.run("MeridianGuide.go('talk', 1)"); ok(/com\.meridian\.chat home/.test(c.run("String(window.__o)")) && /"i":1/.test(c.run("window.__k.way")), "a step in another app opens that app, and the way is kept for it", c.run("JSON.stringify(window.__k)"));
c.run("MeridianGuide.end()"); ok(c.run("MeridianGuide.way()") === null, "Got it ends the way");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
