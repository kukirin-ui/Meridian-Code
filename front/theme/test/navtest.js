/* N the family's one bottom menu (meridian-nav.css): every app loads it and draws its tabs with it, in the owner's look
   (2026-12-13: rounded a little and raised, the current tab with a dark ground and its icon in the accent), and the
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
const every = css + read("front/theme/web/meridian-frame.css") + fs.readFileSync(path.join(__dirname, "..", "web", "mfx-design.js"), "utf8");
ok(!/button\.on::(before|after)\s*\{[^}]*width: ?3px/.test(every) && !/\.mf-more button\.on::before/.test(every), "no line of its own on the current tab, in any app (the owner, 28 December)");
ok(/min-height: 48px/.test(css), "every tab is at least 48 dp tall");
ok(!/#[0-9a-f]{3,6}\b(?![^;]*var\()/i.test(css.replace(/var\([^;]*\)/g, "")), "colours only from the theme (a hex only as a fallback inside var())");
const frame = read("front/theme/web/meridian-frame.css");
ok(/--mf-lift:/.test(frame) && /:active \{\s*transform: translateY\(1px\) !important; box-shadow: var\(--mf-press\)/.test(frame), "cards and buttons stand off the page and sink when pressed");
ok(/:is\(p\.sec, \.nmsec, \.pmsec, \.dghead, \.gnhead, \.ghhead, \.x-sec, \.x-sec2, \.tw-t\) \{[^}]*100% 2px no-repeat/.test(frame), "a strong glowing line over every category title");
ok(["ml-run", "ml-lap", "ml-fade", "ml-rim"].every((n) => new RegExp("@keyframes " + n + " \\{ 0% \\{[^}]*opacity: 0; \\}[^\\n]*100% \\{[^}]*opacity: 0; \\} \\}").test(css)) && /@keyframes ml-run \{[^\n]*translateX\(257\.14%\)/.test(css), "every light fades out completely inside its line before the next round: nothing runs off the screen (a piece 28% long moves by 72%)");
{ const uefi = read("front/core/web/core-uefi.css"), aurora = read("voice/aurora/web/meridian-aurora.js"), all = [css, frame, uefi].join("\n");
  const runs = all.match(/animation: ml-(run|lap|fade) var\(--ml-p[^)]*\) linear infinite/g) || [];
  ok(runs.length === 1 && /ml-lap/.test(runs[0]) && !/@keyframes (mg-|mf-spin|mf-run|u-spin|u-run)/.test(all) && !/animation-delay/.test(uefi), "the travelling light goes round the window only; the header, the menu and the boxes have a still one, strong in the middle and gone at both ends (the owner, 30 December)");
  const moved = css.match(/@keyframes ml-(run|lap|fade|out-l|out-r) [^\n]*/g) || [];
  ok(moved.length === 5 && moved.every((k) => !/--ml-/.test(k)) && !/var\(--ml-(x|ang)\)/.test(all + aurora), "the lights only move, turn and fade (transform, opacity): a page at rest is not styled and painted again for every frame");
  ok(!/(\.mf-run|\.mf-chase::before) \{[^}]*pointer-events: none !important; opacity: 0 !important[^}]*animation: ml-/.test(frame) && !/opacity: 0 !important; animation: ml-/.test(frame), "no !important on the opacity of a framed window's lights: it beats the animation, and they stayed unseen");
  ok(/html:is\(\.mf-still, \[data-mglow="off"\]\)\[data-mframe\]/.test(frame) && /html\[data-mglow="off"\]:root #mau::after/.test(css), "Light off also ends the framed windows' lights and Aurora's"); }
ok(/html:root:root:root \{ animation: none !important; \}/.test(css) && /body :is\(\.win, nav button, \.ico, \.meridian-pulse svg, \.bend, \.copyrule, \.ambient-scan, \.x-orb\),/.test(css) && /\.ambient-mist\)::after \{ animation: none !important; \}/.test(css), "the older lights are switched off in every app (window breathing, Gaming's pulse, Parallel's scan, NullCloud's mist)");
ok(/html\[data-mglow="off"\]:root/.test(css) && /\.mf-still, \.u-still, \.u-nolights, \[data-mlights="off"\]/.test(css), "off, and still when the owner switches Moving lights off");
{ const mfx = read("front/theme/web/mfx-design.js");
  ok(!/@keyframes/.test(mfx) && (mfx.match(/animation:ml-(run|rim) var\(--ml-p,9s\) linear infinite/g) || []).length === 1 && /html\.mfx-q\[data-mframe\]:root body \.win::after\{display:none!important\}/.test(mfx), "the design layer has no light of its own: its page rim and header line are the one light, and a framed window shows only the frame's"); }
const th = read("front/theme/web/meridian-theme.js"), studio = read("front/core/web/core-theme-studio.js");
ok(/glow: \["off", "on"\]/.test(th) && /R\.setAttribute\("data-mglow", \(m && m\.fx && m\.fx\.glow\) \|\| "on"\)/.test(th), "the theme carries fx.glow (on or off) and every app shows it");
ok(/\/\^ml-\/\.test\(a\.animationName \|\| ""\)/.test(th) && /D\.timeline\.currentTime - \(Date\.now\(\) % ML_P\)/.test(th) && /ML_P = 9000/.test(th) && /--ml-p: 9s/.test(css), "every light starts at the same wall-clock moment, so the five apps are in step (9 s in the script and in the style)");
ok(/s\.rim === false \? "off"/.test(th) && !/shape\.rim/.test(studio) && /title\("Light"\) \+ seg\(st, "fx\.glow", \[\["on", "On"\], \["off", "Off"\]\]/.test(studio), "Theme Studio's Light is on or off (a saved Off still means Off)");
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
ok(!/navHtml|data-nav-ui|mf-nav/.test(core) && /return h;/.test(core), "Core has one menu, the tabs at the top: no bottom menu repeating them");
const chat = read("front/chat/web/chat-front-chat.js");
ok(/x-pillbox[\s\S]{0,600}id="xplus"[\s\S]{0,300}<div class="x-field"><textarea id="draft"[\s\S]{0,600}id="xwave"[\s\S]{0,400}id="xmic"[\s\S]{0,300}id="stop"[\s\S]{0,300}id="send"/.test(chat), "Chat's pill box: + | field (with the voice wave) | microphone | Stop or Send");
ok(/id="xtools"/.test(chat), "the project button is still there");
/* a page's tabs and its stage rows take the bottom menu's look, from one place */
ok(/html:root \.mf-tabs > :is\(button, \.mf-tab\) \{[^}]*border-radius: var\(--th-r, 8px\)/.test(css) && /\.mf-tabs > button:is\(\.on, \[aria-selected="true"\], \[aria-checked="true"\]\) \{[^}]*rgba\(0, 0, 0, \.45\)/.test(css),
  "a page's tabs are rounded a little like the bottom menu, and the chosen one has its dark ground");
ok(/html:root \.mf-tabs > \.mf-miss \{[^}]*border-style: dashed/.test(css) && /\.mf-tabs > \.mf-miss > \.mf-inst \{/.test(css) && /:is\(button, \.mf-tab\):is\(\[aria-disabled="true"\], :disabled\) \{ opacity: \.45; \}/.test(css),
  "a choice that is not installed keeps the dashed edge and its Install button; one not ready yet is dimmed");
ok(/\.mf-tabs > button:is\([^)]*\)::before,\s*html:root \.mf-steps > li\.now::before \{[^}]*width: 3px; height: 70%/.test(css), "the chosen tab and the running stage have the glowing line at their start");
ok(/html:root \.mf-steps \{[^}]*grid-auto-flow: column[^}]*overflow-x: auto/.test(css), "stages stay on one row and scroll sideways when they do not fit: no stage alone on a second line");
const owners = { "lab/lab/web/meridian-labs.js": ["lbx-tabs mf-tabs", "lbx-stages mf-steps"], "front/parallel/web/index.html": ["lbx-tabs mf-tabs fxtabs", "gnstages mf-steps", "gnkrow mf-tabs"],
  "lab/lab/web/meridian-android-gen.js": ["gnstages mf-steps", "gnkrow mf-tabs"], "lab/lab/web/meridian-labs-library.js": ["gnkrow mf-tabs"] };
for (const f in owners) {
  const t = read(f);
  ok(owners[f].every((c) => t.includes('class="' + c)), f + " draws its tabs and stages with the shared classes");
  ok(!/\.(lbx-tabs|gnkrow) button[\[{.]|\.(lbx-stages|gnstages) (li|span)[\[{.]|gnstages" style=/.test(t), f + " keeps no style of its own for them (one place: meridian-nav.css)");
}
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
