/* One exam for every model: 400 questions of ours (40 for each field, 120 in Croatian, five levels), each checked by this program and
   never by another model. It says how many are right for each field and level, how long an answer takes, and which questions one
   model solves and another does not: that border decides what goes to the quick model and what to the one that thinks.
     node tools/bench/exam/run.js --url http://127.0.0.1:8081 [--name qwen-4b] [--take 40] [--field logic] [--lang hr] [--needs slow]
                                  [--think] [--max 512] [--out file.json]
     node tools/bench/exam/run.js --compare a.json b.json
     node tools/bench/exam/run.js --self      the questions' own right answers pass, empty ones and the traps do not
   An answer stands in the file as soon as it is there: a broken run goes on where it stopped (same --out). */
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), cp = require("child_process"), Q = JSON.parse(fs.readFileSync(path.join(__dirname, "questions.json"), "utf8"));
const arg = process.argv.slice(2), opt = (n, d) => { const i = arg.indexOf("--" + n); return i < 0 ? d : arg[i + 1]; }, has = (n) => arg.includes("--" + n);
function program(c, answer) {
  const m = /```\w*[^\n]*\n([\s\S]*?)```/.exec(answer), code = m ? m[1] : answer, l = String(c.language).toLowerCase(), dir = fs.mkdtempSync(path.join(os.tmpdir(), "exam-")), f = path.join(dir, "a"); if (!code.trim()) return false;
  try { fs.writeFileSync(f, code); const run = /py/.test(l) ? ["python3", [f]] : /js|javascript|node/.test(l) ? ["node", [f]] : ["bash", [f]]; return c.tests.every((t) => { const r = cp.spawnSync(run[0], run[1], { input: t.input, cwd: dir, encoding: "utf8", timeout: 10000, env: { PATH: process.env.PATH, HOME: dir } }); return r.status === 0 && r.stdout.trimEnd() === String(t.expected_output).trimEnd(); }); }
  finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
function right(c, a) {
  a = String(a || "").replace(/<think>[\s\S]*?<\/think>/g, "").trim(); if (!a) return false; if (c.type === "run") return program(c, a);
  const bare = (s) => String(s).trim().replace(/^[`*"']+|[`*"'.]+$/g, "").trim();
  if (c.type === "number") { const n = a.replace(/(\d)[ \u00a0](?=\d{3}\b)/g, "$1").match(/-?\d+(?:[.,]\d+)?/g); return !!n && Math.abs(Number(n[n.length - 1].replace(",", ".")) - Number(c.value)) <= Number(c.tolerance || 0) + 1e-9; }
  if (c.type === "exact") return bare(a) === bare(c.value); if (c.type === "one-of") return c.value.some((v) => bare(v) === bare(a));
  if (c.type === "contains-all") return c.value.every((v) => a.toLowerCase().includes(String(v).toLowerCase())); if (c.type === "regex") return new RegExp(c.value, "s").test(a); return false;
}
module.exports = { right, Q };
function table(rows, by) { const g = {}; rows.forEach((r) => { const k = r[by]; g[k] = g[k] || [0, 0]; g[k][1]++; if (r.ok) g[k][0]++; }); return Object.keys(g).sort().map((k) => k + " " + g[k][0] + "/" + g[k][1]).join(", "); }
async function main() {
  if (has("self")) { const bad = Q.filter((q) => !right(q.check, q.right_answer) || right(q.check, "") || q.trap && right(q.check, q.trap)); console.log(bad.length ? "wrong: " + bad.map((q) => q.id).join(" ") : Q.length + " questions check themselves"); return bad.length ? 1 : 0; }
  if (has("compare")) { const i = arg.indexOf("--compare"), A = JSON.parse(fs.readFileSync(arg[i + 1])), B = JSON.parse(fs.readFileSync(arg[i + 2])), b = Object.fromEntries(B.rows.map((r) => [r.id, r])), both = A.rows.filter((r) => b[r.id]), only = (f) => both.filter(f); console.log(both.length + " questions both had. Right: " + A.name + " " + only((r) => r.ok).length + ", " + B.name + " " + only((r) => b[r.id].ok).length); console.log("only " + B.name + ": " + table(only((r) => !r.ok && b[r.id].ok).map((r) => ({ field: r.field, ok: 1 })), "field")); console.log("only " + A.name + ": " + table(only((r) => r.ok && !b[r.id].ok).map((r) => ({ field: r.field, ok: 1 })), "field")); return 0; }
  const url = opt("url"); if (!url) { console.log("say --url of a llama-server"); return 2; }
  let L = Q.filter((q) => (!opt("field") || q.field === opt("field")) && (!opt("lang") || q.lang === opt("lang")) && (!opt("needs") || q.needs === opt("needs"))); const take = Number(opt("take", 0));
  if (take && take < L.length) { const step = L.length / take; L = Array.from({ length: take }, (_, i) => L[Math.floor(i * step)]); }   /* spread over all fields and levels */
  const out = opt("out", path.join(os.tmpdir(), "exam-" + (opt("name", "model")) + ".json")); let S = { name: opt("name", url), think: has("think"), rows: [] }; try { const o = JSON.parse(fs.readFileSync(out, "utf8")); if (o.name === S.name && o.think === S.think) S = o; } catch (e) { }
  const done = new Set(S.rows.map((r) => r.id));
  for (const q of L) { if (done.has(q.id)) continue; const t0 = Date.now(); let a = "", u = {}, err = "";
    try { const r = await fetch(url + "/v1/chat/completions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: [{ role: "user", content: q.ask }], temperature: 0, max_tokens: Number(opt("max", has("think") ? 4096 : 512)), chat_template_kwargs: { enable_thinking: has("think") } }), signal: AbortSignal.timeout(900000) }), j = await r.json(); a = (((j.choices || [])[0] || {}).message || {}).content || ""; u = j.timings || {}; if (!r.ok) err = "HTTP " + r.status; } catch (e) { err = String(e.message || e); }
    if (err) { console.log("stopped at " + q.id + ": " + err + ". The same command goes on from here."); return 1; }
    S.rows.push({ id: q.id, field: q.field, level: q.level, lang: q.lang, needs: q.needs, ok: right(q.check, a), s: Math.round((Date.now() - t0) / 100) / 10, tps: Math.round((u.predicted_per_second || 0) * 10) / 10, answer: a.slice(-400) }); fs.writeFileSync(out + ".new", JSON.stringify(S)); fs.renameSync(out + ".new", out); }
  const R = S.rows, ok = R.filter((r) => r.ok).length, sec = R.map((r) => r.s).sort((x, y) => x - y); console.log(S.name + ": " + ok + " of " + R.length + " right, " + (sec[sec.length >> 1] || 0) + " s for an answer (the middle one)"); ["field", "level", "lang", "needs"].forEach((k) => console.log("  " + table(R, k))); console.log("  " + out); return 0;
}
if (require.main === module) main().then((c) => process.exit(c));
