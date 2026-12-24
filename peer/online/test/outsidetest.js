/* The tools for an agent outside the phone: two calls at once, and what one read stays in mind.   node peer/online/test/outsidetest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 400) : "")); if (!c) fails++; };
globalThis.window = globalThis; const answers = {}, asked = []; let free;
globalThis.MeridianEngines = { has: () => true, who: () => "here", reach: () => true, answer: (e, a, f) => { answers[e + "." + a] = f; }, list: () => [], ask: (e, a, i, o) => { asked.push({ what: e + "." + a, o });
  if (e === "knowledge") return new Promise((r) => { free = () => r({ verdict: "nothing", output: { cards: [], text: "" } }); });
  if (a === "read" && e === "research") return Promise.resolve({ verdict: "read", output: { text: "words", title: "t" } });
  if (a === "make") return Promise.resolve({ verdict: "pass", output: { ok: true, png: "A".repeat(150000) } });
  return Promise.resolve({ verdict: "off", why: "no", output: null }); } };
require(K.web("meridian-schema-runtime.js")); require(K.web("meridian-tools.js")); require(K.web("meridian-outside.js"));
const ctx = (name) => ({ far: true, from: "core", signal: name, left: () => 100 }), use = (tool, args, c, more) => Promise.resolve(answers["aurora.tool"](Object.assign({ tool, args, client: "C", visit: "v" }, more), c));
(async () => {
  const slow = use("look_up", { question: "mirna" }, ctx("first")); await new Promise((r) => setTimeout(r, 10));
  await use("phone_status", { what: "all" }, ctx("second")); free(); await slow;
  const web = asked.filter((x) => x.what === "research.web")[0]; ok(web && web.o.signal === "first", "a call keeps its own Stop while another of the same agent runs", asked.map((x) => [x.what, x.o.signal]));
  await use("read_page", { url: "https://example.com/" }, ctx("third")); const r = await use("phone_action", { action: "free-memory" }, ctx("fourth"), { allowed: true });
  ok(!r.ok && /a page or a file/.test(r.text), "and what the agent read from a page is still remembered in its next call", r);
  const p = await use("make_picture", { description: "a boat" }, ctx("fifth")); ok(p.ok && p.png.length === 150000, "a picture too big to send reaches the gate, which says so", { ok: p.ok, n: p.png && p.png.length });
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
