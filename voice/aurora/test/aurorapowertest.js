/* Aurora's master switch in an app's page (meridian-aurora.js): with Core's auralis/enabled "0" she offers nothing and
   says nothing; with it on she works as before.   node tools/test_stations.js voice/aurora */
"use strict";
const K = require("../../../tools/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const a = K.app("parallel");
const has = () => a.run("typeof MeridianAurora === 'object' && typeof MeridianAurora.enabled === 'function'");
ok(has(), "the app's page has Aurora, with her switch");
a.run("window.__auro = '0'; window.MeridianData = { available: function () { return '1'; }, get: function (ns, k) { return ns === 'auralis' && k === 'enabled' ? window.__auro : null; }, put: function () {} }");
ok(a.run("MeridianAurora.enabled()") === false, "Core says off: she is off");
a.run("window.__made = 0; var __ce = document.createElement; document.createElement = function (t) { window.__made++; return __ce.apply(document, arguments); }");
a.run("MeridianAurora.open(); MeridianAurora.say('hello', []); MeridianAurora.tour()");
ok(a.run("window.__made") === 0, "off: opening her, making her speak or a tour makes nothing on the screen", a.run("window.__made"));
ok(a.run("MeridianAurora.hear('what is this') === false") === true, "off: she hears nothing");
a.run("window.__auro = '1'");
ok(a.run("MeridianAurora.enabled()") === true, "Core says on: she is on again");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
