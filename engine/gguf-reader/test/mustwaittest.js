/* a tap waits only when the other work would suffer, and the words say what for.   node engine/gguf-reader/test/mustwaittest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
const a = K.app("chat"), w = (k) => a.run("mustWait('" + k + "')");
a.run("X.mesh.models = [{ id: 'm1', name: 'Qwen 4B', file: 'q.gguf', on: true }]; busy = true;");
ok(w("start") === "" && w("short") === "", "an answer being written stops nobody", [w("start"), w("short")]);
a.run("loadBusy = 'm1';"); ok(/Qwen 4B is starting/.test(w("start")) && w("short") === "", "while a model starts, no other one starts, but a command runs", [w("start"), w("short")]);
a.run("loadBusy = ''; benchBusy = 'm1';"); ok(/speed of Qwen 4B is being measured/.test(w("start")) && /being measured/.test(w("short")), "a speed test has the phone for itself", [w("start"), w("short")]);
a.run("benchBusy = ''; fitUi.busy = 'm1';"); ok(/fit test/.test(w("start")) && w("short") === "", "a fit test holds only starts", [w("start"), w("short")]);
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
