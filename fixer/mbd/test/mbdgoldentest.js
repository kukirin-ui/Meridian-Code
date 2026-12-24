/* The page's model-based diagnosis (meridian-mbd.js) against the old engine's answers: 160 sessions, 663 states
   (diagnoses, ranked checks, next check, repair, explanation, conflicts, marginals, components, probes, status),
   300 hitting-set searches, 47 canonical ids and 5 library lookups. The golden was the Java port's parity file; the
   Java copy is gone, the page engine is the one.   node tools/check/test_stations.js fixer/mbd */
"use strict";
/* node fixer/mbd/test/mbdgoldentest.js --write   records the answers anew after a deliberate change: read the difference in git */
const WRITE = process.argv.includes("--write");
const fs = require("fs"), path = require("path");
const M = require("../web/meridian-mbd.js");
const g = JSON.parse(fs.readFileSync(path.join(__dirname, "golden-mbd.json"), "utf8"));
let fails = 0;
function fail(at, msg) { if (fails < 20) console.log("FAIL " + at + ": " + msg); fails++; }
/* the golden's keys decide; a key the old code left out must be null/undefined here; numbers to
   12 digits: a phone's processor rounds Math.log's last digit another way than the computer that recorded them */
const near = (a, b) => a === b || Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b));
function same(at, want, got) {
  if (want && typeof want === "object" && !Array.isArray(want)) {
    if (!got || typeof got !== "object" || Array.isArray(got)) return fail(at, "want an object, got " + JSON.stringify(got));
    for (const k of Object.keys(want)) same(at + "." + k, want[k], got[k]);
    for (const k of Object.keys(got)) if (!(k in want) && got[k] != null) fail(at + "." + k, "not in the old answer, got " + JSON.stringify(got[k]));
  } else if (Array.isArray(want)) {
    if (!Array.isArray(got)) return fail(at, "want a list, got " + JSON.stringify(got));
    if (want.length !== got.length) return fail(at, "want " + want.length + " items, got " + got.length + " " + JSON.stringify(got).slice(0, 300));
    for (let i = 0; i < want.length; i++) same(at + "[" + i + "]", want[i], got[i]);
  } else if (typeof want === "number") {
    if (typeof got !== "number" || !near(want, got)) fail(at, "want " + want + ", got " + got);
  } else if (want !== got && !(want == null && got == null)) fail(at, "want " + JSON.stringify(want) + ", got " + JSON.stringify(got));
}
const truthy = (v) => !!v;
function snap(s) {
  const np = s.nextProbe();
  const st = s.status();
  return {
    ds: s.diagnoses().map((d) => ({ abnormal: d.abnormal, p: d.p })),
    rank: s.rankProbes(), next: np, repair: s.repair(), explain: s.explain(), conflicts: s.conflicts(), marginals: s.marginals(), comps: s.components(),
    probes: s.probes().map((p) => [p.id, p.tests, p.cost, truthy(p.exact), p.title, p.command]),
    status: { complete: st.complete, nodes: st.nodes, contradictions: st.contradictions }
  };
}
let states = 0;
g.sessions.forEach((rec, si) => {
  const c = rec.cfg || {}, cfg = {};
  for (const k of ["tree", "maxCard", "nodeBudget", "locationWeight", "repairThreshold"]) if (c[k] != null) cfg[k] = c[k];
  const s = M.session(cfg);   /* a session with a tree applies it itself (17 of them) */
  rec.steps.forEach((step, k) => {
    const at = "session " + si + " step " + k;
    if (step.observe) s.observe(step.observe);
    else if (step.net) { const obs = M.observationsFromAndroidNet(step.net); same(at + " net", step.obs, obs); s.observe(obs); }
    else s.recordProbe(step.probe, step.pass);
    if (WRITE) rec.states[k] = JSON.parse(JSON.stringify(snap(s)));
    same(at, rec.states[k], snap(s));
    states++;
  });
});
if (states !== 663) fail("states", "want 663, got " + states);
g.hs.forEach((h) => {
  const r = M.hittingSets(h.C, h.opt);
  const m = { sets: r.sets, complete: r.complete, cardLimited: r.cardLimited, budgetExhausted: r.budgetExhausted, nodes: r.nodes, conflicts: r.conflicts };
  if (r.empty) m.empty = true;
  same("hitting sets " + JSON.stringify(h.C), h.r, m);
});
g.canon.forEach((p) => { if (M.canonical(p[0]) !== p[1]) fail("canonical " + p[0], "want " + p[1] + ", got " + M.canonical(p[0])); });
g.lib.forEach((p) => { if (M.libPackage(p[0]) !== p[1]) fail("lib " + p[0], "want " + p[1] + ", got " + M.libPackage(p[0])); });
if (WRITE) fs.writeFileSync(path.join(__dirname, "golden-mbd.json"), JSON.stringify(g));
console.log(fails ? fails + " failed" : "all passed: " + states + " states, " + g.hs.length + " hitting-set searches, " + g.canon.length + " ids, " + g.lib.length + " libraries");
process.exit(fails ? 1 : 0);
