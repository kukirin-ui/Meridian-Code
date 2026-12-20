/* Media keeps a proven scene (its JSON) and reads it back as the worked example (GROK-B Step 1).
   Goes through MeridianMedia.solve with stand-in renderer and library.
   node media/stage/test/mediascenetest.js
*/
"use strict";
const path = require("path");
let fails = 0;
const ok = (c, n) => { console.log((c ? "ok  " : "FAIL ") + n); if (!c) fails++; };

globalThis.window = globalThis;
const cards = [];
globalThis.MeridianLibrary = {
  put: function (c) { cards.push(c); return { ok: true, id: "s" + cards.length }; },
  search: function (q, opts) {
    var first = String(q || "").split(" ")[0].toLowerCase();
    return { hits: cards.filter(function (c) {
      return c.kind === "scene" && (String(c.text || "").toLowerCase().indexOf(first) >= 0 || String(c.scene || "").toLowerCase().indexOf(first) >= 0);
    }).slice(0, (opts && opts.limit) || 2) };
  }
};

/* stand-in renderer */
globalThis.MeridianRender = {
  sceneOf: function (text) {
    try {
      var m = /\{[\s\S]*\}/.exec(String(text || ""));
      if (!m) return { bad: true, why: "no JSON" };
      var scene = JSON.parse(m[0]);
      if (!scene.ops) return { bad: true, why: "no ops" };
      return { scene: scene };
    } catch (e) { return { bad: true, why: "bad JSON" }; }
  },
  render: function (scene) {
    if (!scene || !scene.ops || !scene.ops.length) return { ok: false, why: "nothing to paint" };
    return { ok: true, png: "fake", note: "painted", frames: [scene], code: "" };
  },
  checkAgainst: function (ask, scene, painted) {
    var isRed = /red/.test(String(ask || "").toLowerCase());
    var hasRed = scene && scene.ops && scene.ops.some(function (o) { return o.fill && o.fill[0] > 180; });
    return { ok: isRed && hasRed, why: !(isRed && hasRed) ? "not a matching red scene" : "" };
  }
};

require(path.join(__dirname, "..", "web", "meridian-media.js"));
const M = globalThis.MeridianMedia;

function modelFor(ask) {
  if (/red/.test(ask)) {
    return { ok: true, text: 'SCENE:\n{"w":96,"h":96,"bg":[12,12,14],"ops":[{"op":"disc","x":48,"y":48,"r":28,"fill":[220,60,50]}]}\nCODE:\n\nDRAW:\nNONE' };
  }
  return { ok: true, text: 'SCENE:\n{"w":96,"h":96,"bg":[12,12,14],"ops":[{"op":"rect","x":10,"y":10,"w":20,"h":20,"fill":[50,50,220]}]}\nCODE:\n\nDRAW:\nNONE' };
}

M.solve("image", "draw a red circle", { model: function (a) { return modelFor(a); } }).then(function (drawn) {
  ok(drawn.rendered === true, "pass is rendered");
  ok(cards.length === 1 && cards[0].kind === "scene", "a pass becomes one scene card");
  ok(cards[0].scene && cards[0].scene.indexOf('"op":"disc"') >= 0, "card stores the scene JSON");
  ok(cards[0].text.indexOf("red circle") >= 0, "card keeps the ask for search");

  return M.solve("image", "draw a blue square", { model: function (a) { return modelFor(a); } });
}).then(function (drawn) {
  ok(drawn.rendered === false, "fail is not rendered (check failed)");
  ok(cards.length === 1, "a failure is not a card");

  return M.solve("image", "another red circle", { model: function (a) { return modelFor(a); } });
}).then(function () {
  var found = MeridianLibrary.search("red circle", { kinds: ["scene"], limit: 2 });
  ok(found.hits.length >= 1 && found.hits[0].scene.indexOf('"fill":[220,60,50]') >= 0, "next similar request finds the stored JSON");
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
}).catch(function (e) { console.error(e); process.exit(1); });
