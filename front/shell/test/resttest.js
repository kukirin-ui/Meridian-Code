/* Only the app in front works: when a page may rest, what it keeps, and how it comes back.
   node tools/check/test_stations.js front/shell */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
const src = fs.readFileSync(path.join(__dirname, "../web/meridian-rest.js"), "utf8");
/* a stand-in page: a menu of three tabs, a text box, a line and a password field */
function el(tag, id, type) {
  const c = new Set(), ev = {}, e = { tagName: tag.toUpperCase(), id: id || "", value: "", defaultValue: "", className: "", attrs: type ? { type } : {},
    classList: { contains: (k) => c.has(k), add: (k) => c.add(k), remove: (k) => c.delete(k) }, getAttribute: (k) => e.attrs[k] || null, getClientRects: () => [1],
    addEventListener: (k, f) => { (ev[k] = ev[k] || []).push(f); }, dispatchEvent: (x) => (ev[x.type] || []).forEach((f) => f(x)), click: () => (ev.click || []).forEach((f) => f({})) };
  return e;
}
async function page(kept, before) {
  const btn = [0, 1, 2].map(() => el("button")), draft = el("textarea", "draft"), q = el("input", "q"), pw = el("input", "pw", "password"), byId = { draft, q, pw }, said = [];
  btn[0].classList.add("on"); btn.forEach((b) => b.addEventListener("click", () => { btn.forEach((x) => x.classList.remove("on")); b.classList.add("on"); }));
  const D = { readyState: "complete", getElementById: (i) => byId[i] || null, querySelector: (s) => /^nav/.test(s) ? { querySelectorAll: () => btn } : null,
    querySelectorAll: (s) => /password/.test(s) ? [pw] : /textarea/.test(s) ? [draft, q, pw] : /nav button/.test(s) ? btn : [] };
  const W = { document: D, JSON, Object, Array, String, Number, Math, requestAnimationFrame: (f) => setTimeout(f, 1), Event: function (t) { this.type = t; }, addEventListener() { } }; W.window = W;
  W.MeridianRestHost = { place: () => kept || "", ready: () => said.push("ready") };
  if (before) before(W);
  vm.createContext(W); vm.runInContext(src, W); await new Promise((r) => setTimeout(r, 200));
  return { W, said, on: () => btn.findIndex((b) => b.classList.contains("on")) };
}
(async () => {
  let p = await page(), S = () => JSON.parse(p.W.MeridianRest.state());
  ok(p.said.join() === "ready" && p.on() === 0, "a fresh start: the page says it stands", p.said);
  ok(S().may && S().place.tab === 0, "nothing goes on: it may rest", S());
  p.W.document.getElementById("draft").value = "half a question"; p.W.document.querySelectorAll("nav button")[2].click();
  ok(S().may && S().place.tab === 2 && S().place.typed.draft === "half a question", "the tab and what was typed are kept", S());
  const kept = JSON.stringify(S().place);
  p.W.document.getElementById("pw").value = "x"; ok(!S().may && !JSON.stringify(S()).includes('"pw"'), "a password is never written down: the page stays", S());
  p.W.document.getElementById("pw").value = "";
  let busy = "an answer is on its way"; p.W.MeridianRest.hold(() => busy); ok(!S().may && S().why === busy, "a part of the page at work"); busy = ""; ok(S().may, "and done");
  p.W.MeridianRest.hold(() => { throw new Error("x"); }); ok(!S().may, "a part that breaks keeps it awake");
  p = await page("", (W) => { W.MeridianSteps = { current: () => ({}) }; }); ok(!S().may && /task/.test(S().why), "a run is going on", S());
  p = await page("", (W) => { W.MeridianJobs = { running: () => 2 }; }); ok(!S().may && /Core/.test(S().why), "Core works for it", S());
  let typed = 0; p = await page(kept, (W) => W.document.getElementById("draft").addEventListener("input", () => typed++));
  ok(p.on() === 2 && p.W.document.getElementById("draft").value === "half a question" && typed === 1 && p.said.join() === "ready", "opened again: the same tab, the words back, and only then the picture goes", [p.on(), p.said]);
  p = await page("not json"); ok(p.said.join() === "ready", "a broken note does not keep the picture up");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL threw " + e.stack); process.exit(1); });
