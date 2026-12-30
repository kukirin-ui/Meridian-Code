/* Auto-tweak, the speed test, the thread sweep and the search model's test on Chat's real page with Core's real optimizer
   (native/tune). Termux is stood in for by a phone whose speeds are known: it reads the llama-bench line it is given and
   prints what llama-bench would.   node engine/bench-runner/test/optimizertest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, d) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && d ? " | " + d : "")); if (!c) fails++; };
const a = K.app("chat");
a.ctx.setTimeout = (f) => { setImmediate(f); return 1; };
const S = { scripts: [], benches: 0, rows: 0, stopAt: 0, gpuFails: false, asked: [], refuse: false };
a.ctx.__core = (m, js) => {
  const q = JSON.parse(js);
  if (m === "engine.tune") return JSON.stringify(K.core("tune", q));
  if (m === "engine.room") { S.asked.push(q); return JSON.stringify({ ok: true, ctx: S.room ? S.room.ctx : 0, ctk: S.room ? S.room.ctk : q.ctk, status: "FIT" }); }
  return "";
};
/* the stand-in phone: the GPU reads fast, but with flash attention and a long chat 8 times slower; the CPU is slow */
function speed(o, t, mask, ub, fa, d, reads) {
  const gpu = Number(o["-ngl"]) >= 30, cores = mask ? mask.toString(2).replace(/0/g, "").length : 10, over = t > cores ? 0.4 : 1;
  if (!gpu) return (reads ? 15 * t : Math.min(3 * t, 9) * (t > 6 ? 0.5 : 1)) * over * (d ? 0.8 : 1);
  return (reads ? 900 * (ub > 256 ? 0.8 : 1) * (fa && d ? 0.125 : 1) : 24 * (t === 4 ? 1.1 : 1) * (mask === 0x3c0 ? 1.1 : 1)) * (d ? 0.8 : 1) * over;
}
function bench(line) {
  const w = line.trim().split(/\s+/), o = {}; for (let i = 0; i < w.length; i += 2) o[w[i]] = w[i + 1];
  const L = (k, or) => (o[k] ? o[k].split(",").map(Number) : [or]), out = [];
  S.benches++; S.last = o;
  if (S.gpuFails && Number(o["-ngl"]) > 0) return "ERR|error: failed to load model\nTIME|2";
  for (const fa of L("-fa", 0)) for (const b of L("-b", 2048)) for (const ub of L("-ub", 512)) for (const t of L("-t", 4)) for (const c of (o["-C"] || "0x0").split(",")) for (const poll of L("--poll", 50)) for (const d of L("-d", 0))
    for (const [k, reads] of [["-p", true], ["-n", false]]) if (Number(o[k])) { S.rows++; const v = speed(o, t, parseInt(c, 16), ub, fa, d, reads); out.push(JSON.stringify({ n_batch: b, n_ubatch: ub, n_threads: t, cpu_mask: c.toLowerCase(), poll, flash_attn: fa, n_prompt: reads ? Number(o[k]) : 0, n_gen: reads ? 0 : Number(o[k]), n_depth: d, avg_ts: v, stddev_ts: v * 0.004, samples_ts: Array(Number(o["-r"] || 1)).fill(v) })); }
  return out.join("\n") + "\nTIME|5\nAT_END";
}
a.ctx.__termux = (sc) => {
  S.scripts.push(sc);
  if (S.refuse) return { ok: false, out: "Termux is closed" };
  if (/BENCH yes/.test(sc)) return { ok: true, out: "BENCH yes\nBUILD|11000\nDEV|Vulkan0: Samsung Xclipse 960\nGPU|Samsung Xclipse 960" };
  const m = /"\$LB" -m "\$F" (.*?) -o jsonl/.exec(sc);
  if (!m) return { ok: true, out: "OK" };
  if (S.stopAt && S.benches + 1 >= S.stopAt) { S.stopAt = 0; a.run("MeridianAutoTune.stop()"); return { ok: false, out: "" }; }
  if (S.dieAt && S.benches + 1 >= S.dieAt) { S.dieAt = 0; return { ok: false, out: "Termux is closed" }; }
  return { ok: true, out: bench(m[1]) };
};
a.run(`window.MeridianLive = null;
  window.MeridianData = Object.assign(window.MeridianData || {}, { call: function (m, js) { return __core(m, js); } });
  window.termuxRun = function (sc) { return Promise.resolve(__termux(String(sc))); };
  window.termuxFree = function () { return true; };
  window.MeridianTelemetry = { now: function () { return { cpu: 35, memAvail: 8000000, memTotal: 12000000 }; }, fresh: function () { return { cpu: 35 }; }, want: function () {}, on: function () {}, next: function (f) { f(null); },
    clocks: function () { return { gpu: null, cpu: [{ ids: [0,1,2,3,4,5], hw: 2760, limit: 2760 }, { ids: [6,7,8], hw: 3260, limit: 3260 }, { ids: [9], hw: 3800, limit: 3800 }] }; } };
  window.MeridianPlatform = { props: function () { return { "ro.soc.model": "s5e9965" }; }, features: function () { return "asimd"; } };
  window.MeridianBenchCard = { put: function (r) { __cards.push(r); return Promise.resolve({ ok: true }); }, read: function () { return []; } }; window.__cards = [];
  X.mesh.models = [{ id: "m1", name: "Qwen 4B", file: "/m/Qwen3.5-4B-Q4_K_M.gguf", bytes: 2.7e9, meta: { layers: 32, trainCtx: 32768 }, tune: { backend: "cpu", threads: "4" } }];
  window.M = X.mesh.models[0]; X.mesh.loaded = "";`);
const run = (code) => { a.ctx.__p = null; a.run("window.__p = Promise.resolve(" + code + ")"); return a.run("__p"); };
(async function () {
  /* ---- Auto-tweak */
  await run("MeridianAutoTune.start(M, false, function () {})");
  let msg = a.run("MeridianAutoTune.state().msg"), c = JSON.parse(a.run("JSON.stringify(X.autotune.cands.m1)"));
  ok(/^Done/.test(msg) && c.list[0].set.backend === "gpu" && c.list[0].set.fa === "off", "the GPU without flash attention wins (with it, a long chat reads 8 times slower)", msg + JSON.stringify(c.list[0].set));
  ok(String(c.list[0].set.cores) === "6-9" && c.list[0].set.threads === 4, "and on the four cores that serve it best", JSON.stringify(c.list[0].set));
  ok(S.benches <= 14 && S.rows >= 5 * S.benches, "one load measures many settings", S.benches + " loads, " + S.rows + " measurements");
  ok(a.run("M.tune.backend") === "cpu", "with Let me choose, nothing is applied by itself");
  const cards = JSON.parse(a.run("JSON.stringify(__cards)"));
  ok(cards.length >= 2 && cards.every((x) => x.method === "llama-bench" && x.ok && x.pp > 0) && cards.some((x) => x.cores === "6-9" && x.ngl === "99"), "the confirmed setups are Core's build cards", JSON.stringify(cards[0]));
  const html = a.run("MeridianAutoTune.card(M)");
  ok(/id="atpick"/.test(html) && /id="attbl"/.test(html) && /Exynos 2600/.test(html) && !/undefined|NaN/.test(html), "the card shows the table, the choices and the chip", (html.match(/.{60}(undefined|NaN).{60}/) || [""])[0]);

  S.room = { ctx: 16384, ctk: "f16" };
  a.run("MeridianAutoTune.use(M, X.autotune.cands.m1.list[0], function () {})");
  ok(a.run("M.tune.backend + M.tune.threads + M.tune.cores + M.tune.fa + M.tune.ctx") === "gpu46-9off16384", "Use this writes the setup, with the context the memory has room for", a.run("JSON.stringify(M.tune)"));
  ok(S.asked.length === 1 && S.asked[0].lower === false && S.asked[0].freeBytes > 8e9 && S.asked[0].gpuShare === 1, "Core is asked with the new settings; the cache is not lowered with flash attention off", JSON.stringify(S.asked[0]));
  a.run("MeridianAutoTune.undo(M, function () {})");
  ok(a.run("JSON.stringify(M.tune)").includes('"backend":"cpu"') && !a.run("M.tune.ctx"), "Undo puts the owner's own settings back", a.run("JSON.stringify(M.tune)"));
  a.run("X.mesh.loaded = 'm1'; MeridianAutoTune.use(M, X.autotune.cands.m1.list[0], function () {})");
  ok(S.asked.length === 1 && !a.run("M.tune.ctx"), "a loaded model is not judged by the memory it holds itself");
  a.run("MeridianAutoTune.undo(M); X.mesh.loaded = ''");

  /* ---- stopped, and on from there */
  S.benches = 0; S.stopAt = 5;
  await run("MeridianAutoTune.start(M, false, function () {})");
  ok(/^Stopped/.test(a.run("MeridianAutoTune.state().msg")), "Stop ends it", a.run("MeridianAutoTune.state().msg"));
  const kept = a.run("Object.keys(X.autotune.open.m1.runs).length"), before = S.benches;
  await run("MeridianAutoTune.start(M, false, function () {})");
  ok(kept === 4 && /^Done/.test(a.run("MeridianAutoTune.state().msg")) && S.benches - before <= 10 && !a.run("X.autotune.open.m1"), "started again it goes on, and measures nothing twice", kept + " kept, " + (S.benches - before) + " more");
  ok(a.run("M.tune.backend") === "cpu", "still nothing applied");

  /* ---- applied by itself, and what is good is left alone */
  a.run("X.autotune.choose = false"); S.room = null;
  await run("MeridianAutoTune.start(M, false, function () {})");
  ok(a.run("M.tune.backend") === "gpu" && /^Applied/.test(a.run("MeridianAutoTune.state().msg")), "with Let me choose off the winner is applied", a.run("MeridianAutoTune.state().msg"));
  const good = a.run("JSON.stringify(M.tune)");
  await run("MeridianAutoTune.start(M, false, function () {})");
  ok(a.run("JSON.stringify(M.tune)") === good && /^Kept/.test(a.run("MeridianAutoTune.state().msg")), "settings that are already the best stay", a.run("MeridianAutoTune.state().msg"));

  /* ---- a build whose GPU does not work, and a Termux that does not answer */
  a.run("M.tune = { backend: 'gpu', threads: '4' }"); S.gpuFails = true;
  await run("MeridianAutoTune.start(M, false, function () {})");
  ok(a.run("M.tune.backend") === "cpu" && /failed to load/.test(a.run("MeridianAutoTune.card(M)")), "a GPU that fails is said and the CPU is taken", a.run("MeridianAutoTune.state().msg"));
  S.gpuFails = false; S.refuse = true; const was = a.run("JSON.stringify(M.tune)");
  await run("MeridianAutoTune.start(M, false, function () {})");
  ok(a.run("JSON.stringify(M.tune)") === was && /not installed|did not/.test(a.run("MeridianAutoTune.state().msg")), "without Termux nothing changes", a.run("MeridianAutoTune.state().msg"));
  S.refuse = false;
  a.run("X.autotune.open = {}"); S.benches = 0; S.dieAt = 4;
  await run("MeridianAutoTune.start(M, false, function () {})");
  ok(/Termux did not finish/.test(a.run("MeridianAutoTune.state().msg")) && a.run("Object.keys(X.autotune.open.m1.runs).length") === 3 && a.run("JSON.stringify(M.tune)") === was, "Termux closed in the middle: what was measured is kept, a cut off run is not a result", a.run("MeridianAutoTune.state().msg"));

  /* ---- the same engine: speed test, thread sweep, search model */
  a.run("M.tune = { backend: 'gpu', threads: '4', cores: '6-9', fa: 'off' }"); S.benches = 0;
  await run("benchRun(M)");
  const b = JSON.parse(a.run("JSON.stringify(M.benchRuns[0])"));
  ok(S.benches === 1 && b.tg > 28 && b.pp > 700 && b.mode === "gpu" && b.pp2 > 0, "the speed test measures the settings now, in one run, as Auto-tweak does", JSON.stringify(b));
  ok(!/undefined|NaN/.test(a.run("benchCard(M) + benchLine(benchLast(M))")), "and its card reads right");
  a.run("M.tune = { backend: 'cpu', threads: '4' }"); S.benches = 0;
  await run("sweepRun(M)");
  ok(S.benches === 1 && a.run("M.sweep.tg") === 3 && a.run("M.sweep.pp") === 10 && a.run("M.tune.threads + '/' + M.tune.tb") === "3/10", "the sweep finds writing and reading threads in one run", a.run("JSON.stringify([M.sweep, M.tune])"));
  S.benches = 0;
  await run("MeridianSearchModel.tune(function () {})");
  const T = JSON.parse(a.run("JSON.stringify(MeridianSearchModel.state())"));
  ok(/^Done/.test(T.msg) && T.tests[0].s.ngl === 99 && T.tests[0].pp > 500 && S.last["-embd"] === "1" && S.last["-n"] === "0", "the search model is measured by the same engine, reading only", JSON.stringify(T.tests[0]) + T.msg);

  /* ---- the line itself */
  ok(/set \+f; ls -d/.test(a.run("MeridianAutoTune.script(M, { args: '-t 3', limit: 20 })")), "the cores are counted although the start of the script turned file patterns off");
  const sc = a.run("MeridianAutoTune.script(M, { args: '-ngl 99 --n-cpu-moe 32 -lm none -t 3', bin: 'package', sme: 'off', env: { GGML_VK_X: '1', 'BAD;rm': '1' }, limit: 200 })");
  ok(/LM="-mmp 0"/.test(sc) && /\$LM -t 3/.test(sc) && !/BAD;rm/.test(sc) && /GGML_KLEIDIAI_SME=0/.test(sc) && /timeout 200/.test(sc), "an older llama-bench gets the option it knows; only clean names reach the shell", sc);
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
