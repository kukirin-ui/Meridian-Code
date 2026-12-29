/* A mixture of experts larger than the memory a model gets is worked out by the processor, and what the owner set himself counts first
   (preset-from-page.js).   node engine/port-preset/test/moepresettest.js */
"use strict";
const K = require("../../../tools/check/testkit.js"), a = K.app("chat"); let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 500) : "")); if (!c) fails++; };
const of = (port, bytes, experts, tune) => { const t = a.run("MeridianPreset.forModel(" + port + "," + JSON.stringify({ id: "x", name: "x", file: "/data/data/com.termux/files/home/models/x.gguf", bytes, meta: { experts, expertsUsed: 16, layers: 28 }, tune }) + ")"), o = {}; t.replace(/(\w+)='([^']*)'/g, (m, k, v) => { o[k] = v; }); return o; };
let p = of(8080, 8.5e9, 160, {});
ok(p.BUILD === "moe" && p.NGL === "0" && /--poll 100/.test(p.ARGS) && /-lm mmap/.test(p.ARGS), "MiniCPM on 8080: the engine for large mixtures, no layer on the graphics chip, mapped, threads awake", p);
p = of(8080, 8.5e9, 160, { backend: "gpu", ngl: 40 }); ok(p.NGL === "40" && !/--poll/.test(p.ARGS), "the owner's own choice stays", p);
p = of(8081, 1.5e9, 32, {}); ok(p.NGL !== "0" && p.BUILD === "gpu", "a small mixture stays on the graphics chip", p);
p = of(8081, 8.5e9, 0, {}); ok(p.NGL !== "0", "a dense model is not touched by the rule", p);
p = of(8080, 8.5e9, 160, { poll: "20" }); ok((p.ARGS.match(/--poll/g) || []).length <= 1, "never two waiting times", p);
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
