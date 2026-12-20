/* The header's link badge names what is linked (CLAUDE2-TASKS-7 step 2): Termux (Parallel's own link to Termux, bond) and
   Core (MeridianWork.available()), each with its state, from the family's one function (MeridianFamilyUi.linkWords, mshell). It never says "Connected" for
   everything, and the console's notice names the third link, Termux's history, not "Termux is not linked to Parallel".
   node tools/check/test_stations.js front/parallel */
"use strict";
const fs = require("fs"), path = require("path");
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const page = fs.readFileSync(path.join(__dirname, "..", "web", "index.html"), "utf8");

const a = K.app("parallel");
const words = (bond, core) => JSON.parse(a.run("bond = " + JSON.stringify(bond) + "; window.MeridianWork = { available: function () { return " + JSON.stringify(core) + "; } }; JSON.stringify(linkWords())"));
let w = words("off", "");
ok(w.sentence === "Termux off, Core off" && !w.coreOn, "nothing linked: both say off", w.sentence);
w = words("termux", "1");
ok(w.sentence === "Termux on, Core on" && w.coreOn, "both linked: each says on", w.sentence);
w = words("termux", "");
ok(w.sentence === "Termux on, Core off", "Termux linked without Core: the badge does not read as everything connected", w.sentence);
ok(words("setup", "1").sentence === "Termux not set up, Core on" && words("ask", "").termux === "no permission" && words("missing", "").termux === "not installed",
  "Termux's other states are named, not folded into Connect");
const html = (bond, core) => a.run("bond = " + JSON.stringify(bond) + "; window.MeridianWork = { available: function () { return " + JSON.stringify(core) + "; } }; MeridianFamilyUi.linkHtml(linkWords())");
let h = html("termux", "");
ok(/<i class="mshell-dot on"><\/i>Termux <b>on<\/b>/.test(h) && /<i class="mshell-dot"><\/i>Core <b>off<\/b>/.test(h) && !/Connected/.test(h),
  "the badge draws both named links with their dots (the family's linkHtml), not one Connected word", h);
ok(/mshell-dot warn"><\/i>Termux <b>not set up<\/b>/.test(html("setup", "1")) && /mshell-dot on"><\/i>Core <b>on<\/b>/.test(html("setup", "1")), "a step to take shows the amber dot");
ok(/link\.innerHTML = MeridianFamilyUi\.linkHtml\(tw\);/.test(page) && !/function linkWords\(\) \{\s*let coreOn/.test(page), "Parallel's header uses the family's badge and keeps no words of its own");
ok(/line\.textContent = linkWords\(\)\.sentence;/.test(page), "the screen reader's status line says the same sentence");
ok(!/Termux is not linked to Parallel yet/.test(page) && /What you type in Termux itself is not shown here yet/.test(page) && />Link history</.test(page),
  "the console's notice names Termux's history link, not the link the badge shows");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
