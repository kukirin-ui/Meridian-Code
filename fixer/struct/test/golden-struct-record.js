/* Writes src/test/resources/golden-struct.json anew from the page's meridian-struct.js: what native/retrieval (Rust) is held to. Not a test: run it only
   when a change is meant to change the answers, and give the reason in the commit.   node fixer/struct/test/golden-struct-record.js [--write] */
"use strict";
const fs = require("fs"), path = require("path"), K = require("../../../tools/check/testkit.js"), D = path.join(__dirname, "../src/test/resources");
globalThis.window = globalThis; require(K.web("meridian-struct.js"));
const S = globalThis.MeridianStruct, c = JSON.parse(fs.readFileSync(path.join(D, "cases.json"), "utf8")), old = JSON.parse(fs.readFileSync(path.join(D, "golden-struct.json"), "utf8"));
const proven = c.cards.filter((x) => x.proven === true), q = c.queries, g = Object.assign({}, old);
g.abstract = q.map((x) => S.abstract(x)).concat(c.cards.slice(0, old.abstract.length - q.length).map((x) => S.abstract(x.wrong)));
g.rank = q.map((x) => S.rankCards(x, c.cards).map((r) => [r.card.id, r.score, r.evidence.shape, r.evidence.tfidf, r.evidence.bm25]));
g.top = q.map((x) => S.topSimilar(x, proven, 2).map((r) => r.card.id));
g.sim = []; for (let i = 0; i + 1 < q.length; i += 2) g.sim.push(S.similarity(q[i], q[i + 1]));
g.templates = S.mineTemplates(c.cards).map((t) => [t.id, t.template, t.covered, t.confidence]);
for (const k of ["abstract", "rank", "top", "sim", "templates"]) console.log(k + ": " + g[k].filter((x, i) => JSON.stringify(x) !== JSON.stringify(old[k][i])).length + " of " + g[k].length + " differ" + (g[k].length !== old[k].length ? " (was " + old[k].length + ")" : ""));
if (process.argv.includes("--write")) fs.writeFileSync(path.join(D, "golden-struct.json"), JSON.stringify(g));
