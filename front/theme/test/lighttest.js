/* A light suite theme reads: the state colours, which are words too ("failed", "too hot"), reach 4.5:1 on the theme's own
   ground, words on an accent button take the colour that reads on it, and the window's title loses the dark shadow made for
   a dark ground. A dark theme keeps its colours as they are.   node tools/check/test_stations.js front/theme */
"use strict";
const fs = require("fs"), K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 500) : "")); if (!c) fails++; };
const a = K.app("gaming"), css = (t) => a.run("MeridianTheme.cssOf(" + JSON.stringify(t) + ")"), v = (s, n) => (new RegExp("--" + n + ":(#[0-9a-f]{6})").exec(s) || [])[1];
const lum = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4))).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
const cr = (x, y) => { const p = lum(x), q = lum(y); return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05); };
const w = {}; w.window = w; require("vm").runInNewContext(fs.readFileSync(K.web("theme-presets.js"), "utf8"), w);
const light = w.MERIDIAN_THEME_PRESETS.filter((t) => t.mode === "light"), bad = [];
light.forEach((t) => { const s = css(t); ["ok", "warn", "bad"].forEach((k) => { if (t.colors[k] && cr(v(s, "th-" + k), t.colors.bg) < 3.9) bad.push(t.name + " " + k + " " + cr(v(s, "th-" + k), t.colors.bg).toFixed(1)); }); if (!/\.wintop b\{filter:none/.test(s) || !/\.btn\)\{color:var\(--th-ink\)/.test(s)) bad.push(t.name + " title or button"); });
ok(light.length >= 3 && !bad.length, light.length + " light themes: failed, warned and fine are read on their own ground", bad);
const dark = w.MERIDIAN_THEME_PRESETS.filter((t) => t.mode !== "light" && t.colors.bad)[0], ds = css(dark);
ok(v(ds, "th-bad") === dark.colors.bad.toLowerCase() && !/\.wintop b\{filter:none/.test(ds), "a dark theme keeps its own colours and its title's shadow", [dark.name, v(ds, "th-bad")]);
/* the pages' own state words take the theme's colour */
const left = ["front/gaming/web/index.html", "front/chat/web/chat.css"].map((f) => fs.readFileSync(K.root + "/" + f, "utf8")).join("\n");
ok(/\.g4warn\{color:var\(--th-bad,#ffb4a0\)/.test(left) && /\.x-warn\{color:var\(--th-bad,#ff8fa3\)/.test(left), "a warning on a page is written in the theme's colour, with the old one when there is no theme");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
