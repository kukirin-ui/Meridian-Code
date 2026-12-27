/* What Meridian does (the system map): a list a person reads, the same eleven things in every app; an ask says who asked whom about
   what and how it ended, work in the other apps is Core's record, a part nobody looked at is never called fine, and every
   button leads to a page that exists.   node tools/check/test_stations.js front/shell */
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
  const r = JSON.parse(app[a].run("JSON.stringify(MeridianSystemMap.rows())")), h = app[a].run("MeridianSystemMap.html()");
  ok(r.map((x) => x.id).sort().join() === names.slice().sort().join() && r.every((x) => x.title !== x.id && x.good && x.title.length < 28), a + ": everything Meridian can do is on the list, in plain words", r.map((x) => x.title));
  ok((h.match(/data-msm-row=/g) || []).length === names.length && !/undefined|\[object/.test(h), a + ": one line each");
  ok(/data-sysmap|homeTile\("sysmap"/.test(fs.readFileSync(path.join(ROOT, "front", a, "web", { chat: "chat-front-chat.js", core: "core-page.js" }[a] || "index.html"), "utf8")), a + ": its own page has a way to it");
}
const alone = JSON.parse(app.gaming.run("JSON.stringify(MeridianSystemMap.rows())"));
ok(alone.every((x) => x.dot !== "ok") && /Core does not answer/.test(app.gaming.run("MeridianSystemMap.html()")), "without Core it says once that nothing is known, and calls nothing ready", alone.map((x) => x.word));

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
  const read = () => ({ now: JSON.parse(c.run("JSON.stringify(MeridianSystemMap.now())")), row: (id) => JSON.parse(c.run("JSON.stringify(MeridianSystemMap.rows())")).find((x) => x.id === id), html: (id) => c.run("MeridianSystemMap.show(" + JSON.stringify(id) + "), MeridianSystemMap.html()") });
  let r = read(), ask = r.now.find((x) => x.to === "Knows and remembers");
  ok(ask && ask.on && ask.from === "Repairs code" && /what the library knows about a question/.test(ask.what) && r.row("knowledge").word === "Working", "while an ask runs it says who asks whom, and about what", r.now);
  ok(r.now.some((x) => x.on && x.from === "Parallel" && /fixer on port 8080/.test(x.what)) && r.row("models").word === "Working" && r.row("run").word !== "Working", "work in another app is what Core records as running, and only that", r.now);
  ok(/Port 8081 has no model/.test(r.html("models")), "a part that is out says why, in the Board's words");
  c.run("window.__go({})"); await new Promise((f) => setTimeout(f, 30));
  c.run("window.__q = MeridianEngines.ask('knowledge', 'choose', {}, { from: 'coder' })"); await new Promise((f) => setTimeout(f, 30));
  r = read();
  ok(r.now.some((x) => !x.on && !x.bad && x.from === "Repairs code" && / ?m?s$/.test(x.end)) && r.now.some((x) => x.bad && x.from === "Writes programs" && /the store is locked/.test(x.end)) && r.row("knowledge").word === "Failed last time", "an ask that ended says how long it took, a failed one why", r.now);
  ok(!/private words/.test(JSON.stringify(r.now) + r.html("knowledge")) && !/private words/.test(c.run("JSON.stringify(MeridianSystemMap.asks())")), "nothing of what was asked is on it");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
