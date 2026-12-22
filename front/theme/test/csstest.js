/* Every style of every app is closed. One missing "}" in a style a script writes gives no error anywhere: the browser takes
   the rest of the style as part of the last rule and drops it. In 4.0.6 and 4.0.7 mfx-design.js lost 88 of its 110 rules that
   way (the glass behind menus and sheets, and most of the light look). The styles are taken as the page gets them: what each
   app's scripts write at start-up, its .css files and its <style> blocks.   node tools/check/test_stations.js front/theme */
"use strict";
const fs = require("fs"), path = require("path"), K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 700) : "")); if (!c) fails++; };
/* -> "" or what is wrong: an unclosed or an extra bracket, or a page rule (html, body, :root, @keyframes) inside another rule */
function wrong(css) {
  const c = String(css).replace(/\/\*[\s\S]*?\*\//g, " ").replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, '""');
  const open = []; let from = 0;
  for (let i = 0; i < c.length; i++) {
    if (c[i] === ";") from = i + 1;
    else if (c[i] === "{") {
      const sel = c.slice(from, i).trim(), up = open[open.length - 1]; from = i + 1;
      if (up !== undefined && !/^@/.test(up) && /^(html|body|:root|@keyframes|@property)\b/.test(sel)) return "not closed: " + up.slice(-120) + "  (then " + sel.slice(0, 60) + ")";
      open.push(sel);
    } else if (c[i] === "}") { from = i + 1; if (!open.length) return "one } too many before: " + c.slice(i + 1, i + 90).trim(); open.pop(); }
  }
  return open.length ? "not closed: " + open[open.length - 1].slice(-120) : "";
}
ok(!wrong("html a{color:red}@media (x){html b{c:d}}@keyframes k{to{opacity:1}}.a{content:\"}\";b:c}"), "a closed style passes, brackets in words and comments included");
ok(/not closed: \.a/.test(wrong(".a{color:red,.b{c:d}html b{c:d}")) && /not closed/.test(wrong("html .a{color:red html .b{c:d}")) && /too many/.test(wrong(".a{b:c}} .d{e:f}")), "a missing and an extra bracket are both found");
/* the ids under which scripts keep their style: on a fresh page there is none yet, so each one is written */
const IDS = new Set(), scripts = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (/^(found|node_modules|build|test)$/.test(e.name) || e.name.startsWith(".")) continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/[\\/]web[\\/]/.test(p) && /\.(js|html)$/.test(e.name)) scripts.push(p); } })(K.root);
scripts.forEach((f) => { const t = fs.readFileSync(f, "utf8"), rx = /createElement\(["']style["']\);?\s*(\w+)\.id\s*=\s*["']([\w-]+)["']/g; let m; while ((m = rx.exec(t))) IDS.add(m[2]); });
let design = 0;
for (const app of ["chat", "parallel", "nullcloud", "gaming", "core"]) {
  const made = [];
  const any = () => { const f = function () { return p; }; const p = new Proxy(f, { get: (t, k) => k === Symbol.toPrimitive ? () => "" : k === "then" ? undefined : k === "length" ? 0 : k === Symbol.iterator ? function* () { } : p, set: () => true, apply: () => p, construct: () => p, has: () => true }); return p; };
  const base = any();
  const style = () => { const s = { id: "", css: "" }; made.push(s); return new Proxy(base, { get: (t, k) => k === "textContent" ? s.css : k === "id" ? s.id : base[k], set: (t, k, v) => { if (k === "id") s.id = String(v); if (k === "textContent" || k === "innerHTML") s.css = String(v); return true; } }); };
  K.app(app, { window: { document: new Proxy(base, { get: (t, k) => k === "createElement" ? (n) => String(n).toLowerCase() === "style" ? style() : base
    : k === "getElementById" ? (id) => IDS.has(String(id)) ? null : base : base[k], set: () => true }) } });
  const full = made.filter((s) => s.css), bad = full.map((s) => [s.id, wrong(s.css)]).filter((x) => x[1]);
  if (full.some((s) => s.id === "mfx-design")) design++;
  ok(full.length && !bad.length, app + ": the " + full.length + " styles its scripts write are closed", bad.length ? bad : full.map((s) => s.id));
}
ok(design === 5, "the design layer is among them in all five apps", design);
const files = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (/^(found|node_modules|build|test)$/.test(e.name) || e.name.startsWith(".")) continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/[\\/]web[\\/]/.test(p) && /\.(css|html)$/.test(e.name)) files.push(p); } })(K.root);
const bad = [];
let n = 0;
for (const f of files) {
  const t = fs.readFileSync(f, "utf8"), parts = f.endsWith(".css") ? [t] : [...t.replace(/<script\b[\s\S]*?<\/script>/gi, "").matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]);
  parts.forEach((c) => { n++; const w = wrong(c); if (w) bad.push([path.relative(K.root, f), w]); });
}
ok(n > 5 && !bad.length, n + " styles in .css files and pages are closed", bad);
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
