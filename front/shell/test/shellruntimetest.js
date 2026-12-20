/* The family shell's runtime part (dialogs, taps, zoom, short bar labels, keyboard) is one file,
   front/shell/web/meridian-shell-runtime.js, included by Chat, Parallel, NullCloud and Gaming; each page only names
   itself. The real file runs here: on a stand-in page for the short labels, and inside each app's whole page.
   node tools/check/test_stations.js front/shell */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const root = path.join(__dirname, "..", "..", "..");
const K = require(path.join(root, "tools/check/testkit.js"));
const { units } = require(path.join(root, "tools/check/jsgraph.js"));
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
const FILE = "front/shell/web/meridian-shell-runtime.js", src = fs.readFileSync(path.join(root, FILE), "utf8");

/* one stand-in page: a bottom bar whose buttons have a width and a text */
function bar(labels) {
  const buttons = labels.map(([text, width, inner]) => {
    const t = inner ? { nodeType: 1, children: [], textContent: text } : { nodeType: 3, nodeValue: text };
    const b = { width, attrs: {}, firstChild: t, setAttribute(k, v) { this.attrs[k] = v; }, getBoundingClientRect() { return { width: this.width }; } };
    t.nextSibling = null; b.text = () => (inner ? t.textContent : t.nodeValue);
    return b;
  });
  const on = {}, won = {};
  const nav = { tag: "nav" };
  const document = {
    readyState: "complete", documentElement: { style: {}, classList: { add() { }, remove() { }, toggle() { } } },
    addEventListener(k, f) { on[k] = f; }, querySelector(s) { return s === "nav" ? nav : null; },
    querySelectorAll(s) { return s === "nav button" ? buttons : []; }, createElement() { return {}; }
  };
  let observed = null;
  const ctx = {
    document, localStorage: { getItem() { return null; }, setItem() { } },
    MutationObserver: function (f) { this.observe = (n) => { observed = { n, f }; }; },
    addEventListener(k, f) { won[k] = f; }, setTimeout() { return 1; }, clearTimeout() { }
  };
  ctx.window = ctx; ctx.__FAM_APP = "parallel";   /* Parallel zooms and handles the keyboard itself: only parts 1, 2 and 4 run */
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: FILE });
  return { buttons, won, observed: () => observed, ctx };
}

const p = bar([["Preferences", 50], ["Dashboard", 90], ["API Platforms", 61, true], ["Chat", 40]]);
ok(p.buttons[0].text() === "Prefs" && p.buttons[0].attrs.title === "Preferences", "a narrow button gets the short label and keeps the full one as its title", p.buttons[0]);
ok(p.buttons[1].text() === "Dashboard" && !p.buttons[1].attrs.title, "a wide button keeps its label");
ok(p.buttons[2].text() === "APIs" && p.buttons[2].attrs.title === "API Platforms", "a label inside an element is shortened too");
ok(p.buttons[3].text() === "Chat" && !p.buttons[3].attrs.title, "a label with no short form stays");
ok(p.observed() && p.observed().n.tag === "nav", "it watches the bar, so labels drawn later are shortened as well");
p.buttons[1].width = 55; p.won.resize();
ok(p.buttons[1].text() === "Dash" && p.buttons[1].attrs.title === "Dashboard", "after a resize a button that became narrow is shortened");
ok(typeof p.ctx.mfConfirm === "function" && typeof p.ctx.mfPrompt === "function" && typeof p.ctx.mfZoom === "object", "the dialogs and the zoom handle are set up");

/* each app: one page include of the shared file, the page only names itself, and no copy of its own */
for (const app of ["chat", "parallel", "nullcloud", "gaming"]) {
  const u = units(app).units;
  const own = u.filter((x) => x.file === FILE);
  const page = fs.readFileSync(path.join(root, "front", app, "web", "index.html"), "utf8");
  ok(own.length === 1, app + ": the page includes the shared runtime once", own.map((x) => x.name));
  ok(!/function shorten\(\)|window\.mfConfirm\s*=/.test(page), app + ": index.html keeps no copy of its own");
  const first = u.findIndex((x) => x.file === FILE), named = u.findIndex((x) => /window\.__FAM_APP="/.test(x.text));
  ok(named >= 0 && named < first && new RegExp('window\\.__FAM_APP="' + app + '"').test(u[named].text), app + ": the page names itself before the runtime runs");
  const a = K.app(app);
  ok(a.run("typeof mfConfirm") === "function" && a.run("typeof mfZoom.reset") === "function", app + ": the runtime starts inside the whole page");
}
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
