/* Part 6: Chat Light and System-light CSS variables meet WCAG 2.1 AA contrast (>= 4.5:1)
   without touching front/theme or clobbering suite themes (.mth). */
"use strict";
const fs = require("fs");
const path = require("path");

let pass = 0, fail = 0;
function ok(c, name, detail) {
  if (c) pass++;
  else { fail++; console.error("FAIL:", name, detail || ""); }
}

function hexToRgb(h) {
  const s = h.replace("#", "").trim();
  const f = s.length === 3 ? s.split("").map((c) => c + c).join("") : s;
  return [parseInt(f.slice(0, 2), 16), parseInt(f.slice(2, 4), 16), parseInt(f.slice(4, 6), 16)];
}
function lum(rgb) {
  const c = rgb.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a, b) {
  const l1 = lum(hexToRgb(a)), l2 = lum(hexToRgb(b));
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}
function parseVars(block) {
  const out = {};
  for (const m of block.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;}]+)/gi)) out[m[1]] = m[2].trim();
  return out;
}

const root = path.resolve(__dirname, "../../..");
const html = fs.readFileSync(path.join(root, "front/chat/web/index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "front/chat/web/chat.css"), "utf8");

/* 1. Unified light palette on html[data-family="chat"][data-theme="light"] and system light */
const mLight = html.match(/html\[data-family="chat"\]\[data-theme="light"\]\s*\{([^}]+)\}/);
ok(!!mLight, "Chat defines unified light variables block");
const lv = mLight ? parseVars(mLight[1]) : {};
ok(!!lv["--bg"] && !!lv["--fg"] && !!lv["--muted"] && !!lv["--win"] && !!lv["--plate"] && !!lv["--accent"] && !!lv["--btnfg"],
  "Chat light block sets core surface, ink, muted, and accent variables", JSON.stringify(lv));

const surfaces = [lv["--bg"], lv["--win"], lv["--plate"], lv["--card"], lv["--field"]].filter((v) => v && v.startsWith("#"));
for (const bg of surfaces) {
  ok(contrast(lv["--fg"], bg) >= 4.5, "fg on " + bg + " >= 4.5:1", contrast(lv["--fg"], bg).toFixed(2));
  ok(contrast(lv["--muted"], bg) >= 4.5, "muted on " + bg + " >= 4.5:1", contrast(lv["--muted"], bg).toFixed(2));
  ok(contrast(lv["--accent"], bg) >= 4.5, "accent on " + bg + " >= 4.5:1", contrast(lv["--accent"], bg).toFixed(2));
  ok(contrast(lv["--ok"], bg) >= 4.5, "ok on " + bg + " >= 4.5:1", contrast(lv["--ok"], bg).toFixed(2));
  ok(contrast(lv["--bad"], bg) >= 4.5, "bad on " + bg + " >= 4.5:1", contrast(lv["--bad"], bg).toFixed(2));
}
ok(contrast(lv["--btnfg"], lv["--accent"]) >= 4.5, "btnfg on accent >= 4.5:1", contrast(lv["--btnfg"], lv["--accent"]).toFixed(2));

/* 2. Frame variables guarded by :not(.mth) so suite themes still win */
const mFrame = html.match(/html\[data-family="chat"\]\[data-theme="light"\]:not\(\.mth\)\s*\{([^}]+)\}/);
ok(!!mFrame, "Chat sets light frame variables (--mf-bg/--mf-panel) guarded by :not(.mth)");
const fv = mFrame ? parseVars(mFrame[1]) : {};
ok(fv["--mf-bg"] && contrast(lv["--fg"], fv["--mf-bg"]) >= 4.5, "fg on --mf-bg >= 4.5:1");
ok(fv["--mf-panel"] && contrast(lv["--fg"], fv["--mf-panel"]) >= 4.5, "fg on --mf-panel >= 4.5:1");
ok(fv["--mf-mut"] && contrast(fv["--mf-mut"], fv["--mf-panel"]) >= 4.5, "--mf-mut on --mf-panel >= 4.5:1");

/* 3. System light media query present in both index.html and chat.css */
ok(/@media\s*\(prefers-color-scheme:\s*light\)[\s\S]*html\[data-family="chat"\]\[data-theme="system"\]/.test(html), "index.html handles system light");
ok(/@media\s*\(prefers-color-scheme:\s*light\)[\s\S]*:root\[data-theme="system"\]/.test(css), "chat.css handles system light");

/* 4. No hardcoded dark fallbacks on start shelves or hardcoded #101114/.pill #fff */
ok(!/\.ghost\{background:#101114/.test(html), ".ghost no longer hardcodes #101114");
ok(!/\.pill\{[^}]*color:#fff/.test(html), ".pill no longer hardcodes #fff");
ok(!/\.x-shead\{[^}]*rgba\(8,9,14/.test(css) && !/\.x-go\{[^}]*rgba\(16,18,24/.test(css), "start cards use var(--x-glass2) instead of hardcoded dark rgba");

console.log("chat lightlooktest:", pass, "passed,", fail, "failed");
process.exit(fail ? 1 : 0);
