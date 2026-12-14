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
  /* Chat has the sound and no living background (as the old Chat); Core draws the background in its own 3D menu */
  const gl = app !== "chat";
  if (app !== "core") ok(a.run("typeof MfxSound") === "object" && (a.run("typeof MfxGL") === "object") === gl, app + ": the sound engine" + (gl ? " and the living background are" : " is") + " there");
  ok(J("MeridianPage.has('theme.sound')") === (app !== "core" || a.run("typeof MfxSound") === "object") && J("MeridianPage.has('theme.gl')") === (a.run("typeof MfxGL") === "object"), app + ": what the theme loads it hands in to the page's lower parts, and only that");
}
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
