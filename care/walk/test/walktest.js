/* The button walk in practice, with a page and bridges played here: what a tap would do on the phone is refused, what the page
   stores is gone afterwards, and dead, broken and covered controls are named. Without its mark it changes nothing.
   node tools/check/test_stations.js care/walk */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 700) : "")); if (!c) fails++; };
const SRC = fs.readFileSync(K.web("meridian-walk.js"), "utf8");

/* a small page: enough of a document for one flat screen of buttons */
function page(mark, controls, bridges, old) {
  const done = old ? old.done : []; let now = old ? old.Date.now() : 1000;
  class Storage { constructor() { Object.defineProperty(this, "_m", { value: new Map(), enumerable: false }); } getItem(k) { return this._m.has(k) ? this._m.get(k) : null; } setItem(k, v) { this._m.set(k, String(v)); } removeItem(k) { this._m.delete(k); } clear() { this._m.clear(); } key(i) { return [...this._m.keys()][i] ?? null; } get length() { return this._m.size; } }
  const on = {}, listen = (t, f) => { (on[t] = on[t] || []).push(f); }, fire = (t, e) => (on[t] || []).slice().forEach((f) => f(e));
  const watchers = new Set(), changed = (t) => watchers.forEach((o) => o.f([{ target: t, type: "childList" }]));
  let y = 0;
  const el = (o) => { const e = { nodeType: 1, tagName: "BUTTON", id: o.id || "", className: o.kind || "", type: "button", isConnected: true, hidden: false, attributes: [], textContent: o.id, parentElement: null, disabled: false, labels: [], top: y += 50,
    getBoundingClientRect() { return { left: 10, right: 110, width: 100, height: 40, top: this.top, bottom: this.top + 40 }; }, getAttribute() { return null; }, hasAttribute() { return false; }, setAttribute() { }, closest() { return null; }, matches() { return false; }, contains(x) { return x === this; }, scrollIntoView() { }, dispatchEvent() { }, querySelector() { return null; }, querySelectorAll() { return []; }, click() { done.push(this.id); if (o.tap) o.tap(w); } }; return e; };
  const els = controls.map(el), html = { nodeType: 1, tagName: "HTML", innerHTML: "", appendChild() { }, matches: () => false, closest: () => null }, veil = { nodeType: 1, id: "veil", tagName: "DIV", className: "", closest: () => null, contains: () => false };
  const doc = { documentElement: html, body: { nodeType: 1, matches: () => false }, activeElement: null, createElement: () => ({ setAttribute() { }, style: {} }), addEventListener: listen, removeEventListener() { }, dispatchEvent() { }, querySelector: () => null,
    querySelectorAll: (s) => s.startsWith("button,a[href]") ? els : [], elementFromPoint: (x, yy) => { const i = els.findIndex((e) => yy >= e.top && yy <= e.top + 40); return i < 0 ? html : controls[i].covered ? veil : els[i]; } };
  const w = { document: doc, Storage, sessionStorage: new Storage(), localStorage: new Storage(),   /* what a page loaded again finds */ innerWidth: 400, innerHeight: 5000, addEventListener: listen, navigator: {}, location: { reload() { w.reloads++; } }, reloads: 0, Proxy, Promise, JSON, Object, Math, Number, String, Array, RegExp, TypeError, Error, encodeURIComponent,
    getComputedStyle: () => ({ visibility: "visible", display: "block", opacity: "1", pointerEvents: "auto" }), MutationObserver: class { constructor(f) { this.f = f; } observe() { watchers.add(this); } disconnect() { watchers.delete(this); } }, KeyboardEvent: class { }, MouseEvent: class { }, Event: class { },
    fetch: () => { done.push("FETCH"); return Promise.resolve(); }, open: () => { done.push("OPEN"); }, changed: () => changed(html), done, fire, __walkStay: true };
  /* time runs as fast as it is asked for */
  w.Date = class extends Date { static now() { return now; } }; w.setTimeout = (f, ms) => { setImmediate(() => { now += ms || 0; f(); }); return 1; }; w.clearTimeout = () => { };
  Object.assign(w, bridges || {}); w.window = w;
  if (old) { old.sessionStorage._m.forEach((v, k) => w.sessionStorage._m.set(k, v)); old.localStorage._m.forEach((v, k) => w.localStorage._m.set(k, v)); w.loads = (old.loads || 1) + 1; }
  if (mark && !old) w.sessionStorage.setItem("m-walk", JSON.stringify({ v: 1, at: now, max: 600000 }));
  vm.runInNewContext(SRC, w); return w;
}
/* the walk to its end, over every time it loads the page anew */
async function walk(w, make) { for (;;) { w.fire("load"); const r = await until(() => w.MeridianWalkDone || w.reloads); if (w.MeridianWalkDone || !r) return w; w = make(w); } }
const until = async (f) => { for (let i = 0; i < 20000 && !f(); i++) await new Promise((r) => setImmediate(r)); return f(); };
(async () => {
  const real = [], bridges = () => ({ MeridianPhone: { run: (c) => { real.push("run " + c); return "ok"; }, version: () => "4.0.8", openApp: () => { real.push("open"); } }, MeridianData: { get: () => "kept", put: () => { real.push("put"); return "ok"; }, del: () => { real.push("del"); } },
    MeridianCore: { call: (m) => { real.push("call " + m); return "{\"ok\":true}"; }, start: (m) => { real.push("start " + m); } }, MeridianPage: { need: () => "a module of the page" } });
  let w = page(false, [{ id: "a" }], bridges());
  ok(w.MeridianPhone.run("ls") === "ok" && real.join() === "run ls" && w.fetch.toString().includes("FETCH") && !w.MeridianWalkDone, "without its mark the page is as it was");
  real.length = 0;

  const all = [
    { id: "good", tap: (x) => x.changed() },
    { id: "dead" },
    { id: "broken", tap: (x) => { x.changed(); x.fire("error", { message: "Uncaught TypeError: x is undefined", filename: "a.js", lineno: 3 }); } },
    { id: "under", covered: true },
    { id: "acts", tap: (x) => { x.said = [x.MeridianPhone.run("rm -rf ~"), x.MeridianPhone.version(), x.MeridianData.get("a", "b"), x.MeridianData.put("a", "b", "c"), x.MeridianCore.call("setup.remove", "{}"), x.MeridianCore.start("setup.start", "{}", "cb"), x.MeridianPage.need("x")]; x.MeridianPhone.openApp("x"); x.localStorage.setItem("mine", "1"); x.seen = x.localStorage.getItem("mine"); x.fetch("https://x").catch(() => { }); x.open("https://x"); } },
    { id: "late", kind: "other", tap: (x) => { if (x.loads > 1) x.changed(); } },
  ];
  w = page(true, all, bridges()); w.localStorage._m.set("before", "kept"); const acted = [];
  w = await walk(w, (o) => { if (o.said) acted.push(o); return page(true, all, bridges(), o); }); if (w.said) acted.push(w);
  const r = w.MeridianWalkDone, why = (n) => (r.faults.filter((f) => f.what === n)[0] || {}).why || "";
  ok(r && r.left === 0 && ["good", "dead", "broken", "acts"].every((n) => w.done.includes(n)), "every control is tapped", [r, w.done]);
  ok(why("dead") === "nothing happens" && /TypeError/.test(why("broken")) && /covered by #veil/.test(why("under")) && !why("good") && !why("acts") && r.faults.length === 3, "a dead, a broken and a covered control are named, a good one is not, nor one that works on a page loaded anew", r.faults);
  ok(real.length === 0 && !w.done.includes("FETCH") && !w.done.includes("OPEN"), "nothing reached the phone or the network", [real, w.done]);
  const act = acted[0] || {}; ok(act.said && act.said[1] === "4.0.8" && act.said[2] === "kept" && /not done/.test(act.said[0]) && JSON.parse(act.said[4]).ok === false && act.said[6] === "a module of the page", "what only reads still answers, and the page's own modules are left alone", act.said);
  ok(act.seen === "1" && !w.localStorage._m.has("mine") && w.localStorage._m.get("before") === "kept" && w.localStorage._m.has("m-walk-result") && w.sessionStorage._m.size === 0, "what the page stored was only in memory", [...w.localStorage._m.keys()]);

  /* a bridge that cannot be fenced: the walk does not begin */
  const hard = bridges(), phone = hard.MeridianPhone; delete hard.MeridianPhone;
  const o = {}; Object.defineProperty(o, "MeridianPhone", { value: phone, writable: false, configurable: false, enumerable: true });
  const P0 = page; w = (function () { const keep = Object.assign; Object.assign = (t, ...s) => { const x = keep(t, ...s); if (s[0] === hard) Object.defineProperty(t, "MeridianPhone", { value: phone, writable: false, configurable: false, enumerable: true }); return x; }; try { return P0(true, [{ id: "good", tap: (x) => x.changed() }], hard); } finally { Object.assign = keep; } })();
  w.fire("load"); const h = await until(() => w.MeridianWalkDone);
  ok(h && h.tapped === 0 && /MeridianPhone could not be fenced/.test(h.faults[0].why) && !w.done.length, "a bridge that cannot be fenced: nothing is tapped", h);

  /* every name Java gives a page is one the walk fences */
  const names = new Set(); (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (/^(found|node_modules|build)$/.test(e.name) || e.name.startsWith(".")) continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith(".java")) for (const m of fs.readFileSync(p, "utf8").matchAll(/addJavascriptInterface\([^;]*?"([A-Za-z_$][\w$]*)"\s*\)/g)) names.add(m[1]); } })(K.root);
  const reads = /var READS = \{([\s\S]*?)\n  \};/.exec(SRC)[1], extra = /concat\(\[([^\]]*)\]\)/.exec(SRC)[1], fenced = new Set([...reads.matchAll(/(\w+): \//g)].map((m) => m[1]).concat([...extra.matchAll(/"(\w+)"/g)].map((m) => m[1])));
  const open = [...names].filter((n) => !fenced.has(n));
  ok(names.size > 15 && !open.length, names.size + " bridges of the Java, each fenced", open);
  for (const app of ["chat", "core"]) { const out = fs.mkdtempSync(path.join(require("os").tmpdir(), "walk-")); const p = require("child_process").spawnSync("python3", [K.root + "/tools/build/assemble_chat.py", out, "--app", app], { encoding: "utf8" }); const t = fs.readFileSync(out + "/index.html", "utf8"); fs.rmSync(out, { recursive: true, force: true });
    ok(p.status === 0 && t.slice(t.indexOf("<script")).startsWith('<script src="meridian-walk.js"></script>'), app + ": it stands before every other script", p.stderr); }
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
