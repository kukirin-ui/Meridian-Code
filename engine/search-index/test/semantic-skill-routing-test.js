/* End-to-end runtime & contract checks for semantic Knowledge Tree indexing and ICM consumption. */
"use strict";
const K = require("../../../tools/check/testkit.js");
const fs = require("fs"), path = require("path");
const root = path.resolve(__dirname, "../../..");
let fails = 0;
const ok = (v, name, d) => { console.log((v ? "ok   " : "FAIL ") + name + (!v && d !== undefined ? " | " + JSON.stringify(d).slice(0, 300) : "")); if (!v) fails++; };
const read = p => fs.readFileSync(path.join(root, p), "utf8");

/* 1. Real runtime capability wiring & typed semantic search inside K.app("chat") */
const a = K.app("chat");
const capWired = a.run("typeof MeridianPage.need('search.embedding') === 'object' && MeridianPage.need('search.embedding') === window.MeridianEmbeddingSearch && typeof MeridianEmbeddingSearch.search === 'function'");
ok(capWired === true, "runtime: embedding search is provided via MeridianPage capability 'search.embedding' with typed search()");

(async () => {
const skillSearchRes = JSON.parse(await a.run(
  "(async function () {" +
  "  var __seen = [];" +
  "  MeridianPage.stub('search.embedding', { state: function () { return { ready: true, enabled: true }; }, search: function (q, opt) { __seen.push({ q: q, kind: opt && opt.kind }); return Promise.resolve([{ id: 'skill:vulkan-fix', kind: 'skill', cosine: 0.91 }, { id: 'fix:123', kind: 'fix', cosine: 0.95 }]); } });" +
  "  var hits = await MeridianKnowledge.semanticSearch('vulkan driver crash', { limit: 5 });" +
  "  return JSON.stringify({ seen: __seen, hits: hits });" +
  "})()"
));
ok(skillSearchRes.seen.length === 1 && skillSearchRes.seen[0].kind === "skill" && skillSearchRes.hits.length === 1 && skillSearchRes.hits[0].id === "vulkan-fix",
  "runtime: MeridianKnowledge.semanticSearch calls search.embedding with kind:'skill' and strips skill: prefix while filtering non-skill hits", skillSearchRes);

/* 2. Real manifest & skill-card body verification */
const manifestSource = read("library/tree-link/web/skill-trees.js");
const marker = "const SKILL_TREES = ";
const at = manifestSource.indexOf(marker);
let trees = {};
try { trees = JSON.parse(manifestSource.slice(at + marker.length).replace(/;\s*$/, "")); } catch (e) {}
const all = Object.keys(trees).flatMap(name => (trees[name].skills || []).map(s => ({ ...s, tree: name })));
const missing = all.filter(s => !fs.existsSync(path.join(root, "library/tree-link/web/skills-workspace", s.card)));
ok(at >= 0 && all.length > 0, "generated Knowledge Tree manifest is readable");
ok(all.length > 0 && missing.length === 0, "all indexed Knowledge Tree skill bodies exist");

/* 3. Python vector builder/server & station dependency boundary checks */
const builder = read("engine/search-index/src/main/resources/termux/build_vectors.py");
const server = read("engine/search-index/src/main/resources/termux/vector-search-server.py");
const client = read("engine/search-index/web/embedding-search.js");
const knowledge = read("library/pack/web/meridian-knowledge.js");
const router = read("library/search/web/meridian-cardrouter.js");
const searchStation = JSON.parse(read("engine/search-index/station.json"));
const routerStation = JSON.parse(read("engine/router/station.json"));
const packStation = JSON.parse(read("library/pack/station.json"));
const page = read("kernel/page/web/meridian-page.js");

ok(builder.includes('"skill:" + skill_id') && builder.includes('"kind": "skill"') && builder.includes("skills-workspace"),
  "vector builder embeds namespaced skill IDs and their source Markdown");
ok(server.includes('body.get("kind")') && server.includes('"kind": self.kind(') && server.includes('os.environ["MERIDIAN_REPO"] = str(REPO)'),
  "semantic API preserves card type and accepts a type filter");
ok(!client.includes("W.MeridianKnowledge"),
  "local browser bridge does not depend upward on the knowledge global");
ok(page.includes('"search.embedding": ["engine/search-index"') && client.includes('MeridianPage.provide("search.embedding"') && knowledge.includes('MeridianPage.need("search.embedding")'),
  "embedding search capability declaration matches provider and consumer");
ok(knowledge.includes('kind: "fix"') && knowledge.includes('kind: "skill"') && knowledge.includes("function semanticSearch"),
  "recipe fusion stays fix-only while ICM gets a separate skill retrieval API");
ok(router.includes("semanticSkillHits") && router.includes("selected by semantic similarity"),
  "ICM fuses semantic skill candidates with its lexical ranking");

const stationDir = n => n.includes("/") ? n : (fs.readdirSync(root).map(d => d + "/" + n).find(d => fs.existsSync(path.join(root, d, "station.json"))) || n);
function reaches(from, to, seen = new Set()) {
  if (from === to) return true;
  if (seen.has(from) || !fs.existsSync(path.join(root, from, "station.json"))) return false;
  seen.add(from);
  const st = JSON.parse(read(from + "/station.json"));
  return [...(st.web_after || []), ...(st.after || [])].map(stationDir).some(n => reaches(n, to, seen));
}
ok(!searchStation.web_after.includes("library/pack") && packStation.web_after.includes("kernel/page") &&
   reaches("engine/router", "library/pack") && !routerStation.web_after.includes("engine/search-index"),
  "station order follows the capability boundary: search provider, knowledge library, then ICM");

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
