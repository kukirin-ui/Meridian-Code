/* Core's ring (core-page.js mapDrawer): the eight parts of Core and the four apps, and no shortcut that its app does not know.
   node tools/check/test_stations.js front/core */
"use strict";
const fs = require("fs"), path = require("path"), root = path.join(__dirname, "..", "..", "..");
globalThis.window = globalThis;
require("../web/core-apps.js");
let bad = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (c || x === undefined ? "" : "  | " + JSON.stringify(x))); if (!c) bad++; };
const page = fs.readFileSync(path.join(root, "front/core/web/core-page.js"), "utf8");
ok(CoreApps.APPS.length === 4 && CoreApps.APPS.every((a) => CoreApps.AT[a[0]].length), "each app stands on the ring with its shortcuts");
const lost = [];
for (const a of CoreApps.APPS) {
  const dir = path.join(root, "front", a[0], "web"), text = fs.readdirSync(dir).filter((f) => /\.(js|html)$/.test(f)).map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("\n");
  const from = text.indexOf("MeridianShortcut.ready({"), table = text.slice(from, from + 1600);
  for (const s of CoreApps.AT[a[0]]) if (s[0] !== "home" && !new RegExp("[{,\\s]\"?" + s[0] + "\"?: *function").test(table)) lost.push(a[0] + " › " + s[0]);
}
ok(!lost.length, "every shortcut opens a screen its app has (MeridianShortcut)", lost);
ok(!/id="core-apps"/.test(page) && /concat\(W\.CoreApps\.APPS/.test(page), "the apps stand on the ring only, not in a second row");
ok(/ringMoved\) \{ ringMoved = false; return; \}/.test(page), "the end of a turn is no tap");
ok(/mapNew = false;\n    if \(panel/.test(page) && /\.u-map\.new \.u-map-in \{ animation/.test(fs.readFileSync(path.join(root, "front/core/web/core-uefi.css"), "utf8")), "it slides in when it is opened, not with every redraw behind it");
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
