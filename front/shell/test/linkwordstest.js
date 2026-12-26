/* Every app's header names what is linked, never one "Connected" for everything: Termux and Core, each
   with its state, from the family's one function (MeridianFamilyUi.linkWords and linkHtml in mshell.js). Chat and
   NullCloud draw it through mshell's header, Parallel with its own words, Gaming with its one link (Core's helper).
   The real mshell runs inside each app's whole page.   node tools/check/test_stations.js front/shell */
"use strict";
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..", "..");
const K = require(path.join(root, "tools/check/testkit.js"));
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
const core = (v) => "window.MeridianWork = { available: function () { return " + JSON.stringify(v) + "; } };";

const n = K.app("nullcloud");
const lw = (st, opt) => JSON.parse(n.run(core("") + "JSON.stringify(MeridianFamilyUi.linkWords(" + JSON.stringify(st) + (opt ? ", " + opt : "") + "))"));
ok(lw("on").sentence === "Termux on, Core off", "Termux measured on, no Core", lw("on").sentence);
ok(lw("busy").termux === "checking" && lw("off").termux === "off" && lw("ask").termux === "no permission" && lw("setup").termux === "not set up" && lw("missing").termux === "not installed",
  "each Termux state has its own word");
ok(lw("setup").termuxWarn && lw("ask").termuxWarn && !lw("off").termuxWarn && lw("on").termuxOn, "a step to take is marked, so its dot is amber");
ok(JSON.parse(n.run(core("1") + "JSON.stringify(MeridianFamilyUi.linkWords('off'))")).sentence === "Termux off, Core on", "Core is read from MeridianWork.available()");
ok(lw("off", "{ core: true, termux: false }").sentence === "Core on", "a page whose one link is Core shows only Core, from the source it passes");
ok(lw("on", "{ words: { termux: 'Termux', on: 'uključen', core: 'Core', off: 'isključen' } }").sentence === "Termux uključen, Core isključen", "a page can pass its own words");

/* Chat and NullCloud: mshell's header button */
for (const app of ["nullcloud", "chat"]) {
  const a = app === "nullcloud" ? n : K.app(app);
  a.run("localStorage.setItem('mshell-termux', 'on');" + core("1"));
  let h = a.run("MeridianFamilyUi.head()");
  ok(/mshell-lnk2/.test(h) && /<i class="mshell-dot on"><\/i>Termux <b>on<\/b>/.test(h) && /<i class="mshell-dot on"><\/i>Core <b>on<\/b>/.test(h), app + ": the header shows Termux and Core, each on", h);
  ok(!/>Connected</.test(h) && /aria-label="Termux on, Core on\. Tap to check Termux"/.test(h), app + ": no single Connected word; the label says both and what a tap does", h);
  a.run("localStorage.setItem('mshell-termux', 'off');" + core(""));
  h = a.run("MeridianFamilyUi.head()");
  ok(/Termux <b>off<\/b>/.test(h) && /Core <b>off<\/b>/.test(h) && /Tap to connect Termux/.test(h), app + ": off and off, and a tap connects Termux", h);
}

/* with Core there its word counts: an app that never asked Termux itself showed "off" beside a Termux that works (S26, 26 December) */
{
  const a = K.app("chat"), badge = () => a.run("MeridianFamilyUi.head()");
  a.run("localStorage.setItem('mshell-termux', 'off');" + core("1"));
  ok(/Termux <b>off</.test(badge()), "before Core has said anything the app's own measure stands");
  a.run("MeridianFamilyUi._core({ level: 'shell', termux: true })"); ok(/Termux <b>on</.test(badge()), "Core's jobs run in Termux: on", badge());
  a.run("MeridianFamilyUi._core({ level: 'shell', termux: false })"); ok(/Termux <b>off</.test(badge()), "Termux refused Core's last job: off");
  a.run("MeridianFamilyUi._core({ level: 'shell', termux: true });" + core("")); ok(/Termux <b>off</.test(badge()), "without Core the app's own measure counts again");
}

/* Gaming: its one link is Core's helper */
const g = K.app("gaming");
ok(g.run("MeridianCap.has = function (k) { return k === 'shell'; }; gamingLink().sentence") === "Core on", "gaming: Core's helper up reads Core on, with no Termux line");
ok(g.run("MeridianCap.has = function () { return false; }; gamingLink().sentence") === "Core off", "gaming: without the helper it reads Core off");
ok(!/>Termux </.test(g.run("MeridianFamilyUi.linkHtml(gamingLink())")), "gaming: the badge has no Termux line");
const gp = fs.readFileSync(path.join(root, "front/gaming/web/index.html"), "utf8");
ok(!/t\("connected"\)|t\("notConnected"\)/.test(gp), "gaming: the old Connected / Not connected words are gone");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
