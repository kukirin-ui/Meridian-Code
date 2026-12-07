/* Runs the old knowledge engine (meridian-knowledge.js) over many questions and writes what it answers, so the Java
   stations can be held to the same answers. node golden.js <meridian-knowledge.js> <knowledge-pack.json> <queries.txt> */
"use strict";
const fs = require("fs"), crypto = require("crypto"), vm = require("vm");
const [eng, packPath, qPath] = process.argv.slice(2);
const pack = JSON.parse(fs.readFileSync(packPath, "utf8"));
const W = { MERIDIAN_KNOWLEDGE_DATA: pack };
W.window = W;
vm.createContext(W);
vm.runInContext(fs.readFileSync(eng, "utf8"), W, { filename: "meridian-knowledge.js" });
const K = W.MeridianKnowledge;
const sha = (s) => crypto.createHash("sha256").update(s, "utf8").digest("hex").slice(0, 16);
const qs = fs.readFileSync(qPath, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
for (const q of qs) {
  const o = { q };
  o.search = K.search(q, {}).map((h) => [h.card.id, h.score, h.rank]);
  o.fix = K.search(q, { kinds: ["fix"], k: 10, minScore: 14, minCover: 0.55, app: "chat" }).map((h) => [h.card.id, h.score, h.rank]);
  o.gaming = K.search(q, { app: "gaming", helper: "localai" }).map((h) => h.card.id);
  o.route = K.route(q, { app: "parallel" });
  o.task = K.isTask(q);
  o.model = [0, 1.5, 3, 7, 14].map((b) => { const f = K.forModel(q, b, { app: "chat" }); return [f.used.join(","), f.helper, sha(f.text)]; });
  o.brief = (() => { const f = K.forModel(q, 3, { app: "parallel", brief: false, chars: 1200 }); return [f.used.join(","), sha(f.text)]; })();
  process.stdout.write(JSON.stringify(o) + "\n");
}
