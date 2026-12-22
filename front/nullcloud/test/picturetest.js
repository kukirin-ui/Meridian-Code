/* NullCloud's pictures: a page's own headings as its outline, and how a written draft's sections stand on their sources.
   Its reading is a run on the work steps.   node tools/check/test_stations.js front/nullcloud */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 600) : "")); if (!c) fails++; };
const a = K.app("nullcloud"), j = (s) => JSON.parse(a.run("JSON.stringify(" + s + ")"));
let d = j("MeridianDiagram.fromText('Intro\\n\\n## Mission\\nLaunched in 1977.\\n\\n### Power\\nThree RTGs.\\n\\nThey fade.\\n## End\\n```\\n## not a heading\\n```', { title: 'Voyager', path: 'https://x' })");
ok(d.entities.map((e) => e.depth + e.label).join("|") === "0Voyager|1Mission|2Power|1End" && /2 paragraphs/.test(d.entities[2].sub[0].s) && d.entities[2].evidence[0].line === 6, "the outline is the page's own headings, each with its line and what stands under it", d.entities);
d = j("MeridianDiagram.fromText('just words', { title: 'x' })"); ok(!d.entities.length && /no headings/.test(d.limits[0]), "a text with no heading has no outline, and it is said");
d = j("NcStudio.picture()"); ok(!d.entities.length && /research list is empty/.test(d.limits[0]), "no sources: nothing is drawn", d);
a.run("NcStudio.state().research; localStorage");
const studio = require("fs").readFileSync(K.web("nullcloud-studio.js"), "utf8");
ok(/case "diagram": if \(W\.MeridianDiagram\) W\.MeridianDiagram\.open\(picture\(\)\)/.test(studio), "the Studio's button opens it");

(async () => {
  /* a draft really planned and written by the Studio, its model a stand-in */
  a.run("window.__n = 0; llmStream = async function () { __n++; return { ok: true, text: __n === 1 ? '## Launch: when\\n## Power: how' : __n === 2 ? 'It was launched in 1977 from Florida [1][2]. This sentence rests on nothing at all here.' : 'Three generators feed it all the time [1].' }; }; pickRoute = function () { return { via: 'family', ctx: 8192 }; };"
    + "MeridianMind = { available: function () { return true; }, helperOn: function () { return true; }, mirror: function () { return {}; }, query: function () { return { hits: [{ title: 'NASA', url: 'https://nasa.gov/v', text: 'Launched in 1977' }, { title: 'ESA', url: 'https://esa.int/v', text: 'Launched in 1977' }, { title: 'Blog', url: 'https://blog.x/v', text: 'Unused' }] }; }, putDoc: function () { return { ok: true, id: 'd1' }; }, arm: function () {}, reward: function () {}, outcome: function () {} };");
  const pl = await a.run("NcStudio.plan('Voyager', 'report')"); const wr = pl && pl.ok ? await a.run("NcStudio.write()") : null;
  ok(wr && wr.ok, "the Studio planned and wrote the draft", [pl, wr]);
  d = j("NcStudio.picture()"); const e = (l) => d.entities.find((x) => x.label.indexOf(l) === 0) || {};
  ok(e("Launch").state === "waiting" && /2 sources cited/.test(e("Launch").sub[0].s) && /1 sentence without a source/.test(e("Launch").sub[1].s) && e("Power").state === "done", "a section says which sources it cites and what it says without one", d.entities.map((x) => [x.label, x.state, x.sub]));
  ok(e("Not cited").state === "waiting" && d.entities[d.entities.length - 1].label === "[3] Blog" && /not that the source supports it/.test(d.limits[0]), "a source nothing cites is shown as that, and a citation is not called a proof", d.entities.map((x) => x.label));
  const run = j("MeridianSteps.runs()").filter((r) => r.engine === "Studio");
  ok(run.length === 2 && run[0].ok && /^Write: Voyager/.test(run[0].title) && run[0].steps.length > 0 && /^Plan: Voyager/.test(run[1].title), "planning and writing are runs on the work steps", run.map((r) => [r.title, r.ok, r.steps.length]));
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
