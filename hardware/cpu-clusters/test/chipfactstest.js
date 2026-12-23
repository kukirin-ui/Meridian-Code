/* What is known about a chip is in one file (conf/soc-presets.json), and every value there says where it came from.
   The optimizer reads the file and finds the chip in it (native/tune, tests/phones.rs).   node hardware/cpu-clusters/test/chipfactstest.js */
"use strict";
const fs = require("fs"), path = require("path"), ROOT = path.resolve(__dirname, "..", "..", "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
let fails = 0;
const ok = (c, n, d) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && d ? " | " + d : "")); if (!c) fails++; };
const { sources, list } = JSON.parse(read("hardware/cpu-clusters/conf/soc-presets.json"));
ok(list.length >= 10, "at least ten chips");
const bad = [];
for (const c of list) {
  if (!c.note) bad.push(c.id + " has no note");
  for (const [k, v] of Object.entries(c)) {
    if (!Array.isArray(v)) continue;
    const how = String(v[1]);
    if (how.startsWith("src:") ? !sources[how.slice(4)] : !(how.startsWith("rule:") && how.length > 8)) bad.push(c.id + "." + k + ": " + how);
  }
  if (c.build && !sources[c.build.src]) bad.push(c.id + ".build: " + c.build.src);
}
ok(!bad.length, "every value names a listed source or a stated rule", bad.join("; "));
/* the S26's numbers once: not in the model table, not repeated in Tweaks' presets (which take the set by id) */
ok(!/"(THREADS|NGL|CTX|KV)"[^}]*(S26|Exynos|Xclipse)/.test(read("engine/proven-settings/conf/baselines.json")), "the model table holds no device measurement");
const tweaks = read("engine/build-manager/web/tweaks-pro.js");
ok(tweaks.includes('{ soc: "exynos2600", builtin: true }') && !tweaks.includes("Alen S26 (measured)"), "Tweaks names the S26 set by its chip and does not repeat it");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
