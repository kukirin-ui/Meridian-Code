/* Loading a model on Chat's assembled page: the preset it hands to Core, the wake that replaces what runs, and the chat kept
   on disk before the server is replaced.   node tools/check/test_stations.js engine/start-port */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
(async () => {
  const a = K.app("chat"); a.J = (c) => JSON.parse(a.run("JSON.stringify(" + c + ")") || "null");
  a.run(`X.mesh = X.mesh || {}; X.mesh.models = [{ id: "a", name: "Old", file: "Old-4B.gguf", tune: {} }, { id: "b", name: "New", file: "New-4B.gguf", tune: {} }]; X.mesh.loaded = "a"; X.slotChat = "chat7"; X.slotSaved = {};
    SEEN = []; SAVED = true; meshFreeRam = function () {}; slotCall = function (m, action, chat) { SEEN.push(action + " " + m.id + " " + chat); return Promise.resolve(SAVED); };
    MeridianEngineSetup.install = function () { return Promise.resolve(true); };
    MeridianJobs.available = function () { return true; };
    MeridianJobs.run = function (kind, req) { SEEN.push(kind + (kind === "wake" ? " " + req.job + " " + req.on : "")); return Promise.resolve({ ok: true, text: kind === "wake" ? "READY 8080 8192" : "WROTE", err: "" }); };`);
  const preset = (i) => a.run(`MeridianPreset.forModel(MAIN_PORT, X.mesh.models[${i}])`);
  a.run('R = null'); await a.run('meshLoadNow(X.mesh.models[1]).then(function (r) { R = r; })');
  ok(a.J("SEEN").join(" | ") === "save a chat7 | termux | wake 8080 true", "the old model's chat is saved first, then the preset, then a wake that takes it", a.J("SEEN"));
  ok(a.J("R").ok && a.run("X.mesh.loaded") === "b" && a.run("X.slotChat") === "" && a.J("Object.keys(X.slotSaved)").join() === "Old-4B__chat7.bin", "the new model runs, and the saved chat is remembered for its own model", [a.J("R"), a.J("X.slotSaved")]);
  ok(/--slot-save-path \/data\/data\/com\.termux\/files\/home\/\.meridian\/slots( |')/.test(preset(1)) && /MODEL='[^']*New-4B\.gguf'/.test(preset(1)), "the server gets the folder", preset(1));
  /* the owner's switch, and a save that did not work */
  a.run('X.mesh.models[1].tune = { slots: "off" }; X.slotChat = "chat8"; SEEN = []'); await a.run("meshLoadNow(X.mesh.models[1])");
  ok(!/save/.test(a.J("SEEN").join()) && !/slot-save-path/.test(preset(1)), "switched off: nothing is saved and the server gets no folder", a.J("SEEN"));
  a.run('X.mesh.models[1].tune = {}; X.slotChat = "chat9"; SAVED = false'); await a.run("meshLoadNow(X.mesh.models[0])");
  ok(a.J("Object.keys(X.slotSaved)").length === 1, "a chat that was not saved is not promised", a.J("X.slotSaved"));
  a.run('X.mesh.models[0].tune = { slotcap: "512" }; fixerModel = function () { return X.mesh.models[0]; }');
  ok(/echo 512 > "\$HOME\/\.meridian\/slots\/cap"/.test(a.run("wakeWrite()")) && !/idle-watch|base64/.test(a.run("wakeWrite()")), "the owner's size goes to Termux", a.run("wakeWrite()"));
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL threw " + e.stack); process.exit(1); });
