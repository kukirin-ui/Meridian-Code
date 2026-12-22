/* The system map: the same eleven engines in every app, from the repository's own tables; an ask lights the way between two
   engines, a failed one says why, work in the other apps is Core's record, a part nobody looked at is not known, and every
   engine's button leads to a page that exists.   node tools/check/test_stations.js front/shell */
"use strict";
const fs = require("fs"), path = require("path");
const K = require("../../../tools/check/testkit.js");
const ROOT = K.root, map = JSON.parse(fs.readFileSync(path.join(ROOT, "tools/check/engines.json"), "utf8"));
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 700) : "")); if (!c) fails++; };
const APPS = ["chat", "core", "gaming", "nullcloud", "parallel"], app = {};
APPS.forEach((a) => { app[a] = K.app(a); });
const names = Object.keys(map.engines);
for (const a of APPS) {
  const p = JSON.parse(app[a].run("JSON.stringify(MeridianSystemMap.picture())")), es = p.entities.filter((e) => e.id !== "app");
  ok(es.map((e) => e.id).join() === names.join() && app[a].run("MeridianDiagram.check(MeridianSystemMap.picture()).ok"), a + ": every engine is on the map, and no other", es.map((e) => e.id));
  const lay = JSON.parse(app[a].run("JSON.stringify(MeridianDiagram.layout(MeridianSystemMap.picture()))"));
  ok(lay.width <= 412 / (11 / 12) && lay.nodes.every((n, i) => lay.nodes.every((m, j) => i >= j || n.x + n.w <= m.x || m.x + m.w <= n.x || n.y + n.h <= m.y || m.y + m.h <= n.y)), a + ": it fits a phone with letters of 11 px, and no box covers another", lay.width);
  ok(/data-sysmap|homeTile\("sysmap"/.test(fs.readFileSync(path.join(ROOT, "front", a, "web", { chat: "chat-front-chat.js", core: "core-page.js" }[a] || "index.html"), "utf8")), a + ": its own page has a way to the map");
}
const g = JSON.parse(app.gaming.run("JSON.stringify(MeridianSystemMap.picture())")).entities.find((e) => e.id === "lab"), pl = JSON.parse(app.parallel.run("JSON.stringify(MeridianSystemMap.picture())")).entities.find((e) => e.id === "lab");
ok(g.off && !pl.off && /in Parallel/.test(g.sub[0].s), "an engine with no part in this app is drawn as that, with where it is", g.sub);
const know = JSON.parse(app.gaming.run("JSON.stringify(MeridianSystemMap.picture())")).entities;
ok(/not known/.test(know[0].sub[0].s) && /not known/.test(know[0].sub[1].s), "without Core the map says what is not known, and invents nothing", know[0].sub);
ok(/not known/.test(know[1].detail.html) && !/>ok</.test(know[1].detail.html), "a part nobody looked at is not known, never fine");

/* the page an engine lives on is a screen its app has */
for (const n of names) {
  const p = map.engines[n].page, where = p.app ? [p.app] : APPS;
  ok(where.every((a) => app[a].run("MeridianShortcut.names().indexOf(" + JSON.stringify(p.go) + ") >= 0")), n + ": its button leads to a screen that exists (" + (p.app || "every app") + ", " + p.go + ")", where.map((a) => app[a].run("MeridianShortcut.names().join()")));
}
ok(app.core.run("MeridianShortcut.go('nosuch')") === false, "a screen an app does not have is said, not ignored");

(async () => {
  const c = app.chat;
  c.run("window.MeridianData = { available: function () { return '1'; }, get: function (n) { return n === 'board' ? JSON.stringify({ facts: [{ id: 'engine/router:p', owner: 'engine/router', state: 'degraded', words: 'Port 8081 has no model' }] }) : ''; }, list: function (n) { return n === 'port.tlm.work.parallel' ? JSON.stringify({ j: JSON.stringify({ data: { state: 'running', kind: 'http', route: { job: 'fixer', port: 8080 } } }), k: JSON.stringify({ data: { state: 'done', kind: 'termux' } }) }) : '{}'; } };"
    + "MeridianEngines.answer('knowledge', 'find', function () { return new Promise(function (r) { window.__go = r; }); }); MeridianEngines.answer('knowledge', 'choose', function () { throw new Error('the store is locked'); });"
    + "window.__p = MeridianEngines.ask('knowledge', 'find', { q: 'private words' }, { from: 'fixer' }); MeridianSystemMap.refresh();");
  let p = JSON.parse(c.run("JSON.stringify(MeridianSystemMap.picture())")), rel = (a, b) => p.relations.find((r) => r.from === a && r.to === b), ent = (i) => p.entities.find((e) => e.id === i);
  ok(rel("repair", "knowledge").state === "running" && ent("knowledge").state === "running" && /answers: find/.test(ent("knowledge").sub[1].s), "while an ask runs, the way it took and the engine it reached are lit", [rel("repair", "knowledge"), ent("knowledge").sub]);
  ok(/Parallel: model for fixer on 8080/.test(ent("app").sub[1].s) && ent("models").state === "running" && ent("run").state === "", "work in another app is what Core records as running, and only that", ent("app").sub);
  ok(/degraded/.test(ent("models").detail.html) && /Port 8081 has no model/.test(ent("models").detail.html), "a part's state is what Core's Board says, in its words");
  c.run("window.__go({})"); await new Promise((r) => setTimeout(r, 30));
  c.run("window.__q = MeridianEngines.ask('knowledge', 'choose', {}, { from: 'coder' })"); await new Promise((r) => setTimeout(r, 30));
  p = JSON.parse(c.run("JSON.stringify(MeridianSystemMap.picture())"));
  ok(rel("repair", "knowledge").state === "done" && rel("build", "knowledge").state === "failed" && ent("knowledge").state === "failed" && /the store is locked/.test(ent("knowledge").detail.html), "an ask that ended leaves its way green or red, and a failed one says why", [rel("repair", "knowledge"), rel("build", "knowledge")]);
  ok(!/private words/.test(JSON.stringify(p)) && !/private words/.test(c.run("JSON.stringify(MeridianSystemMap.asks())")), "nothing of what was asked is on the map");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
