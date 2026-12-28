/* One button in all five apps: the frame's last block names every kind of button the apps use, and no app's own sheet says
   something else with more weight.   node tools/check/test_stations.js front/theme */
"use strict";
const fs = require("fs"), path = require("path"), ROOT = path.resolve(__dirname, "../../..");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
const css = fs.readFileSync(path.join(__dirname, "../web/meridian-frame.css"), "utf8"), at = css.indexOf("one button in all five apps");
const block = css.slice(at).replace(/\/\*[\s\S]*?\*\//g, "");
ok(at > 0, "the block is there");
for (const k of [".pw-b", ".tw-b", ".x-btn", ".ghbtn", ".ghgo"]) ok(new RegExp("\\" + k + "\\b[^{]*\\{[^}]*font-size: 13px !important[^}]*font-weight: 600 !important[^}]*text-transform: none !important").test(block), k + " has the family's letters");
const nav = fs.readFileSync(path.join(__dirname, "../web/meridian-nav.css"), "utf8"), main = nav.slice(nav.indexOf("the main button of a page, in all five apps"));
ok(/\.tw-b\.pri, \.pw-b\.pri, \.btn:not\(/.test(main) && /color-mix\(in srgb, var\(--mb\) 1\d%/.test(main) && /box-shadow: none !important/.test(main), "the main button is dark with a thin edge in the app's colour and does not shine (the owner, 28 December)");
for (const a of ["chat", "core", "gaming", "parallel", "nullcloud"]) ok(/meridian-nav\.css/.test(fs.readFileSync(path.join(ROOT, "front", a, "web/index.html"), "utf8")), a + " has it");
ok(/:active \{ transform: translateY\(1px\)/.test(block), "pressed, it sinks");
/* the frame is on every app's page */
for (const a of ["chat", "core", "gaming", "parallel", "nullcloud"]) {
  const list = fs.readFileSync(path.join(ROOT, "front", a, "web/assets.json"), "utf8"), page = fs.readFileSync(path.join(ROOT, "front", a, "web/index.html"), "utf8");
  ok(/meridian-frame\.css|core-uefi\.css/.test(list + page), a + " carries it");
}
/* Core draws the same button from its own sheet (it has no frame): the same size, weight and light */
const core = fs.readFileSync(path.join(ROOT, "front/core/web/core-uefi.css"), "utf8");
ok(/\.tw-b[^{]*\{[^}]*600[^}]*13px/.test(core) && !/\.tw-b[^{]*\{[^}]*text-transform: ?uppercase/.test(core), "Core's button: 600 13px, no capitals");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
