/* LoRA adapters (meridian-adapters.js) in Chat's real page: which adapter a language or a question gets, which base they
   fit, and what a request names: every adapter the server lists (the slot's at 1, the rest at 0, never none at all), the
   last list when a read fails, nothing for a server that is not on the phone. Ports and jobs come from the bus's table.
   node engine/adapter-manager/test/adapterstest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
const a = K.app("chat");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const J = (code) => JSON.parse(a.run("JSON.stringify(" + code + ")"));
const A = "MeridianAdapters";
ok(J("MeridianSlots.code('python')") === "code-py" && J("MeridianSlots.code('main.cpp')") === "code-c" && J("MeridianSlots.code('App.kt')") === "code-jvm" && J("MeridianSlots.code('cobol')") === "", "a language or a file name gets its code adapter, an unknown one none");
ok(J("MeridianSlots.topic('adb shell says permission denied on my rooted phone')") === "android" && J("MeridianSlots.topic('which q4_k_m gguf for llama.cpp')") === "llm" && J("MeridianSlots.topic('my vpn drops the dns')") === "net" && J("MeridianSlots.topic('a poem about the sea')") === "", "a question gets its subject adapter, small talk none");
ok(J("MeridianSlots.topic('write c++ for llama.cpp')") === "code-c" && J("MeridianSlots.topic('llama.cpp is slow')") === "llm", "c++ is a language even before a space; llama.cpp is a project, not a C++ file");
ok(J(A + ".forBase('Qwen3.5-4B-Q4_K_M.gguf')") && J(A + ".forBase('Qwen_Qwen3.5-4B-Q4_K_M.gguf')") && !J(A + ".forBase('Qwen3.5-14B-Q4_K_M.gguf')") && !J(A + ".forBase('gemma-3-4b.gguf')"), "the adapters fit Qwen3.5-4B only");
ok(J(A + ".slotOf('/m/Qwen3.5-4B.code-py.lora.gguf')") === "code-py", "a file's slot is read from its name");
ok(Object.keys(J(A + ".SLOTS")).length === 14, "fourteen slots");
const jobs = J("Object.keys(MeridianBus.models().jobs)");
ok(jobs.length > 0 && J(A + ".portFor('" + jobs[0] + "')") > 0 && J(A + ".portFor('no-such-job')") === 0, "a job's first server comes from the bus's table", jobs.slice(0, 3).join(","));

(async () => {
  a.run(`var GETS = 0, LIST = [{ id: 0, path: "/m/Qwen3.5-4B.code-py.lora.gguf" }, { id: 1, path: "/m/Qwen3.5-4B.judge.lora.gguf" }];
         var GET_OK = function (u) { GETS++; return Promise.resolve({ ok: true, text: JSON.stringify(LIST) }); };
         var GET_FAIL = function (u) { GETS++; return Promise.resolve(null); };`);
  await a.run(`MeridianAdapters.lora("http://127.0.0.1:8080/v1", "code-py", GET_OK, "t").then(function (r) { R1 = r; })`);
  ok(JSON.stringify(a.run("R1")) === JSON.stringify([{ id: 0, scale: 1 }, { id: 1, scale: 0 }]), "the slot's adapter at 1, every other at 0", JSON.stringify(a.run("R1")));
  await a.run(`MeridianAdapters.lora("http://127.0.0.1:8080/v1", "judge", GET_OK).then(function (r) { R2 = r; })`);
  ok(a.run("GETS") === 1 && a.run("R2")[1].scale === 1, "the list is asked once a minute per server", a.run("GETS"));
  await a.run(`MeridianAdapters.lora("http://127.0.0.1:8080/v1", "android", GET_OK).then(function (r) { R3 = r; })`);
  ok(a.run("R3").every((x) => x.scale === 0) && a.run("R3").length === 2, "a slot the server has no file for: every adapter named at 0 (none runs at 1)");
  a.run("MeridianAdapters.forget()");
  await a.run(`MeridianAdapters.lora("http://127.0.0.1:8080/v1", "code-py", GET_FAIL).then(function (r) { R4 = r; })`);
  ok(Array.isArray(a.run("R4")) && a.run("R4").length === 2, "a failed read uses the last list the server gave (kept across page loads)", JSON.stringify(a.run("R4")));
  await a.run(`MeridianAdapters.lora("http://192.168.1.5:8080/v1", "code-py", GET_OK).then(function (r) { R5 = r; })`);
  ok(a.run("R5") === null, "a server that is not on this phone is never asked");
  a.run("MeridianAdapters.forget(); LIST = [];");
  await a.run(`MeridianAdapters.lora("http://127.0.0.1:8081/v1", "code-py", GET_OK).then(function (r) { R6 = r; })`);
  ok(a.run("R6") === null, "a server with no adapters: the plain base");
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
