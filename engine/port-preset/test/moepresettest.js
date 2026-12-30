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
/* a model just put in the list: nobody has read its file yet (the owner's 35B, 30 December) */
const raw = (file, bytes) => a.run("MeridianPreset.forModel(8080," + JSON.stringify({ id: "y", name: "y", file: "/data/data/com.termux/files/home/models/" + file, bytes, tune: {} }) + ")");
ok(/NGL='0'/.test(raw("Qwen3.6-35B-A3B-UD-Q4_K_M.gguf", 21e9)) && /-lm mmap/.test(raw("gpt-oss-20b-Q4_K_M.gguf", 11e9)), "a large mixture is known by its name until its file is read", raw("Qwen3.6-35B-A3B-UD-Q4_K_M.gguf", 21e9));
ok(!/NGL='0'/.test(raw("Qwen3.5-14B-Q4_K_M.gguf", 9e9)), "a dense model is not taken for one");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
