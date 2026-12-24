/* change.sh: a port's preset changed by port number from Core › Models, and every change taken back: undo step by step,
   back to the shipped preset, a model that is not on the phone or a preset that would be wrong changes nothing.
   node engine/port-preset/test/changetest.js */
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
const ROOT = path.resolve(__dirname, "../../..");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 300) : "")); if (!c) fails++; };
const home = fs.mkdtempSync(path.join(os.tmpdir(), "change-"));
process.on("exit", () => { try { fs.rmSync(home, { recursive: true, force: true }); } catch (_) {} });
const D = path.join(home, ".meridian/ports/8087"), P = path.join(D, "preset.env");
fs.mkdirSync(D, { recursive: true }); fs.mkdirSync(path.join(home, "models"));
const shipped = fs.readFileSync(path.join(ROOT, "ports/8087/conf/preset.env"), "utf8").replace(/\/data\/data\/com\.termux\/files\/home/g, home);
fs.writeFileSync(P, shipped); fs.writeFileSync(path.join(D, "preset.shipped"), shipped);
for (const m of ["gemma-4-E2B-it.litertlm", "gemma-4-E4B-it.litertlm", "q.gguf"]) fs.writeFileSync(path.join(home, "models", m), "x");
const run = (...a) => { const r = cp.spawnSync("sh", [path.join(ROOT, "engine/port-preset/script/change.sh"), ...a], { encoding: "utf8", env: Object.assign({}, process.env, { HOME: home, MERIDIAN_ENGINE: path.join(ROOT, "engine") }) }); return { out: (r.stdout + r.stderr).trim().split("\n").pop(), code: r.status }; };
const model = () => (fs.readFileSync(P, "utf8").match(/^MODEL='([^']*)'/m) || [])[1];

let r = run("8087", "MODEL", "gemma-4-E2B-it.litertlm");
ok(r.code === 0 && r.out === "OK 8087 MODEL " + home + "/models/gemma-4-E2B-it.litertlm" && model() === home + "/models/gemma-4-E2B-it.litertlm", "a model on the phone, by its file name, becomes the port's MODEL", JSON.stringify(r));
r = run("8087", "MODEL", "gemma-4-E4B-it.litertlm"); r = run("8087", "CTX", "8192");
ok(model().endsWith("gemma-4-E4B-it.litertlm") && /^CTX='8192'$/m.test(fs.readFileSync(P, "utf8")), "a second model, then a context size");
r = run("8087", "MODEL", "absent.litertlm");
ok(r.code === 3 && /^MISSING /.test(r.out) && model().endsWith("gemma-4-E4B-it.litertlm"), "a model that is not on the phone changes nothing", JSON.stringify(r));
r = run("8087", "MODEL", "q.gguf");
ok(r.code === 4 && r.out === "BADPRESET MODEL" && model().endsWith("gemma-4-E4B-it.litertlm"), "a .gguf on the LiteRT-LM port is refused by check.sh: nothing changes", JSON.stringify(r));
ok(run("8087", "BUILD", "gpu").out === "BADPRESET BUILD", "what the port is (ROLE, PORT, BUILD) is not changed here");
const hist = cp.spawnSync("sh", [path.join(ROOT, "engine/port-preset/script/change.sh"), "8087", "--history"], { encoding: "utf8", env: Object.assign({}, process.env, { HOME: home, MERIDIAN_ENGINE: path.join(ROOT, "engine") }) }).stdout.trim().split("\n");
ok(hist.length === 3 && /^VERSION 3 .*gemma-4-E4B-it\.litertlm$/.test(hist[0]) && /Qwen3-0\.6B\.litertlm$/.test(hist[2]), "three changes kept, newest first", hist.join(" / "));
r = run("8087", "--undo");
ok(r.out === "UNDONE 8087" && !/^CTX='8192'$/m.test(fs.readFileSync(P, "utf8")) && model().endsWith("gemma-4-E4B-it.litertlm"), "undo takes back the last change (the context)");
run("8087", "--undo");
ok(model().endsWith("gemma-4-E2B-it.litertlm"), "and the one before it (back to E2B)");
r = run("8087", "--shipped");
ok(r.out === "SHIPPED 8087" && fs.readFileSync(P, "utf8") === shipped, "back to the shipped preset, word for word");
r = run("8087", "--undo");
ok(model().endsWith("gemma-4-E2B-it.litertlm"), "and going back to the shipped preset can itself be undone");
run("8087", "--undo"); r = run("8087", "--undo");
ok(r.out === "NOTHING 8087" && fs.readFileSync(P, "utf8") === shipped, "nothing more to undo: the first preset, unchanged", JSON.stringify(r));
ok(run("9999", "MODEL", "x").out === "NOPORT 9999" && run("80a", "--undo").out === "NOPORT 80a", "a port without a preset, or not a number, is refused");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
