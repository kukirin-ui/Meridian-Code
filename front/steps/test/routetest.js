/* The way of a piece of work: it opens by itself when a wait begins, shows only places the work has been to and what each gave,
   several works at once each have a line, and a touch elsewhere folds it.   node tools/check/test_stations.js front/steps */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 500) : "")); if (!c) fails++; };
function el(tag) { return { tagName: tag.toUpperCase(), className: "", innerHTML: "", textContent: "", style: {}, children: [], on: {}, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k]; }, addEventListener(k, f) { this.on[k] = f; }, appendChild(c) { this.children.push(c); c.parent = this; return c; }, remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); }, contains(x) { return x === this; }, querySelector() { return null; } }; }
const doc = {}, body = el("body"); Object.assign(doc, { body, head: el("head"), documentElement: el("html"), activeElement: null, createElement: el, addEventListener(k, f) { doc["_" + k] = f; } });
let T = 1000000; const g = { document: doc, console, Date: Object.assign(function () { }, { now: () => T }) }; g.window = g; vm.createContext(g);
vm.runInContext(fs.readFileSync(path.join(__dirname, "../web/meridian-route.js"), "utf8"), g);
const R = g.MeridianRoute, meta = { icon: (k) => "<svg data-k='" + k + "'></svg>", word: (k) => ({ model: "Model", search: "Search", check: "Check" })[k] || k, secs: (ms) => ms + " ms" };
const run = (id, steps, o) => Object.assign({ id, engine: "Coder", title: "Write a page", t0: T - 3000, end: 0, ok: null, steps }, o), S = (id, kind, title, o) => Object.assign({ id, kind, title, detail: "", t0: T - 2000, end: T - 1500, ok: true }, o);
const shown = () => body.children.find((c) => /mrt/.test(c.className));
let r = run("a", [S(1, "search", "Looked for cards", { detail: "5 cards" }), S(2, "model", "Writes the page", { end: 0, live: "120 words" })]);
ok(!R.show(run("s", [], { t0: T - 300 }), meta) && !shown(), "a moment's work opens nothing");
doc.activeElement = { tagName: "TEXTAREA" }; ok(!R.show(r, meta), "it does not open over somebody who types"); doc.activeElement = null;
ok(R.show(r, meta) && shown(), "a wait opens it by itself");
let h = shown().innerHTML;
ok(/Writes the page/.test(h) && /120 words/.test(h) && /<b>Search gave<\/b> 5 cards/.test(h), "what is done now, how far, and what the place before gave", h);
ok(R.places(r).map((p) => p.state).join() === "ok,on" && (h.match(/mrt-place/g) || []).length === 3, "only the places it has been to, and the ask", R.places(r));
r.steps[1].end = T; r.steps[1].detail = "212 lines"; r.steps.push(S(3, "check", "Ran it", { ok: false, detail: "line 40: missing }" }), S(4, "model", "Repairs line 40", { end: 0 }));
R.show(r, meta); h = shown().innerHTML;
ok(/mrt-place bad/.test(h) && /<b>Check found<\/b> line 40: missing }/.test(h), "a check that failed stays red and says what it found", h);
ok(!/<script/.test(R.html(run("x", [S(1, "model", "<script>")]), meta, T)), "words are escaped");
const b = run("b", [S(9, "search", "Reads a page", { end: 0 })], { engine: "Reading" });
let all = el("div"); shown().querySelector = (q) => (q === ".mrt-all" ? all : null); R.show(r, meta, [b]);
ok(/data-mrt-run="b"/.test(all.innerHTML) && /Reading/.test(all.innerHTML), "another work that goes on at the same time has its line", all.innerHTML);
shown().on.click({ target: { closest: (q) => (q === "[data-mrt-run]" ? { getAttribute: () => "b" } : null) } }); R.show(r, meta, [b]);
ok(shown().__run === "b", "a tap on it shows its way");
T += 1000; doc._pointerdown({ target: {} }); ok(!shown(), "a touch anywhere else puts it away"); ok(!R.show(b, meta), "and it does not come back for the same work");
r = run("c", [S(1, "model", "Answers", { end: 0 })]); R.show(r, meta); r.steps[0].end = T; r.end = T; r.ok = true; r.summary = "Ready"; ok(R.show(r, meta) && /Done/.test(shown().innerHTML) && /Ready/.test(shown().innerHTML), "at the end it says how it ended"); R.show(null, meta); ok(!shown(), "and goes");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
