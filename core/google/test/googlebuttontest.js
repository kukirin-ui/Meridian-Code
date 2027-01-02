/* node test: the Google button of the five offline apps: it says first that it goes online, and only the owner's yes lays the text into GleGoo */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), ROOT = path.join(__dirname, "..", "..", ".."), rd = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const ok = (c, t, x) => { if (!c) { console.error("FAIL " + t, x || ""); process.exit(1); } console.log("ok   " + t); }, wait = () => new Promise((r) => setTimeout(r, 30));
function world(there) {
  const els = [], sent = [], opened = [], onDoc = [];
  const mk = () => { const on = {}, e = { innerHTML: "", attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(k, f) { on[k] = f; }, querySelector: () => ({ focus() { } }), remove() { this.gone = true; }, tap(at) { on.click({ target: { closest: () => ({ hasAttribute: (k) => k in at, getAttribute: (k) => at[k] }) } }); } }; els.push(e); return e; };
  const w = { console, setTimeout, clearTimeout, Promise, Date, AbortController, MERIDIAN_APP: "chat", MeridianApps: { installed: (p) => there && p === "com.meridian.glegoo", open: (p) => { opened.push(p); return "ok"; } } };
  w.document = { createElement: mk, getElementById: (id) => id === "out" ? { textContent: "line 1\nerror" } : null, addEventListener: (k, f) => onDoc.push([k, f]), removeEventListener() { }, body: { appendChild() { } }, head: { appendChild() { } }, documentElement: { classList: {} } };
  w.window = w; w.globalThis = w; vm.createContext(w);
  for (const f of ["kernel/page/web/meridian-page.js", "core/google/web/meridian-google.js"]) vm.runInContext(rd(f), w, { filename: f });
  w.MeridianEngines.answer("knowledge", "google", (i) => { sent.push(i.hand); return { verdict: "ready", text: "there" }; });
  return { w, els, sent, opened, press: (at) => onDoc.filter((x) => x[0] === "click").forEach((x) => x[1]({ preventDefault() { }, stopPropagation() { }, target: { closest: () => ({ getAttribute: (k) => at[k] || null }) } })) };
}
(async () => {
  for (const a of ["chat", "core", "gaming", "nullcloud", "parallel"]) ok(JSON.stringify(JSON.parse(rd("front/" + a + "/web/assets.json"))).includes("core/google/web/meridian-google.js") && rd("front/" + a + "/web/index.html").includes("meridian-google.js"), a + " has the button's script");
  ok(!/fetch\(|XMLHttpRequest|WebSocket|https?:\/\//.test(rd("core/google/web/meridian-google.js")), "the button itself opens no connection and holds no address");
  ok(world(false).w.MeridianPage.need("google.give") === null, "without GleGoo on the phone there is no button");
  const p = world(true), G = p.w.MeridianPage.need("google.give"); let r = "";
  ok(/data-to-google="a"/.test(G.button({ id: "a", what: "this answer", ideas: ["docs", "ask"], text: () => "my <b>plan</b>" })), "with GleGoo there is one");
  p.press({ "data-to-google": "a" }); const h = p.els[0].innerHTML;
  ok(/You are about to go online/.test(h) && /Meridian stays offline/.test(h) && /this answer/.test(h) && /my &lt;b&gt;plan/.test(h) && !/<b>plan/.test(h) && /Stay offline/.test(h) && !p.sent.length, "it says that it goes online, what goes and to whom, before anything");
  p.els[0].tap({ "data-no": "" }); await wait(); ok(p.els[0].gone && !p.sent.length && !p.opened.length, "Stay offline gives nothing away");
  G.open({ what: "x", ideas: ["docs", "ask"], text: "my plan" }).then((x) => { r = x.verdict; }); p.els[1].tap({ "data-way": "ask" }); p.els[1].tap({ "data-yes": "" }); await wait(); ok(r === "ready" && p.sent.length === 1 && p.sent[0] === "my plan" && p.opened[0] === "com.meridian.glegoo", "his yes lays it into GleGoo, the way he chose, and opens it", JSON.stringify([r, p.sent]));
  p.press({ "data-google-of": "out", "data-google-what": "the output" }); ok(/the output/.test(p.els[2].innerHTML) && /error/.test(p.els[2].innerHTML), "a station that only prints something can offer it too");
  console.log("all passed"); process.exit(0);
})();
