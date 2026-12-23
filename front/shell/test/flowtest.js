/* The live view of a run (MeridianDeck.flow, on the knowledge tree's graph), in Parallel's whole page: the phases are a
   chain of big balls, each phase's items hang on it, light travels only where work is happening, a failed phase is red
   and one that waits for the owner is gold, a link back (a new card into the knowledge) is drawn; the Coder reaches it
   through the page (shell.deck) and its run's state becomes the spec.   node tools/check/test_stations.js front/shell */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + (typeof x === "string" ? x : JSON.stringify(x)).slice(0, 500) : "")); if (!c) fails++; };
const a = K.app("parallel");
const J = (code) => JSON.parse(a.run("JSON.stringify(" + code + ")"));

ok(a.run("MeridianPage.need('shell.deck') === MeridianDeck && typeof MeridianDeck.flow === 'function'"), "a lower station reaches the view through the page (shell.deck), not by depending on the shell");

const spec = { phases: [{ id: "a", label: "Gather", kind: "system", state: "done" }, { id: "b", label: "Reproduce", kind: "model", state: "active" },
  { id: "c", label: "Check", kind: "system", state: "idle" }, { id: "d", label: "Review", kind: "model", state: "failed" }, { id: "e", label: "Wait", kind: "model", state: "waiting" }],
  items: [{ id: "cards", phase: "a", label: "cards", state: "ok" }, { id: "r", phase: "b", label: "meridian_repro.py", state: "bad", info: "fails now" },
    { id: "x", phase: "nowhere", label: "lost" }, { id: "card", phase: "d", label: "card L-1", state: "ok" }],
  links: [{ from: "card", to: "cards" }, { from: "card", to: "missing" }] };
const d = J("MeridianDeck.flowData(" + JSON.stringify(spec) + ")");
const node = (id) => d.nodes.filter((n) => n.id === id)[0], link = (s, t) => d.links.filter((l) => l.source === s && l.target === t)[0];
ok(d.nodes.filter((n) => n.top).length === 5 && link("p:a", "p:b") && link("p:b", "p:c") && link("p:d", "p:e"), "the phases are a chain of big balls, in order", d.links);
ok(node("p:a").color === "#1D9E75" && node("p:b").color === "#7F77DD" && node("p:d").color === "#E24B4A" && node("p:e").color === "#f2c94c", "teal: the system decided; violet: a model; red: failed; gold: waits for the owner");
ok(node("p:b").active && node("p:e").active && !node("p:a").active && node("p:c").dim && !node("p:a").dim && node("p:b").size > node("p:a").size, "the working phase has a halo and is bigger; a phase not reached yet is dim");
ok(link("i:r", "p:b").flow === true && link("i:cards", "p:a").flow === false && link("p:a", "p:b").flow === true && link("p:b", "p:c").flow === false, "light travels only where work is happening (and along the chain up to it)");
ok(node("i:r").color === "#E24B4A" && node("i:r").info === "fails now" && node("i:r").seed === "p:b", "an item: its state's colour, its detail for a tap, and it is born at its phase");
ok(!node("i:x") && link("i:card", "i:cards") && link("i:card", "i:cards").kind === "back" && d.links.filter((l) => l.kind === "back").length === 1, "an item of no phase is left out; a link back is drawn only between things that are there");
const big = J("MeridianDeck.flowData({ phases: [{ id: 'a' }], items: Array.from({ length: 400 }, (_, i) => ({ id: 'i' + i, phase: 'a' })) })");
ok(big.nodes.length === 151 && big.nodes[1].quiet === true, "a huge run is cut to 150 items, their labels quiet");

/* the Coder's run as the spec: only what really happened */
const st = { status: "waiting", phase: "work", visited: { gather: true, reproduce: true, plan: true, work: true }, notes: { file: "MERIDIAN.md" }, check: "pytest -q", files: ["calc.py"], cards: true,
  repro: { path: "meridian_repro.py", cmd: "python3 meridian_repro.py", state: "fails", before: "AssertionError: -2" }, ranked: [], plan: [{ text: "Read calc.py", done: true }, { text: "Fix add", done: false }],
  changed: { "calc.py": "-a - b\n+a + b" }, pending: { kind: "edit", title: "Change calc.py" }, lastCheck: null, review: "", card: "" };
const cs = J("MeridianCoder.flowSpec(" + JSON.stringify(st) + ")");
const ph = {}; cs.phases.forEach((p) => { ph[p.id] = p.state; });
ok(ph.gather === "done" && ph.reproduce === "done" && ph.locate === "idle" && ph.plan === "done" && ph.work === "waiting" && ph.check === "idle" && ph.review === "idle", "the phases: done where the run has been, idle where it has not (Locate was skipped), gold where it waits", ph);
const it = {}; cs.items.forEach((i) => { it[i.id] = i; });
ok(it.repro.state === "bad" && /AssertionError/.test(it.repro.info) && it["s:0"].state === "ok" && it["s:1"].state === "plain" && it["c:calc.py"].phase === "work" && it.wait.phase === "work" && it.cards && !it.verdict && !it.card,
  "the items: the failing reproduction, the plan's steps ticked or not, the changed file, what waits; no verdict or card that did not happen", Object.keys(it));
const done = J("MeridianCoder.flowSpec(" + JSON.stringify(Object.assign({}, st, { status: "done", phase: "done", endedIn: "review", visited: { gather: 1, reproduce: 1, plan: 1, work: 1, check: 1, review: 1 }, pending: null,
  repro: Object.assign({}, st.repro, { state: "passes", after: "ok" }), lastCheck: { ok: true, out: "1 passed" }, review: "OK", card: "L-7" })) + ")");
const dph = {}; done.phases.forEach((p) => { dph[p.id] = p.state; });
const dit = {}; done.items.forEach((i) => { dit[i.id] = i; });
ok(dph.review === "done" && dph.check === "done" && dph.locate === "idle" && dit.repro.state === "ok" && dit.verdict.state === "ok" && dit.card && done.links.length === 1 && done.links[0].from === "card" && done.links[0].to === "cards",
  "a run that ended done: every phase it went through is done, the reproduction and the check are green, the card links back to the cards (the learning)", done.links);
const failed = J("MeridianCoder.flowSpec(" + JSON.stringify(Object.assign({}, st, { status: "failed", phase: "done", endedIn: "work", pending: null })) + ")");
ok(failed.phases.filter((p) => p.id === "work")[0].state === "failed", "a run that stopped: the phase it stopped in is red");
ok(J("MeridianDeck.flowData(MeridianCoder.flowSpec(" + JSON.stringify(st) + "))").nodes.length === cs.phases.length + cs.items.length, "the Coder's spec is drawn whole by the shell's view");

ok(J("[-2000, -520, -519, 0, 520].map(MeridianDeck._lens)").every((f) => f > 0 && f <= 6.5) && a.run("MeridianDeck._lens(0)") === 1, "a ball behind the eye never has a size below nothing: that error stopped the live view in the middle of a run");

console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
