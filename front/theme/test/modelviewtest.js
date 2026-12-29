/* The models, drawn (meridian-modelview.js): what the picture says is what was measured, and a tap answers. node front/theme/test/modelviewtest.js */
"use strict";
const fs = require("fs"), path = require("path"), assert = require("assert");
const src = fs.readFileSync(path.join(__dirname, "../web/meridian-modelview.js"), "utf8"), W = {};
new Function("window", src)(W);
const V = W.MeridianModelView;
let n = 0; const ok = (what, f) => { f(); n++; console.log("  ok  " + what); };
const mem = { totalMb: 11000, freeMb: 6000, ports: [{ port: 8080, model: "MiniCPM5-15B-A2.5B-Q4_K_M.gguf", ownMb: 2400, heldMb: 5600 }, { port: 8084, model: "Qwen3-Embedding-0.6B-Q8_0.gguf", ownMb: 100, heldMb: 400 }, { port: 8081, model: "x" }] };
ok("the layers and the free part are the whole memory", () => {
  const L = V.layers(mem), sum = L.all.reduce((a, l) => a + l.mb, 0) + L.open;
  assert(Math.abs(sum - 11000) < 1); assert.strictEqual(L.open, 6000 - 3200 - 300); assert.deepStrictEqual(L.all.map((l) => l.id), ["rest", "8080", "8084"], "a server that holds nothing is not drawn");
});
ok("no reading, no picture", () => { assert.strictEqual(V.layers({ totalMb: -1 }), null); assert(/not read yet/.test(V.html("a", { memory: {} }))); });
ok("a model keeps its colour, whatever else is shown", () => {
  assert.deepStrictEqual(["MiniCPM5-15B-A2.5B", "gpt-oss-20b", "Qwen3.6-35B-A3B", "Qwen3.5-4B-MTP", "Qwen3.5-0.8B", "Qwen3-Embedding-0.6B", "Qwen3.5-14B"].map(V.slot), [1, 2, 3, 4, 0, 0, 0]);
  assert.strictEqual(V.name("/x/Qwen3.5-4B-MTP-Q4_K_M.gguf"), "Qwen3.5-4B"); assert.strictEqual(V.name("gpt-oss-20b-MXFP4.gguf"), "gpt-oss-20b"); assert.strictEqual(V.name("Qwen3.6-35B-A3B-UD-Q4_K_M.gguf"), "Qwen3.6-35B-A3B");
});
const answers = [{ at: 1, port: 8080, model: "MiniCPM5-15B", app: "chat", tps: 17, wrote: 100 }, { at: 2, port: 8081, model: "Qwen3.5-4B", app: "parallel", tps: 14, wrote: 50, pps: 150 }, { at: 3, port: 8080, model: "MiniCPM5-15B", app: "chat", tps: 8.5, wrote: 100 }];
ok("a point for every answer, the average by tokens over time", () => {
  V._s.b = undefined; delete V._s.b; V.html("b", { answers }); V._s.b.tab = "speed"; const h = V.html("b", { answers });
  assert.strictEqual((h.match(/class="mv-p"/g) || []).length, 3); assert(h.includes("8.5 now \u00b7 11.3 average"), "200 tokens in 5.9 + 11.8 seconds"); assert(h.includes("14.0 now"));
});
ok("the touched answer says what it was, and names are escaped", () => {
  V._s.b.at = 1; assert(/Qwen3.5-4B: 14.0 tokens a second, 50 written, read at 150 \u00b7 Parallel/.test(V.html("b", { answers })));
  V._s.b.at = -1; assert(!V.html("b", { answers: [{ tps: 9, wrote: 20, model: "<img src=x>", at: 1 }] }).includes("<img"));
});
ok("broken numbers draw nothing broken", () => { const h = V.html("b", { answers: [null, { tps: "x" }, { tps: 5, wrote: 0, model: "m" }] }); assert(!/NaN|Infinity|undefined/.test(h)); });
console.log("\n" + n + " checks, 0 failed");
