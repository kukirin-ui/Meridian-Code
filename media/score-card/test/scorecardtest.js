/* The score card (meridian-scorecard.js): only the run's own numbers, drawn by the media painter, shared through
   Android's share sheet. node tools/check/test_stations.js media/score-card */
"use strict";
const path = require("path"), fs = require("fs");
globalThis.window = globalThis;
require(path.join(__dirname, "..", "..", "render", "web", "meridian-render.js"));
require(path.join(__dirname, "..", "web", "meridian-scorecard.js"));
const S = globalThis.MeridianScoreCard;
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };

const index = { model: "Qwen3.5-0.8B", gpu: "Samsung Xclipse 960", at: "2026-12-13", v: "v1", bare: 41, meridian: 72, eff: { tps: 18.04 } };
const c = S.card("index", index);
ok(c.ok && c.title === "MERIDIAN INDEX V1" && c.big === "72" && c.unit === "of 100", "the Index card: its own score", c);
ok(c.lines[0] === "Alone 41 · 18.0 t/s" && c.lines[1] === "Samsung Xclipse 960 · Qwen3.5-0.8B" && c.lines[2] === "2026-12-13", "the model alone, its speed, the chip and the model, all from the run", c.lines);
const noEff = S.card("index", { model: "m", meridian: 50 });
ok(noEff.ok && noEff.lines.join("|") === "m", "a number the run does not have is left out, never filled in", noEff.lines);
ok(!S.card("index", { model: "m" }).ok, "no Index, no card");
const sp = S.card("speed", { tg: 18.04, pp: 230.6, ppN: 512, at: "2026-12-13" }, { model: "MiniCPM5", chip: "Exynos 2600" });
ok(sp.ok && sp.big === "18.0" && sp.unit === "t/s writing" && sp.lines[0] === "Reading 231 t/s · 512 tokens" && sp.lines[1] === "Exynos 2600 · MiniCPM5", "the speed card: llama.cpp's own timings", sp);
ok(!S.card("speed", { pp: 100 }).ok && !S.card("lab", {}).ok, "no speed, no card; an unknown kind says so");

const sc = S.scene(c, { bg: [1, 2, 3], fg: [200, 200, 200], accent: [0, 200, 255], muted: [90, 90, 90], panel: [10, 10, 10] });
ok(sc.w === 1080 && sc.h === 608 && sc.ops.some((o) => o.op === "text" && o.text === "72" && o.size === 150) && sc.ops[0].fill.join() === "1,2,3", "1080 × 608, the score big, in the colours given");
const pic = globalThis.MeridianRender.render(sc);
ok(pic.ok && Buffer.from(pic.png, "base64").slice(1, 4).toString() === "PNG", "the media painter draws it", pic.why);

delete globalThis.MeridianShareOut;
ok(/Sharing works in the app/.test(S.share("index", index)), "in a browser it says sharing works in the app");
const sent = [];
globalThis.MeridianShareOut = { file: (n, m, b) => { sent.push([n, m, b]); return "ok"; } };
ok(S.share("index", index) === "ok" && sent[0][0] === "Meridian Index Qwen3.5-0.8B.png" && sent[0][1] === "image/png" && Buffer.from(sent[0][2], "base64").slice(1, 4).toString() === "PNG", "Share sends the PNG", sent.map((x) => x[0]));
ok(S.share("speed", { pp: 1 }) === "This run has no speed." && sent.length === 1, "a run without the number is not shared");

const lab = fs.readFileSync(path.join(__dirname, "..", "..", "..", "engine", "bench-runner", "web", "model-lab.js"), "utf8");
ok(/data-mlab-card="index">Share score card/.test(lab) && /data-mlab-card="speed">Share score card/.test(lab) && /MeridianScoreCard\.share\(k, x, \{ model: m\.name, chip: gpu\(\) \}\)/.test(lab),
  "Model Lab's Index and Speed results each have Share score card, with the run's own record");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
