/* Share → Ask Aurora (MeridianAurora.share): she says what was shared and keeps it in her field for a question; a file
   with no text is pointed to Meridian Chat; switched off, she does nothing.
   node tools/check/test_stations.js voice/aurora */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
(async function () {
  const a = K.app("chat");
  const said = () => a.run("window.__said[window.__said.length - 1] || ''");
  a.run("window.MeridianData = { available: function () { return '1'; }, get: function (ns, k) { return ns === 'auralis' && k === 'enabled' ? '1' : null; }, put: function () { return 'ok'; } }");
  a.run("function DOMMatrixReadOnly(){ this.e = 0; this.f = 0; } window.DOMMatrixReadOnly = DOMMatrixReadOnly; window.__said = []; window.MeridianVoice = { ready: function () { return true; }, say: function (t) { window.__said.push(t); }, stop: function () { }, speaking: function () { return false; } }");
  a.run("MeridianAurora.share('https://example.com', 0)");
  ok(/You shared this with me/.test(said()), "she says what was shared and waits for a question", said());
  a.run("MeridianAurora.share('', 2)");
  ok(/Share a picture or a file to Meridian Chat instead/.test(said()), "a file with no text is pointed to Meridian Chat", said());
  a.run("window.__said = []; MeridianData.get = function (ns, k) { return ns === 'auralis' && k === 'enabled' ? '0' : null; }; MeridianAurora.share('x', 0)");
  ok(a.run("window.__said.length") === 0, "switched off she does nothing");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
