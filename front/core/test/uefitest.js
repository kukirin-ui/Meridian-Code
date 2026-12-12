/* Core's page in its UEFI frame (front/core/web/core-page.js), run against the mock bridge (mock-core.js) in a stand-in
   page: a finished setup opens EZ Mode; Advanced Mode has the tabs; the Platform tab shows the profile's sections and where
   each value came from; a row only the shell reads says so at app level; a look change waits for Save & Exit and Save keeps
   it; the playbook check is sent to Parallel; the page reads no hardware itself.   node tools/test_stations.js front/core */
"use strict";
const K = require("../../../tools/testkit.js");
const fs = require("fs"), vm = require("vm");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 400) : "")); if (!c) fails++; };

function page(search) {
  const store = {}, attrs = {}, classes = new Set(), props = {};
  const pageEl = { innerHTML: "" };
  const root = { setAttribute(k, v) { attrs[k] = String(v); }, removeAttribute(k) { delete attrs[k]; }, style: { setProperty(k, v) { props[k] = v; } },
    classList: { toggle(c, on) { if (on) classes.add(c); else classes.delete(c); } } };
  let clicks = null;
  const document = { readyState: "complete", documentElement: root, addEventListener(t, f) { if (t === "click") clicks = f; }, getElementById(id) { return id === "page" ? pageEl : null; } };
  const c = { console, document, location: { search }, navigator: {}, localStorage: { getItem(k) { return k in store ? store[k] : null; }, setItem(k, v) { store[k] = String(v); } }, setTimeout, clearTimeout };
  c.window = c; c.globalThis = c; vm.createContext(c);
  for (const f of ["meridian-tw.js", "mock-core.js", "core-page.js"]) vm.runInContext(fs.readFileSync(K.web(f), "utf8"), c, { filename: f });
  /* a click on the first button whose attribute matches, as the page's own delegated handler sees it */
  c.click = function (attr, val) {
    const re = new RegExp("<button[^>]*" + attr + '="' + (val || '[^"]*') + '"[^>]*>');
    const m = pageEl.innerHTML.match(re); if (!m) throw new Error("no button " + attr + "=" + val);
    const at = {}; m[0].replace(/([\w-]+)="([^"]*)"/g, function (_, k, v) { at[k] = v.replace(/&quot;/g, '"').replace(/&amp;/g, "&"); });
    const b = { disabled: / disabled/.test(m[0]), getAttribute(k) { return at[k]; }, hasAttribute(k) { return k in at; }, closest() { return b; } };
    clicks({ target: b });
  };
  return { c, html: () => pageEl.innerHTML, attrs, classes, props, store };
}

const p = page("?mock=1&ready=1");
ok(/EZ Mode/.test(p.html()) && /class="u-box/.test(p.html()), "a finished setup opens EZ Mode, one screen of boxes");
ok(/Galaxy S26/.test(p.html()) && /Samsung Xclipse 960/.test(p.html()) && /UFS 4\.1/.test(p.html()), "EZ Mode shows the phone from Core's profile");
ok(/Engineering playbooks/.test(p.html()) && /2 observed by a Sandbox drill/.test(p.html()), "the playbook box is back, with what Core holds");
ok(p.attrs["data-uefi-style"] === "neon" && p.props["--z"] === "0.85", "dark (neon) at 85 % by default", JSON.stringify([p.attrs, p.props]));
ok((p.html().match(/class="tw-page"/g) || []).length === 1, "one page body");

p.c.coreView("platform");
ok(/Advanced Mode/.test(p.html()) && /data-tab-ui="exit"/.test(p.html()) && /Save &amp; Exit/.test(p.html()), "Advanced Mode: the tabs across the top, Save & Exit among them");
ok(/data-platsec="identity"/.test(p.html()) && /Device Identity/.test(p.html()) && /2\/3/.test(p.html()), "the Platform tab lists the profile's sections with how much is known");
p.c.click("data-platsec", "gpu");
ok(/<table class="u-tbl">/.test(p.html()) && /u-src shell">SHELL/.test(p.html()) && /u-src derived">DERIVED/.test(p.html()), "a section is a table, each value with where it came from");

const a = page("?mock=1&ready=1&level=app");
a.c.coreView("platform"); a.c.click("data-platsec", "soc");
ok(/needs wireless debugging/.test(a.html()), "at app level a row only the shell reads says it needs wireless debugging");
a.c.coreView("security");
ok(/Pair device with pairing code/.test(a.html()) && /data-pair="1"/.test(a.html()) && /not paired/.test(a.html()), "Security: wireless debugging, its state and pairing");

p.c.coreView("look");
p.c.click("data-look-style", "amber"); p.c.click("data-look-scale", "80");
ok(/u-pend/.test(p.html()) && /● 2/.test(p.html()), "two changes wait, the header says so");
ok(p.attrs["data-uefi-style"] === "amber" && !p.store["meridian-core-uefi"], "a waiting change is shown, not kept");
p.c.coreView("exit");
ok(/neon → amber/.test(p.html()) && /85 → 80/.test(p.html()), "Save & Exit lists what changes", p.html());
p.c.click("data-save", "1");
ok(JSON.parse(p.store["meridian-core-uefi"]).style === "amber" && JSON.parse(p.store["meridian-core-uefi"]).scale === 80 && !/u-pend/.test(p.html()), "Save keeps them");
p.c.coreView("health"); p.c.click("data-mode", "write");
ok(/Mode changes to write on Save/.test(p.html()), "the health mode waits for Save & Exit too");
p.c.coreView("exit"); p.c.click("data-discard", "1");
ok(!/u-pend/.test(p.html()) && /Discarded/.test(p.html()), "Discard drops it");

p.c.coreView("main"); p.c.click("data-pb", "check");
ok(/Sent to Parallel/.test(p.html()), "the playbook check goes to Parallel");
p.c.coreView("monitor");
ok(/CPU clocks/.test(p.html()) && /data-graph="temps"/.test(p.html()) && /data-graph="clk"/.test(p.html()), "Monitor: live temperatures, clocks, memory and GPU load as graphs");

const src = fs.readFileSync(K.web("core-page.js"), "utf8");
ok(!/getprop|\/proc\/|\/sys\/|vulkaninfo|dumpsys/.test(src), "the page reads no hardware: the profile and the readings are Core's");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
