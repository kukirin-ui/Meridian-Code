/* End-to-end contract checks for semantic Knowledge Tree indexing and ICM consumption. */
"use strict";
const fs = require("fs"), path = require("path");
const root = path.resolve(__dirname, "../../..");
let fails = 0;
const ok = (v, name) => { console.log((v ? "ok   " : "FAIL ") + name); if (!v) fails++; };
const read = p => fs.readFileSync(path.join(root, p), "utf8");
const manifestSource = read("library/tree-link/web/skill-trees.js");
const marker = "const SKILL_TREES = ";
const at = manifestSource.indexOf(marker);
let trees = {};
try { trees = JSON.parse(manifestSource.slice(at + marker.length).replace(/;\s*$/, "")); } catch (e) {}
const all = Object.keys(trees).flatMap(name => (trees[name].skills || []).map(s => ({ ...s, tree: name })));
const builder = read("engine/search-index/src/main/resources/termux/build_vectors.py");
const server = read("engine/search-index/src/main/resources/termux/vector-search-server.py");
const client = read("engine/search-index/web/embedding-search.js");
const knowledge = read("library/pack/web/meridian-knowledge.js");
const router = read("engine/router/web/meridian-router.js");
const searchStation = JSON.parse(read("engine/search-index/station.json"));
const routerStation = JSON.parse(read("engine/router/station.json"));
const packStation = JSON.parse(read("library/pack/station.json"));
const page = read("kernel/page/web/meridian-page.js");
const missing = all.filter(s => !fs.existsSync(path.join(root, "library/tree-link/web/skills-workspace", s.card)));
ok(at >= 0 && all.length > 0, "generated Knowledge Tree manifest is readable");
ok(all.length > 0 && missing.length === 0, "all indexed Knowledge Tree skill bodies exist");
ok(builder.includes('"skill:" + skill_id') && builder.includes('"kind": "skill"') && builder.includes("skills-workspace"),
  "vector builder embeds namespaced skill IDs and their source Markdown");
ok(server.includes('body.get("kind")') && server.includes('"kind": self.kind(') && server.includes('os.environ["MERIDIAN_REPO"] = str(REPO)'),
  "semantic API preserves card type and accepts a type filter");
ok(client.includes("function search(query, opt)") && client.includes("search: search") && !client.includes("W.MeridianKnowledge"),
  "local browser bridge exposes typed search without depending upward on the knowledge global");
ok(page.includes('"search.embedding": ["engine/search-index"') && client.includes('MeridianPage.provide("search.embedding"') &&
   knowledge.includes('MeridianPage.need("search.embedding")'),
  "embedding search is handed from the engine to the library through the declared page capability");
ok(knowledge.includes('kind: "fix"') && knowledge.includes('kind: "skill"') && knowledge.includes("function semanticSearch"),
  "recipe fusion stays fix-only while ICM gets a separate skill retrieval API");
ok(router.includes("semanticSkillHits") && router.includes("selected by semantic similarity"),
  "ICM fuses semantic skill candidates with its lexical ranking");
/* the router runs after the pack when its web_after or its after reaches it (tools/check/jsdeps.py --declare leaves out a
   station its after already reaches) */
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
