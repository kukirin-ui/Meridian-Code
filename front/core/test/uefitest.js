/* Core's page in its UEFI frame (front/core/web/core-page.js), run against the mock bridge (mock-core.js) in a stand-in
   page: a finished setup opens EZ Mode; Advanced Mode has the tabs; the Platform tab shows the profile's sections and where
   each value came from; a row only the shell reads says so at app level; a look change waits for Save & Exit and Save keeps
   it; the playbook check is sent to Parallel; the page reads no hardware itself.   node tools/check/test_stations.js front/core */
"use strict";
const K = require("../../../tools/check/testkit.js");
const fs = require("fs"), vm = require("vm");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 400) : "")); if (!c) fails++; };
const waitFor = async (predicate, timeoutMs) => {
  const deadline = Date.now() + (timeoutMs || 2000);
  while (!predicate() && Date.now() < deadline)
    await new Promise(resolve => setTimeout(resolve, 10));
  return predicate();
};

/* the theme engine's own colour arithmetic (contrast, fixes, one-colour palettes, the cleaner), from the real module */
function engine() {
  const e = { console, document: { documentElement: { style: { setProperty() { } }, setAttribute() { } }, addEventListener() { }, querySelector() { return null; }, createElement() { return { style: {}, getContext() { return null; } }; }, head: { appendChild() { } } },
    location: { search: "" }, navigator: {}, localStorage: { getItem() { return null; }, setItem() { } }, setTimeout, clearTimeout, matchMedia() { return { matches: false, addEventListener() { } }; }, addEventListener() { } };
  e.window = e; vm.createContext(e);
  vm.runInContext(fs.readFileSync(K.web("meridian-theme.js"), "utf8"), e, { filename: "meridian-theme.js" });
  const T = e.MeridianTheme, o = {};
  ["contrast", "readable", "fromSeed", "clean", "ink", "mix"].forEach(function (k) { o[k] = T[k]; });
  return o;
}

function page(search, beforePage, main) {
  const store = {}, attrs = {}, classes = new Set(), props = {};
  const pageEl = { innerHTML: "", focused: "", querySelector(sel) {
    if (sel === ".u-main") return main || { scrollTop: 0 };
    if (sel === ".u-tabs") return { scrollLeft: 0 };
    const m = /^\[data-tab-ui="([^"]+)"\]$/.exec(sel);
    if (m && this.innerHTML.indexOf('data-tab-ui="' + m[1] + '"') >= 0) return { focus: () => { this.focused = m[1]; } };
    return null;
  } };
  const root = { setAttribute(k, v) { attrs[k] = String(v); }, removeAttribute(k) { delete attrs[k]; }, style: { setProperty(k, v) { props[k] = v; } },
    classList: { toggle(c, on) { if (on) classes.add(c); else classes.delete(c); } } };
  let clicks = null; const inputs = {};
  /* querySelector answers the studio's own inputs and text box from the drawn page: their value attribute or text */
  const query = function (sel) {
    if (sel === '[data-live="clock"]') {
      return { set innerHTML(value) {
        pageEl.innerHTML = pageEl.innerHTML.replace(/(<div class="u-clock" data-live="clock">)[\s\S]*?(<\/div>)/,
          function (_, open, close) { return open + value + close; });
      } };
    }
    const m = /^\[([\w-]+)\]$/.exec(sel); if (!m) return null;
    const tag = pageEl.innerHTML.match(new RegExp("<(input|textarea)[^>]*" + m[1] + '="[^"]*"[^>]*>([^<]*)')); if (!tag) return null;
    const v = (tag[0].match(/value="([^"]*)"/) || [])[1];
    return { value: tag[1] === "textarea" ? tag[2].replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&") : v };
  };
  const document = { readyState: "complete", documentElement: root, addEventListener(t, f) { if (t === "click") clicks = f; else inputs[t] = f; }, getElementById(id) { return id === "page" ? pageEl : null; }, querySelector: query };
  const c = { console, document, location: { search }, navigator: {}, localStorage: { getItem(k) { return k in store ? store[k] : null; }, setItem(k, v) { store[k] = String(v); } }, setTimeout, clearTimeout, setInterval, clearInterval };
  c.window = c; c.globalThis = c; vm.createContext(c);
  /* the theme module itself needs a real page; this stand-in publishes through the same MeridianData.pub the page hands it */
  c.MeridianTheme = Object.assign({}, engine(), { publish(t) { const d = t ? Object.assign({}, t, { v: 1 }) : { v: 1, name: "Meridian", reset: true }; return JSON.parse(c.MeridianData.pub("prm.theme", JSON.stringify(d))); }, preview() { } });
  for (const f of ["meridian-clock.js", "meridian-tw.js", "meridian-looks.js", "theme-presets.js", "meridian-icons.js", "mock-core.js"]) vm.runInContext(fs.readFileSync(K.web(f), "utf8"), c, { filename: f });
  if (typeof beforePage === "function") beforePage(c);
  for (const f of ["core-theme-studio.js", "core-models.js", "core-claude.js", "core-fold.js", "core-apps.js", "core-health.js", "core-what.js", "core-page.js"]) vm.runInContext(fs.readFileSync(K.web(f), "utf8"), c, { filename: f });
  /* a click on the first button whose attribute matches, as the page's own delegated handler sees it */
  c.click = function (attr, val) {
    const re = new RegExp("<button[^>]*" + attr + '="' + (val || '[^"]*') + '"[^>]*>');
    const m = pageEl.innerHTML.match(re); if (!m) throw new Error("no button " + attr + "=" + val);
    const at = {}; m[0].replace(/([\w-]+)="([^"]*)"/g, function (_, k, v) { at[k] = v.replace(/&quot;/g, '"').replace(/&amp;/g, "&"); });
    const b = { disabled: / disabled/.test(m[0]), textContent: "Copy", getAttribute(k) { return at[k]; }, hasAttribute(k) { return k in at; }, closest() { return b; } };
    clicks({ target: b });
    return b;
  };
  c.key = function (key, target) { if (inputs.keydown) inputs.keydown({ key, target: target || { tagName: "BODY" }, preventDefault() { this.prevented = true; } }); };
  /* a slider or colour as the page's input/change handlers see it */
  c.input = function (attr, path, value, type) {
    const b = { value: String(value), getAttribute(k) { return k === attr ? path : null; }, hasAttribute(k) { return k === attr; }, closest() { return b; }, nextElementSibling: { textContent: "" } };
    inputs[type || "change"]({ type: type || "change", target: b });
  };
  return { c, html: () => pageEl.innerHTML, attrs, classes, props, store, inputs, focused: () => pageEl.focused };
}

const p = page("?mock=1&ready=1");
/* the header's memory reads the words Core's MemoryGovernor writes; the mock had a form of its own, so the phone showed "MEM —" */
{ const gov = fs.readFileSync(K.root + "/hardware/memory-guard/src/android/java/com/meridian/core/mem/MemoryGovernor.java", "utf8"), words = 'RAM " + String.format(Locale.US, "%.1f", physicalAvailPct) + "% free"';
  const q = page("?mock=1&ready=1"); q.c.coreMode("adv");
  const said = (q.html().match(/data-live="hmem">([^<]*)/) || [])[1], live = q.c.MeridianCore.call("tlm.phone", "{}"), pct = JSON.parse(live).physicalUsedPct;
  ok(gov.includes(words) && /^MEM \d+%$/.test(said) && (pct == null || Math.abs(Number(said.match(/\d+/)[0]) - pct) <= 3), "the header shows the memory in use, the same number as the tiles", said + " / " + pct); }
ok(/EZ Mode/.test(p.html()) && /class="u-box/.test(p.html()), "a finished setup opens EZ Mode, one screen of boxes");
ok(/Galaxy S26/.test(p.html()) && /Samsung Xclipse 960/.test(p.html()) && /UFS 4\.1/.test(p.html()), "EZ Mode shows the phone from Core's profile");
ok(/What do you want to do\?/.test(p.html()) && p.html().indexOf('data-guide="start"') < p.html().indexOf("Galaxy S26") && !/Engineering playbooks/.test(p.html()), "EZ Mode begins with the Guide; the workshop's playbooks stand only in Main");
ok(p.attrs["data-uefi-style"] === "neon" && p.props["--z"] === "0.85", "dark (neon) at 85 % by default", JSON.stringify([p.attrs, p.props]));
ok((p.html().match(/class="tw-page"/g) || []).length === 1, "one page body");

p.c.coreView("platform");
ok(/data-tab-ui="main"/.test(p.html()) && !/data-tab-ui="exit"/.test(p.html()) && /data-key="exit"><kbd>F10<\/kbd>Save &amp; Exit/.test(p.html()), "Advanced Mode: the tabs across the top have no Save & Exit; it is only the footer key (F10)");
ok(["main", "device", "models", "health", "knowledge", "assistants", "style", "setup"].every((id) => p.html().indexOf('data-tab-ui="' + id + '"') >= 0) && (p.html().match(/data-tab-ui="/g) || []).length === 8, "the eight grouped categories are the tabs");
{ const e = page("?mock=1&ready=1"); e.c.coreMode("adv"); e.c.coreView("exit");
  ok(!/role="tab"[^>]*class="on"/.test(e.html()) && /<b>Save &amp; Exit\.<\/b>/.test(e.html()), "on the Save & Exit page no category is lit and the footer names it"); }
{ const sy = page("?mock=1&ready=1"); sy.c.coreMode("adv"); sy.c.coreView("security");
  ok(/data-tab-ui="setup"[^>]*class="on"/.test(sy.html()), "Security is inside the Setup category, which is lit");
  sy.c.coreView("termux");
  ok(/Termux connection/.test(sy.html()) && /data-termux-install="1"/.test(sy.html()) && /Checked with a real command in Termux/.test(sy.html()), "System > Termux draws its connection state, setup action and verification contract"); }
ok(/data-platsec="identity"/.test(p.html()) && /Device Identity/.test(p.html()) && /2\/3/.test(p.html()), "the Platform tab lists the profile's sections with how much is known");
p.c.click("data-platsec", "gpu");
ok(/<table class="u-tbl">/.test(p.html()) && /u-src shell">SHELL/.test(p.html()) && /u-src derived">DERIVED/.test(p.html()), "a section is a table, each value with where it came from");

p.c.click("data-plat", "back"); p.c.click("data-platsec", "measured");
ok(/u-ver verified">VERIFIED/.test(p.html()) && /✓ This build ran on this phone/.test(p.html()) && /✕ Measured by a benchmark/.test(p.html()) && /u-at/.test(p.html()), "a row shows how far it is proven, what follows from it, what is not proven, and when it was measured");
p.c.click("data-plat", "back");
ok(/1 verified \(Meridian measured them\)/.test(p.html()), "the Platform tab counts verified, observed and inferred rows", (p.html().match(/Rows:[^<]*/) || [""])[0]);

const a = page("?mock=1&ready=1&level=app");
a.c.coreView("platform"); a.c.click("data-platsec", "soc");
ok(/needs wireless debugging/.test(a.html()), "at app level a row only the shell reads says it needs wireless debugging");
a.c.coreView("security");

p.c.coreView("look");
p.c.click("data-look-style", "amber"); p.c.click("data-look-scale", "80");
ok(/u-pend/.test(p.html()) && /● 2/.test(p.html()), "two changes wait, the header says so");
ok(p.attrs["data-uefi-style"] === "amber" && !p.store["meridian-core-uefi"], "a waiting change is shown, not kept");
p.c.coreView("exit");
ok(/neon → amber/.test(p.html()) && /85 → 80/.test(p.html()), "Save & Exit lists what changes", p.html());
p.c.click("data-save", "1");
ok(JSON.parse(p.store["meridian-core-uefi"]).style === "amber" && JSON.parse(p.store["meridian-core-uefi"]).scale === 80 && !/u-pend/.test(p.html()), "Save keeps them");


p.c.coreView("main");
/* Main says what is now, each tile leading to its page; the workshop's playbooks stand with the knowledge */
{ const m = p.html(); ok(["health", "boot", "heat", "monitor"].every((g) => new RegExp('class="u-tile" data-go="' + g + '"').test(m)) && /MiniCPM5-15B-A2\.5B/.test(m) && /last answer [\d.]+ tokens a second/.test(m) && /°C/.test(m) && !/Engineering playbooks/.test(m), "Main: what needs you, the model and its last speed, the heat and its limit, the free memory", m.slice(m.indexOf("u-tiles"), m.indexOf("u-tiles") + 900)); }
p.c.coreView("knowledge"); p.c.click("data-learn-part", "teach");
ok(/Engineering playbooks/.test(p.html()) && /2 observed by a Sandbox drill/.test(p.html()), "Knowledge shows the playbooks Core holds");
p.c.click("data-pb", "check");
ok(/Sent to Parallel/.test(p.html()), "the playbook check goes to Parallel");
p.c.coreView("monitor");
{ const m = p.html(), title = (t) => m.includes("<h4>" + t + "</h4>");
  ok(["Processor", "Graphics", "Battery", "Charge", "Memory used", "Graphics at work", "Processor clocks"].every(title) && /data-live="cpu">(3[7-9]|4[0-5])\.\d °C/.test(m) && /virtual [\d.]+ of [\d.]+ GB used · programs waited for memory 3 % of the time/.test(m)
    && /data-graph="cpu"/.test(m) && /data-graph="level"/.test(m) && (m.match(/data-tape="all"/g) || []).length === 2,
    "Monitor: every reading in one window with its unit and the latest value, one time control for all", m.slice(m.indexOf("tw-page"), m.indexOf("tw-page") + 500)); }
{
  /* one clock for the whole page: no timer of its own, one job a second for the clock and the readings */
  let ownIntervals = 0;
  const monitor = page("?mock=1&ready=1", function (c) { c.setInterval = function () { ownIntervals++; return 0; }; });
  monitor.c.coreMode("adv"); monitor.c.coreView("monitor");
  const roster = monitor.c.MeridianClock.roster();
  const second = roster.filter(j => j.name === "core.second");
  ok(ownIntervals === 0 && second.length === 1 && second[0].every === 1,
    "Monitor, EZ and the header's clock ride one job a second on the page's clock; the page keeps no timer of its own", JSON.stringify(roster));
  monitor.c.coreMode("ez");
  ok(monitor.c.MeridianClock.roster().filter(j => j.name === "core.second").length === 1, "EZ uses the same job, not a second one");
}
{
  const fresh = page("?mock=1&ready=1", function (c) {
    const real = c.MeridianCore.call;
    c.MeridianCore.call = function (method, args) {
      if (method === "tlm.phone") return JSON.stringify({ cpu: 41.2, gpu: 37.4, battery: 36.8, memUsedPct: 74, batt: { level: 76 } });
      return real.call(this, method, args);
    };
  });
  fresh.c.coreMode("adv"); fresh.c.coreView("monitor");
  ok(!/No reading yet/.test(fresh.html()) && /<h4>Processor<\/h4>/.test(fresh.html()) && /data-live="cpu">41\.2/.test(fresh.html()),
    "Monitor accepts an available reading even when its timestamp is absent");
  const empty = page("?mock=1&ready=1", function (c) {
    const real = c.MeridianCore.call;
    c.MeridianCore.call = function (method, args) { return method === "tlm.phone" ? "null" : real.call(this, method, args); };
  });
  empty.c.coreMode("adv"); empty.c.coreView("monitor");
  ok(/No reading yet/.test(empty.html()), "Monitor says No reading yet only when no reading exists");
  const history = page("?mock=1&ready=1");
  history.c.coreView("monitor");
  const historyCall = history.c.MeridianCore.call;
  history.c.MeridianCore.call = function (method, args) { return method === "tlm.phone" ? "null" : historyCall.call(this, method, args); };
  history.c.coreView("monitor");
  ok(!/No reading yet/.test(history.html()) && /data-graph="cpu"/.test(history.html()),
    "a missing current response does not hide a chart that already has readings");
}
(async function () {
{
  let fakeNow = Math.floor(Date.now() / 1000) * 1000 + 100;
  let clockPulse = null, timerId = 0;
  const clock = page("?mock=1&ready=1", function (c) {
    const NativeDate = Date;
    c.Date = class extends NativeDate {
      constructor() { super(...(arguments.length ? arguments : [fakeNow])); }
      static now() { return fakeNow; }
    };
    c.setTimeout = function (fn) { clockPulse = fn; return ++timerId; };
    c.clearTimeout = function () { };
  });
  clock.c.coreMode("adv"); clock.c.coreView("platform");   /* a view that shows no live readings */
  let coreCalls = 0;
  const real = clock.c.MeridianCore.call;
  clock.c.MeridianCore.call = function (m) { if (m === "tlm.phone") coreCalls++; return real.apply(this, arguments); };
  const before = (clock.html().match(/data-live="clock"><b>([^<]+)<\/b>/) || [])[1];
  const count = coreCalls;
  fakeNow += 1000;
  const pulse = clockPulse;
  if (pulse) pulse();
  const after = (clock.html().match(/data-live="clock"><b>([^<]+)<\/b>/) || [])[1];
  ok(!!pulse && before !== after && coreCalls === count, "The clock updates on the page's one clock, and reads no readings from Core where none are shown",
    JSON.stringify({ before, after, pulse: !!pulse, coreCalls, count }));
}
})();


p.c.coreView("knowledge"); p.c.click("data-learn-part", "have");
ok(/The Mind/.test(p.html()) && /Proven fixes/.test(p.html()) && /OBSERVED/.test(p.html()) && /425 cards and skills/.test(p.html()), "Knowledge: the Mind by kind and trust, what upkeep would find, the fix library");
{
  const kp = page("?mock=1&ready=1");
  function knode() {
    const n = { id: "", innerHTML: "", textContent: "", value: "", style: {}, scrollTop: 0,
      setAttribute() {}, addEventListener() {},
      appendChild(ch) { (this.ch || (this.ch = [])).push(ch); },
      querySelector(sel) { if (!this.kids) this.kids = {}; if (!this.kids[sel]) this.kids[sel] = knode(); return this.kids[sel]; } };
    return n;
  }
  kp.c.document.body = knode();
  kp.c.document.head = knode();
  kp.c.document.createElement = function () { return knode(); };
  /* Core's page loads kernel/page first (front/core/web/index.html); the pack hands its card lookup in there */
  vm.runInContext(fs.readFileSync(require("path").join(__dirname, "../../../kernel/page/web/meridian-page.js"), "utf8"), kp.c, { filename: "meridian-page.js" });
  vm.runInContext(fs.readFileSync(require("path").join(__dirname, "../../../library/pack/web/meridian-knowledge.js"), "utf8"), kp.c, { filename: "meridian-knowledge.js" });
  kp.c.coreView("knowledge");
  ok(/data-pack="1"/.test(kp.html()) && /One pack, kept by Core/.test(kp.html()), "Knowledge offers the one pack, not a second tree");
  kp.c.click("data-pack", "1");
  const box = (kp.c.document.body.ch || []).filter((x) => x.id === "mkb")[0];
  ok(!!box && /Core pack card/.test((box.kids && box.kids[".mklist"] && box.kids[".mklist"].innerHTML) || ""), "Open the pack uses the existing browser and shows Core's card", box && box.kids && box.kids[".mklist"] && box.kids[".mklist"].innerHTML);
}
p.c.coreView("theme");
ok(/Meridian(&#39;|')s own/.test(p.html()) && /Open-project palettes/.test(p.html()) && /Dracula/.test(p.html()) && /MIT/.test(p.html()), "Theme: Meridian's looks and the credited palettes with their licence");
const di = (p.html().match(/data-look="(\d+)"[^>]*><b>[^<]*Dracula/) || [])[1];
p.c.click("data-look", di);
p.c.coreView("exit");
ok(/Suite theme/.test(p.html()) && /now → Dracula/.test(p.html()), "a chosen theme waits for Save & Exit");
p.c.click("data-save", "1");
const th = JSON.parse(p.c.MeridianCore.call("theme.current", "{}"));
ok(th && th.name === "Dracula" && th.v === 1, "Save publishes it for the suite (prm.theme)", JSON.stringify(th));
p.c.coreView("theme");
/* the owner, 28 December: Everything had an Overview that opened the Overview beside it, and About said the same as Overview.
   On every page: no button leads to the page that is open, no two buttons of one page have the same words and the same way,
   and every page can be reached by the row of pages and its More */
{ const q = page("?mock=1&ready=1"); q.c.coreMode("adv");
  const cats = [...q.html().matchAll(/data-tab-ui="([a-z]+)"/g)].map((m) => m[1]), seen = {}, bad = [], mute = new Set();
  const look = (id) => {
    for (const b of q.html().match(/<button[^>]*>/g) || []) { const at = [...b.matchAll(/([a-z-]+)="([^"]*)"/g)].map((m) => ({ name: m[1], value: m[2] })); if (!q.c.CoreWhat.of({ attributes: at })) mute.add(b.slice(0, 110)); }
    const h = q.html(), body = h.slice(h.indexOf('class="tw-page"')), ways = [...body.matchAll(/<button[^>]*data-go="([a-z]+)"[^>]*>([\s\S]*?)<\/button>/g)].map((m) => m[1] + " " + m[2].replace(/<[^>]+>/g, "").trim());
    ways.forEach((w, i) => { if (w.split(" ")[0] === id) bad.push(id + ": " + w + " opens the page that is open"); if (ways.indexOf(w) !== i) bad.push(id + ": twice " + w); });
    seen[id] = 1; };
  cats.forEach((c) => { q.c.click("data-tab-ui", c); const more = /data-tab="more:/.test(q.html()); if (more) q.c.click("data-tab", "more:" + c);
    const row = [...q.html().matchAll(/data-tab="([a-z]+)"/g)].map((m) => m[1]); if (more && row.length < 2) bad.push(c + ": More shows nothing"); if (!row.length) look(c); row.forEach((id) => { q.c.click("data-tab", id); look(id); }); });
  ok(!bad.length, "no button opens the page that is already open, and none stands there twice", bad);
  ok(!mute.size, "hold a button: every button of every page has a sentence that says what it does", [...mute].slice(0, 12));
  ok(["net", "care", "board", "knowledge", "claudefound", "security"].every((id) => seen[id]) && !/data-(go|tab)="(map|about)"/.test(q.html()), "every page is reached by its category's row and More; Everything and About are gone", Object.keys(seen)); }
ok(/Theme Studio/.test(p.html()) && /data-ts-tab="colors"/.test(p.html()) && /data-ts-tab="share"/.test(p.html()) && /Readable/.test(p.html()), "Theme Studio: the editors' tabs, a preview card and the contrast check", p.html().slice(-900));
p.c.click("data-ts-tab", "colors");
ok(/From one colour/.test(p.html()) && /data-ts-col="colors\.accent2"/.test(p.html()) && /data-ts-col="colors\.bad"/.test(p.html()), "Colours: one-colour palette and the nine colours");
p.c.click("data-ts", "seed");
ok(/Palette made from #/.test(p.html()) && /From #/.test(p.html()), "one colour makes the whole palette", p.html().slice(-600));
p.c.input("data-ts-col", "colors.text", "#222222");
ok(/✕ text/.test(p.html()) && /data-ts-fix="text"/.test(p.html()), "an unreadable text colour is flagged with its ratio and a fix");
p.c.click("data-ts-fix", "text");
ok(!/data-ts-fix="text"/.test(p.html()), "Fix makes it readable");
p.c.click("data-ts-tab", "shape");
p.c.click("data-ts-set", "shape\\.buttons");
p.c.input("data-ts-rng", "shape.radius", 6, "input");
p.c.click("data-ts-tab", "fx");
p.c.input("data-ts-rng", "fx.glass", 0.5);
p.c.click("data-ts-tab", "bg");
ok(/data-ts-v="&quot;solid&quot;" class="on"/.test(p.html()) && !/data-ts-prev/.test(p.html()), "Background: a palette of one's own stands on its own colour, not on Meridian's picture; the picture is one tap away", (p.html().match(/data-ts-v="[^"]*" class="on"/g) || []).join(" "));
p.c.click("data-ts-v", "&quot;nebula&quot;");
ok(/data-ts-prev="1"/.test(p.html()) && /data-ts-col="bg\.c1"/.test(p.html()), "a drawn background shows its preview and its three colours");
p.c.click("data-ts-tab", "apps");
p.c.click("data-ts-app", "gaming");
p.c.input("data-ts-col", "colors.accent", "#ff2266");
p.c.click("data-ts-tab", "share");
ok(/u-json/.test(p.html()) && /&quot;gaming&quot;/.test(p.html()), "Share: the whole theme as text, one app's changes in it");
p.c.click("data-ts", "paste");
ok(/Loaded/.test(p.html()), "the theme's own text pastes back", p.html().slice(-500));
p.c.coreView("exit");
p.c.click("data-save", "1");
const tz = JSON.parse(p.c.MeridianCore.call("theme.current", "{}"));
ok(tz.seed && tz.colors.text !== "#222222" && tz.shape.buttons === "pill" && tz.shape.radius === 6 && tz.fx.glass === 0.5 && tz.bg.kind === "nebula" && tz.apps.gaming.colors.accent === "#ff2266", "Save publishes every edit: palette, fix, shape, effects, background, one app's accent", JSON.stringify(tz));
p.c.coreView("theme");
p.c.click("data-ts", "reset");
p.c.coreView("exit");
p.c.click("data-save", "1");
ok(JSON.parse(p.c.MeridianCore.call("theme.current", "{}")).reset === true, "Back to Meridian publishes the default");
p.c.coreView("aurora");
ok(/data-au-power="off"/.test(p.html()) && /Start listening/.test(p.html()) && /Wake word/.test(p.html()) && /Her voice/.test(p.html()), "Aurora: her master switch, listening, wake word, voice, learning and what is on the phone");
p.c.click("data-au", "start");
ok(/She is listening/.test(p.html()) && /Stop listening/.test(p.html()), "listening starts from Core");
p.c.click("data-au-power", "off");
ok(/Off in all five apps/.test(p.html()) && !/Start listening/.test(p.html()) && !/Stop listening/.test(p.html()), "Off: nothing of hers is offered, and listening stopped");
const st2 = JSON.parse(p.c.MeridianCore.call("aurora", JSON.stringify({ op: "start" })));
ok(st2.ok === false && st2.off === true, "while she is off, Core refuses to start her");
p.c.click("data-au-power", "on");
ok(/Start listening/.test(p.html()), "On again: she is where she was, nothing starts by itself");
const bridgeJava = fs.readFileSync(require("path").join(K.root, "front/core/src/android/java/com/meridian/core/CoreActivity.java"), "utf8");
ok(/"ports\.state"\.equals\(m\)/.test(bridgeJava) && /meridian-core-port-state/.test(bridgeJava) && /portState\.shutdownNow\(\)/.test(bridgeJava), "Core routes model-port probes to their own worker and shuts it down with the Activity");
const coreBridge = fs.readFileSync(require("path").join(K.root, "front/core/src/android/java/com/meridian/core/CoreActivity.java"), "utf8");
ok(/"setup\.check"\.equals\(m\)/.test(coreBridge) && /"setup\.removeOld"\.equals\(m\)/.test(coreBridge) && /meridian-core-setup-state/.test(coreBridge) && /setupState\.execute\(job\)/.test(coreBridge) && /setupState\.shutdownNow\(\)/.test(coreBridge), "Core isolates setup inventory/removal on its own worker and shuts it down with the Activity");
ok(/"health\.state"\.equals\(m\)/.test(coreBridge) && /meridian-core-health-state/.test(coreBridge) && /healthState\.execute\(job\)/.test(coreBridge) && /healthState\.shutdownNow\(\)/.test(coreBridge), "Core routes health aggregation to its own worker and shuts it down with the Activity");
ok(/"elev\.state"\.equals\(m\)/.test(coreBridge) && /meridian-core-elevation-state/.test(coreBridge) && /elevationState\.execute\(job\)/.test(coreBridge) && /elevationState\.shutdownNow\(\)/.test(coreBridge), "Core routes live elevation probes to their own worker and shuts it down with the Activity");
ok(/"knowledge\.state"\.equals\(m\)/.test(coreBridge) && /"playbooks\.state"\.equals\(m\)/.test(coreBridge) && /meridian-core-knowledge-state/.test(coreBridge) && /knowledgeState\.execute\(job\)/.test(coreBridge) && /knowledgeState\.shutdownNow\(\)/.test(coreBridge), "Core isolates Mind statistics and playbook reads from the WebView bridge thread");
ok(/"aurora\.state"\.equals\(m\)/.test(coreBridge) && /meridian-core-aurora-state/.test(coreBridge) && /auroraState\.execute\(job\)/.test(coreBridge) && /auroraState\.shutdownNow\(\)/.test(coreBridge), "Core reads Aurora state away from the WebView bridge because it may open the local Rust learner");
ok(/"roster"\.equals\(m\)/.test(coreBridge) && /meridian-core-roster-state/.test(coreBridge) && /rosterState\.execute\(job\)/.test(coreBridge) && /rosterState\.shutdownNow\(\)/.test(coreBridge), "Core builds the multi-app roster off the WebView bridge because it queries packages, shared ports and ledger state");
ok(/"knowledge\.pack"\.equals\(m\)/.test(coreBridge) && /meridian-core-pack-state/.test(coreBridge) && /packState\.execute\(job\)/.test(coreBridge) && /packState\.shutdownNow\(\)/.test(coreBridge) && /case "knowledge\.pack": return MirrorApi\.section\("pack"\)/.test(coreBridge), "Core serves the large knowledge pack through its own worker from the prebuilt mirror");
const src = fs.readFileSync(K.web("core-page.js"), "utf8");
ok(/var drawnPanel =/.test(src) && ["setupCheckBusy = false", "healthState = null", "elevationState = null", "elevationStateWatch = 0", "netProbeError = \"\""].every(function (x) { return src.includes(x); }), "all asynchronous view state is declared in the strict-mode page scope");
ok(/function currentAuroraState\(\)/.test(src) && /var aus = currentAuroraState\(\)/.test(src) && /var st = currentAuroraState\(\)/.test(src) && !/call\("aurora", \{ op: "state"/.test(src), "EZ and Aurora views read cached state asynchronously, not through the synchronous Auralis route");
ok(src.includes('start("knowledge.pack", {}, function (raw)') && src.includes("}, true);") && src.includes('MeridianCore.call("mirror.index", "{}")') && !src.includes('MeridianCore.call("knowledge.pack"'), "Core data shim obtains the 7.5 MB pack through the raw asynchronous bridge and uses only the small mirror index synchronously");
ok(!/getprop|\/proc\/|\/sys\/|vulkaninfo|dumpsys/.test(src), "the page reads no hardware: the profile and the readings are Core's");
/* Boot must stay scrollable: a failing answer from Core must not make the page redraw itself over and over, and nothing may
   redraw the page while a finger is on it (a redraw replaces the scrolling column and cancels the drag) */
(async function () {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms || 450));
  const waitFor = async (predicate, timeoutMs) => {
    const deadline = Date.now() + (timeoutMs || 2000);
    while (!predicate() && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 10));
    return predicate();
  };

  /* Boot's port state is async; assert the controls only after the bridge callback redraws the page. */
  p.c.coreView("boot");
  /* Port state is requested through the asynchronous bridge. Wait for the returned state before asserting its controls. */
  await waitFor(() => /data-port-start="8087"/.test(p.html()));
  ok(/8080 · main/.test(p.html()) && !/20 min idle/.test(p.html()), "Boot: one line a port; the rest is in its drawer");
  p.c.click("data-fold", "p:8080"); p.c.click("data-fold", "p:8087");
  ok(/8080 · main/.test(p.html()) && /2 of 4 answer now/.test(p.html()) && /20 min idle/.test(p.html()) && /data-port-start="8087"/.test(p.html()), "Boot: every model port, how it starts and whether it answers; a down one can be started");
  p.c.click("data-port-start", "8087");
  ok(/Core starts 8087 if it fits in RAM/.test(p.html()), "Start goes through Core's wake job (RAM first)");
  p.c.click("data-port-stop", "8080");
  ok(/Tap again to stop/.test(p.html()), "Stop asks for a second tap");
  p.c.coreView("boot");
  ok(/8087 · litert/.test(p.html()) && /NPU present, not usable/.test(p.html()) && /→ GPU → CPU/.test(p.html()) && /does not ship the libraries/.test(p.html()), "Boot: the LiteRT-LM port says what the profile knows of the NPU and the order it tries", (p.html().match(/8087[\s\S]{0,900}/) || [""])[0]);
  ok(/data-port-fetch="8087"/.test(p.html()), "Boot: the pinned LiteRT-LM model has a download");
  {
    const dl = page("?mock=1&ready=1&progress=1"); dl.c.coreView("boot");
    await waitFor(() => /512\.0 KB \/ 1\.0 MB/.test(dl.html()));
    ok(/512\.0 KB \/ 1\.0 MB/.test(dl.html()) && /Qwen3-0\.6B\.litertlm/.test(dl.html()), "Boot shows live progress for a pinned model download");
  }
  p.c.click("data-port-fetch", "8087");
  ok(/downloading the model for 8087/.test(p.html()), "the download runs through Core");

  /* Knowledge performs multi-query Mind/Trust/Look/fix-library reads; the page must use start(), not the synchronous bridge. */
  {
    const knowledgeAsync = page("?mock=1&ready=1");
    const originalCall = knowledgeAsync.c.MeridianCore.call;
    const originalStart = knowledgeAsync.c.MeridianCore.start;
    const started = [];
    knowledgeAsync.c.MeridianCore.call = function (method, args) {
      if (method === "knowledge.state" || method === "playbooks.state") throw new Error(method + " must not block the page");
      return originalCall.call(this, method, args);
    };
    knowledgeAsync.c.MeridianCore.start = function (method, args, cb) {
      if (method === "knowledge.state" || method === "playbooks.state") {
        started.push(method);
        setTimeout(function () { knowledgeAsync.c[cb](JSON.stringify(JSON.parse(originalCall.call(knowledgeAsync.c.MeridianCore, method, args)))); }, 80);
        return "delayed-" + method;
      }
      return originalStart.call(this, method, args, cb);
    };
    knowledgeAsync.c.coreView("knowledge");
    const loading = /Checking the Mind/.test(knowledgeAsync.html());
    const loaded = await waitFor(() => /Proven fixes/.test(knowledgeAsync.html()) && /The Mind/.test(knowledgeAsync.html()));
    ok(loading && loaded && started.includes("knowledge.state"), "Knowledge renders a checking state, then its Mind summary from the asynchronous bridge");
  }

  /* The Apps panel checks several installed packages and shared records; it must not block a WebView redraw. */
  {
    const rosterAsync = page("?mock=1&ready=1");
    const originalCall = rosterAsync.c.MeridianCore.call;
    const originalStart = rosterAsync.c.MeridianCore.start;
    const started = [];
    rosterAsync.c.MeridianCore.call = function (method, args) {
      if (method === "roster") throw new Error("roster must not block the page");
      return originalCall.call(this, method, args);
    };
    rosterAsync.c.MeridianCore.start = function (method, args, cb) {
      if (method === "roster") {
        started.push(method);
        setTimeout(function () { rosterAsync.c[cb](originalCall.call(rosterAsync.c.MeridianCore, method, args)); }, 80);
        return "delayed-roster";
      }
      return originalStart.call(this, method, args, cb);
    };
    rosterAsync.c.coreView("apps");
    const loading = /start\("roster"/.test(src) && !/call\("roster"/.test(src);   /* the row of apps reads it from the first draw on */
    const loaded = await waitFor(() => /The Coder writes a page/.test(rosterAsync.html()));
    ok(loading && loaded, "Apps shows the family roster from the asynchronous bridge");
  }

  /* Elevation state is returned asynchronously; wait for its callback result, not an assumed device speed. */
  a.c.coreView("security");
  const elevationReady = await waitFor(() => /not paired/.test(a.html()));
  ok(elevationReady && /Pair device with pairing code/.test(a.html()) && /data-pair="1"/.test(a.html()) && /not paired/.test(a.html()), "Security: wireless debugging, its state and pairing");
  ok(/USB debugging \(port 5555\)/.test(a.html()) && /data-usb="1"/.test(a.html()) && /adb tcpip 5555/.test(a.html()), "Security: USB debugging has its state and a Connect over USB button");
  {
    const mm = page("?mock=1&ready=1"); mm.c.coreMode("adv"); mm.c.coreView("security");
    await waitFor(() => /Workstation mode/.test(mm.html()) && /WhatsApp/.test(mm.html()));
    ok(/data-mode-on="1"/.test(mm.html()) && /Messaging apps are left alone unless you select them/.test(mm.html())
      && /data-mode-msg="com.whatsapp"/.test(mm.html()), "Security exposes Workstation mode and opt-in messaging apps with the notification warning");
    mm.c.click("data-mode-on", "1");
    /* "while Workstation mode is on" is also in the messaging note: wait for the apply result itself */
    await waitFor(() => /Previous settings are saved for restore/.test(mm.html()));
    ok(/data-mode-off="1"/.test(mm.html()), "turning Workstation mode on exposes its reversible restore action");
    ok(/data-mode-auto="1"/.test(mm.html()) && /only Meridian and the basics run/.test(mm.html()), "Workstation mode can go on by itself, and says what stays on");
    const auto = () => /data-mode-auto="1" aria-pressed="true"/.test(mm.html()), was = auto();
    mm.c.click("data-mode-auto", "1"); await waitFor(() => auto() !== was);
    ok(!was && auto(), "the switch goes on and stays on");
    mm.c.click("data-mode-off", "1");
    await waitFor(() => /Previous app settings restored/.test(mm.html()));
    ok(/data-mode-on="1"/.test(mm.html()), "turning Workstation mode off restores and returns to the off state");
    ok(!auto(), "and it does not come back by itself a minute later");
  }
  a.c.click("data-usb");
  ok(/Allow USB debugging\?/.test(a.html()), "Connect over USB says what Android will ask");

  /* Health loads asynchronously; stage and discard its mode only after the callback paints the controls. */
  {
    const healthMode = page("?mock=1&ready=1");
    healthMode.c.coreView("health"); await wait(); healthMode.c.click("data-mode", "read");
    ok(/It only tells you[\s\S]*This changes on Save/.test(healthMode.html()), "the health mode waits for Save & Exit too");
    healthMode.c.coreView("exit"); healthMode.c.click("data-discard", "1");
    ok(!/u-pend/.test(healthMode.html()) && /Discarded/.test(healthMode.html()), "Discard drops it");
  }

/* Save must retain any staged operation which the native bridge or shared theme publisher rejects. */
{
  const retry = page("?mock=1&ready=1");
  retry.c.coreView("look"); retry.c.click("data-look-style", "amber");
  retry.c.coreView("theme");
  const themeId = (retry.html().match(/data-look="([0-9]+)"[^>]*><b>[^<]*Dracula/) || [])[1];
  retry.c.click("data-look", themeId);
  retry.c.coreView("exit");
  retry.c.MeridianTheme.publish = () => ({ ok: false, why: "fixture failure" });
  retry.c.click("data-save", "1");
  ok(/The theme was not published: fixture failure/.test(retry.html()) && /● 1/.test(retry.html())
    && JSON.parse(retry.store["meridian-core-uefi"]).style === "amber",
    "failed theme publication stays pending while independent look changes save");
}
{
  const retry = page("?mock=1&ready=1");
  retry.c.coreView("theme");
  const themeId = (retry.html().match(/data-look="([0-9]+)"[^>]*><b>[^<]*Dracula/) || [])[1];
  retry.c.click("data-look", themeId); retry.c.coreView("exit");
  retry.c.MeridianTheme.publish = () => { throw new Error("fixture exception"); };
  retry.c.click("data-save", "1");
  ok(/The theme was not published: fixture exception/.test(retry.html()) && /● 1/.test(retry.html()),
    "a thrown theme publisher exception is reported and the theme remains pending");
}
{
  const retry = page("?mock=1&ready=1");
  retry.c.coreView("health"); await wait(); retry.c.click("data-mode", "read"); retry.c.coreView("exit");
  const original = retry.c.MeridianCore.call;
  let healthModeAttempts = 0;
  retry.c.MeridianCore.call = function (method, args) {
    if (method === "health.mode") { healthModeAttempts++; return JSON.stringify({ ok: false, why: "fixture failure" }); }
    return original(method, args);
  };
  retry.c.click("data-save", "1");
  ok(healthModeAttempts === 1 && /Health mode was not saved: fixture failure/.test(retry.html()) && /● 1/.test(retry.html()),
    "failed health-mode update stays pending for retry", retry.html().slice(-500));
}

/* Tab semantics, editor-native arrows, focus restoration and the advertised UEFI hotkeys. */
{
  const nav = page("?mock=1&ready=1"); nav.c.coreMode("adv"); nav.c.coreView("platform");
  ok(/id="core-tab-device"[^>]*role="tab"[^>]*tabindex="0"[^>]*aria-controls="core-panel"[^>]*aria-selected="true"/.test(nav.html())
    && /id="core-panel" role="tabpanel" tabindex="0" aria-labelledby="core-tab-device"/.test(nav.html()),
    "the selected UEFI category exposes a labelled tab panel");
  nav.c.key("ArrowRight", { tagName: "INPUT" });
  ok(/data-tab-ui="device"[^>]*class="on"/.test(nav.html()), "arrow keys in inputs stay with the native editor");
  nav.c.key("ArrowRight", { tagName: "TEXTAREA" });
  nav.c.key("ArrowLeft", { tagName: "SELECT" });
  nav.c.key("ArrowRight", { tagName: "DIV", isContentEditable: true });
  nav.c.key("ArrowLeft", { tagName: "DIV", getAttribute(name) { return name === "role" ? "textbox" : null; } });
  ok(/data-tab-ui="device"[^>]*class="on"/.test(nav.html()), "arrow keys in textareas, selects and editable text stay with the control");
  nav.c.key("ArrowRight", { tagName: "BUTTON", getAttribute(name) { return name === "role" ? "tab" : null; }, hasAttribute() { return false; } });
  ok(/data-tab-ui="device"[^>]*class="on"/.test(nav.html()), "shared sub-tabs retain their own arrow-key navigation");
  nav.c.key("ArrowRight");
  ok(/data-tab-ui="models"[^>]*class="on"/.test(nav.html()), "arrow keys outside editors continue category navigation");
  nav.c.key("ArrowRight", { tagName: "BUTTON", getAttribute(name) { return name === "role" ? "tab" : null; }, hasAttribute(name) { return name === "data-tab-ui"; } });
  ok(nav.focused() === "health", "keyboard category navigation restores focus to the selected tab");
  nav.c.click("data-tab-ui", "setup");
  ok(nav.focused() === "setup", "activating a category tab restores focus after redraw");
  nav.c.key("F7");
  ok(/EZ Mode/.test(nav.html()) && !/role="tablist"/.test(nav.html()), "F7 switches from Advanced to EZ Mode");
  nav.c.key("F7");
  ok(/role="tablist"/.test(nav.html()), "F7 switches back to Advanced Mode");
  nav.c.key("F10");
  ok(/Save &amp; Exit/.test(nav.html()), "F10 opens Save & Exit from Advanced Mode");
  const ez = page("?mock=1&ready=1"); ez.c.key("F10");
  ok(/Save &amp; Exit/.test(ez.html()), "F10 also opens Save & Exit from EZ Mode");
}

/* Clipboard success is reported only after a successful write; WebView fallback is tried on rejection. */
{
  const cp = page("?mock=1&gate=external"); cp.c.coreView("setup");
  let copied = "";
  cp.c.navigator.clipboard = { writeText(value) { copied = value; return Promise.resolve(); } };
  const btn = cp.c.click("data-copy");
  await Promise.resolve();
  ok(btn.textContent === "Copied" && copied.length > 0, "Copy reports success after asynchronous clipboard completion");
}
{
  const cp = page("?mock=1&gate=external"); cp.c.coreView("setup");
  let added = 0, removed = 0;
  cp.c.document.body = { appendChild(el) { added++; el.parentNode = this; }, removeChild(el) { removed++; el.parentNode = null; } };
  cp.c.document.createElement = () => ({ style: {}, setAttribute() {}, focus() {}, select() {}, value: "" });
  cp.c.document.execCommand = (command) => command === "copy";
  const btn = cp.c.click("data-copy");
  ok(btn.textContent === "Copied" && added === 1 && removed === 1, "Copy falls back to a temporary textarea and cleans it up");
}
{
  const cp = page("?mock=1&gate=external"); cp.c.coreView("setup");
  cp.c.navigator.clipboard = { writeText() { return Promise.reject(new Error("permission denied")); } };
  cp.c.document.body = { appendChild(el) { el.parentNode = this; }, removeChild(el) { el.parentNode = null; } };
  cp.c.document.createElement = () => ({ style: {}, setAttribute() {}, focus() {}, select() {}, value: "" });
  cp.c.document.execCommand = () => true;
  const btn = cp.c.click("data-copy");
  await new Promise((resolve) => setTimeout(resolve, 0));
  ok(btn.textContent === "Copied", "a rejected clipboard write falls back to the WebView copy path");
}
{
  const cp = page("?mock=1&gate=external"); cp.c.coreView("setup");
  cp.c.document.body = { appendChild(el) { el.parentNode = this; }, removeChild(el) { el.parentNode = null; } };
  cp.c.document.createElement = () => ({ style: {}, setAttribute() {}, focus() {}, select() {}, value: "" });
  cp.c.document.execCommand = () => false;
  const btn = cp.c.click("data-copy");
  ok(btn.textContent === "Copy unavailable", "Copy reports failure when both clipboard paths fail");
}

  const security = page("?mock=1&ready=1");
  /* page() boots EZ Mode first, which already requests elevation state; let that initial snapshot settle before
     installing the delayed bridge probe used by this test. */
  await waitFor(() => /running: Core reads with shell rights/.test(security.html()));
  const elevCall = security.c.MeridianCore.call, elevStart = security.c.MeridianCore.start;
  let elevChecks = 0, elevCallbacks = 0;
  security.c.MeridianCore.call = function (method, args) {
    if (method === "elev.state") throw new Error("elev.state must not use synchronous call");
    return elevCall.call(this, method, args);
  };
  security.c.MeridianCore.start = function (method, args, cb) {
    if (method === "elev.state") { elevChecks++; setTimeout(function () { elevCallbacks++; security.c[cb](elevCall.call(security.c, method, args)); }, 80); return "elevation-state"; }
    return elevStart.call(this, method, args, cb);
  };
  security.c.coreView("security");
  security.c.click("data-elev-refresh", "1");
  ok(/checking/.test(security.html()) && elevChecks === 1, "Security renders while live elevation state is checked asynchronously");
  await waitFor(() => elevCallbacks === 1 && /running: Core reads with shell rights/.test(security.html()));
  ok(/running: Core reads with shell rights/.test(security.html()) && elevChecks === 1, "Security receives the live elevation result through its callback");
  security.c.click("data-elev-refresh", "1");
  ok(elevChecks === 2, "Security refresh starts a new asynchronous elevation check");
  await waitFor(() => elevCallbacks === 2);
  const health = page("?mock=1&ready=1");
  /* EZ Mode also primes the health cache on first draw; wait for it before testing explicit async refresh. */
  await waitFor(() => /Nothing needs you\.|\d+ things? need you\./.test(health.html()));
  const healthCall = health.c.MeridianCore.call, healthStart = health.c.MeridianCore.start;
  let healthChecks = 0, healthCallbacks = 0;
  health.c.MeridianCore.call = function (method, args) {
    if (method === "health.state") throw new Error("health.state must not use synchronous call");
    return healthCall.call(this, method, args);
  };
  health.c.MeridianCore.start = function (method, args, cb) {
    if (method === "health.state") { healthChecks++; setTimeout(function () { healthCallbacks++; health.c[cb](healthCall.call(health.c, method, args)); }, 80); return "health-check"; }
    return healthStart.call(this, method, args, cb);
  };
  health.c.coreView("health");
  health.c.click("data-health-refresh", "1");
  ok(/Checking health/.test(health.html()) && healthChecks === 1, "Health renders a checking state while its aggregation runs asynchronously");
  await waitFor(() => healthCallbacks === 1 && !/Checking health/.test(health.html()));
  ok(!/Checking health/.test(health.html()) && healthChecks === 1, "Health renders the result from the asynchronous callback");
  health.c.click("data-health-refresh", "1");
  ok(healthChecks === 2, "Health refresh starts another asynchronous aggregation");
  await waitFor(() => healthCallbacks === 2);
  let homeHealthChecks = 0, homeHealthCallbacks = 0;
  const home = page("?mock=1&ready=1", function (c) {
    const homeCall = c.MeridianCore.call, homeStart = c.MeridianCore.start;
    c.MeridianCore.call = function (method, args) { if (method === "health.state") throw new Error("home health must be async"); return homeCall.call(this, method, args); };
    c.MeridianCore.start = function (method, args, cb) { if (method === "health.state") { homeHealthChecks++; setTimeout(function () { homeHealthCallbacks++; c[cb](homeCall.call(c, method, args)); }, 80); return "home-health"; } return homeStart.call(this, method, args, cb); };
  });
  ok(/Checking health/.test(home.html()) && homeHealthChecks === 1, "EZ home also requests health asynchronously without a synchronous bridge call");
  await waitFor(() => homeHealthCallbacks === 1 && !/Checking health/.test(home.html()));
  ok(!/Checking health/.test(home.html()), "EZ home receives its health summary through the callback");
  const setup = page("?mock=1&ready=1");
  const setupCall = setup.c.MeridianCore.call, setupStart = setup.c.MeridianCore.start;
  let setupChecks = 0, setupCallbacks = 0;
  setup.c.MeridianCore.call = function (method, args) {
    if (method === "setup.check") throw new Error("setup.check must not use synchronous call");
    if (method === "setup.state") return JSON.stringify({});
    return setupCall.call(this, method, args);
  };
  setup.c.MeridianCore.start = function (method, args, cb) {
    if (method === "setup.check") { setupChecks++; setTimeout(function () { setupCallbacks++; setup.c[cb](setupCall.call(setup.c, method, args)); }, 80); return "setup-check"; }
    return setupStart.call(this, method, args, cb);
  };
  setup.c.coreView("setup");
  ok(/Checking setup/.test(setup.html()) && setupChecks === 1, "Setup fallback inventory check starts asynchronously");
  await waitFor(() => setupCallbacks === 1 && /Packages/.test(setup.html()));
  ok(/Packages/.test(setup.html()) && setupChecks === 1, "Setup renders inventory after its asynchronous check returns");
  const remove = page("?mock=1&ready=1");
  const removeCall = remove.c.MeridianCore.call, removeStart = remove.c.MeridianCore.start;
  let removeChecks = 0;
  remove.c.MeridianCore.call = function (method, args) {
    if (method === "setup.removeOld") throw new Error("setup.removeOld must not use synchronous call");
    return removeCall.call(this, method, args);
  };
  remove.c.MeridianCore.start = function (method, args, cb) {
    if (method === "setup.removeOld") removeChecks++;
    return removeStart.call(this, method, args, cb);
  };
  remove.c.coreView("setup");
  const leftover = "/data/data/com.termux/files/home/.meridian/reranker-old.sh";
  ok(remove.html().includes(leftover), "Setup lists the checked Termux leftover");
  remove.c.click("data-remove", leftover);
  ok(removeChecks === 1 && /Removing the checked Termux leftover/.test(remove.html()), "Remove starts asynchronously and leaves the page responsive");
  const removeButton = 'data-remove="' + leftover + '"';
  await waitFor(() => !remove.html().includes(removeButton) && /Removed:/.test(remove.html()));
  ok(!remove.html().includes(removeButton) && /Removed:/.test(remove.html()),
    "the page redraws after Core removes the leftover", JSON.stringify({ removeChecks, html: remove.html().slice(-900) }));
  const failedSetup = page("?mock=1&ready=1");
  const failedCall = failedSetup.c.MeridianCore.call;
  let failedChecks = 0, failedCallbacks = 0;
  failedSetup.c.MeridianCore.call = function (method, args) { return method === "setup.state" ? JSON.stringify({}) : failedCall.call(this, method, args); };
  failedSetup.c.MeridianCore.start = function (method, args, cb) {
    if (method === "setup.check") { failedChecks++; setTimeout(function () { failedCallbacks++; failedSetup.c[cb](JSON.stringify({ ok: false, why: "Termux offline" })); }, 20); return "failed-check"; }
    return "unexpected";
  };
  failedSetup.c.coreView("setup"); await waitFor(() => failedCallbacks === 1 && /Termux offline/.test(failedSetup.html()));
  ok(failedChecks === 1 && /Termux offline/.test(failedSetup.html()), "a failed fallback check reports the error without retrying in a redraw loop");
  const delayed = page("?mock=1&ready=1");
  const originalCall = delayed.c.MeridianCore.call, originalStart = delayed.c.MeridianCore.start;
  let portStateCalls = 0, portStateCallbacks = 0;
  delayed.c.MeridianCore.call = function (method, args) {
    if (method === "ports.state") throw new Error("ports.state must not use synchronous call");
    return originalCall.call(this, method, args);
  };
  delayed.c.MeridianCore.start = function (method, args, cb) {
    if (method === "ports.state") {
      portStateCalls++;
      setTimeout(function () { portStateCallbacks++; delayed.c[cb](originalCall.call(delayed.c, method, args)); }, 80);
      return "probe";
    }
    return originalStart.call(this, method, args, cb);
  };
  delayed.c.coreView("boot");
  ok(/Checking model ports/.test(delayed.html()) && portStateCalls === 1, "Boot starts the port probe asynchronously without blocking the page");
  await waitFor(() => portStateCallbacks === 1 && /8080 · main/.test(delayed.html()));
  ok(/8080 · main/.test(delayed.html()) && portStateCalls === 1, "Boot draws port results when the asynchronous probe returns without duplicate probes");
  delayed.c.click("data-ports", "refresh");
  ok(portStateCalls === 2, "Look again starts a fresh asynchronous port probe");
  await waitFor(() => portStateCallbacks === 2);
  const b = page("?mock=1&ready=1"), orig = b.c.MeridianCore.start; let asks = 0;
  b.c.MeridianCore.start = function (method, args, cb) { if (method !== "ports.fit") return orig.call(this, method, args, cb); asks++; setTimeout(function () { b.c[cb](JSON.stringify({ ok: false, why: "Termux did not answer" })); }, 5); };
  b.c.coreView("boot"); await wait(600);
  ok(asks === 1, "Boot asks for Fit once, even when Core cannot answer (it asked " + asks + " times)");
  b.c.coreMode("adv"); b.c.coreView("boot"); await wait(100);
  const before = b.html(); b.inputs.touchstart({}); b.c.coreMode("ez"); await wait(50);
  ok(b.html() === before, "while a finger is on the page, nothing redraws it");
  b.inputs.touchend({}); await wait(400);
  ok(b.html() !== before, "and the redraw that waited comes when the finger is lifted");
  /* "not read" names its reason: Termux lists the model files (not adb), so a Termux that does not answer is what to look at */
  const n = page("?mock=1&ready=1"), o2 = n.c.MeridianCore.start;
  n.c.MeridianCore.start = function (method, args, cb) { if (method !== "ports.models") return o2.call(this, method, args, cb); setTimeout(function () { n.c[cb](JSON.stringify({ ok: false, why: "Termux did not answer" })); }, 5); };
  n.c.coreView("boot"); await wait(300); n.c.coreView("boot"); n.c.click("data-fold", "p:8080");
  ok(/not read: Termux did not answer/.test(n.html()), "Boot says why a port's model was not read");
})();

/* Boot's model control (core-models.js): any model on any port, every change taken back from the app */
(async function () {
  const wait = () => new Promise((r) => setTimeout(r, 450));
  /* Network probe is potentially blocking in CoreVpn; the page must use start(), never call(). */
  const net = page("?mock=1&ready=1");
  const netCall = net.c.MeridianCore.call, netStart = net.c.MeridianCore.start;
  let netCalls = 0, netStarts = 0;
  net.c.MeridianCore.call = function (method, args) {
    if (method === "net.probe") { netCalls++; throw new Error("net.probe must not use synchronous call"); }
    return netCall.call(this, method, args);
  };
  net.c.MeridianCore.start = function (method, args, cb) {
    if (method === "net.probe") {
      netStarts++;
      setTimeout(function () { net.c[cb](JSON.stringify({ wifi: true, dns: "127.0.0.1", note: "async test" })); }, 80);
      return "network-probe";
    }
    return netStart.call(this, method, args, cb);
  };
  net.c.coreMode("adv"); net.c.coreView("net");
  ok(netCalls === 0 && netStarts === 1 && /Checking network/.test(net.html()), "Network starts its probe asynchronously without blocking the WebView");
  await wait();
  ok(netCalls === 0 && netStarts === 1 && /127\.0\.0\.1/.test(net.html()), "Network renders the asynchronous result without a duplicate probe");
  net.c.click("data-net-refresh", "1");
  ok(netCalls === 0 && netStarts === 2, "Run again starts a fresh asynchronous network probe");
  /* Online: off until the owner switches it on; every question and its number are on the page; only his button answers it */
  const on = page("?mock=1&ready=1"), late = (ms) => new Promise((r) => setTimeout(r, ms)), told = [];
  const onStart = on.c.MeridianCore.start; on.c.MeridianCore.start = function (method, args, cb) { if (/^online\./.test(method)) told.push(method + args); return onStart.call(this, method, args, cb); };
  on.c.coreMode("adv"); on.c.coreView("online"); await late(900);
  ok(/Off: nobody can come in/.test(on.html()) && !/Copy address/.test(on.html()) && told.every((t) => t.indexOf("online.status") === 0), "Online is off and only its state was asked");
  on.c.click("data-online-hours", "1"); on.c.click("data-online-on", "1"); await late(900);
  ok(told.indexOf('online.on{"hours":1}') >= 0 && /Opening the tunnel/.test(on.html()), "Switch on opens the gate for the chosen hours and says the address is on its way");
  await late(5200);
  ok(/sample-address\.trycloudflare\.com\/mcp/.test(on.html()) && /427/.test(on.html()) && /14 ready/.test(on.html()) && /claude\.ai/.test(on.html()), "the address, then who wants to come in with the number of the sign-in page");
  on.c.click("data-online-allow", "w1"); await late(900);
  ok(told.indexOf('online.allow{"id":"w1"}') >= 0 && /wants: run command/.test(on.html()) && /ls ~\/projects/.test(on.html()), "a question about a tool shows everything the agent sent");
  on.c.click("data-online-refuse", "do-1"); await late(900);
  ok(told.indexOf('online.refuse{"id":"do-1"}') >= 0 && !/ls ~\/projects/.test(on.html()) && /Send out/.test(on.html()), "Don't allow answers it; the agent stays in, and can be sent out");
  on.c.click("data-online-off", "1"); await late(900);
  ok(told.indexOf("online.off{}") >= 0 && /Off: nobody can come in/.test(on.html()), "Switch off shuts it");
  on.c.coreView("net"); const asks = told.length; await late(2600);
  ok(told.length <= asks + 1, "nothing asks for its state while another page is open");
  /* Core's Claude category: the state and the steps Core gives, and faults that name a real version */
  const cl = page("?mock=1&ready=1"); cl.c.coreMode("adv"); cl.c.coreView("claudelink"); await late(900);
  ok(/Claude is not connected/.test(cl.html()) && /data-go="online"/.test(cl.html()) && /not an Anthropic product/.test(cl.html()), "Claude: not connected, and the way to connect");
  cl.c.coreView("claudedid"); await late(900);
  ok(/8, 1 failed/.test(cl.html()) && /Ran a command/.test(cl.html()) && /Termux did not finish/.test(cl.html()) && /tap at 219, 640/.test(cl.html()) && (cl.html().match(/<li class="/g) || []).length === 6, "What it did: Core's sums, the newest six steps, and why one failed");
  cl.c.click("data-claude-all", "1"); ok((cl.html().match(/<li class="/g) || []).length === 8, "and all of them on a tap");
  const logs = fs.readFileSync(require("path").join(__dirname, "../../../CHANGELOG.md"), "utf8"), F = cl.c.CoreClaude.FOUND;
  cl.c.coreView("claudefound"); ok((cl.html().match(/<li class="ok"/g) || []).length === F.filter((f) => f[0] === F.find((x) => x[0])[0]).length && F.every((f) => !f[0] || logs.indexOf("## " + f[0] + " ") >= 0), "Found: the newest release first, and every repair names a version of the changelog");
  cl.c.click("data-claude-open", "open"); ok((cl.html().match(/<li class="wait"/g) || []).length === F.filter((f) => !f[0]).length, "and what is still open is said too");
  ok(/Claude is in/.test(cl.c.CoreClaude.link({ on: true, agents: [{ grant: "g", name: "Claude", host: "claude.ai", calls: 3, hands: 41 }] })) && /for 41 min more/.test(cl.c.CoreClaude.link({ on: true, agents: [{ grant: "g", name: "Claude", host: "claude.ai", calls: 3, hands: 41 }] })) && /Claude is not in/.test(cl.c.CoreClaude.link({ on: true, agents: [{ name: "Other", host: "x" }] })), "connected: how long it may use the apps; another agent is not called Claude");
  const le = page("?mock=1&ready=1&letter=1"), leStart = le.c.MeridianCore.start, sentAns = []; le.c.MeridianCore.start = function (m, a, cb) { if (m === "online.answer") sentAns.push(JSON.parse(a)); return leStart.call(this, m, a, cb); };
  le.c.coreMode("adv"); le.c.coreView("claudelink"); await late(900);
  ok(/Claude asks you/.test(le.html()) && /data-tell-say="MiniCPM"/.test(le.html()) && /data-tell-text/.test(le.html()), "Claude's question stands on its page with the answers to tap and a field to write");
  le.c.click("data-tell-say", "Qwen 4B"); await late(900);
  ok(sentAns.length === 1 && sentAns[0].id === "say-1" && sentAns[0].text === "Qwen 4B" && /You answered: Qwen 4B/.test(le.html()) && !/data-tell=/.test(le.html()), "a tapped answer goes to it once and the question closes", JSON.stringify(sentAns));
  const none = page("?mock=1&ready=1&trip=none"); none.c.coreMode("adv"); none.c.coreView("claudedid"); await late(900); ok(/Nothing yet/.test(none.html()), "no visit: nothing is made up");
  const m = page("?mock=1&ready=1");
  m.c.coreView("boot"); await wait(); m.c.coreView("boot"); m.c.click("data-fold", "p:8087"); m.c.click("data-fold", "m:files");
  ok(/Model on the phone/.test(m.html()) && /Models on the phone/.test(m.html()) && /data-mdl-pick="8087"/.test(m.html()), "Boot: each port's own model, and the model folder", (m.html().match(/8087 · litert[\s\S]{0,900}/) || [""])[0]);
  /* the port with our engine: what was compared stands beside each model, the fastest first */
  m.c.click("data-fold", "p:8080"); m.c.click("data-mdl-pick", "8080");
  const cmp = m.html().match(/Model for 8080[\s\S]*?Download and use/)[0], order = (cmp.match(/data-mdl-use="[^"]+/g) || []).map((x) => x.slice(14));
  ok(/data-mdl-compare="8080"/.test(m.html()) && order[0] === "MiniCPM5-15B-A2.5B-Q4_K_M.gguf" && order[1] === "gpt-oss-20b-Q4_K_M.gguf" && /--s:57%/.test(cmp) && /88 MB read a token/.test(cmp) && /tap to use/.test(cmp), "8080: every model with its measured speed, the fastest first, one tap puts it to work", cmp.slice(0, 700));
  m.c.click("data-mdl-compare", "8080"); await wait(); await wait();
  ok(/Fastest on this phone: MiniCPM5/.test(m.html()), "Compare the models says which is the fastest");
  m.c.click("data-mdl-pick", "8080");
  m.c.click("data-mdl-pick", "8087");
  const pk = m.html();
  ok(/data-mdl-use="Qwen3-0\.6B\.litertlm"/.test(pk) && !/data-mdl-use="old-test\.gguf"/.test(pk), "the chooser offers only this port's kind of file (.litertlm here)");
  ok(/data-mdl-get="gemma-4-e2b-litert"/.test(pk) && !/data-mdl-get="qwen3\.5-4b"/.test(pk) && /data-mdl-hf="8087"/.test(pk) && !/data-mdl-link=/.test(pk), "the catalog's LiteRT models, and a button that opens Hugging Face");
  m.c.click("data-mdl-hf", "8087");
  ok(/opened Hugging Face/.test(m.html()), "Open Hugging Face opens their page; nothing is pasted");
  m.c.click("data-mdl-get", "gemma-4-e2b-litert"); await wait(); await wait();
  ok(/now 8087's model/.test(m.html()) && /gemma-4-E2B-it\.litertlm · ctx/.test(m.html()) && /Undo last change/.test(m.html()), "Download and use: the file is checked, becomes the port's model, and can be undone", (m.html().match(/8087 · litert[\s\S]{0,700}/) || [""])[0]);
  m.c.click("data-mdl-undo", "8087"); await wait(); await wait();
  ok(/UNDONE 8087/.test(m.html()) && /Qwen3-0\.6B\.litertlm · ctx/.test(m.html()), "Undo takes it back");
  m.c.click("data-mdl-shipped", "8087"); await wait(); await wait();
  ok(/SHIPPED 8087/.test(m.html()) && /Qwen3-0\.6B\.litertlm · ctx/.test(m.html()), "Back to the shipped preset");
  m.c.click("data-mdl-trash", "old-test\\.gguf"); await wait(); await wait();
  ok(/TRASHED old-test\.gguf/.test(m.html()) && /data-mdl-restore="old-test\.gguf"/.test(m.html()), "Remove puts an unused file in the trash");
  ok(!/data-mdl-trash="MiniCPM5/.test(m.html()), "a file a port uses has no Remove");
  m.c.click("data-mdl-restore", "old-test\\.gguf"); await wait(); await wait();
  ok(/RESTORED old-test\.gguf/.test(m.html()) && /data-mdl-trash="old-test\.gguf"/.test(m.html()), "and Restore brings it back");
  m.c.click("data-mdl-trash", "old-test\\.gguf"); await wait(); await wait();
  m.c.click("data-mdl-empty", "1");
  ok(/Tap again: delete/.test(m.html()) && /data-mdl-restore/.test(m.html()), "Empty the trash asks a second tap first");
  m.c.click("data-mdl-empty", "1"); await wait(); await wait();
  ok(/EMPTIED 1/.test(m.html()) && !/data-mdl-restore/.test(m.html()), "only then is it deleted");
  ok(/data-ports="fit"/.test(m.html()) && /Fit: on/.test(m.html()), "Fit starts on");
  m.c.click("data-fold", "p:8084"); m.c.click("data-mdl-pick", "8084");
  ok(/data-mdl-get="qwen3-embedding-0\.6b"/.test(m.html()) && /builds the search index again/.test(m.html()), "the embedding port says a new model builds the search index again");
  m.c.click("data-mdl-get", "qwen3-embedding-0.6b"); await wait(); await wait();
  ok(/search index is being built again/.test(m.html()), "changing the embedding model rebuilds the search index");
  m.c.click("data-ports", "fit"); await wait();
  ok(/Fit is off: a start does not check RAM/.test(m.html()) && /Fit: off/.test(m.html()), "Fit turns off");
  m.c.click("data-ports", "fit"); await wait();
  ok(/Fit is on: a start checks the model fits in RAM/.test(m.html()) && /Fit: on/.test(m.html()), "Fit turns back on");
  /* the search index: its build's progress, the problem the server read from its log, the fix it names, the log */
  m.c.coreView("boot"); await wait();
  const si = (m.html().match(/Search index[\s\S]{0,1600}/) || [""])[0];
  ok(/412 \/ 3553 cards/.test(si) && /stopped at 412 of 3553/.test(si) && /data-srch-fix="resume"/.test(si) && /Go on with the build/.test(si), "Boot › Search index: how far the build is, what went wrong, and the fix", si);
  m.c.click("data-srch", "log");
  ok(/Incomplete: 412 \/ 3553/.test(m.html()) && /Hide log/.test(m.html()), "Show log shows the build log's last lines");
  m.c.click("data-srch-fix", "fresh");
  ok(/Tap again: build from zero/.test(m.html()), "Start over asks a second tap first");
  m.c.click("data-srch-fix", "resume"); await wait(); await wait();
  ok(/building the index for embeddinggemma/.test(m.html()), "the fix runs and says what it started");
  /* Aurora's Turbo: one switch; Core restarts her port and says what it set */
  const t = page("?mock=1&ready=1");
  t.c.coreView("aurora"); await wait(); t.c.coreView("aurora");
  ok(/<h3>Turbo/.test(t.html()) && /data-au-turbo="on"/.test(t.html()) && /up to 65,536/.test(t.html()) && /1 to 4 minutes/.test(t.html()), "Core › Aurora has the Turbo switch and says what it does and how long a restart takes");
  t.c.click("data-au-turbo", "on"); await wait();
  ok(/Turbo is on\. Port 8080: 4 threads on cores 6-9, all layers on the GPU, context 32768/.test(t.html()), "On: Core's answer says what it set and how long the restart took", (t.html().match(/Turbo is[^<]{0,120}/) || [""])[0]);
  t.c.click("data-au-turbo", "off"); await wait();
  ok(/Turbo is off: port 8080 runs with its own preset again/.test(t.html()), "Off: the port's own preset again");
  const ad = page("?mock=1&ready=1&audl=1");
  ad.c.coreView("aurora");
  await new Promise((r) => setTimeout(r, 30));
  const got = Number((ad.html().match(/downloading · (\d+) %/) || [])[1]);
  ok(got > 0, "Aurora's download shows the fraction Core published", ad.html().match(/Her voice[\s\S]{0,80}/));
  await new Promise((r) => setTimeout(r, 1100));
  const next = Number((ad.html().match(/downloading · (\d+) %/) || [])[1]);
  ok(next === got + 1, "the page keeps reading that download, so the fraction moves", got + " -> " + next);
  /* Setup's packages in plain words, with a mark each and the download apt measured */
  const su = page("?mock=1");
  su.c.coreView("setup"); await wait(); su.c.coreView("setup");
  ok(/From Termux\u2019s own packages, all in one job\. To download: 8\.7 MB/.test(su.html()) && /Runs the AI models on the phone\. llama-cpp is installed/.test(su.html()) && /to install/.test(su.html()) && /installed/.test(su.html()),
    "Setup lists the packages in plain words, says they are Termux's own, and marks each", (su.html().match(/own packages[^<]{0,180}/) || [""])[0]);
  ok(/Model engine[\s\S]{0,300}1 of 1 installed/.test(su.html()) && /Languages[\s\S]{0,300}1 of 1 installed/.test(su.html())
    && /Graphics: Vulkan[\s\S]{0,300}0 of 1 installed/.test(su.html()) && /Graphics: OpenCL[\s\S]{0,300}0 of 1 installed/.test(su.html()),
    "Setup groups known packages into drawers and reports installed counts");
  ok(/<section class="u-setup-drawer is-open"><button[^>]*data-setup-drawer="Graphics: Vulkan"/.test(su.html())
    && /<section class="u-setup-drawer"><button[^>]*data-setup-drawer="Model engine"/.test(su.html()),
    "missing package drawers start open and complete drawers start closed");
  su.c.click("data-setup-drawer", "Graphics: Vulkan");
  ok(/<section class="u-setup-drawer"><button[^>]*data-setup-drawer="Graphics: Vulkan"/.test(su.html()),
    "a package drawer closes when its header is tapped");
  su.c.click("data-setup-drawer", "Graphics: Vulkan");
  ok(/<section class="u-setup-drawer is-open"><button[^>]*data-setup-drawer="Graphics: Vulkan"/.test(su.html()),
    "a closed package drawer opens again when its header is tapped");
  let bulkRuns = 0;
  const setupStart = su.c.MeridianCore.start;
  su.c.MeridianCore.start = function (method, args, cb) { if (method === "setup.run") bulkRuns++; return setupStart.call(this, method, args, cb); };
  ok((su.html().match(/data-start="setup\.run"/g) || []).length === 1 && su.html().indexOf('data-start="setup.run"') < su.html().indexOf("2. Packages") && /parts are missing or old/.test(su.html()), "Setup has one Run setup, at the top, with what is missing");
  su.c.click("data-start", "setup.run"); await wait();
  ok(bulkRuns === 1, "Run setup starts the one setup job");
  /* Knowledge: what the Mind learned, newest first, 8 at a time, by kind; Export writes it all to Download/Meridian */
  {
    const k = page("?mock=1"); k.c.coreView("knowledge"); await wait(); k.c.coreView("knowledge"); k.c.click("data-learn-part", "learned"); await wait();
    const rowsOf = () => (k.html().match(/What was learned[\s\S]*?<\/div><\/div><\/div>/) || [""])[0];
    ok(/What was learned/.test(k.html()) && /Learned record 1</.test(k.html()) && /Learned record 8</.test(k.html()) && !/Learned record 9</.test(k.html()) && /1–8 of 12/.test(k.html()),
      "Knowledge lists what was learned, newest first, 8 at a time", (k.html().match(/What was learned[\s\S]{0,300}/) || [""])[0]);
    ok(/card · VERIFIED · from chat · \d{4}-\d\d-\d\d · used 12×/.test(k.html()), "each row says its kind, trust, app, day and how often it was used");
    k.c.click("data-learn-page", "8"); await wait();
    ok(/Learned record 9</.test(k.html()) && !/Learned record 1</.test(k.html()) && /9–12 of 12/.test(k.html()) && /data-learn-page="-8"/.test(k.html()), "Older shows the next ones, Newer goes back");
    k.c.click("data-learn-kind", "skill"); await wait();
    ok(/1–2 of 2/.test(k.html()) && /Learned record 2</.test(k.html()) && !/Learned record 1</.test(k.html()), "a kind shows only its records, from the newest");
    let exported = 0; const kc = k.c.MeridianCore.call;
    k.c.MeridianCore.call = function (method) { if (method === "knowledge.export") exported++; return kc.apply(this, arguments); };
    k.c.click("data-learn-export", "1"); await wait();
    ok(exported === 1 && /Exported: Download\/Meridian\/meridian-learned\.md/.test(k.html()), "Export all writes one file and says where");
  }
  /* Chat's own model (4B and 14 adapters): asked once with Install or Not now; after Not now it stays with a Download */
  {
    const m = page("?mock=1"); m.c.coreView("setup"); await wait();
    ok(/Chat's own model/.test(m.html()) && /data-offer="qwen3.5-4b-meridian14"[^>]*>Install/.test(m.html()) && /data-offer-no="qwen3.5-4b-meridian14"[^>]*>Not now/.test(m.html()),
      "Setup asks once for Chat's own model: Install or Not now");
    let answers = []; const call0 = m.c.MeridianCore.call;
    m.c.MeridianCore.call = function (method, args) { if (method === "setup.answer") answers.push(JSON.parse(args).yes); return call0.apply(this, arguments); };
    m.c.click("data-offer-no", "qwen3.5-4b-meridian14"); await wait(); m.c.coreView("setup"); await wait();
    ok(answers[0] === false && !/data-offer-no=/.test(m.html()) && /data-offer="qwen3.5-4b-meridian14"[^>]*>Download/.test(m.html()),
      "after Not now the question is gone and a Download stays", [answers, (m.html().match(/Chat's own model[\s\S]{0,400}/) || [""])[0]]);
    m.c.click("data-offer", "qwen3.5-4b-meridian14"); await wait();
    ok(answers[1] === true, "Download starts it (setup.answer yes)", answers);
  }
  /* the Coder's optional tools: listed apart, one tap installs them (setup.tools), and never part of "set up" */
  ok(/The Coder's tools \(optional\)/.test(su.html()) && /jadx is fetched by the Coder itself/.test(su.html()) && /Not here/.test(su.html()) && /data-start="setup.tools"[^>]*>Install the Coder's tools/.test(su.html()), "Setup lists the Coder's optional tools with one Install");
  let toolRuns = 0;
  su.c.MeridianCore.start = function (method, args, cb) { if (method === "setup.tools") toolRuns++; return setupStart.call(this, method, args, cb); };
  su.c.click("data-start", "setup.tools"); await wait(); su.c.coreView("setup"); await wait(); su.c.coreView("setup"); await wait();
  ok(toolRuns === 1 && !/data-start="setup.tools"/.test(su.html()) && /all here/.test(su.html()), "the tap installs them, and the Install button goes once they are all here", [toolRuns, (su.html().match(/The Coder's tools[\s\S]{0,400}/) || [""])[0]]);
  ok(/Files from older Meridian versions/.test(su.html()) && /Folders and scripts that older versions of Meridian left in Termux\. Remove frees the space; nothing here is used any more\./.test(su.html()),
    "Setup explains old-version leftovers in plain words");
  {
    const started = page("?mock=1");
    started.c.coreView("setup");
    started.c.click("data-start", "setup.run"); await wait();
    ok(/Setup started\./.test(started.html()) && !/"id":/.test(started.html()) && !/\{/.test(started.html()),
      "Run setup reports a short status sentence and never exposes its JSON answer");
    const running = page("?mock=1&job=1");
    running.c.coreView("setup");
    running.c.click("data-start", "setup.run"); await wait();
    ok(/Setup is already running\./.test(running.html()), "Run setup does not report a second start while a setup step is running");
    const finished = page("?mock=1", function (c) {
      const original = c.MeridianCore.start;
      c.MeridianCore.start = function (method, args, cb) {
        if (method === "setup.run") { setTimeout(function () { c[cb](JSON.stringify({ ready: true, lines: [{ state: "ok" }, { state: "ok" }, { state: "bad" }] })); }, 10); return "setup-finished"; }
        return original.call(this, method, args, cb);
      };
    });
    finished.c.coreView("setup");
    finished.c.click("data-start", "setup.run"); await wait();
    ok(/Setup finished: 2 installed, 1 failed\./.test(finished.html()), "Run setup reports the installed and failed counts when finished");
  }
  {
    const care = page("?mock=1&ready=1");
    care.c.coreView("care"); care.c.click("data-start", "care.run"); await wait();
    ok(/sample upkeep/.test(care.html()) && !/PASS: sample upkeep/.test(care.html()), "action answers prefer their note over the outcome code");
  }
    ok(/The cpu build is out of date[\s\S]{0,240}Run setup brings the new one/.test(su.html()), "a model build that is out of date says that Run setup brings the new one");
  ok(/Search does not answer[\s\S]{0,240}Run setup starts it/.test(su.html()), "a search that does not answer says that Run setup starts it");
  const api = page("?mock=1&api=0");
  api.c.coreView("setup");
  ok(/Termux:API is not installed[\s\S]{0,240}to install/.test(api.html()), "Termux:API the package is to install; it is not the Termux app");
  const jb = page("?mock=1&job=1");
  jb.c.coreView("setup");
  ok(/5\/8 Search by meaning: reading every card once — 412 \/ 3553/.test(jb.html()) && /class="u-bar"/.test(jb.html()) && /installing/.test(jb.html()) && /llama-cpp is installed/.test(jb.html()),
    "while the index is building, the page shows the real card count and a bar from that count");
  ok(!/data-install-missing="1"/.test(jb.html()), "bulk install stays hidden while any setup step is running");
  {
    const st = page("?mock=1", function (c) {
      const origCall = c.MeridianCore.call;
      const origStart = c.MeridianCore.start;
      c.MeridianCore.call = function (m, a) {
        if (m === "setup.state") {
          const base = JSON.parse(origCall.call(this, m, a));
          base.error = "Governor held back setup: low memory";
          base.steps = [
            { id: "aurora", title: "Aurora: voice, ears and wake word", state: "running", detail: "Downloading voice model", progress: null },
            { id: "termux", title: "Termux", state: "failed", detail: "Termux did not answer" },
            { id: "termuxsetup", title: "Termux's part", state: "needs", detail: "mobile" }
          ];
          return JSON.stringify(base);
        }
        return origCall.call(this, m, a);
      };
      c.MeridianCore.start = function (m, a, cb) {
        if (m === "setup.mobile") { c._mobileStarted = (c._mobileStarted || 0) + 1; setTimeout(function () { c[cb](JSON.stringify({ ok: true })); }, 10); return "mob-1"; }
        return origStart.call(this, m, a, cb);
      };
    });
    st.c.coreView("setup");
    const sh = st.html();
    ok(/Governor held back setup: low memory/.test(sh), "Setup renders top-level s.error");
    ok(/Downloading voice model/.test(sh) && /u-bar-indet/.test(sh), "Setup shows live status and indeterminate progress bar for any running step without numeric progress");
    ok(/Termux: Termux did not answer/.test(sh), "Setup renders failed step detail");
    ok(/data-start="setup.mobile"[^>]*>Download on mobile data/.test(sh), "Setup shows Download on mobile data button when a step needs mobile data");
    ok(/1\. Termux/.test(sh) && /2\. Packages/.test(sh) && /3\. Models/.test(sh) && /4\. Ports/.test(sh) && /5\. Search/.test(sh) && /Required/.test(sh) && /Optional/.test(sh), "Setup numbers steps 1 to 7 and labels Required vs Optional");
    st.c.click("data-start", "setup.mobile"); await wait();
    ok(st.c._mobileStarted === 1, "Download on mobile data invokes setup.mobile bridge method");
  }
  /* one tap: Termux and Termux:API from their GitHub releases, each step on the work-steps sheet */
  const g = page("?mock=1&gate=termux");
  const sheet = { steps: [], ends: [] };
  g.c.MeridianSteps = { begin(engine, title) { sheet.begin = engine + " · " + title; return { step(kind, t, w) { sheet.steps.push({ kind, t, done: null }); return sheet.steps.length - 1; }, done(i, okk, w) { sheet.steps[i].done = okk; }, end(okk, sum) { sheet.ends.push([okk, sum]); } }; } };
  ok(/data-termux-install="1"/.test(g.html()) && /Set up Termux/.test(g.html()) && /Android asks you to confirm each install/.test(g.html()), "Setup's Termux card has Set up Termux and says what Android will ask");
  g.c.click("data-termux-install", "1");
  await wait(); await wait(); await wait(); await wait(); await wait();
  ok(sheet.begin === "Setup · Set up Termux" && sheet.steps.length === 7 && sheet.steps.every((x) => x.kind === "core" && x.done === true), "every step is on the work-steps sheet, each ended", JSON.stringify(sheet));
  ok(sheet.ends.length === 1 && sheet.ends[0][0] === true && /Termux is ready\. Core's setup goes on/.test(g.html()), "it ends with Termux is ready, and Core's setup goes on", JSON.stringify(sheet.ends));
  /* L: the start-up check's findings on Health: Termux's one-tap setup, Android's permission prompt, and where to tap when
     there is no repair (care/health SelfCheck) */
  const h = page("?mock=1&health=startup");
  h.c.coreView("health");
  await waitFor(() => /Termux is not installed/.test(h.html()));
  ok(!/data-leave=/.test(h.html()), "Health: one line for each problem, closed");
  ["h:termux-missing", "h:setup", "h:portmodel:8081", "h:notify"].forEach((x) => { if (h.html().indexOf('data-fold="' + x + '"') < 0) h.c.click("data-fold", "h:notes"); h.c.click("data-fold", x); });
  const hh = h.html();
  ok(/Termux is not installed<[\s\S]{0,800}data-termux-install="1"[^>]*>Set up</.test(hh), "Termux missing: Set up Termux, the same one tap as Setup's");
  ok(/Seat 2 \(8081\): seat2\.gguf is not on the phone\.[\s\S]{0,160}<b>Where:<\/b> Core › Models › Model ports: pick a model that is on the phone, or download it again\./.test(hh), "a finding with no repair says where to do it");
  ok(/Core may not show notifications<[\s\S]{0,600}data-repair="notify"/.test(hh) && /Downloads source code\. git is not installed; Qwen3-Embedding/.test(hh), "notifications have a Repair; setup names what is missing");
  const pm = page("?mock=1", function (c) {
    const origStart = c.MeridianCore.start;
    c.MeridianCore.start = function (m, a, cb) {
      if (m === "health.state") {
        const result = JSON.stringify({ ok: false, summary: "", needYou: 1, worthALook: 0, items: [{ id: "termuxperm", level: 2, title: "Core may not start Termux jobs.", why: "x", fix: "Allow Core to run commands in Termux: Android asks you", auto: false, where: "y" }], left: [], busy: {}, last: {} });
        setTimeout(function () { c[cb](result); }, 10);
        return "health-permission";
      }
      return origStart.call(this, m, a, cb);
    };
  });
  pm.c.coreView("health");
  await waitFor(() => /data-permit="1"/.test(pm.html()));
  ok(/data-permit="1"[^>]*>Allow/.test(pm.html()) && !/data-repair="termuxperm"/.test(pm.html()), "Termux's permission: Allow opens Android's own prompt");
  h.c.click("data-repair", "notify");
  await wait();
  ok(/PASS: sample repair/.test(h.html()) && !/\{"ok":true/.test(h.html()), "a repair says its outcome and note in words, not the raw JSON");
  const asyncElevMock = page("?mock=1&ready=1");
  let asyncElevResult = null;
  asyncElevMock.c.captureElevation = function (r) { asyncElevResult = typeof r === "string" ? JSON.parse(r) : r; };
  asyncElevMock.c.MeridianCore.start("elev.state", "{}", "captureElevation");
  await wait();
  ok(asyncElevResult && asyncElevResult.state === 2 && /running: Core reads with shell rights/.test(asyncElevResult.words), "the mock bridge returns the live elevation result through start");
  const sec = page("?mock=1&ready=1");
  sec.c.coreView("security");
  sec.c.click("data-reconnect");
  ok(/reconnecting…/.test(sec.html()), "Reconnect says it is reconnecting");
  await new Promise((r) => setTimeout(r, 4100));
  ok(!/reconnecting…/.test(sec.html()) && /running: Core reads with shell rights/.test(sec.html()), "Reconnect then shows the helper's state, and does not stay on reconnecting");
  /* J3: Android Settings › Apps › Meridian Core › Language lists only the languages whose strings exist */
  const P = require("path"), rd = (f) => fs.readFileSync(P.join(__dirname, "..", "src", "android", f), "utf8");
  ok(/android:localeConfig="@xml\/locales_config"/.test(rd("AndroidManifest.xml")) && /<locale android:name="en"\/>\s*<locale android:name="hr"\/>/.test(rd("res/xml/locales_config.xml"))
    && fs.existsSync(P.join(__dirname, "..", "src", "android", "res", "values-hr", "strings.xml")), "Core offers English and Croatian in Android's per-app language, and both have strings");
  /* M6 the home-screen widget: Ask Aurora, the phone's temperature and the model's state, from Core's own readings */
  const wj = rd("java/com/meridian/core/AuroraWidget.java"), wm = rd("AndroidManifest.xml"), wl = rd("res/layout/widget_aurora.xml"), wp = rd("res/xml/widget_aurora.xml");
  ok(/<receiver android:name="com\.meridian\.core\.AuroraWidget"[\s\S]{0,300}APPWIDGET_UPDATE[\s\S]{0,200}android\.appwidget\.provider" android:resource="@xml\/widget_aurora"/.test(wm)
    && /android:updatePeriodMillis="1800000"/.test(wp) && /android:initialLayout="@layout\/widget_aurora"/.test(wp), "Core offers the widget; Android refreshes it every 30 minutes");
  ok(["w_ask", "w_info", "w_temp", "w_model"].every((id) => wl.indexOf('android:id="@+id/' + id + '"') >= 0 && wj.indexOf('"' + id + '"') >= 0) && /android:layout_height="48dp"/.test(wl), "every part the widget fills is in its layout; Ask Aurora is 48 dp tall");
  ok(/Glance\.temperature\(meridian\.hardware\.battery\.BatteryTemp\.read\(c\)\)/.test(wj) && /Glance\.model\(PortProbe\.probe\(PortProbe\.JDK, MAIN_PORT/.test(wj) && /goAsync\(\)/.test(wj) && /new Intent\(c, AuroraOpen\.class\)/.test(wj),
    "its words are Core's own readings (care/health Glance), read off the main thread; Ask Aurora opens her window");
  /* J10 Theme Studio's "From my wallpaper": a palette from the wallpaper's accent, staged until Save, off unless tapped */
  const ws = page("?mock=1");
  const st = { draft: { name: "Meridian", meridian: true }, tab: "colors", seedMode: "dark", msg: "" };
  ok(/data-ts="wallpaper">From my wallpaper/.test(ws.c.CoreThemeStudio.render(st)), "the Colours tab has From my wallpaper");
  const changed = ws.c.CoreThemeStudio.click({ getAttribute: (n) => (n === "data-ts" ? "wallpaper" : null), hasAttribute: () => false }, st);
  ok(changed === true && st.draft.name === "Wallpaper" && st.draft.seed && /#6a4cff/i.test(st.msg) && !st.draft.meridian && st.draft.colors && st.draft.colors.accent, "a tap makes the palette from the wallpaper's colour, staged (Save uses it)", JSON.stringify(st.draft).slice(0, 160));
  ok(/case "wallpaper\.colour": \{\s*if \(android\.os\.Build\.VERSION\.SDK_INT < 31\)/.test(rd("java/com/meridian/core/CoreActivity.java")) && /system_accent1_500/.test(rd("java/com/meridian/core/CoreActivity.java")), "Core reads Android 12+'s wallpaper accent, and says so on older Android");
  const uefiCss = fs.readFileSync(K.web("core-uefi.css"), "utf8");
  ok(uefiCss.includes("html[data-uefi] a:focus-visible") && uefiCss.includes("outline: 2px solid var(--u-a)"), "UEFI links keep a visible keyboard focus ring");

  /* System > Self-Test: Quick and Full start the same Self-Test through Core's page bridge, show running state & report location */
  {
    const stIdle = page("?mock=1&ready=1");
    stIdle.c.coreMode("adv");
    stIdle.c.coreView("selftest");
    const idleHtml = stIdle.html();
    ok(/data-tab-ui="health"[^>]*class="on"/.test(idleHtml), "Self-Test is inside the Health category, which is lit");
    ok(/data-selftest="quick"/.test(idleHtml) && /data-selftest="full"/.test(idleHtml), "System > Self-Test renders Quick and Full buttons");
    ok(/Download\/Meridian\/selftest-/.test(idleHtml), "System > Self-Test shows where the report is saved");
    const origCall = stIdle.c.MeridianCore.call, origStart = stIdle.c.MeridianCore.start;
    let startedSizes = [];
    stIdle.c.MeridianCore.call = function (m, a) {
      if (m === "selftest.start") throw new Error("selftest.start must use asynchronous start, not synchronous call");
      return origCall.call(this, m, a);
    };
    stIdle.c.MeridianCore.start = function (m, a, cb) {
      if (m === "selftest.start") {
        const parsed = JSON.parse(a || "{}");
        startedSizes.push(parsed.size);
      }
      return origStart.call(this, m, a, cb);
    };
    stIdle.c.click("data-selftest", "quick");
    ok(startedSizes.length === 1 && startedSizes[0] === "quick", "Quick button starts selftest.start with size quick through the bridge");
    await waitFor(() => /already running|RUNNING/i.test(stIdle.html()));
    const runHtml = stIdle.html();
    ok(/data-selftest="quick"[^>]*disabled/.test(runHtml) && /data-selftest="full"[^>]*disabled/.test(runHtml), "Quick and Full buttons are disabled while Self-Test is running");
    stIdle.c.click("data-selftest", "full");
    ok(startedSizes.length === 1, "duplicate click while running does not start a second Self-Test");
  }
  {
    const stBusy = page("?mock=1&ready=1&selftest=running");
    stBusy.c.coreMode("adv");
    stBusy.c.coreView("selftest");
    const busyHtml = stBusy.html();
    ok(/already running|RUNNING/i.test(busyHtml) && /data-selftest="quick"[^>]*disabled/.test(busyHtml) && /data-selftest="full"[^>]*disabled/.test(busyHtml), "opening Self-Test while a run is already going shows it immediately and disables start buttons");
    ok(/Download\/Meridian\/selftest-/.test(busyHtml), "running Self-Test view still shows where the report will be saved");
  }
  /* PUBLIC-READY finding 20: Device > Governor (gov.state) and Health > Board (board.state) */
  const gb = page("?mock=1");
  const seenCalls = [];
  const origStart = gb.c.MeridianCore.start;
  gb.c.MeridianCore.start = function (m, a, cb) { seenCalls.push({ m, a }); return origStart(m, a, cb); };
  gb.c.coreView("governor");
  await waitFor(() => gb.html().includes("6.0 GB"));
  ok(gb.html().includes("6.0 GB") && gb.html().includes("The model on 8080") && gb.html().includes("interactive model holds the GPU"),
    "Device > Governor renders RAM budget and active/waiting leases from gov.state");
  gb.c.click("data-gov-refresh", "1");
  await waitFor(() => seenCalls.filter((x) => x.m === "gov.state").length >= 2);
  ok(seenCalls.filter((x) => x.m === "gov.state").length >= 2, "Governor Refresh calls gov.state again");
  gb.c.coreView("board");
  await waitFor(() => gb.html().includes("hardware/memory-guard"));
  ok(gb.html().includes("hardware/memory-guard") && gb.html().includes("Port 8080 is up."),
    "Health > Board renders station probe facts from board.state");
  gb.c.click("data-board-refresh", "1");
  await waitFor(() => seenCalls.some((x) => x.m === "board.state" && JSON.parse(x.a || "{}").force === true));
  ok(seenCalls.some((x) => x.m === "board.state" && JSON.parse(x.a || "{}").force === true),
    "Board Look again calls board.state with force:true");
  /* the scrolling column keeps the owner's place across redraws, and a place a short panel could not hold is kept only until
   the owner moves the page himself (Theme Studio threw him back to the bottom on every redraw, 2026-12-20) */
{ const col = { max: 2000, y: 0, get scrollTop() { return this.y; }, set scrollTop(v) { this.y = Math.max(0, Math.min(v, this.max)); } };
  const s = page("?mock=1&ready=1", null, col); s.c.coreMode("adv"); s.c.coreView("look");
  col.scrollTop = 1500; s.c.coreView("look");
  ok(col.scrollTop === 1500, "a redraw keeps the place the owner scrolled to", col.scrollTop);
  col.max = 400; s.c.coreView("look"); col.max = 2000; s.c.coreView("look");
  ok(col.scrollTop === 1500, "a panel that was short for one draw goes back to the place on the next draw", col.scrollTop);
  col.max = 400; s.c.coreView("look"); col.max = 2000;
  s.inputs.touchstart({}); s.inputs.touchmove({}); col.scrollTop = 200; s.inputs.touchend({});
  s.c.coreView("look");
  ok(col.scrollTop === 200, "after the owner scrolls up by hand, a redraw leaves him there and does not pull him back down", col.scrollTop);
  col.max = 400; s.c.coreView("look"); col.max = 2000; s.inputs.wheel({}); col.scrollTop = 100; s.c.coreView("look");
  ok(col.scrollTop === 100, "a wheel scroll is the owner's choice too", col.scrollTop); }
  /* a fresh Termux refuses commands from apps: one Connect Termux button hands Core's line to Termux (termux.link); when
     Termux brings the owner back (coreTermuxLinked), the page checks the link again by itself */
  { const tr = page("?mock=1&ready=1&termux=refuses"), calls = [];
    const real = tr.c.MeridianCore.call; tr.c.MeridianCore.call = function (m, x) { calls.push(m); return real.call(this, m, x); };
    const realStart = tr.c.MeridianCore.start, starts = []; tr.c.MeridianCore.start = function (m, x, cb) { starts.push(m); return realStart.call(this, m, x, cb); };
    tr.c.coreMode("adv"); tr.c.coreView("termux");
    const seen = await waitFor(() => /data-termux-link="1"/.test(tr.html()), 3000);
    ok(seen && /data-termux-link="1">Connect Termux</.test(tr.html()), "a Termux that refuses Core offers one Connect Termux button", (tr.html().match(/TERMUX CONNECTION[\s\S]{0,600}/i) || [""])[0]);
    tr.c.click("data-termux-link", "1");
    ok(calls.indexOf("termux.link") >= 0 && /Paste, Enter/.test(tr.html()), "Connect Termux asks Core to hand the line to Termux and says what to do there");
    const before = starts.filter((m) => m === "termux.connect").length;
    tr.c.coreTermuxLinked();
    await waitFor(() => starts.filter((m) => m === "termux.connect").length > before, 3000);
    ok(starts.filter((m) => m === "termux.connect").length > before && calls.indexOf("setup.state") >= 0, "back from Termux, the page checks the link again by itself");
    const fine = page("?mock=1&ready=1"); fine.c.coreMode("adv"); fine.c.coreView("termux");
    await waitFor(() => /DISCONNECTED|CONNECTED/.test(fine.html()), 3000);
    ok(!/data-termux-link/.test(fine.html()), "no Connect Termux hand-off when Termux did not refuse"); }
  /* the capabilities say what is really there (Android's answer and the connection check), never "Not confirmed" next to
     CONNECTED; a part in place reads as a state, not a button (owner, 2026-12-21) */
  { const ins = page("?mock=1&ready=1&termux=installed"); ins.c.coreMode("adv"); ins.c.coreView("termux");
    await waitFor(() => /CONNECTED ·/.test(ins.html()), 3000);
    ins.c.coreView("termux");
    const cap = (ins.html().match(/What Core sees[\s\S]*?Security/i) || [""])[0];
    ok(/Termux app[\s\S]*?Connected/.test(cap) && /Termux:API[\s\S]*?Installed/.test(cap) && /Core's work in Termux[\s\S]*?Goes/.test(cap) && !/Not confirmed/.test(ins.html()), "a connected Termux reads Connected, Installed, Ready; never Not confirmed", cap);
    ok(!/>ok</.test(ins.html().replace(/\s+/g, " ")) || /In place/.test(ins.html()), "a part in place says it needs nothing"); }
  /* Android's installer: a refusal over an add-on from another source offers to remove that add-on; a screen that waited
     15 s offers to open it again (TermuxInstall.state's remove and offerOpen) */
  { const sh = page("?mock=1&ready=1&termux=shared"), calls = [];
    const real = sh.c.MeridianCore.call; sh.c.MeridianCore.call = function (m, x) { calls.push([m, x]); return real.call(this, m, x); };
    sh.c.coreMode("adv"); sh.c.coreView("termux"); sh.c.click("data-termux-install", "1");
    ok(/data-termux-remove="com\.termux\.boot"[^>]*>Remove Termux:Boot</.test(sh.html()) && /Termux:Boot is still installed/.test(sh.html()), "a shared-user refusal names the add-on and offers to remove it");
    sh.c.click("data-termux-remove", "com.termux.boot");
    ok(calls.some(([m, x]) => m === "termux.install.remove" && JSON.parse(x).pkg === "com.termux.boot"), "Remove asks Core to remove exactly that add-on");
    ok(!/data-termux-reopen/.test(sh.html()), "nothing waits, so no Open Android's installer"); }
  { const wt = page("?mock=1&ready=1&termux=waiting"), calls = [];
    const real = wt.c.MeridianCore.call; wt.c.MeridianCore.call = function (m, x) { calls.push(m); return real.call(this, m, x); };
    wt.c.coreMode("adv"); wt.c.coreView("termux"); wt.c.click("data-termux-install", "1");
    ok(/data-termux-reopen="1"[^>]*>Open Android\u2019s installer</.test(wt.html()), "after 15 s without an answer the page offers Open Android's installer");
    wt.c.click("data-termux-reopen", "1");
    ok(calls.indexOf("termux.install.reopen") >= 0, "the button asks Core to open the waiting screen again"); }
console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})();

