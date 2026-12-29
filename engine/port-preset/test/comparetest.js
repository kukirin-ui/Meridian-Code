/* Compare the models (script/compare.sh): every large chat model answers on one port as start-port starts it; the numbers are kept, the
   fastest first; a model that does not start, one that ends midway and one that answers wrong are named; the preset stays as it was.
   node engine/port-preset/test/comparetest.js */
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
const ROOT = process.env.MERIDIAN_ROOT || path.resolve(__dirname, "../../..");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 400) : "")); if (!c) fails++; };
const home = fs.mkdtempSync(path.join(os.tmpdir(), "compare-")), M = path.join(home, ".meridian"), P = path.join(M, "ports/8080"), E = path.join(home, "engine"), models = path.join(home, "models");
for (const d of [P, models, path.join(E, "start-port/script"), path.join(E, "stop-port/script")]) fs.mkdirSync(d, { recursive: true });
const preset = "ROLE='chat'\nPORT='8080'\nBUILD='moe'\nMODEL='" + models + "/Fast.gguf'\nCTX='8192'\nTHREADS='4'\nCORES='6-9'\nNGL='0'\nARGS='-np 1'\nWAIT='240'\nLORA=''\nSPEC=''\n";
fs.writeFileSync(path.join(P, "preset.env"), preset);
for (const m of ["Slow", "Fast", "Wrong", "Dies", "Refused"]) fs.writeFileSync(path.join(models, m + ".gguf"), "x".repeat(2000) + (m === "Slow" ? "blk.0.ffn_gate_exps.weight" : ""));
for (const m of ["tiny.gguf", "Qwen3-Embedding.gguf", "a.talk.lora.gguf"]) fs.writeFileSync(path.join(models, m), m === "tiny.gguf" ? "x" : "x".repeat(3000));
/* a stand-in for the engine: how fast, what it says, when it ends is in the model's name */
fs.writeFileSync(path.join(home, "server.js"), `
const http = require("http"), [, , port, name] = process.argv, ms = { Slow: 200, Fast: 50, Wrong: 100, Dies: 100 }[name]; let read = 0, asked = 0;
http.createServer((q, r) => { let b = ""; q.on("data", (d) => b += d); q.on("end", () => {
  if (q.url === "/numbers.json") return r.end(JSON.stringify({ work: 1, read, own: 1024 * 700, held: 1 }));
  const a = JSON.parse(b); if (++asked > 2 && name === "Dies") process.exit(1); read += a.n_predict * (name === "Slow" ? 3 : 0) * 1048576;
  r.end(JSON.stringify({ content: /Rome/.test(a.prompt) ? (name === "Wrong" ? "!!!!!!!!" : " Paris.") : "words", timings: { prompt_per_second: 80, predicted_n: a.n_predict, predicted_ms: a.n_predict * ms } })); }); }).listen(Number(port), "127.0.0.1");`);
fs.writeFileSync(path.join(E, "start-port/script/start.sh"), `P=$1; q=$(sed -n "s/^PORT='\\(.*\\)'/\\1/p" "$P"); m=$(basename "$(sed -n "s/^MODEL='\\(.*\\)'/\\1/p" "$P")" .gguf); echo "$m $(grep SPEC "$P") $(grep THREADS "$P")" >> "$HOME/starts"
[ "$m" = Refused ] && { echo "ARCH_UNKNOWN other"; exit 7; }
"${process.execPath}" "$HOME/server.js" "$q" "$m" > /dev/null 2>&1 & echo $! > "$HOME/pid.$q"; until curl -s "http://127.0.0.1:$q/numbers.json" > /dev/null; do :; done; echo "READY $q 8192"`);
fs.writeFileSync(path.join(E, "stop-port/script/stop.sh"), `echo "$1" >> "$HOME/stops"; [ -f "$HOME/pid.$1" ] && kill "$(cat "$HOME/pid.$1")" 2>/dev/null; rm -f "$HOME/pid.$1"; exit 0`);
const mem = path.join(home, "meminfo"); fs.writeFileSync(mem, "MemTotal: 12000000 kB\nMemAvailable: 7000000 kB\n");
/* nobody has to wait for a stand-in */
fs.mkdirSync(path.join(home, "fast")); fs.writeFileSync(path.join(home, "fast/sleep"), "#!/bin/sh\n", { mode: 0o755 });
const run = () => cp.spawnSync("sh", [path.join(ROOT, "engine/port-preset/script/compare.sh"), "8080"], { encoding: "utf8", env: Object.assign({}, process.env, { HOME: home, PATH: path.join(home, "fast") + ":" + process.env.PATH, MERIDIAN_ENGINE: E, MERIDIAN_COMPARE_MIN: "2000", MERIDIAN_COMPARE_WORDS: "10", MERIDIAN_MEMINFO: mem, no_proxy: "127.0.0.1", NO_PROXY: "127.0.0.1" }) });
let r = run(), kept = fs.existsSync(path.join(P, "compared")) ? fs.readFileSync(path.join(P, "compared"), "utf8").trim().split("\n") : [];
ok(r.status === 0 && /^OK Fast\.gguf 20\.0$/m.test(r.stdout), "the fastest model that answers right is named", r.stdout + r.stderr);
ok(kept[0] === "Fast.gguf 20.0 80.0 0 700 right" && kept.includes("Slow.gguf 5.0 80.0 3 700 right"), "the numbers are kept, the fastest first, with what each token read from storage", kept.join(" | "));
ok(kept.some((l) => /^Wrong\.gguf .* wrong$/.test(l)) && kept.some((l) => /^Dies\.gguf .* ended$/.test(l)), "a wrong answer and an engine that ended are said", kept.join(" | "));
ok(/FAILED Refused\.gguf ARCH_UNKNOWN other/.test(r.stdout) && !kept.some((l) => /Refused/.test(l)), "a model this engine does not know is named with the reason and is not tried twice", r.stdout);
ok(!/tiny|Embedding|lora/.test(r.stdout), "small files, embedding models and adapters are not asked");
const starts = fs.readFileSync(path.join(home, "starts"), "utf8").trim().split("\n");
ok(starts.filter((l) => /^Slow/.test(l)).length === 2 && starts.filter((l) => /^Slow/.test(l)).every((l) => /SPEC=''/.test(l)) && starts.filter((l) => /^Fast/.test(l)).every((l) => /SPEC='auto'/.test(l)) && starts.every((l) => /THREADS='4'/.test(l)), "started with the port's own settings; a mixture does not guess ahead, a dense model may", starts.join(" | "));
ok(fs.readFileSync(path.join(P, "preset.env"), "utf8") === preset, "the port's preset is as it was");
ok(!fs.readdirSync(home).some((f) => /^pid\./.test(f)), "nothing is left running");
fs.writeFileSync(mem, "MemTotal: 12000000 kB\nMemAvailable: 2000000 kB\n");
const before = fs.readFileSync(path.join(P, "compared"), "utf8");
r = run();
ok(r.status !== 0 && /WARN only 1953 MB of memory free/.test(r.stdout) && fs.readFileSync(path.join(P, "compared"), "utf8") === before, "with a full memory nothing is started, and the numbers before stay", r.stdout);
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
