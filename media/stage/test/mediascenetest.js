/* Media keeps a scene that passed and the next task like it gets it back as a worked example: kept as a learned card, found
   by the Knowledge engine with the other cards. In Parallel's real page (the real learned cards and engine), with a stand-in
   renderer and no library in Core.   node media/stage/test/mediascenetest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 600) : "")); if (!c) fails++; };
const a = K.app("parallel");
a.run(`
  MeridianPage.stub("search.embedding", null);
  window.MeridianRender = {
    sceneOf: function (text) { var m = /\\{[\\s\\S]*\\}/.exec(String(text || "")); try { var s = JSON.parse(m[0]); return s.ops ? { scene: s } : { bad: true, why: "no ops" }; } catch (e) { return { bad: true, why: "bad JSON" }; } },
    render: function (scene) { return scene && scene.ops && scene.ops.length ? { ok: true, png: "fake", note: "painted", frames: [scene], code: "" } : { ok: false, why: "nothing to paint" }; },
    checkAgainst: function (ask, scene) { var good = /red/.test(ask) && scene.ops.some(function (o) { return o.fill && o.fill[0] > 180; }); return { ok: good, why: good ? "" : "not a matching red scene" }; }
  };
  var GOT = [], MORE_OPS = "";
  function draw(ask) {
    var fill = /red/.test(ask) ? "[220,60,50]" : "[50,50,220]";
    return MeridianMedia.solve("image", ask, { model: function (q, cards) { GOT.push(String(cards.text || "")); return { ok: true, text: 'SCENE:\\n{"w":96,"h":96,"ops":[{"op":"disc","x":48,"y":48,"r":28,"fill":' + fill + '}]' + MORE_OPS + '}\\nCODE:\\n\\nDRAW:\\nNONE' }; } });
  }`);
const J = (code) => JSON.parse(a.run("JSON.stringify(" + code + ")"));
const draw = async (ask) => { await a.run(`draw(${JSON.stringify(ask)}).then(function (d) { D = d; })`); return a.run("D.rendered"); };
(async () => {
  ok(await draw("draw a red circle") === true, "a pass is painted");
  let kept = J("MeridianLearn.all()").filter((c) => c.category === "media");
  ok(kept.length === 1 && /^SCENE:\n\{.*"op":"disc"/.test(kept[0].method) && /red circle/.test(kept[0].title), "and its scene is kept as a learned card with the task's words", kept);
  ok(await draw("draw a blue square") === false && J("MeridianLearn.all()").filter((c) => c.category === "media").length === 1, "a scene that fails its check is not kept");
  await draw("draw another red circle");
  ok(J("GOT")[0] === "" && /"fill":\[220,60,50\]/.test(J("GOT")[2]), "the next task like it gets the scene, whole, with its cards", J("GOT"));
  a.run('MORE_OPS = \',"note":"\' + new Array(3000).join("x") + \'"\';'); await draw("draw a red banner with a very long story");
  ok(!J("MeridianLearn.all()").some((c) => /long story/.test(c.title)), "a scene too long to go beside a question is not kept: half of one paints nothing");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
