/* I7 the app's own icon in its header, from one place (meridian-frame.js MeridianFrame.mark), each app mapping
   img/app-icon.webp to its own picture (tools/gen/art.py makes them). node tools/check/test_stations.js front/theme */
"use strict";
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..", "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
for (const app of ["chat", "parallel", "gaming", "nullcloud"]) {
  const assets = JSON.parse(read("front/" + app + "/web/assets.json"));
  ok(assets.www["img/apps/" + app + ".webp"] === "front/theme/web/img/apps/" + app + ".webp" && !assets.www["img/meridian-emblem.webp"], app + ": it carries its own icon, not the M emblem");
  const a = K.app(app);
  const m = String(a.run("MeridianFrame.mark('" + app + "', 'x')"));
  ok(m === '<img class="x mf-appmark" src="img/apps/' + app + '.webp" alt="" draggable="false">', app + ": the mark comes from the one shared place", m);
}
ok(/const LOGO = window\.MeridianFrame && MeridianFrame\.mark \? MeridianFrame\.mark\("chat", "x-mark"\)/.test(read("front/chat/web/chat-main.js")), "Chat's header uses it");
for (const app of ["parallel", "gaming", "nullcloud"])
  ok(new RegExp('function meridianMark\\(\\) \\{[\\s\\S]{0,200}MeridianFrame\\.mark\\("' + app + '", "brandmark"\\)').test(read("front/" + app + "/web/index.html")), app + "'s header uses it");
ok(!/meridian-emblem/.test(read("front/chat/web/chat-main.js") + read("front/parallel/web/index.html") + read("front/gaming/web/index.html") + read("front/nullcloud/web/index.html")), "no header draws the M emblem any more");
const sz = (f) => { const b = fs.readFileSync(path.join(root, "front/theme/web/img/apps", f)); return b.slice(0, 4).toString() === "RIFF" && b.slice(8, 12).toString() === "WEBP"; };
ok(["chat", "parallel", "gaming", "nullcloud", "core"].every((a) => sz(a + ".webp")), "each app's mark is a WebP picture (tools/gen/art.py --check, run by tools/check/check.py, says it is its launcher art at 256 px)");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
