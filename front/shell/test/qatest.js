/* Self-Test's page hook (front/shell meridian-qa.js, CLAUDE2-TASKS-8): Core asks a page to run one of its fixed checks on
   cmd.<app> (kind qa); the page answers on evr.qa. A stand-in Core bridge stores the ports; the real page bus (bus/ports
   meridian-bus.js) and the real hook run on it.   node tools/check/test_stations.js front/shell */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const src = (f) => fs.readFileSync(path.join(K.root, f), "utf8");

function page(app, hidden) {
  const store = {}; let seq = 0;
  const env = (from, data) => JSON.stringify({ seq: ++seq, at: Date.now(), from, data });
  const ns = (n) => (store[n] = store[n] || {});
  const D = {
    available: () => "1",
    get: (n, k) => (ns(n)[k] || null),
    list: (n) => JSON.stringify(ns(n)),
    take: (n, k) => { if (k) delete ns("port." + n)[k]; else store["port." + n] = {}; return JSON.stringify({ ok: true }); },
    log: (n, json) => { ns("port." + n)["k" + seq] = env(app, JSON.parse(json)); return JSON.stringify({ ok: true }); },
    send: (n, json) => { ns("port." + n)["k" + seq] = env(app, JSON.parse(json)); return JSON.stringify({ ok: true }); },
    watch: () => { }
  };
  const doc = { readyState: "complete", visibilityState: hidden ? "hidden" : "visible", addEventListener: (e, f) => { (doc.on[e] = doc.on[e] || []).push(f); }, on: {} };
  const W = { MERIDIAN_APP: app, MeridianData: D, document: doc, console, setTimeout, clearTimeout, Promise, JSON, Date, Math, Object, String, Array, Error, RegExp };
  W.window = W;
  const ctx = vm.createContext(W);
  vm.runInContext(src("bus/ports/web/meridian-bus.js"), ctx);
  vm.runInContext(src("front/shell/web/meridian-qa.js"), ctx);
  return {
    W, doc,
    /* a message written to this app's cmd port by "from" (Core names the writer; a page cannot claim another) */
    ask: (from, data) => { ns("port.cmd." + app)["m" + (++seq)] = env(from, data); },
    answers: () => Object.values(ns("port.evr.qa")).map((e) => JSON.parse(e).data),
    inbox: () => Object.keys(ns("port.cmd." + app)).length
  };
}

(async () => {
  const p = page("chat");
  p.W.MeridianQA.add("library.find", (arg) => ({ ok: /memorija/.test(arg), said: "found " + arg }));
  p.W.MeridianQA.add("slow.one", () => new Promise(() => { }), { maxMs: 50 });
  p.W.MeridianQA.add("needs.model", () => ({ blocked: true, said: "no chat model on 8080; add one in Core > Models" }));
  p.W.MeridianQA.add("throws", () => { throw new Error("boom"); });

  p.ask("core", { kind: "qa", id: "st-1", check: "ping", arg: "" });
  p.ask("core", { kind: "qa", id: "st-2", check: "library.find", arg: "računalo memorija" });
  await Promise.all(p.W.MeridianQA.scan());
  let a = p.answers();
  ok(a.length === 2 && a[0].id === "st-1" && a[0].ok && /chat page answers/.test(a[0].said), "ping: the bus round trip answers on evr.qa", JSON.stringify(a));
  ok(a[1].ok && a[1].said === "found računalo memorija" && a[1].check === "library.find", "a registered check runs with its argument as data and answers", JSON.stringify(a[1]));
  ok(p.inbox() === 0, "each message is taken from the inbox once it is handled");

  p.ask("parallel", { kind: "qa", id: "st-3", check: "ping", arg: "" });
  p.ask("core", { kind: "qa", id: "st-4", check: "eval", arg: "alert(1)" });
  p.ask("core", { kind: "qa", id: "st-5", check: "library.find", arg: "\"); MeridianQA = null; //" });
  await Promise.all(p.W.MeridianQA.scan());
  a = p.answers();
  ok(!a.some((x) => x.id === "st-3") && p.inbox() === 0, "a qa message another app wrote is dropped unanswered (Core refuses it first; this is the second lock)");
  const st4 = a.find((x) => x.id === "st-4");
  ok(st4 && !st4.ok && /^refused: chat has no check named eval/.test(st4.said), "an unknown check is refused, nothing runs", JSON.stringify(st4));
  const st5 = a.find((x) => x.id === "st-5");
  ok(st5 && st5.ok === false && p.W.MeridianQA !== null && st5.said.indexOf("MeridianQA = null") > 0, "a script in the argument stays text: the check gets it as data and the hook is untouched");

  p.ask("core", { kind: "qa", id: "st-6", check: "slow.one" });
  p.ask("core", { kind: "qa", id: "st-7", check: "needs.model" });
  p.ask("core", { kind: "qa", id: "st-8", check: "throws" });
  await Promise.all(p.W.MeridianQA.scan());
  a = p.answers();
  const g = (id) => a.find((x) => x.id === id) || {};
  ok(g("st-6").ok === false && /no result within/.test(g("st-6").said), "a check past its time limit answers so, the run never hangs", JSON.stringify(g("st-6")));
  ok(g("st-7").blocked === true && g("st-7").ok === false && /add one in Core/.test(g("st-7").said), "a check can say BLOCKED with the one action that unblocks it");
  ok(g("st-8").ok === false && /the check threw: boom/.test(g("st-8").said), "a check that throws is a failed answer, not a dead page");

  const h = page("parallel", true);
  h.ask("core", { kind: "qa", id: "st-9", check: "ping" });
  h.W.MeridianQA.scan();
  ok(h.answers().length === 0 && h.inbox() === 1, "a hidden page leaves the message for when it is in front");
  h.doc.visibilityState = "visible"; (h.doc.on.visibilitychange || []).forEach((f) => f());
  await new Promise((r) => setTimeout(r, 10));
  ok(h.answers().length === 1 && h.answers()[0].id === "st-9", "and answers once it is in front");

  /* the page bus itself refuses to send qa from an app page; only Core's own code sends it */
  const r = p.W.MeridianBus.send("cmd.parallel", { kind: "qa", id: "x", check: "ping" });
  ok(r.ok === false && /only Core sends qa/.test(r.why), "the page bus refuses to send qa from Chat", JSON.stringify(r));
  let threw = false; try { p.W.MeridianQA.add("Bad Name!", () => 1); } catch (e) { threw = true; }
  ok(threw, "a check's name is fixed: a-z, 0-9 and dots");

  /* every app page that Self-Test opens carries the hook */
  for (const app of ["chat", "parallel", "gaming", "nullcloud"]) {
    let names = "";
    try { names = K.app(app).run("JSON.stringify(window.MeridianQA && MeridianQA.names())"); } catch (e) { names = String(e.message); }
    ok(/"ping"/.test(names), app + "'s assembled page has Self-Test's hook", names);
  }
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
