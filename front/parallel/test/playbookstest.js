/* 3.0.15 the engineering playbooks pack (apps/parallel/web/meridian-playbooks.js) and Core's first card
   (apps/core/web/hub-playbooks.js). The fake Core below applies Core's own rules (Mind.put caps an app at SOURCE, an app's
   id is its record, CardRules.afterOutcome: a Sandbox pass is OBSERVED, never VERIFIED). The Sandbox stand-in really runs
   each drill with python3 and compares stdout byte for byte, as MeridianSandbox.verify does. No phone is involved. */
const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), cp = require("child_process"), os = require("os");
const ROOT = path.join(__dirname, "..");
let bad = 0;
function ok(c, what, extra) { console.log((c ? "ok   " : "FAIL ") + what + (extra ? "  | " + extra : "")); if (!c) bad++; }

const ORDER = ["UNVERIFIED", "INFERRED", "SOURCE", "OBSERVED", "VERIFIED"];
function fakeCore() {
  const docs = {}, outcomes = [];
  return {
    docs, outcomes,
    put(r) {
      if (!/^[a-z][a-z0-9-]{2,63}$/.test(r.id || "")) return { ok: false, why: "bad id" };
      let t = ORDER.indexOf(r.trust || "UNVERIFIED"); if (t > 2) t = 2;   /* an app: SOURCE at most */
      const was = docs[r.id];
      const kept = was && ORDER.indexOf(was.trust) > t ? was.trust : ORDER[t];
      docs[r.id] = { kind: r.kind, title: r.title, body: r.body, trust: kept, app: "parallel" };
      return { ok: true, id: r.id, trust: kept, updated: !!was };
    },
    outcome(o) {
      if (o.learner !== "parallel") throw new Error("a learner reports only its own outcomes");
      outcomes.push(o);
      const d = o.card && docs[o.card]; if (!d) return { ok: true };
      const ev = !!o.evidence;
      if (ev && o.reward >= 0.999) d.trust = o.scope === "sandbox" ? ORDER[Math.max(ORDER.indexOf(d.trust), 3)] : "VERIFIED";
      else if (ev && o.reward <= 0.001) d.trust = d.trust === "VERIFIED" || d.trust === "OBSERVED" ? "INFERRED" : "UNVERIFIED";
      return { ok: true, trust: d.trust };
    }
  };
}
function realSandbox(failIds) {
  const runs = [];
  return {
    runs,
    verify(c, files) {
      runs.push(c.id);
      if (failIds.indexOf(c.id) >= 0) return Promise.resolve({ pass: false, diff: "line 1: expected …, got …" });
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-"));
      files.forEach(f => fs.writeFileSync(path.join(dir, f.path), f.text));
      const r = cp.spawnSync("sh", ["-c", c.run.cmd], { cwd: dir, encoding: "utf8", timeout: 30000 });
      fs.rmSync(dir, { recursive: true, force: true });
      return Promise.resolve({ pass: r.status === 0 && r.stdout === c.expect, exit: r.status, ms: 1, diff: r.stdout === c.expect ? "" : "stdout differs" });
    }
  };
}
function load(core, sandbox) {
  const store = {};
  const W = { MeridianMind: core, MeridianSandbox: sandbox, localStorage: { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = String(v); } }, setTimeout: () => 0 };
  W.window = W;
  vm.runInNewContext(fs.readFileSync(__K.web("meridian-playbooks.js"), "utf8"), W);
  return W.MeridianPlaybooks;
}

(async () => {
  let core = fakeCore(), sb = realSandbox([]), P = load(core, sb);
  ok(P && P.PACK.length === 13, "the pack has the 13 playbooks", P && P.PACK.length);
  ok(new Set(P.PACK.map(p => p.id)).size === 13 && P.PACK.every(p => /^pb-[a-z0-9-]{1,61}$/.test(p.id)), "each has its own stable id that Core accepts");
  const drills = P.PACK.filter(p => p.drill).map(p => p.id);
  ok(drills.length === 4, "four carry a runnable drill, nine are review methods", drills.join(","));

  /* the texts are the source's, word for word (when the source is on this machine) */
  const SRC = "/workspace/handoff/diag-zip/meridian_unlimited_diagnostics_coder";
  if (fs.existsSync(SRC + "/diagnostics_coder/methods.py")) {
    const r = cp.spawnSync("python3", ["-c", "import json,sys;sys.path.insert(0,sys.argv[1]);from diagnostics_coder.methods import PLAYBOOKS;print(json.dumps(PLAYBOOKS))", SRC], { encoding: "utf8" });
    const src = JSON.parse(r.stdout);
    ok(src.length === 13 && src.every((s, i) => s[0] === P.PACK[i].title && s[1] === P.PACK[i].kind && s[3] === P.PACK[i].text && JSON.stringify(s[2]) === JSON.stringify(P.PACK[i].tags)), "titles, kinds, tags and texts match methods.py");
  } else console.log("skip the source comparison: methods.py is not on this machine");

  const s = P.seed(false);
  ok(s.ok && s.put === 13 && Object.keys(core.docs).length === 13, "seed puts all 13 into Core's Mind", JSON.stringify(s));
  ok(Object.values(core.docs).every(d => d.trust === "SOURCE" && d.kind === "skill"), "all are SOURCE skills before the check");
  ok(P.seed(false).skipped === true, "seed does not write again for the same pack version");

  const res = await P.check();
  ok(sb.runs.length === 4 && drills.every(id => sb.runs.indexOf(id) >= 0), "the check runs exactly the four drills in the Sandbox", sb.runs.join(","));
  ok(drills.every(id => core.docs[id].trust === "OBSERVED"), "each passing drill raises its playbook to OBSERVED", drills.map(id => core.docs[id].trust).join(","));
  ok(Object.keys(core.docs).filter(id => drills.indexOf(id) < 0).every(id => core.docs[id].trust === "SOURCE"), "the nine review methods stay SOURCE");
  ok(Object.values(core.docs).every(d => d.trust !== "VERIFIED"), "nothing becomes VERIFIED from the Sandbox");
  ok(core.outcomes.every(o => o.scope === "sandbox" && o.evidence && /^sandbox drill pb-/.test(o.evidence)), "every result goes to Core with scope sandbox and the run as evidence");
  ok(res.length === 13 && res.filter(r => r.result === "no check").length === 9, "the report says which had no runnable check", res.map(r => r.result).join(","));

  /* a failing drill: its card stays SOURCE (the outcome is recorded without the card) */
  core = fakeCore(); sb = realSandbox(["pb-test-first-repair"]); P = load(core, sb);
  await P.check();
  ok(core.docs["pb-test-first-repair"].trust === "SOURCE", "a failed drill leaves its playbook at SOURCE", core.docs["pb-test-first-repair"].trust);
  ok(core.outcomes.some(o => o.reward === 0 && !o.card && /failed/.test(o.evidence)), "the failure is recorded as an outcome, not on the card");
  ok(core.docs["pb-regression-guard"].trust === "OBSERVED", "the other drills still pass");

  /* a Sandbox pass whose reward Core refuses is not counted as a pass, and the card stays SOURCE */
  core = fakeCore(); sb = realSandbox([]); P = load(core, sb);
  const take = core.outcome.bind(core);
  core.outcome = function (o) {
    if (o && o.reward >= 0.999 && o.card === "pb-test-first-repair") return { ok: false, why: "disk full" };
    return take(o);
  };
  const refused = await P.check();
  const held = refused.filter(r => r.id === "pb-test-first-repair")[0];
  ok(held && held.result === "not recorded" && /disk full/.test(held.why) && held.result !== "pass", "a refused reward is not a pass", JSON.stringify(held && { result: held.result, why: held.why }));
  ok(core.docs["pb-test-first-repair"].trust === "SOURCE", "a refused reward leaves the playbook at SOURCE", core.docs["pb-test-first-repair"].trust);
  ok(refused.filter(r => r.result === "pass").length === 3 && core.docs["pb-regression-guard"].trust === "OBSERVED", "only a reward Core accepted is a pass and OBSERVED");

  /* a failed drill whose failure record Core refuses stays a fail, and says the record was not kept */
  core = fakeCore(); sb = realSandbox(["pb-test-first-repair"]); P = load(core, sb);
  const takeFail = core.outcome.bind(core);
  core.outcome = function (o) {
    if (o && o.reward <= 0.001) return { ok: false, why: "busy" };
    return takeFail(o);
  };
  const lost = await P.check();
  const flop = lost.filter(r => r.id === "pb-test-first-repair")[0];
  ok(flop && flop.result === "fail" && /did not keep that failure/.test(flop.why) && /busy/.test(flop.why) && core.docs["pb-test-first-repair"].trust === "SOURCE", "a refused failure record is still a failed drill, and says Core did not keep it", flop && flop.why);

  /* a re-seed after the check keeps Core's trust */
  P.seed(true);
  ok(core.docs["pb-regression-guard"].trust === "OBSERVED", "storing the pack again keeps OBSERVED");

  /* the Lab shows each playbook's trust from the pack's own records, asked for by their ids, not by a search that may miss one */
  core = fakeCore(); P = load(core, realSandbox([]));
  await P.check();
  const asked = []; core.cards = (prefix, n) => { asked.push([prefix, n]); return { ok: true, cards: Object.keys(core.docs).filter(id => id.indexOf(prefix) === 0).map(id => ({ id, trust: core.docs[id].trust })) }; };
  const seen = P.trust();
  ok(Object.keys(seen).length === 13 && seen["pb-regression-guard"] === "OBSERVED" && asked.length === 1 && asked[0][0] === "pb-", "all 13 come back with their trust, from one read", JSON.stringify(seen));

  /* no Sandbox: nothing is claimed */
  core = fakeCore(); P = load(core, null);
  const none = await P.check();
  ok(none.filter(r => r.result === "not run").length === 4 && Object.values(core.docs).every(d => d.trust === "SOURCE"), "without the Sandbox nothing runs and nothing is raised");

  /* wiring: Parallel loads it and takes the request; Core's page shows the card and asks through cmd.parallel */
  const par = fs.readFileSync(path.join(__K.root, "front/parallel/web/index.html"), "utf8");
  ok(/<script src="meridian-sandbox.js"><\/script>\n<script src="meridian-playbooks.js"><\/script>/.test(par), "Parallel loads the pack after its Sandbox");
  ok(/kind === "playbook-check"/.test(par) && /function playbookCheck\(runNow\)/.test(par) && /P\.lab\(!!runNow\)/.test(par), "Parallel takes {kind: playbook-check} from cmd.parallel and runs it in the Playbook Lab (3.0.16)");
  ok(/kind === "playbook-lab"/.test(par), "{kind: playbook-lab} opens the Lab without running");
  /* Core's playbook card (the old apps/core/web/hub-playbooks.js) is not on Core's new page yet: it comes back with Core's
     page in the look work (docs/history/REPOSITORY_AUDIT.md, not done). Its checks return with it. */

  console.log(bad ? bad + " failed" : "all ok");
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
