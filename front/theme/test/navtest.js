/* N the family's one bottom menu (meridian-nav.css): every app loads it and draws its tabs with it, in the owner's look
   (2026-12-13: rounded a little and raised, the current tab with a dark ground and a glowing line at its start), and the
   living glow round the screen that Theme Studio's Glow picks. node tools/check/test_stations.js front/theme */
"use strict";
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..", "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const css = read("front/theme/web/meridian-nav.css");
ok(/nav\.mf-nav button \{[^}]*border-radius: var\(--th-r, 8px\)/.test(css) && /body nav\.mf-nav button \{[^}]*border-radius: var\(--mf-r\)/.test(read("front/theme/web/meridian-frame.css")), "the tabs are rounded a little (the theme's radius, 8 px by default), never pills");
ok(/nav\.mf-nav button\.on \{[^}]*rgba\(0, 0, 0, \.45\)/.test(css), "the current tab has a dark ground");
ok(/nav\.mf-nav button\.on::before \{[^}]*width: 3px; height: 70%/.test(css), "the current tab has the glowing line at its start, 70 % tall");
ok(/min-height: 48px/.test(css), "every tab is at least 48 dp tall");
ok(!/#[0-9a-f]{3,6}\b(?![^;]*var\()/i.test(css.replace(/var\([^;]*\)/g, "")), "colours only from the theme (a hex only as a fallback inside var())");
const frame = read("front/theme/web/meridian-frame.css");
ok(/--mf-lift:/.test(frame) && /:active \{\s*transform: translateY\(1px\) !important; box-shadow: var\(--mf-press\)/.test(frame), "cards and buttons stand off the page and sink when pressed");
ok(/:is\(p\.sec, \.nmsec, \.pmsec, \.dghead, \.gnhead, \.ghhead, \.x-sec, \.x-sec2, \.tw-t\) \{[^}]*100% 2px no-repeat/.test(frame), "a strong glowing line over every category title");
ok(/html:root:not\(\[data-mglow="off"\]\)::before/.test(css) && /\[data-mglow="travel"\]/.test(css) && /\[data-mglow="aurora"\]/.test(css) && /mf-still, \[data-motion="reduce"\]\)::before/.test(css), "the glow: breathing by default, travelling, aurora or off; still with motion off");
const th = read("front/theme/web/meridian-theme.js"), studio = read("front/core/web/core-theme-studio.js");
ok(/glow: \["off", "breathe", "travel", "aurora"\]/.test(th) && /R\.setAttribute\("data-mglow", \(m && m\.fx && m\.fx\.glow\) \|\| "breathe"\)/.test(th), "the theme carries fx.glow and every app shows it");
ok(/s\.rim === false \? "off"/.test(th) && !/shape\.rim/.test(studio) && /title\("Glow"\) \+ seg\(st, "fx\.glow"/.test(studio), "Glow replaced the old travelling-light switch (a saved Off still means Off)");
ok(!/body nav button\.on::after \{[^}]*height: 2px/.test(frame), "the frame layer draws no line on top of the current tab");
for (const app of ["chat", "parallel", "core", "gaming", "nullcloud"]) {
  const html = read("front/" + app + "/web/index.html"), assets = JSON.parse(read("front/" + app + "/web/assets.json"));
  ok(/<link rel="stylesheet" href="meridian-nav\.css"\/>/.test(html) && assets.www["meridian-nav.css"] === "front/theme/web/meridian-nav.css", app + " loads the shared menu");
}
for (const app of ["parallel", "gaming", "nullcloud"]) {
  const m = read("front/" + app + "/web/index.html").match(/<nav class="mf-nav" aria-label="Main">([\s\S]*?)<\/nav>/);
  ok(m && (m[1].match(/<button/g) || []).length <= 6, app + " draws its tabs in the shared menu");
}
ok(/<div class="mf-more" id="mfmore" role="menu"[^>]*hidden>[\s\S]*data-view="plan"[\s\S]*data-view="console"[\s\S]*data-view="labs"[\s\S]*data-view="tools"/.test(read("front/parallel/web/index.html")), "Parallel's More holds Plan, Console, Labs and Tools");
const a = K.app("chat");
const nav = String(a.run("navHtml()"));
ok((nav.match(/data-xnav=/g) || []).length === 4 && /data-xnav="chat" class="on"/.test(nav), "Chat: Chat, Models, Files, Settings; Chat is lit with no page open", nav.slice(0, 120));
a.run("xsheet = 'lab'"); ok(/data-xnav="phone" class="on"/.test(String(a.run("navHtml()"))), "Chat: Model Lab lights Models");
a.run("xsheet = 'tfiles'"); ok(/data-xnav="files" class="on"/.test(String(a.run("navHtml()"))), "Chat: Storage lights Files");
const core = read("front/core/web/core-page.js");
ok(/\["home", "Home"[\s\S]*\["boot", "Models"[\s\S]*\["health", "Health"[\s\S]*\["aurora", "Aurora"[\s\S]*\["look", "Settings"/.test(core) && /return h \+ navHtml\(\);/.test(core), "Core: Home, Models, Health, Aurora, Settings under its footer");
const chat = read("front/chat/web/chat-front-chat.js");
ok(/x-pillbox[\s\S]{0,600}id="xplus"[\s\S]{0,300}<div class="x-field"><textarea id="draft"[\s\S]{0,600}id="xwave"[\s\S]{0,400}id="xmic"[\s\S]{0,300}id="stop"[\s\S]{0,300}id="send"/.test(chat), "Chat's pill box: + | field (with the voice wave) | microphone | Stop or Send");
ok(/id="xtools"/.test(chat), "the project button is still there");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
