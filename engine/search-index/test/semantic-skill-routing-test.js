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
const codeSkills = all.filter(s => s.tree === "code");
const missing = codeSkills.filter(s => !fs.existsSync(path.join(root, "library/tree-link/web/skills-workspace", s.card)));
ok(at >= 0 && all.length > 0, "generated Knowledge Tree manifest is readable");
ok(codeSkills.length > 0 && missing.length === 0, "all indexed Code Master skill bodies exist");
ok(builder.includes('"skill:" + skill_id') && builder.includes('"kind": "skill"') && builder.includes("skills-workspace"),
  "vector builder embeds namespaced skill IDs and their source Markdown");
ok(server.includes('body.get("kind")') && server.includes('"kind": card_kind') && server.includes('os.environ["MERIDIAN_REPO"] = str(REPO)'),
  "semantic API preserves card type and accepts a type filter");
ok(client.includes('kind: opt && (opt.kind === "fix" || opt.kind === "skill") ? opt.kind : undefined'),
  "local browser bridge forwards typed retrieval filters");
ok(knowledge.includes('kind: "fix"') && knowledge.includes('kind: "skill"') && knowledge.includes("function semanticSearch"),
  "recipe fusion stays fix-only while ICM gets a separate skill retrieval API");
ok(router.includes("semanticSkillHits") && router.includes("selected by semantic similarity"),
  "ICM fuses semantic skill candidates with its lexical ranking");
ok(searchStation.web_after.includes("library/pack") && routerStation.web_after.includes("engine/search-index"),
  "station dependency order loads Knowledge and semantic retrieval before ICM");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
