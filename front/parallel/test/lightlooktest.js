/* Part 1: Parallel Light & System-light theme on base 470e77ed.
   Verifies WCAG 2.1 AA contrast (>= 4.5:1), :not(.mth) guard for frame/surface overrides,
   blue accent retention, active bottom-tab icon+label contrast, unblurred window title,
   and readable Console/Fixer/Steps surfaces without touching front/theme. */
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
const html = fs.readFileSync(path.join(root, "front/parallel/web/index.html"), "utf8");

/* 1. Light variables meet WCAG 2.1 AA (>= 4.5:1) against all light surfaces */
const mLight = html.match(/html\[data-theme="light"\]\s*\{([^}]+)\}/);
ok(!!mLight, "Parallel defines html[data-theme=light] block");
const lv = mLight ? parseVars(mLight[1]) : {};
ok(!!lv["--bg"] && !!lv["--fg"] && !!lv["--muted"] && !!lv["--win"] && !!lv["--plate"] && !!lv["--accent"] && !!lv["--btnfg"],
  "Parallel light block sets core surface, ink, muted, accent, and btnfg variables");

if (lv["--accent"] && lv["--accent"].startsWith("#")) {
  const [r, g, b] = hexToRgb(lv["--accent"]);
  ok(b > r && b > g, "Parallel keeps its blue accent in Light", lv["--accent"]);
} else {
  ok(false, "Parallel keeps its blue accent in Light", "missing --accent");
}

const surfaces = [lv["--bg"], lv["--win"], lv["--plate"], lv["--card"], lv["--field"], lv["--navbg"]].filter((v) => v && v.startsWith("#"));
ok(surfaces.length >= 4, "Parallel defines >= 4 hex light surfaces", surfaces.length);
for (const bg of surfaces) {
  ok(contrast(lv["--fg"], bg) >= 4.5, "fg on " + bg + " >= 4.5:1", contrast(lv["--fg"], bg).toFixed(2));
  ok(contrast(lv["--muted"], bg) >= 4.5, "muted on " + bg + " >= 4.5:1", contrast(lv["--muted"], bg).toFixed(2));
  if (lv["--accent"]) ok(contrast(lv["--accent"], bg) >= 4.5, "accent on " + bg + " >= 4.5:1", contrast(lv["--accent"], bg).toFixed(2));
  if (lv["--bad"]) ok(contrast(lv["--bad"], bg) >= 4.5, "bad on " + bg + " >= 4.5:1", contrast(lv["--bad"], bg).toFixed(2));
}
if (lv["--btnfg"] && lv["--accent"]) {
  ok(contrast(lv["--btnfg"], lv["--accent"]) >= 4.5, "btnfg on accent >= 4.5:1", contrast(lv["--btnfg"], lv["--accent"]).toFixed(2));
}

/* 2. Frame variables guarded by :not(.mth) so suite themes still win (including --mf-fg for Aurora and --u-fg for Steps) */
const mFrame = html.match(/html\[data-theme="light"\]:not\(\.mth\)\s*\{([^}]+)\}/);
ok(!!mFrame, "Parallel sets light frame variables guarded by :not(.mth)");
const fv = mFrame ? parseVars(mFrame[1]) : {};
for (const k of ["--mf-bg", "--mf-fg", "--mf-panel", "--mf-mut", "--mf-a", "--mf-b", "--mf-line", "--mf-line2", "--mf-face", "--u-fg"]) {
  ok(!!fv[k], "Light frame block sets " + k);
}
if (fv["--mf-fg"] && fv["--mf-bg"]) ok(contrast(fv["--mf-fg"], fv["--mf-bg"]) >= 4.5, "--mf-fg on --mf-bg >= 4.5:1");
if (fv["--mf-fg"] && fv["--mf-panel"]) ok(contrast(fv["--mf-fg"], fv["--mf-panel"]) >= 4.5, "--mf-fg on --mf-panel >= 4.5:1");
if (fv["--mf-mut"] && fv["--mf-panel"]) ok(contrast(fv["--mf-mut"], fv["--mf-panel"]) >= 4.5, "--mf-mut on --mf-panel >= 4.5:1");
if (fv["--mf-a"] && fv["--mf-panel"]) ok(contrast(fv["--mf-a"], fv["--mf-panel"]) >= 4.5, "--mf-a on --mf-panel >= 4.5:1");

/* 3. System-light media query sets frame variables and active tab / title overrides */
ok(/@media\s*\(prefers-color-scheme:\s*light\)[\s\S]*html\[data-theme="system"\]:not\(\.mth\)/.test(html),
  "Parallel sets system-light frame variables guarded by :not(.mth)");

/* 4. Active bottom tab (label + SVG icon) and unblurred window title in Light + System-light */
ok(/html\[data-family="parallel"\]\[data-theme="light"\]:not\(\.mth\):root body nav\[aria-label="Main"\] button\.on\s*\{[^}]*background:\s*#0353a4[^}]*color:\s*#ffffff/i.test(html),
  "Parallel Light active bottom tab uses white text on darkened blue background");
ok(/html\[data-family="parallel"\]\[data-theme="light"\]:not\(\.mth\):root body nav\[aria-label="Main"\] button\.on svg\s*\{[^}]*stroke:\s*#ffffff/i.test(html),
  "Parallel Light active bottom tab icon is readable white");
ok(/html\[data-family="parallel"\]\[data-theme="light"\]:not\(\.mth\):root body \.wintop > b[^{]*\{[^}]*filter:\s*none[^}]*text-shadow:\s*none/i.test(html),
  "Parallel Light window title clears drop-shadow filter and text-shadow blur");
ok(/html\[data-family="parallel"\]\[data-theme="light"\]:not\(\.mth\):root body :is\(\.pmdiag \.dgrep, \.dbg \.dbgsrc\)/.test(html),
  "Parallel Light Fixer report and Debugger source boxes use light surface");
ok(/html\[data-family="parallel"\]\[data-theme="light"\]:not\(\.mth\):root body \.term :is\(\.pmmotd/.test(html),
  "Parallel Light Console terminal text uses light --termfg on dark --termbg");

console.log("parallel lightlooktest:", pass, "passed,", fail, "failed");
process.exit(fail ? 1 : 0);
