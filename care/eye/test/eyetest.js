/* The Eye on a page of its own (a stand-in with boxes and styles; the real drawing was checked in Chrome): a fault counts only
   when two looks find it, a repair stays only when the page measures better, and what the owner writes is not looked at. */
const fs = require("fs"), path = require("path"), vm = require("vm");
let bad = 0; const ok = (c, w, m) => { if (!c) bad++; console.log((c ? "ok   " : "FAIL ") + w + (c ? "" : "  | " + (m || ""))); };
const file = path.join(__dirname, "../web/meridian-eye.js"), src = fs.readFileSync(file, "utf8");

function world(o) {
  const c = { console, setTimeout, clearTimeout, Date, JSON, Math, Object, Array, String, Number, isFinite, RegExp }, store = o.store || {}, shared = {};
  const ev = {}, sheets = [];
  class El {
    constructor(tag, cls, r, t, st) { this.tagName = tag.toUpperCase(); this.cls = cls || ""; this.r = r; this.kids = []; this.st = Object.assign({ display: "block", visibility: "visible", opacity: "1", overflowX: "visible", overflowY: "visible", position: "static", textOverflow: "clip", content: "none" }, st); this.t = t || ""; this.nodeType = 1; this.scrollTop = 0; this.title = ""; this.attrs = {}; }
    get firstChild() { return this.t ? { nodeType: 3, nodeValue: this.t, nextSibling: null } : null; }
    get textContent() { return this.t; } set textContent(v) { this.t = v; }
    get parentElement() { return this.parentNode; }
    getAttribute(k) { return k === "class" ? this.cls : this.attrs[k] || null; } setAttribute(k, v) { this.attrs[k] = v; }
    getBoundingClientRect() { const q = this.r(); return { left: q[0], top: q[1], width: q[2], height: q[3], right: q[0] + q[2], bottom: q[1] + q[3] }; }
    getClientRects() { return [1]; }
    get offsetHeight() { return this.r()[3]; } get clientWidth() { return this.r()[2]; } get clientHeight() { return this.r()[3]; }
    get scrollWidth() { return this.wide ? this.wide() : this.clientWidth; } get scrollHeight() { return this.tall || this.clientHeight; }
    contains(x) { for (let e = x; e; e = e.parentNode) if (e === this) return true; return false; }
    matches(s) { return s.split(",").some((q) => q === this.tagName.toLowerCase() || (q[0] === "." && this.cls.split(" ").includes(q.slice(1)))); }
    closest(s) { for (let e = this; e; e = e.parentNode) if (e.matches && e.matches(s)) return e; return null; }
    appendChild(k) { k.parentNode = this; this.kids.push(k); if (k.tagName === "STYLE") sheets.push(k); return k; }
  }
  const css = () => sheets.map((s) => s.t).join("\n"), body = new El("body", "", () => [0, 0, 360, 600]), root = { clientWidth: 360, getAttribute: () => "test" };
  const all = o.make((tag, cls, r, t, st, more) => { const e = body.appendChild(new El(tag, cls, r, t, st)); return Object.assign(e, more); }, css);
  body.querySelectorAll = () => all; c.window = c; c.addEventListener = (k, f) => { (ev[k] = ev[k] || []).push(f); }; c.innerHeight = 600; c.localStorage = { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = String(v); } };
  c.getComputedStyle = (e, p) => p ? { content: "none" } : e.st || {}; c.MeridianPhone = { version: () => o.version || "1.0" }; c.MeridianData = { put: (n, k, v) => { shared[n + "/" + k] = v; } };
  c.document = { readyState: "loading", hidden: false, body, documentElement: root, head: new El("head", "", () => [0, 0, 0, 0]), addEventListener: (k, f) => { (ev[k] = ev[k] || []).push(f); }, createElement: (t) => new El(t, "", () => [0, 0, 0, 0]),
    querySelectorAll: (s) => s === "*" ? all : [], querySelector: (s) => { const last = s.split(" > ").pop().split("."); return all.find((e) => e.tagName.toLowerCase() === last[0] && last.slice(1).every((x) => e.cls.split(" ").includes(x))) || null; },
    elementFromPoint: (x, y) => { let top = body; all.forEach((e) => { const r = e.hit ? e.hit() : e.r(); if (x >= r[0] && x < r[0] + r[2] && y >= r[1] && y < r[1] + r[3]) top = e; }); return top; } };
  vm.createContext(c); vm.runInContext(src, c, { filename: file });
  return { c, store, shared, css, all, ev, eye: c.MeridianEye };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), kinds = (w) => w.eye.look().map((f) => f.kind).sort().join(",");

(async function () {
  const small = (add, css) => [add("button", "go", () => [100, 100, 60, 14], "Go", {}, { hit: () => /button\.go::after/.test(css()) ? [100, 91, 60, 32] : [100, 100, 60, 14] })];
  const a = world({ make: small });
  ok(kinds(a) === "small", "a control a finger misses is found", kinds(a));
  a.eye._begin(); await wait(6200);
  const r = a.eye.seen()[0];
  ok(r && r.how === "repaired" && r.was === "60×14 px" && /no fault left/.test(r.after) && kinds(a) === "", "it is repaired, measured again, and kept with before and after", JSON.stringify(r));
  const told = JSON.parse(a.shared["eye/test"] || "{}"); ok(told.v === "1.0" && told.list && told.list.length === 1 && typeof told.cost === "number", "the family's shared data has the record and what the look cost");
  const b = world({ make: small, store: a.store }); b.eye._begin(); ok(/button\.go/.test(b.css()) && kinds(b) === "", "the same version sets the proven rule again when it opens");
  const n = world({ make: small, store: a.store, version: "1.1" }); n.eye._begin(); ok(n.css() === "" && kinds(n) === "small", "a new version starts from nothing");

  /* a repair that brings another fault, or changes nothing, is taken back */
  const w = world({ make: (add, css) => [add("button", "lo", () => [100, 100, 60, 14], "Go"), add("p", "x", () => [0, 0, 100, 20], "text", { overflowX: "hidden" }, { wide: () => /button\.lo/.test(css()) ? 300 : 90 })] });
  w.eye._begin(); await wait(6200); ok(w.css() === "" && w.eye.seen()[0].how === "tried", "a repair that does not help leaves the page as it was", w.css() + JSON.stringify(w.eye.seen()));

  const m = world({ make: (add) => [add("p", "a", () => [0, 0, 100, 20], "Speed: NaN t/s"), add("p", "b", () => [0, 30, 100, 20], "[object Object]"), add("p", "c", () => [0, 60, 100, 20], "NaNo is a word, undefinedness too"), add("pre", "", () => [0, 90, 100, 20], "undefined"), add("div", "msg", () => [0, 120, 100, 20], "<think>")] });
  ok(kinds(m) === "raw,raw", "a word of the machine is found; ordinary words, code and an answer are left alone", kinds(m));
  const t = world({ make: () => [] }); let shown = 70, real = 80, fixed = 0; t.eye.truth("Memory", () => shown, () => real, 4, () => { fixed++; shown = real; });
  ok(kinds(t) === "false", "a number that is not the measured one is found"); t.eye._begin(); await wait(6200);
  ok(fixed === 1 && t.eye.seen()[0].how === "repaired" && /shows 70, measured 80/.test(t.eye.seen()[0].was), "and set right, once", JSON.stringify(t.eye.seen()));
  real = null; shown = 5; ok(kinds(t) === "", "no reading, no judgement");
  const h = world({ make: (add) => [add("button", "far", () => [100, 100, 60, 14], "Go")] }); h.c.document.hidden = true; h.eye._begin(); await wait(5200); ok(!h.eye.seen().length, "a hidden page is not looked at");
  for (const app of ["chat", "core", "gaming", "parallel", "nullcloud"]) {
    const dir = path.join(__dirname, "../../../front", app, "web"); ok(/meridian-eye\.js/.test(fs.readFileSync(path.join(dir, "index.html"), "utf8")) && JSON.stringify(JSON.parse(fs.readFileSync(path.join(dir, "assets.json"), "utf8"))).includes("care/eye/web/meridian-eye.js"), app + " loads it");
  }
  console.log(bad ? bad + " failed" : "eye: all passed"); process.exit(bad ? 1 : 0);
})();
