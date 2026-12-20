/* The language chips (the Generator's, Code on request's, the Auto feed's own languages) take the family's tab look,
   .mf-tabs from front/theme meridian-nav.css, from one langChip function (CLAUDE2-TASKS-7): no pills. A language not
   installed in Termux keeps its dashed edge and its Install button; while the installed list is read they are dimmed.
   The real page draws them.   node tools/check/test_stations.js front/parallel */
"use strict";
const fs = require("fs"), path = require("path");
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const page = fs.readFileSync(path.join(__dirname, "..", "web", "index.html"), "utf8");
const langs = (h, id) => { const m = h.match(new RegExp('<div (?:id="' + id + '"><div )?class="mf-tabs" role="group"' + (id === "ownlangs" ? ' id="ownlangs"' : "") + '>[\\s\\S]*?</div>')); return m ? m[0] : ""; };

(async () => {
  const a = K.app("parallel");
  let h = langs(a.run("coderCodeCard()"), "gclangs");
  ok(/<span class="mf-tab" aria-disabled="true">Python<\/span>/.test(h) && !/<button/.test(h), "while the installed list is read, each language is a dimmed tab, not a choice", h.slice(0, 200));

  a.run("MeridianSandbox.installed = function () { return { python: true, node: true }; }; setTimeout = function (f) { try { f(); } catch (e) { } return 1; };");
  a.run("coderCodeCard()");
  await new Promise((r) => setImmediate(r));
  h = langs(a.run("coderCodeCard()"), "gclangs");
  ok(/^<div id="gclangs"><div class="mf-tabs" role="group">/.test(h), "the chips sit in the family's .mf-tabs row", h.slice(0, 80));
  ok(/<button type="button" class="on" data-gclang="python" aria-pressed="true">Python<\/button>/.test(h), "an installed language is a tab; the chosen one is .on and pressed", h.slice(0, 300));
  ok(/<span class="mf-tab mf-miss">C\+\+<button type="button" class="mf-inst" data-geninst="cpp" aria-label="Install C\+\+">Install<\/button><\/span>/.test(h),
    "a language not installed is a dashed tab with its own Install button", h.slice(0, 600));
  ok(!/gnchip|gninst/.test(page), "no pill chips and no styles of their own are left on Parallel's page");
  const css = fs.readFileSync(path.join(__dirname, "../../../front/theme/web/meridian-nav.css"), "utf8");
  ok(/\.mf-tabs > \.mf-miss \{[^}]*border-style: dashed/.test(css), "the dashed edge comes from the family's sheet");
  ok((page.match(/class="mf-tab mf-miss"/g) || []).length === 1 && (page.match(/return langChip\(/g) || []).length === 2, "one langChip draws every language row (the Generator's and Code's, and the Auto feed's own)");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
