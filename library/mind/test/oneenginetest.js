/* one engine (2026-12-13): the pages search and sample nothing themselves. MeridianMind.search asks Core's one search
   (mind.query) and MeridianMind.rank asks Core's one Thompson sampling (mind.rank, kernel/bandit); Chat's knowledge
   answer and NullCloud's Studio keep no arms of their own. node tools/check/test_stations.js library/mind */
"use strict";
const fs = require("fs"), path = require("path");
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const R = (p) => fs.readFileSync(path.join(__dirname, "..", "..", "..", p), "utf8");
const a = K.app("chat");
a.run(`window.__calls = []; window.MeridianData = { mind: function (op, js) { var a = JSON.parse(js); window.__calls.push(op + " " + js);
  if (op === "query") return JSON.stringify({ ok: true, hits: [ { id: "card-1", kind: "card", title: "Vulkan offload on Xclipse", text: "Put all layers on the GPU with -ngl 99", trust: "VERIFIED", score: 7.5 },
    { id: "doc-9", kind: "doc", title: "a document", text: "long text", trust: "SOURCE", score: 9 },
    { id: "fix-2", kind: "fix", title: "Fewer threads", text: "Use 4 threads with the GPU", trust: "OBSERVED", score: 3.1 } ] });
  if (op === "rank") return JSON.stringify({ ok: true, ranked: a.actions.slice().reverse().map(function (x, i) { return { action: x, p: 0.9 - i * 0.2, mean: 0.5, n: 3 }; }) });
  return "{}"; }, mirrorIndex: function () { return "null"; } };`);
const hits = a.run("JSON.stringify(MeridianMind.search('vulkan gpu layers on xclipse', 5))");
const H = JSON.parse(hits);
ok(/^query /.test(a.run("window.__calls[0]")), "search asks Core's one search (mind.query)");
ok(H.length === 2 && H[0].card.id === "card-1" && H[1].card.id === "fix-2", "the hot knowledge only: documents are left to query()", hits);
ok(H[0].score === 7.5 && H[0].hit > 0.5 && H[1].hit < H[0].hit, "Core's score, and the share of the message's words each card holds", hits);
const r = JSON.parse(a.run("JSON.stringify(MeridianMind.rank(['search:ddg', 'search:brave'], 'x', [1, 2]))"));
ok(r && r[0].action === "search:brave" && /^rank \{"actions":\["search:ddg","search:brave"\],"ctx":"x","prior":\[1,2\]\}$/.test(a.run("window.__calls[window.__calls.length - 1]")), "rank asks Core's sampling (mind.rank) and returns its order", JSON.stringify(r));
a.run("window.MeridianData = undefined");
ok(a.run("JSON.stringify(MeridianMind.search('x'))") === "[]" && a.run("MeridianMind.rank(['a'])") === null, "without Core: no hits, no order (the callers fall back to their plain order)");
const mind = R("library/mind/web/meridian-mind.js"), cog = R("agent/turn/web/cognitive.js"), nc = R("front/nullcloud/web/nullcloud-studio.js");
ok(!/k1 = 1\.2|function build\(|Math\.log\(1 \+/.test(mind), "the Mind page keeps no BM25 of its own");
ok(!/gammaS|betaS|kanswer\.v1/.test(cog) && /Mm\.rank\(\["kanswer"\], key, \[1, 2\]\)/.test(cog), "Chat's knowledge answer: Core samples its arm; no page arm, no page sampler");
ok(!/function gamma\(|function sample\(|S\.arms\[/.test(nc) && /MeridianMind\.rank\(keys\)/.test(nc), "NullCloud's Studio: Core orders the providers and extraction rules; no page arm, no page sampler");
const S = R("library/search/src/main/java/meridian/library/search/Search.java"), T = R("kernel/text/src/main/java/meridian/kernel/text/Text.java");
ok(/Text\.bm25Term\(Index\.WEIGHTS\[f\], tf, idf, d\.len\[f\], ix\.avg\[f\]\)/.test(S) && /Text\.bm25Idf\(df, N\)/.test(S) && !/v \+= Index\.WEIGHTS\[f\] \* idf/.test(S) && /bm25Term\(1, f, bm25Idf/.test(T), "library/search and kernel/text share the one BM25 (Text.bm25Term)");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
