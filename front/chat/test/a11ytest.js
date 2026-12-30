/* J6 accessibility, the parts in Chat and the family's shared buttons: a touch area of 48 x 48 around the small buttons
   (their look unchanged), and the empty chat's tiles staying on screen at Android's large font sizes (WebView multiplies
   text by the system font scale). The labels and the contrast were measured in a real browser: see CONTEXT.md.
   node tools/check/test_stations.js front/chat */
"use strict";
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..", "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let fails = 0;
const ok = (c, n) => { console.log((c ? "ok   " : "FAIL ") + n); if (!c) fails++; };
const css = read("front/chat/web/chat.css");
ok(/\.x-ib,\.x-round,\.x-send\{position:relative\}/.test(css) && /\.x-ib:after,\.x-round:after,\.x-send:after\{content:"";position:absolute;left:50%;top:50%;width:48px;height:48px;transform:translate\(-50%,-50%\)\}/.test(css),
  "Chat's header and composer buttons: a 48 x 48 touch area");
ok(/\.mshell-btn:after\{content:'';position:absolute;left:50%;top:50%;width:max\(100%,48px\);height:max\(100%,48px\)/.test(read("front/shell/web/mshell.js")), "the family header's buttons: at least 48 x 48");
ok(/#mau-btn:after,#mau \.mau-in \.mau-mic:after,#mau \.mau-in \.mau-go:after\{content:'';position:absolute;[^}]*width:max\(100%,48px\);height:max\(100%,48px\)/.test(read("voice/aurora/web/meridian-aurora.js")), "Aurora's orb, Speak and Send: at least 48 x 48");
ok(/#app \.x-gos\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/.test(css) && /#app \.x-starts\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/.test(css) && /#app \.x-go b\{[^}]*text-overflow:ellipsis/.test(css),
  "at large font sizes the tiles stay two columns on screen and their words are cut with …");
ok(/#mau \.mau-h \.mau-w,#mau \.mau-x\{width:36px;height:36px;[^"]*position:relative\}/.test(read("voice/aurora/web/meridian-aurora.js")) && /#mau \.mau-h\{gap:12px\}#mau \.mau-h \.mau-w:after,#mau \.mau-x:after\{content:'';position:absolute;left:50%;top:50%;width:48px;height:48px/.test(read("voice/aurora/web/meridian-aurora.js")),
  "Aurora's window header: 36 px buttons 12 apart, each answering within 48 x 48, the areas meeting without overlap");
const uefi = read("front/core/web/core-uefi.css");
ok(/min-width: calc\(48px \/ var\(--z, 1\)\)/.test(uefi) && /\.u-mode button::after \{[^}]*height: calc\(48px \/ var\(--z, 1\)\)/.test(uefi) && /\.u-apps \{[^}]*padding: 8px 12px 4px; \}/.test(uefi),
  "Core's EZ/ADV switch: 48 dp wide and a 48 dp touch area at Core's page zoom, with 8 px of room under the header");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
