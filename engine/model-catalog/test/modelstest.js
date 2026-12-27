/* models.sh: the model files on the phone for Core › Models, which port uses which, and a removal that can be taken back
   (trash, restore); only "empty" deletes. A file a port uses cannot be removed.   node engine/model-catalog/test/modelstest.js */
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
const ROOT = path.resolve(__dirname, "../../..");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 300) : "")); if (!c) fails++; };
const home = fs.mkdtempSync(path.join(os.tmpdir(), "models-")), M = path.join(home, "models");
process.on("exit", () => { try { fs.rmSync(home, { recursive: true, force: true }); } catch (_) {} });
fs.mkdirSync(M);
for (const [p, m] of [["8080", "a.gguf"], ["8081", "a.gguf"], ["8087", "g.litertlm"]]) {
  fs.mkdirSync(path.join(home, ".meridian/ports", p, "history"), { recursive: true });
  fs.writeFileSync(path.join(home, ".meridian/ports", p, "preset.env"), "ROLE='chat'\nPORT='" + p + "'\nMODEL='" + path.join(M, m) + "'\nCTX='4096'\n");
}
fs.writeFileSync(path.join(home, ".meridian/ports/8087/history/preset.1"), "x");
fs.writeFileSync(path.join(M, "a.gguf"), "aaaa"); fs.writeFileSync(path.join(M, "g.litertlm"), "gg"); fs.writeFileSync(path.join(M, "spare.gguf"), "sss");
fs.writeFileSync(path.join(M, "big.gguf.part"), "12345"); fs.writeFileSync(path.join(M, "notes.txt"), "not a model");
const run = (...a) => { const r = cp.spawnSync("sh", [path.join(ROOT, "engine/model-catalog/script/models.sh"), ...a], { encoding: "utf8", env: Object.assign({}, process.env, { HOME: home }) }); return { lines: r.stdout.trim().split("\n"), out: r.stdout.trim().split("\n").pop(), code: r.status }; };

let l = run("list").lines;
ok(l.includes("FILE a.gguf 4 8080,8081") && l.includes("FILE g.litertlm 2 8087") && l.includes("FILE spare.gguf 3 -"), "every model file, its size and the ports that use it", l.join(" / "));
ok(l.includes("PART big.gguf 5") && !l.some((x) => /notes\.txt/.test(x)), "a stopped download is shown as such; other files are not models");
ok(l.includes("PRESET 8080 a.gguf 4096 0") && l.includes("PRESET 8087 g.litertlm 4096 1"), "each port's own preset on the phone: model, context, undo steps", l.join(" / "));
let r = run("trash", "a.gguf");
ok(r.code === 4 && r.out === "INUSE a.gguf 8080,8081" && fs.existsSync(path.join(M, "a.gguf")), "a model a port uses cannot be removed");
r = run("trash", "spare.gguf");
ok(r.out === "TRASHED spare.gguf" && !fs.existsSync(path.join(M, "spare.gguf")) && run("list").lines.includes("TRASH spare.gguf 3"), "a removed model goes to the trash, still listed");
r = run("restore", "spare.gguf");
ok(r.out === "RESTORED spare.gguf" && fs.readFileSync(path.join(M, "spare.gguf"), "utf8") === "sss", "and comes back unchanged");
run("trash", "spare.gguf"); fs.writeFileSync(path.join(M, "spare.gguf"), "new");
ok(run("restore", "spare.gguf").out === "EXISTS spare.gguf" && fs.readFileSync(path.join(M, "spare.gguf"), "utf8") === "new", "a restore never overwrites a file of the same name");
r = run("empty");
ok(r.out === "EMPTIED 1" && !run("list").lines.some((x) => /^TRASH /.test(x)), "only empty deletes, and only what is in the trash");
ok(run("cancel", "big.gguf").out === "CANCELLED big.gguf" && !fs.existsSync(path.join(M, "big.gguf.part")), "a stopped download can be dropped");
ok(run("trash", "../x.gguf").out === "NOFILE ../x.gguf" && run("trash", "notes.txt").out === "NOFILE notes.txt" && run("restore", "a/b.gguf").out === "NOFILE a/b.gguf", "only a plain model file name, never a path");
/* the owner's phone, 27 December: ~/models is a link, the presets name the real folder, and an adapter belongs to its port too */
{
  const h2 = fs.mkdtempSync(path.join(require("os").tmpdir(), "models-")), real = path.join(h2, "Meridian-Code", "models"); fs.mkdirSync(real, { recursive: true }); fs.symlinkSync(real, path.join(h2, "models"));
  ["big.gguf", "four.gguf", "four.chat.lora.gguf", "four.net.lora.gguf", "free.gguf"].forEach((f) => fs.writeFileSync(path.join(real, f), "x"));
  [["8080", real + "/big.gguf", ""], ["8081", path.join(h2, "models", "four.gguf"), real + "/four.chat.lora.gguf," + path.join(h2, "models") + "/four.net.lora.gguf"]].forEach((p) => { const d = path.join(h2, ".meridian/ports", p[0]); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, "preset.env"), "MODEL='" + p[1] + "'\nLORA='" + p[2] + "'\n"); });
  const go = (...a) => cp.spawnSync("sh", [path.join(ROOT, "engine/model-catalog/script/models.sh"), ...a], { encoding: "utf8", env: Object.assign({}, process.env, { HOME: h2 }) }).stdout.trim();
  const l = go("list").split("\n"), of = (f) => ((l.find((x) => x.indexOf("FILE " + f + " ") === 0) || "").split(" ")[3]);
  ok(of("big.gguf") === "8080" && of("four.gguf") === "8081" && of("four.chat.lora.gguf") === "8081" && of("four.net.lora.gguf") === "8081" && of("free.gguf") === "-", "a model named by the folder's other name is used by its port, and so are its adapters", l);
  ok(/^INUSE big\.gguf 8080$/.test(go("trash", "big.gguf")) && /^INUSE four\.chat\.lora\.gguf 8081$/.test(go("trash", "four.chat.lora.gguf")), "and neither can be removed while the port uses it");
}
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
