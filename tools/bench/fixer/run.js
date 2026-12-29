/* The Fixer's whole school on this machine, with its own compilers: every task of meridian-school-tasks.js repaired for real.
     node tools/bench/fixer/run.js [--tasks file.json] [--duel] [--first n] [--lang python,go] [id ..]
   Says how many are done, how many of those are right for a second question too, and which are not. Ends with 1 under 90 %. */
"use strict";
const path = require("path"), K = require("../../check/testkit.js"), arg = process.argv.slice(2), opt = (n) => { const i = arg.indexOf("--" + n); return i < 0 ? null : arg.splice(i, 2)[1]; };
const from = opt("tasks"), first = Number(opt("first")) || 0, langs = opt("lang"), duel = arg.includes("--duel"), only = arg.filter((a) => a !== "--duel");
globalThis.window = globalThis; const store = {}; globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
globalThis.MeridianSandbox = require(path.join(__dirname, "../../../fixer/flow/test/_localsandbox.js"));
["meridian-fix-audit.js", "meridian-diag.js", "meridian-struct.js", "meridian-repair.js", "meridian-experts.js", "meridian-firstaid.js", "meridian-forms.js", "meridian-prober.js", "meridian-duel.js", "meridian-diag-fix.js", "meridian-gen.js", "meridian-autofeed.js", "meridian-school.js", "meridian-school-tasks.js"].forEach((f) => require(K.web(f)));
const has = (t) => require("child_process").spawnSync("sh", ["-c", "command -v " + t]).status === 0, TOOL = { python: "python3", javascript: "node", typescript: "tsc", java: "javac", rust: "rustc", go: "go", ruby: "ruby", bash: "bash", c: "cc", cpp: "c++" };
(async () => {
  let list = (from ? JSON.parse(require("fs").readFileSync(from, "utf8")) : MeridianSchoolTasks).filter((t) => has(TOOL[t.lang]) && (!langs || langs.split(",").includes(t.lang)) && (!only.length || only.some((o) => t.id.startsWith(o)))); if (first) list = list.slice(0, first);
  const t0 = Date.now(), no = [], wrong = [], all = list.length; let ok = 0, tries = 0;
  const lane = async () => { for (let t; (t = list.shift());) { const r = await MeridianSchool.one(t, duel ? "duel" : "repair"); tries += r.tries || 0; if (r.r === "ok") ok++; else (r.r === "wrong" ? wrong : no).push(t.id + (r.why ? " (" + r.why + ")" : "")); } };
  await Promise.all([lane(), lane()]);
  console.log(ok + " of " + all + " done right (" + Math.round(100 * ok / all) + " %), " + wrong.length + " right only for their own run, " + tries + " real runs, " + Math.round((Date.now() - t0) / 1000) + " s" + (no.length ? "\nnot done: " + no.join(" ") : "") + (wrong.length ? "\nwrong: " + wrong.join(" ") : ""));
  process.exit(ok / all < 0.9 ? 1 : 0);
})();
