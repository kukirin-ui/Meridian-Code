/* The family's look (front/theme) in every app's real page: the Tweaks scheme escapes every text it is given, the suite's
   theme takes only known values (a colour is a hex colour, numbers stay in their range, an app's own change on top), a
   theme is kept for the next start, and the sound engine and background are
   there in every app.   node front/theme/test/themetest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 300) : "")); if (!c) fails++; };
for (const app of ["chat", "gaming", "parallel", "nullcloud", "core"]) {
  const a = K.app(app), J = (code) => JSON.parse(a.run("JSON.stringify(" + code + ")"));
  ok(a.run("typeof MeridianTheme") === "object" && a.run("typeof MeridianTW") === "object", app + ": the theme and the Tweaks scheme are loaded");
  if (app === "chat") {
    ok(J("MeridianTW.esc('<img src=x onerror=alert(1)>&\"')") === "&lt;img src=x onerror=alert(1)&gt;&amp;&quot;", "every text the Tweaks scheme is given is escaped");
    const tt = a.run("MeridianTW.title('<script>x</script>', '<b onerror=alert(1)>')");
    ok(!/<script|<b /.test(tt) && /&lt;script&gt;/.test(tt), "a title with markup shows it as text", tt);
    a.run(`MeridianTheme.apply({ name: "T<x>", mode: "dark", colors: { bg: "#000000", accent: "red; background:url(x)", text: "#ffffff" }, shape: { radius: 999 }, glass: { alpha: 7 }, bogus: 1,
           apps: { chat: { colors: { accent: "#ff00aa" } } } });`);
    const cur = J("MeridianTheme.current()");
    ok(cur && !cur.colors.accent && cur.colors.bg === "#000000" && cur.shape.radius === 32 && cur.glass.alpha === 1 && !("bogus" in cur), "only known values: a colour must be a hex colour, numbers are kept in their range, unknown keys dropped", JSON.stringify(cur));
    ok(J("localStorage.getItem('m-theme3')") === null, "apply() only shows a theme: nothing is kept");
    ok(/Only Core's page publishes/.test(J("MeridianTheme.publish({ name: 'X' }).why")), "an app cannot publish the suite's theme: only Core's page does");
    a.run(`window.MeridianData = Object.assign(window.MeridianData || {}, { pub: function (port, json) { PUB = [port, JSON.parse(json)]; return JSON.stringify({ ok: true }); } });`);
    ok(J("MeridianTheme.publish({ name: 'Core theme', colors: { bg: '#101820' } }).ok") === true && J("PUB[0]") === "prm.theme" && J("PUB[1].v") === 1, "Core publishes it on prm.theme, cleaned and versioned");
    ok(J("JSON.parse(localStorage.getItem('m-theme3')).name") === "Core theme", "a published theme is kept for the next start");
    ok(J("MeridianTheme.publish(null).ok") === true && J("PUB[1].reset") === true && J("localStorage.getItem('m-theme3')") === null, "back to Meridian: a reset is published and nothing is kept");
  }
  /* the four apps have the sound and the calm field (meridian-fx.js), and none carries the old picture (2026-12-25: 1.2 MB and
     a WebGL scene at every start); Core draws its picture in its own 3D menu */
  const gl = app === "core";
  if (app !== "core") ok(!Object.keys(JSON.parse(require("fs").readFileSync(require("path").join(__dirname, "../../" + app + "/web/assets.json"), "utf8")).www).some((f) => /^img\/bg\/|^mfx-gl/.test(f)), app + ": no old picture in the app");
  if (app !== "core") ok(a.run("typeof MfxSound") === "object" && (a.run("typeof MfxGL") === "object") === gl, app + ": the sound engine is there, the old picture is not");
  ok(J("MeridianPage.has('theme.sound')") === (app !== "core" || a.run("typeof MfxSound") === "object") && J("MeridianPage.has('theme.gl')") === (a.run("typeof MfxGL") === "object"), app + ": what the theme loads it hands in to the page's lower parts, and only that");
}
/* 2026-12-22 a theme chosen in Core is the theme everywhere: every look Theme Studio offers brings a ground of its own or asks
   for Meridian's scene, and that ground wins over every page's own. (18 palettes had no ground, so Meridian's pictures stayed
   behind them; and the pages' own !important rules were stronger, so no theme's ground colour reached the screen.) */
{
  const fs = require("fs"), path = require("path"), vm = require("vm"), root = path.resolve(__dirname, "../../.."), rd = f => fs.readFileSync(path.join(root, f), "utf8");
  const w = {}; w.window = w; vm.createContext(w); vm.runInContext(rd("front/theme/web/meridian-looks.js"), w); vm.runInContext(rd("third/themes/web/theme-presets.js"), w);
  const looks = [...w.MERIDIAN_LOOKS.own, ...w.MERIDIAN_LOOKS.scene, ...w.MERIDIAN_THEME_PRESETS].filter(t => !t.meridian), scene = w.MERIDIAN_LOOKS.scene.map(t => t.name);
  const a = K.app("parallel"), css = t => a.run("MeridianTheme.cssOf(" + JSON.stringify(t) + ")"), steps = c => /:is\(#mfx-gl,#mfx-field,#mfx-veil,#xbg\)\{display:none!important\}/.test(c);
  const kept = looks.filter(t => scene.indexOf(t.name) < 0 && !steps(css(t))).map(t => t.name);
  ok(looks.length > 25 && !kept.length, "every theme but Meridian's own scenes takes Meridian's picture away (" + looks.length + " looks)", kept.join(", "));
  ok(scene.length === 3 && looks.filter(t => scene.indexOf(t.name) >= 0).every(t => !steps(css(t))), "the looks built on Meridian's scene keep it");
  ok(a.run("MeridianTheme.clean({ name: 'x', colors: { accent: '#ff0000' } }).bg === undefined"), "a theme without a ground colour of its own leaves the scene");
  /* specificity (ids are not used here): classes + attributes + pseudo-classes, then elements */
  const spec = x => (x.match(/\.[\w-]+|\[[^\]]*\]|:(?!:)[\w-]+/g) || []).length * 100 + (x.replace(/\[[^\]]*\]|\.[\w-]+|:[\w-]+/g, " ").match(/[a-z]+/g) || []).length;
  const ground = css({ name: "x", mode: "dark", colors: { bg: "#123456", text: "#ffffff" } }), mine = /(html(?:\.mth)+)\{background:#123456!important\}/.exec(ground), body = /(html(?:\.mth)+ body)\{background:transparent!important\}/.exec(ground);
  const rivals = [];
  for (const f of ["front/theme/web/meridian-fx.js", "front/theme/web/mfx-design.js", "front/theme/web/meridian-frame.css", "front/chat/web/index.html", "front/parallel/web/index.html", "front/gaming/web/index.html", "front/nullcloud/web/index.html"])
    for (const m of rd(f).matchAll(/([^{}'"`;]+(?:"[\w-]+"[^{}'"`;]*)*)\{[^{}]*background(?:-color)?:[^;}]*!important/g))
      m[1].split(",").map(x => x.trim().replace(/^.*\n/s, "")).filter(x => /^(html[^\s>+~]*(\s+body[^\s>+~]*)?|body[^\s>+~]*)$/.test(x) && !/::/.test(x)).forEach(x => rivals.push([spec(x), x, f]));
  const top = rivals.sort((p, q) => q[0] - p[0])[0];
  ok(mine && body && rivals.length >= 3 && spec(mine[1]) > top[0], "the theme's ground is stronger than every page's own (" + rivals.length + " of them)", top && top.join(" "));
  const mut = looks.filter(t => { const m = /--th-muted:(#[0-9a-f]{6})/.exec(css(t)), c = t.colors; return m && [c.bg, c.surface].some(g => g && a.run("MeridianTheme.contrast('" + m[1] + "','" + g + "')") < 4.5 && m[1] !== c.text.toLowerCase()); }).map(t => t.name);
  ok(!mut.length, "the quiet text reads on the theme's windows in every look", mut.join(", "));
}
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
