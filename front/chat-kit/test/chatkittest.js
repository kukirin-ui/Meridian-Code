/* Chat's page ground (chat-kit.js) in Chat's real page: the events and slots that let a lower part reach a higher one, the
   seats picked from the bus's table, the model list without embedding models, the fix ladder's roles, the stores.
   node front/chat-kit/test/chatkittest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
const a = K.app("chat");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const J = (code) => JSON.parse(a.run("JSON.stringify(" + code + ")"));

/* events: in order, in the caller's turn; an error reaches the caller as a direct call would */
a.run(`var EV = []; chatOn("t-ev", function (v) { EV.push("a" + v); }); chatOn("t-ev", function (v) { EV.push("b" + v); }); chatFire("t-ev", 1);`);
ok(J("EV").join() === "a1,b1", "listeners run in the order added, in the caller's turn", J("EV").join());
a.run(`chatOn("t-bad", function () { throw new Error("boom"); });`);
ok(a.run(`(function () { try { chatFire("t-bad"); return "no"; } catch (e) { return e.message; } })()`) === "boom", "an error in a listener reaches the caller");
ok(a.run(`(function () { chatFire("nobody-listens", 1); return "fine"; })()`) === "fine", "an event nobody listens to is fine");
/* slots: a higher part hands in the function; an empty slot throws like a missing function */
a.run(`chatSlot("t-sum", function (x, y) { return x + y; });`);
ok(a.run(`chatCall("t-sum", 2, 3)`) === 5, "a filled slot is called with its arguments");
ok(/nothing fills the page's slot t-none/.test(a.run(`(function () { try { chatCall("t-none"); } catch (e) { return e.message; } })()`)), "an empty slot throws, naming it");
ok(["send", "brief", "rescue"].every((s) => a.run(`typeof chatSlots[${JSON.stringify(s)}]`) === "function"), "Chat's own page fills send, brief and rescue at start-up");
/* the seats come from the bus's table */
ok(J("MAIN_PORT") === 8080 && J("rolePort('helper', 0)") === J("ROLES.helper.port") && J("rolePort('judge')") === J("ROLES.judge.port") && J("ROLES.judge.port") === 8082 && J("rolePort('no-such-role', 4242)") === 4242, "main/helper use server names, Chat's judge resolves through the router's format seat, and fallback is only for unknown roles", J("ROLES.judge.port"));
/* the model list: embedding models and rerankers never chat */
a.run(`X.mesh = Object.assign({}, X.mesh || {}, { dir: "/m", models: [{ id: "a", name: "Qwen3.5-4B", file: "q.gguf" }, { id: "e", name: "bge-m3 embedding", file: "bge-m3-embedding.gguf" }, { id: "r", name: "x", file: "jina-reranker.gguf" }, { id: "b", name: "Gemma", file: "g.gguf" }] });`);
ok(J("meshModels().map(function (m) { return m.id; })").join() === "a,b", "embedding models and rerankers are not chat models");
ok(J("meshPath('~/models/x.gguf')") === "/data/data/com.termux/files/home/models/x.gguf" && J("meshPath('y.gguf')") === "/m/y.gguf", "a model's path: ~ is Termux's home, a bare name is in the models folder");
/* the fix ladder: a role is a picked model that is not the fixer itself */
a.run(`X.mesh.loaded = "a"; X.pipe = { v: 2, fixer: "", helper: "b", judge: "a" };`);
ok(J("fixerModel().id") === "a" && J("roleModel('helper').id") === "b" && J("roleModel('judge')") === null, "the fixer is the loaded model; the judge cannot be the fixer itself");
/* the stores: settings saved and read back, the cfg event fires on save */
a.run(`var CFGS = 0; chatOn("cfg", function () { CFGS++; }); saveCfg(cfg);`);
ok(J("CFGS") >= 1, "saving the online seats tells the family (the cfg event)");
a.run(`prefs.theme = "light"; savePrefs(prefs);`);
ok(J("loadPrefs().theme") === "light", "settings are kept and read back");
ok(J("MeridianPage.need('app.prefs').theme") === "light", "Chat hands its settings in to the page's lower parts (kernel/page)");
ok(a.run("MeridianPage.has('agent.turnState')") === true && J("MeridianPage.need('agent.turnState').userStop") === false, "the active agent turn hands its stop intent to lower actions through a typed page capability");
ok(a.run("MeridianPage.has('hardware.cpuMask')") === true && J("MeridianPage.need('hardware.cpuMask')('0x3C0')") === "6-9", "Chat receives CPU mask conversion from the hardware owner through kernel/page");
ok(a.run("MeridianPage.has('hardware.gpuName')") === true && a.run("typeof MeridianPage.need('hardware.gpuName')") === "function", "Chat receives the GPU renderer reader from the hardware owner through kernel/page");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
