/* Core is required: an app on a phone without Core shows one page that gets it, and nothing else brings that page up. */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
let bad = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (c ? "" : " | " + JSON.stringify(x))); if (!c) bad++; };
const src = fs.readFileSync(path.join(__dirname, "../web/mshell.js"), "utf8");
function page(core, selfApp) {
  const els = {}, timers = [], calls = [];
  const el = (t) => ({ tag: t, id: "", innerHTML: "", style: {}, setAttribute() {}, appendChild(x) { if (x.id) els[x.id] = x; }, addEventListener() {}, remove() { delete els[this.id]; }, classList: { add() {}, remove() {} } });
  const D = Object.assign(el("doc"), { head: el("head"), body: el("body"), createElement: el, getElementById: (i) => els[i] || null, querySelectorAll: () => [], addEventListener() {}, readyState: "complete", hidden: false });
  const w = { document: D, location: { pathname: "/" }, MERIDIAN_APP: selfApp || "chat", localStorage: { getItem: () => null, setItem() {} }, setTimeout: (f, t) => { timers.push([t || 0, f]); return timers.length; }, clearTimeout() {}, setInterval() {}, requestAnimationFrame: (f) => f(), console, JSON, Date, Math,
    MeridianPage: { provide() {}, need: () => null, has: () => false, afterDraw() {} }, addEventListener() {},
    MeridianUpdate: { versions: () => JSON.stringify({ canInstall: true, apps: { core: core.v ? { installed: true, version: core.v } : { installed: false }, chat: { installed: true, version: "4.2.4" } } }), check() { calls.push("check"); }, download(j) { calls.push("download " + j); return "ok"; }, install(j) { calls.push("install " + j); } } };
  w.window = w; w.globalThis = w; vm.createContext(w); vm.runInContext(src, w);
  return { w, els, calls, tick() { timers.splice(0).sort((a, b) => a[0] - b[0]).forEach((t) => { try { t[1](); } catch (e) { } }); } };
}
const core = { v: "" }, p = page(core); p.tick();
ok(p.els["mshell-gate"] && /Meridian Core first/.test(p.els["mshell-gate"].innerHTML), "without Core the app shows one page", Object.keys(p.els));
ok(p.calls.includes("check"), "it looks for the release by itself", p.calls);
p.w.__meridianUpdate("check", JSON.stringify({ ok: true, version: "4.2.4", tag: "v4.2.4", assets: { "meridian-core.apk": { url: "u", size: 68216597 }, "meridian-chat.apk": { url: "u", size: 5 } }, sums: {} }));
ok(/Get Meridian Core · 65\.1 MB/.test(p.els["mshell-gate"].innerHTML), "the button says what it gets and how large it is", p.els["mshell-gate"].innerHTML);
ok(/data-mshell-act="ucore"/.test(p.els["mshell-gate"].innerHTML), "it gets Core only", "");
core.v = "4.2.4"; p.w.MeridianFamilyUi.refresh ? p.w.MeridianFamilyUi.refresh() : p.w.__meridianUpdate("done", "{}");
ok(!p.els["mshell-gate"], "it leaves once Core is installed", Object.keys(p.els));
const q = page({ v: "4.2.4" }); q.tick(); ok(!q.els["mshell-gate"], "a Core that is installed but silent never brings it up", "");
const c = page({ v: "" }, "core"); c.tick(); ok(!c.els["mshell-gate"], "Core itself has no such page", "");
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
