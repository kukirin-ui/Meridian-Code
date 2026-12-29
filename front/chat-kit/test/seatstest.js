/* Which model stands on which port: Core's own arrangement (models.state) fills Chat's empty seats, also in another quant, and
   never a seat the owner filled or emptied. Seen on the S26 with 4.2.0: Core had MiniCPM on 8080 and the 4B on 8081, Chat had
   "no model" on both.   node front/chat-kit/test/seatstest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 500) : "")); if (!c) fails++; };
const a = K.app("chat"), J = (x) => JSON.parse(a.run("JSON.stringify(" + x + ")"));
const H = "/data/data/com.termux/files/home/models/";
const MODELS = [{ id: "s", name: "Qwen3.5-0.8B", file: H + "Qwen3.5-0.8B-Q4_K_M.gguf", on: true, params: 0.8 }, { id: "q", name: "Qwen3.5-4B", file: H + "Qwen3.5-4B-Q8_0.gguf", on: true, params: 4 }, { id: "m", name: "MiniCPM5-15B-A2.5B", file: H + "MiniCPM5-15B-A2.5B-Q4_K_M.gguf", on: true, params: 15 }];
const fresh = (js) => a.run("X.mesh.on = true; X.mesh.lock = ''; X.mesh.loaded = ''; X.mesh.models = " + JSON.stringify(MODELS) + "; X.pipe = null; pipeState();" + (js || ""));
/* what Core answers on that phone: each port's shipped preset */
const PORTS = [8080, 8081, 8082].map((p) => ({ port: p, model: /MODEL='.*\/([^'/]+)'/.exec(require("fs").readFileSync(require("path").resolve(__dirname, "../../..") + "/ports/" + p + "/conf/preset.env", "utf8"))[1] }));
const seats = () => { a.run("var PUT = seatsFromCore(" + JSON.stringify(PORTS) + ")"); return J("[pipeState().fixer, pipeState().helper, pipeState().judge]"); };

fresh();
ok(seats().join() === "m,q,s", "MiniCPM on 8080, the 4B on 8081 (Q8, the preset names Q4), the small one on 8082", [J("pipeState()"), PORTS]);
ok(J("X.mesh.lock") === "m" && J("PUT").length === 3, "the main model answers, and what was put where is said", J("PUT"));
ok(seats().join() === "m,q,s" && J("PUT").length === 0, "asked again, nothing is put twice");
fresh("pipeState().fixer = 's'; X.mesh.lock = 's';");
ok(seats().join() === "s,q,s", "a model the owner put on a port stays there", J("pipeState()"));
fresh("pipeState().none = { helper: true };");
ok(seats().join() === "m,,s", "a port he emptied stays empty", J("pipeState()"));
fresh("X.mesh.models[2].missing = true;");
ok(seats()[0] === "", "a file that is not on the phone is no model", J("pipeState()"));
/* Meridian's adapters belong to the base model, whatever its quant */
fresh("X.mesh.adapters = ['chat', 'code-py', 'fixer-shell'].map(function (s) { return { file: '" + H + "Qwen3.5-4B.' + s + '.lora.gguf', slot: s, bytes: 1 }; });"); seats();
const pre = a.run("MeridianPreset.forModel(8081, roleModel('helper'))"), text = typeof pre === "string" ? pre : JSON.stringify(pre);
ok(/Qwen3\.5-4B-Q8_0\.gguf/.test(text) && /Qwen3\.5-4B\.[a-z-]+\.lora\.gguf/.test(text), "8081 starts the Q8 file with the adapters", text);
fresh("X.mesh.models[1].file = '" + H + "Qwen3.5-4B-MTP-Q4_K_M.gguf'; X.mesh.adapters = ['chat', 'judge'].map(function (s) { return { file: '" + H + "Qwen3.5-4B.' + s + '.lora.gguf', slot: s, bytes: 1 }; });"); seats();
ok(/Qwen3\.5-4B-MTP-Q4_K_M\.gguf/.test(J("MeridianPreset.forModel(8081, roleModel('helper'))") + "") && /4B\.judge\.lora/.test(J("MeridianPreset.forModel(8081, roleModel('helper'))") + "") && /SPEC='?auto/.test(J("MeridianPreset.forModel(8081, roleModel('helper'))") + ""), "the file with its look-ahead head takes the same adapters, and the head is used", J("MeridianPreset.forModel(8081, roleModel('helper'))"));
fresh("X.mesh.adapters = [];"); seats();
const load = (bytes) => { a.run("X.mesh.adapters = '" + Array.from({ length: 14 }, (_, i) => "s" + "abcdefghijklmn"[i]).join() + "'.split(',').map(function (s) { return { file: '" + H + "Qwen3.5-4B.' + s + '.lora.gguf', slot: s, bytes: " + bytes + " }; });"); return String(JSON.stringify(a.run("MeridianPreset.forModel(8081, roleModel('helper'))"))).match(/\.lora\.gguf/g).length; };
ok(load(36e6) === 14, "all 14 of Meridian's adapters are loaded: half a GB together", load(36e6));
ok(load(80e6) === 4, "of 14 large ones only the four used last", load(80e6));
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
