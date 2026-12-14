/* meridian-platform.js: an app reads Core's profile (prm.platform) through it; without Core every answer is empty, never
   a guess; a newer profile Core publishes replaces the one read before.   node tools/check/test_stations.js hardware/platform */
"use strict";
const K = require("../../../tools/check/testkit.js");
const fs = require("fs"), vm = require("vm");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
function load(bus) { const c = { console }; c.window = c; if (bus) c.MeridianBus = bus; vm.createContext(c); vm.runInContext(fs.readFileSync(K.web("meridian-platform.js"), "utf8"), c); return c; }

const none = load(null).MeridianPlatform;
ok(none.profile() === null && JSON.stringify(none.caps()) === "{}" && JSON.stringify(none.props()) === "{}" && none.features() === "", "without Core: empty, not guessed");

let value = { v: 1, at: 10, key: "k", level: "app", sections: [{ id: "soc", title: "SoC Information", rows: [{ k: "SoC", v: "s5e9965", src: "app" }] }],
  caps: { soc: "s5e9965", cores: 10 }, props: { "ro.soc.model": "s5e9965" }, features: "fp asimd i8mm" };
let sub = null;
const bus = { read(p) { return p === "prm.platform" ? { data: value } : null; }, subscribe(p, f) { if (p === "prm.platform") sub = f; } };
const P = load(bus).MeridianPlatform;
ok(P.caps().soc === "s5e9965" && P.caps().cores === 10, "caps from Core's profile");
ok(P.props()["ro.soc.model"] === "s5e9965" && P.features() === "fp asimd i8mm", "props and the CPU's features");
ok(P.section("soc").rows[0].v === "s5e9965" && P.section("gpu") === null, "a section by id");
let seen = null; P.on(function (d) { seen = d; });
value = Object.assign({}, value, { at: 20, level: "shell", caps: { soc: "s5e9965", cores: 10, gpu: "Samsung Xclipse 960" } });
sub(value);
ok(seen && seen.level === "shell" && P.caps().gpu === "Samsung Xclipse 960", "a newer profile replaces the old one and is passed on");
const old = Object.assign({}, value, { at: 5, caps: {} });
bus.read = function () { return { data: old }; };
ok(P.caps().gpu === "Samsung Xclipse 960", "an older one does not");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
