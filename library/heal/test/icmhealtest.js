/* library/heal: the ICM heal (the old tests/icmheal.py), run with bash in a temporary HOME. One check per field it heals,
   then a second run that must change nothing.   node library/heal/test/icmhealtest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
/* ICM heal: cards get the six fields, skills their contract, a tree its bibliography, an old mesh.json the model list; a second run changes nothing */

  const os = require("os"), cp = require("child_process");
  const g = { }; g.window = g; vm.createContext(g);
  vm.runInContext(fs.readFileSync(K.web("meridian-icm-heal.js"), "utf8"), g);
  const script = g.MeridianIcmHeal.script;
  const h = fs.mkdtempSync(path.join(os.tmpdir(), "icm-")), sk = path.join(h, "meridian-sandbox/skills-workspace/branch-5/gguf");
  fs.mkdirSync(path.join(sk, "references"), { recursive: true }); fs.mkdirSync(path.join(h, "meridian-mesh-v2"));
  fs.writeFileSync(path.join(sk, "references/M-09.md"), "# M-09 Quant choice\n## Why it matters\nSize vs quality.\n");
  fs.writeFileSync(path.join(h, "meridian-mesh-v2/mesh.json"), JSON.stringify({ models_dir: "~/models", roles: { scout: { model: "cpu_scout_0b5.gguf" }, lead: { model: "gpu_lead_7B.gguf" } } }));
  fs.symlinkSync("/etc", path.join(h, "meridian-sandbox/skills-workspace/link"));
  const f = path.join(h, "s.sh"); fs.writeFileSync(f, script);
  const run = () => cp.spawnSync("bash", [f], { env: Object.assign({}, process.env, { HOME: h }), encoding: "utf8", timeout: 60000 }).stdout;
  const out = run();
  const card = fs.readFileSync(path.join(sk, "references/M-09.md"), "utf8");
  assert.ok(["How it works", "What you can change", "How it is learned", "Proof of mastery", "Sources"].every(k => card.includes(k)) && card.split("Why it").length === 2, "a card gets the missing fields and keeps its own");
  const ctx = fs.readFileSync(path.join(sk, "CONTEXT.md"), "utf8");
  assert.ok(["## Inputs", "## Process", "## Outputs"].every(k => ctx.includes(k)) && fs.statSync(path.join(sk, "output")).isDirectory(), "the skill gets its contract and output/");
  assert.ok(fs.existsSync(path.join(h, "meridian-sandbox/skills-workspace/bibliography.md")), "the tree gets a bibliography");
  const m = JSON.parse(fs.readFileSync(path.join(h, "meridian-mesh-v2/mesh.json"), "utf8"));
  assert.deepStrictEqual(m.models.map(x => [x.file.split("/").pop(), x.level]), [["cpu_scout_0b5.gguf", 1], ["gpu_lead_7B.gguf", 4]]); assert.strictEqual(m.jobs.plan, 4);
  assert.ok(out.includes("MERIDIAN_ICM_HEAL_END") && /Fixes: [1-9]/.test(out), "the first run reports its fixes");
  assert.ok(run().includes("Fixes: 0."), "a second run changes nothing");
  assert.ok(!/\b(Scout|Scribe|Set B|set-b|Qwen roster)\b/.test(script), "no role names or fixed model sets in the script");
  assert.ok(!fs.existsSync("/etc/CONTEXT.md") && !fs.existsSync("/etc/output") && !fs.existsSync("/etc/bibliography.md"), "the link out of the tree was not followed");
  fs.rmSync(h, { recursive: true, force: true });
console.log("ok   ICM heal: cards get the six fields, skills their contract, a tree its bibliography, an old mesh.json the model list; a second run changes nothing");
