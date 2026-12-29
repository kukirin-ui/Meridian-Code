/* 600 sentences as people say them (said.json: English, Croatian, German; plain, short, with typing faults, two orders in one,
   questions, things she cannot do, unclear ones), what each orders, and talk that orders nothing.
     node voice/aurora/test/wordstest.js */
"use strict";
const fs = require("fs"), path = require("path"), M = require("../web/meridian-words.js"); let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 900) : "")); if (!c) fails++; };
const key = (t, i) => t + ":" + ["do", "what", "app", "which", "on", "port", "size", "lang"].filter((k) => i[k] !== undefined).map((k) => i[k]).join(","), of = (t) => (M.steps(t) || []).map((a) => key(a.ask, a.input)).join(" + ");
const said = JSON.parse(fs.readFileSync(path.join(__dirname, "said.json"), "utf8"));
for (const l of ["en", "hr", "de"]) { const all = said.filter((x) => x.lang === l), wrong = [], none = []; all.forEach((x) => { const g = of(x.say), w = x.want.map((a) => key(a.tool, a.in)).join(" + "); if (g !== w) (g ? wrong : none).push(x.say + " => " + g); }); ok(wrong.length <= 2 && wrong.length + none.length <= 14, l + ": " + (all.length - wrong.length - none.length) + " of " + all.length + " understood, " + none.length + " left to the old way, " + wrong.length + " wrong", wrong.concat(none)); }
/* 600 more, harder: corrections in mid-sentence, before and after, "but not", dictation without commas. What she does wrong is worse than what she leaves to the model, so it has its own limit */
const more = JSON.parse(fs.readFileSync(path.join(__dirname, "said2.json"), "utf8"));
for (const l of ["en", "hr", "de"]) { const all = more.filter((x) => x.lang === l), wrong = [], none = []; all.forEach((x) => { const g = of(x.say), w = x.want.map((a) => key(a.tool, a.in)).join(" + "); if (g !== w) (g ? wrong : none).push(x.say + " => " + g); }); ok(wrong.length <= 4 && wrong.length + none.length <= 40, l + ", harder: " + (all.length - wrong.length - none.length) + " of " + all.length + " understood, " + none.length + " left to the model, " + wrong.length + " wrong", wrong); }
/* 600 nobody had seen (wave 7): the first time she did 93 of them wrong, because she acted on the part she understood. An order for the phone
   is now taken only when she knows every word and everything that is named is done; the rest is the model's */
{ const third = JSON.parse(fs.readFileSync(path.join(__dirname, "said3.json"), "utf8")); let right = 0, wrong = 0; third.forEach((x) => { const g = of(x.say), w = x.want.map((a) => key(a.tool, a.in)).join(" + "); if (g === w) right++; else if (g) wrong++; });
  ok(right >= 260 && wrong <= 27, "600 as people really say it: " + right + " done, " + (600 - right - wrong) + " left to the model, " + wrong + " wrong"); }
ok(of("starte den server auf port acht null neun vier") === "models.serve:true,8094" && of("open chat, but first turn off low-power mode") === "phone.do:battery-saver,false + phone.do:open-app,chat", "a port said digit by digit, and what comes first is done first", of("open chat, but first turn off low-power mode"));
ok(of("pusti mi neku playlistu na spotifyu") === "" && of("akkusparmodus aus, bin gelandet") === "phone.do:battery-saver,false", "a short word is not taken for a switch, and on and off are not mixed up", of("akkusparmodus aus, bin gelandet"));
const out = said.filter((x) => !x.want.length); ok(out.every((x) => !M.steps(x.say)), out.length + " orders she cannot carry out, or that say too little: nothing is done", out.filter((x) => M.steps(x.say)).map((x) => x.say));
const talk = ["why is my phone slow", "what does ram do", "how do i save battery", "tell me about wifi", "my garden looks strange this week", "is a gpu better than a cpu", "zašto se mobitel grije", "što radi procesor", "kako da oslobodim memoriju", "warum ist mein akku leer", "what should i cook tonight", "i like the parallel lines in this picture", "my memory of that day is weak", "the battery of my car is dead"];
ok(talk.every((t) => !M.steps(t)), "talk is not an order", talk.filter((t) => M.steps(t)).map((t) => t + " => " + of(t)));
ok(of("turn off wifi") === "" && of("ugasi wifi") === "", "Wi-Fi is never switched off by a word: Aurora herself may need it");
ok(of("read https://a.example/x and then juggle three of them") === "", "a sentence with a part she does not know is not done in part");
const t0 = Date.now(); for (let i = 0; i < 300; i++) M.steps("Provjeri bateriju pa uključi štednju baterije " + i); ok(Date.now() - t0 < 600, "a sentence takes " + ((Date.now() - t0) / 300).toFixed(2) + " ms");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
