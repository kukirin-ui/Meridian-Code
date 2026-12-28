/* the header and the Tweaks page fit the phone (2026-12-21, 4.0.6 screenshots): the port chip shows only the number
   ("8080"), so the Termux and Core status beside it keep their room, and the full name stays in the picker; tapping a
   Tweaks tab never scrolls the app sideways (a larger phone font used to push the page about a fifth off screen).
   node tools/check/test_stations.js front/chat */
"use strict";
const fs = require("fs"), path = require("path");
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const a = K.app("chat");
let h = String(a.run("portChip()"));
const vis = h.replace(/<select[\s\S]*<\/select>/, "").replace(/<[^>]+>/g, "");
ok(/^\d{4}$/.test(vis.trim()), "the chip shows only the port number", vis);
a.run("X.mesh.models = [{ id: 'q', name: 'Qwen3.5-4B', file: 'q.gguf' }]; pipeState().fixer = 'q'; X.workPort = 0;"); h = String(a.run("portChip()"));
ok(/<option value="8080"[^>]*>Qwen3\.5-4B · 8080</.test(h) && /title="8080 · Qwen3\.5-4B"/.test(h), "the picker says which model answers on which port", h.slice(0, 300));
ok(/id="xport"/.test(h) && /aria-label="Who answers: 8080 · Qwen3\.5-4B"/.test(h), "the picker keeps its id and says the full name to TalkBack");
ok(!/>[^<]*8084</.test(h) && !/>[^<]*8085</.test(h) && /<option value="8081"[^>]*disabled/.test(h), "no embedding or reranking port to talk to, and a port without a model cannot be picked", h);
/* Tweaks' own wiring (PhonePage.wire) with stand-in tab buttons: the tap must not call scrollIntoView, which also
   scrolls the app frame sideways when the tab row is wider than the screen */
a.run("window.__siv = 0; window.__btns = ['models', 'guard'].map(function (k) { return { k: k, getAttribute: function (n) { return n === 'data-pgsec' ? k : null; }, scrollIntoView: function () { window.__siv++; } }; });"
  + "var D0 = document; globalThis.document = new Proxy(D0, { get: function (t, k) {"
  + "  if (k === 'querySelectorAll') return function (sel) { return /data-pgsec/.test(sel) ? window.__btns : []; };"
  + "  if (k === 'querySelector') return function (sel) { if (/data-pgsec/.test(sel)) return window.__btns[1]; if (/x-sheet/.test(sel)) return { scrollTop: 9, scrollIntoView: function () { window.__siv++; } }; return null; };"
  + "  return t[k]; } });"
  + "paint = function () {}; xsheet = 'phone'; X.tweaksSec = 'models'; PhonePage.wire();");
ok(a.run("typeof window.__btns[1].onclick") === "function", "Tweaks wires its tabs");
a.run("window.__btns[1].onclick()");
ok(a.run("X.tweaksSec") === "guard" && a.run("window.__siv") === 0, "tapping Guard opens it and scrolls nothing sideways", a.run("window.__siv"));
const tw = fs.readFileSync(path.join(__dirname, "..", "..", "theme", "web", "meridian-tw.css"), "utf8");
ok(/\.tw3 \.tw-nav\{[^}]*repeat\(var\(--tw-n, 5\),minmax\(0,1fr\)\)/.test(tw) && /\.tw3 \.tw-nav button\{[^}]*text-overflow:ellipsis/.test(tw), "the tab row always fits the width; a long word ends in …");
const css = fs.readFileSync(path.join(__dirname, "..", "web", "chat.css"), "utf8");
ok(/#app\{[^}]*overflow:clip/.test(css), "the app frame cannot be scrolled sideways by code");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
