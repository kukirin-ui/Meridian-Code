/* the steps pill while a run works (meridian-steps.js, in a stand-in page): no blinking dot but the family's one light
   from the middle out (meridian-nav.css ml-out-l / ml-out-r, on the theme's clock), and a running step's live words
   ("7.1 / 112.0 MB · 6 %") beside its title, never kept in its detail.   node tools/check/test_stations.js front/steps */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.resolve(__dirname, "..", "..", "..");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 300) : "")); if (!c) fails++; };

function el(tag) {
  return { tag, className: "", innerHTML: "", textContent: "", attrs: {}, children: [], style: {},
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k]; }, addEventListener() { },
    appendChild(c) { this.children.push(c); c.parent = this; return c; }, remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); },
    querySelector() { return null; } };
}
const body = el("body"), head = el("head");
const document = { body, head, documentElement: el("html"), createElement: el, addEventListener() { }, getElementById() { return null; } };
const g = { console, document, setTimeout, clearTimeout, setInterval, clearInterval, Date, JSON, Math, localStorage: { getItem() { return "1"; }, setItem() { } } };
g.window = g; g.globalThis = g; g.requestAnimationFrame = (f) => setTimeout(f, 0);
vm.createContext(g);
for (const f of ["kernel/clock/web/meridian-clock.js", "kernel/page/web/meridian-page.js", "front/steps/web/meridian-steps.js"])
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), g, { filename: f });
const S = g.MeridianSteps;
const pill = () => body.children.find((c) => /mst-pill/.test(c.className));
const css = () => (head.children.find((c) => c.id === "meridian-steps-css") || {}).textContent || "";

(async function () {
  const run = S.begin("Setup", "Set up Termux");
  const id = run.step("core", "Termux: download", "0.0 / 112.0 MB \u00b7 0 %");
  run.progress(id, "7.1 / 112.0 MB \u00b7 6 %");
  await new Promise((r) => setTimeout(r, 20));
  const p = pill();
  ok(p && /\bworking\b/.test(p.className), "a working run shows the pill");
  ok(p && /Termux: download · <i>7\.1 \/ 112\.0 MB · 6 %<\/i>/.test(p.innerHTML), "the pill says the step and how much of how much came", p && p.innerHTML);
  run.progress(id, "56.0 / 112.0 MB \u00b7 50 %");
  await new Promise((r) => setTimeout(r, 20));
  ok(/56\.0 \/ 112\.0 MB · 50 %/.test(pill().innerHTML), "the live words follow the download");
  ok(S.runs()[0].steps[0].detail === "0.0 / 112.0 MB \u00b7 0 %", "live words are not piled into the step's detail", S.runs()[0].steps[0].detail);
  const c = css();
  ok(!/@keyframes mstp/.test(c) && !/animation:mstp/.test(c), "no blinking: the dot's pulse is gone, on the pill and on running rows");
  ok(/\.mst-pill\.working \.mst-dot\{display:none\}/.test(c), "while it works the pill shows no dot");
  ok(/\.mst-pill\.working::before[^}]*animation:ml-out-l/.test(c) && /\.mst-pill\.working::after\{[^}]*animation-name:ml-out-r/.test(c), "two halves of the one light run from the middle out");
  const nav = fs.readFileSync(path.join(ROOT, "front/theme/web/meridian-nav.css"), "utf8");
  const kf = (n) => (nav.match(new RegExp("@keyframes " + n + " \\{([^\\n]*)\\}")) || [])[1] || "";
  ok(/translateX\(-80%\)/.test(kf("ml-out-l")) && /translateX\(80%\)/.test(kf("ml-out-r")) && !/left|width|background/.test(kf("ml-out-l") + kf("ml-out-r")),
    "the light moves by transform and opacity only (no repaint)", kf("ml-out-l"));
  ok(/0% \{[^}]*opacity: 0/.test(kf("ml-out-l")) && /100% \{[^}]*opacity: 0/.test(kf("ml-out-l")) && /70% \{ opacity: 1/.test(kf("ml-out-l")), "it grows stronger and is gone before the end, never cut");
  ok(/prefers-reduced-motion[\s\S]*\.mst-pill::before/.test(nav) && /data-mglow="off"\][^{]*\.mst-pill::before/.test(nav), "reduced motion and Light off stop it");
  const theme = fs.readFileSync(path.join(ROOT, "front/theme/web/meridian-theme.js"), "utf8");
  ok(/\/\^ml-\/\.test\(a\.animationName/.test(theme) && /@keyframes ml-out-l /.test(fs.readFileSync(path.join(__dirname, "../../theme/web/meridian-nav.css"), "utf8")), "the theme's clock keeps it in step with every other light in the family");
  const bar = () => body.children.find((c) => /mst-bar/.test(c.className));
  ok(bar() && bar().attrs["aria-valuenow"] === "50" && /scaleX\(0\.500\)/.test(bar().children[0].style.transform), "the thin top bar shows how far the running step is (50 %, from its words)", bar() && JSON.stringify(bar().attrs));
  run.progress(id, "2.1 / 4.2 GB", 0.5);
  run.progress(id, "3.1 / 4.2 GB", 0.75); await new Promise((r) => setTimeout(r, 20));
  ok(bar().attrs["aria-valuenow"] === "75", "a fraction given by the caller fills it too", bar().attrs["aria-valuenow"]);
  ok(/mst-bar\{position:fixed;left:0;right:0;top:0;height:3px/.test(css()) && /\.mst-bar i\{[^}]*transform:scaleX\(0\)/.test(css()), "a 3 px bar along the top, moved by transform");
  run.done(id, true, "Checked."); run.end(true, "Termux is ready");
  await new Promise((r) => setTimeout(r, 20));
  ok(/\bdone\b/.test(pill().className) && !/<i>/.test(pill().innerHTML), "an ended run: no light, no live words");
  ok(!bar(), "the bar goes when the run ends");
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})();
