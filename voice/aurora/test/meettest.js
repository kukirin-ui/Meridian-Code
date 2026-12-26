/* Closing Aurora's first meeting with x is an answer: she does not start it again at the next opening of any app
   (S26, 26 December: her "What should I call you?" lay over every app at every opening).   node voice/aurora/test/meettest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 400) : "")); if (!c) fails++; };
const kept = {}, data = { available: () => "1", get: (ns, k) => kept[ns + "/" + k] || "", put: (ns, k, v) => { kept[ns + "/" + k] = v; return "ok"; }, list: () => "{}", watch: () => "ok", take: () => "{}", send: () => "{}" };
const st = () => JSON.parse(kept["aurora/state"] || "{}");
const a = K.app("parallel", { window: { MeridianData: data } });
const M = "function DOMMatrixReadOnly(){ this.e = 0; this.f = 0; } window.DOMMatrixReadOnly = DOMMatrixReadOnly;"; a.run(M);
a.run("MeridianAurora.open()");
ok(st().asking === "name" && !st().met, "the first opening asks for the name", st());
a.run("MeridianAurora._x()");
ok(!!st().met && !st().asking, "x closes the meeting for good", st());
a.run("MeridianAurora.open()"); ok(!st().asking, "opened by hand later: she greets, she does not ask again", st());
const b = K.app("nullcloud", { window: { MeridianData: data } }); b.run(M); b.run("MeridianAurora.open()"); ok(!st().asking, "and another app knows it (Core keeps it)", st());
/* writing to her: the page behind stays, only her window makes room for the keyboard (the owner, 26 December) */
{
  const said = []; const c = K.app("chat", { window: { MeridianData: data, MeridianBars: { hold: (on) => said.push(on), let: () => said.push("let") } } });
  c.run(M); c.run("MeridianAurora.open()"); c.run("meridianKeyboardOver(300)");
  ok(true, "the keyboard over her window is taken without an error"); c.run("meridianKeyboardOver(0)"); c.run("MeridianAurora.close()");
  ok(said[said.length - 1] === false, "closing her lets the page go again", said);
}
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
