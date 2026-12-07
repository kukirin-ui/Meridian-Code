/* Runs Parallel's old fix step (meridian-diag-fix.js, with meridian-repair.js for the change keys) over programs, model
   replies of every shape and the sampling ladder, and writes what it answers, so the Java station is held to the same.
     node golden.js <clean-meridian>/apps/parallel/web <code-slice cases.json.gz> <out-dir>
   The old files are loaded as they are; in memory only, one line hands their inner functions to this script. A fake model
   (the old setModel hook) answers in order with the replies written here, so the whole ladder runs without a phone. */
"use strict";
const fs = require("fs"), vm = require("vm"), zlib = require("zlib"), crypto = require("crypto");
const [webDir, casesGz, outDir] = process.argv.slice(2);

const store = {};
const W = { console: console, Date: Date, Math: Math, JSON: JSON, Promise: Promise, setTimeout: setTimeout, clearTimeout: clearTimeout, setInterval: setInterval, clearInterval: clearInterval,
  localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } } };
W.window = W; W.self = W;
W.MeridianDiag = { snapshot: (s) => ({ keyLine: String(s.out || "").split("\n").filter((l) => /error|Error/.test(l))[0] || "" }), classify: () => ({ primary: "code" }) };
vm.createContext(W);
vm.runInContext(fs.readFileSync(webDir + "/meridian-repair.js", "utf8"), W, { filename: "meridian-repair.js" });
let src = fs.readFileSync(webDir + "/meridian-diag-fix.js", "utf8");
const hook = "  D.fixCase = fixCase;";
if (src.indexOf(hook) < 0) throw new Error("the old file changed: no '" + hook + "'");
src = src.replace(hook, "  D.__i = { prompt: prompt, grammarFor: grammarFor, parseReply: parseReply, isGarbage: isGarbage, stripThink: stripThink, unnumber: unnumber, unusable: unusable, tidy: tidy, wholeEnd: wholeEnd, applyEdits: applyEdits, prepare: prepare, modelProfile: modelProfile, fitModelContext: fitModelContext, targets: targets };\n" + hook);
vm.runInContext(src, W, { filename: "meridian-diag-fix.js" });
const D = W.MeridianDiag, I = D.__i;

/* ---------------------------------------------------------------- inputs */
let seed = 7121;
const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (xs) => xs[Math.floor(rnd() * xs.length)];
const all = JSON.parse(zlib.gunzipSync(fs.readFileSync(casesGz)).toString("utf8")).cases;
/* every third program of the slice's cases (all languages, sizes, one and two files), and none bigger than the fix step takes */
const progs = all.filter((k, i) => i % 3 === 0 && k.files.reduce((n, f) => n + f.lines.length, 0) <= 5050);
const TAG = { python: "python", c: "c", cpp: "cpp", javascript: "javascript", typescript: "typescript", bash: "bash", go: "go", rust: "rust", lua: "lua", ruby: "ruby" };

/* a change of one line inside lines [a, b] of L, and the block's lines after it */
function edited(L, a, b) {
  const out = L.slice(a - 1, b);
  for (let i = 0; i < out.length; i++) if (/\d/.test(out[i])) { out[i] = out[i].replace(/\d+/, (d) => String(Number(d) + 1)); return out; }
  out.push(out.length ? out[0] : "x");
  return out;
}
function block(head, tag, lines) { return head + "\n```" + tag + "\n" + lines.join("\n") + "\n```"; }
/* replies of every shape a model sends, for this case's targets */
function replies(ctx, lang) {
  const tag = TAG[lang], whole = ctx.mode === "whole", tg = I.targets(ctx), out = [];
  const first = whole ? ctx.files.filter((f) => f.path === tg[0])[0] : null, r0 = whole ? null : tg[0];
  const body = whole ? edited(first.L, 1, first.L.length) : (r0 ? edited(ctx.files.filter((f) => f.path === r0.file)[0].L, r0.a, r0.b) : ["x = 1"]);
  const head = whole ? "FILE " + tg[0] : "REGION 1";
  out.push("CAUSE: the count is off by one.\n" + block(head, tag, body));                                   /* the form */
  out.push("CAUSE: a name is wrong\n" + block(head, tag, body.map((l, i) => (whole ? i + 1 : (r0 ? r0.a : 1) + i) + "| " + l)));   /* copied numbers */
  out.push("Here is the fix:\n```" + tag + "\n" + body.join("\n") + "\n```");                              /* no header */
  out.push("CAUSE: x\n" + block(head, "json", body));                                                         /* another language */
  out.push("<think>\nThe loop is wrong. I'll fix it.\n</think>\nCAUSE: loop bound.\n" + block(head, tag, body));
  out.push("<think>\nLet me think about the loop for a long time");                                         /* only thinking */
  out.push("CAUSE: cut\n" + head + "\n```" + tag + "\n" + body.slice(0, 2).join("\n"));                      /* cut off */
  out.push("CAUSE: <what is wrong, in one sentence>\n" + head + "\n```" + tag + "\n<the corrected code>\n```");
  out.push("CAUSE: nothing\n" + block(head, tag, whole ? first.L : r0 ? ctx.files.filter((f) => f.path === r0.file)[0].L.slice(r0.a - 1, r0.b) : ["x = 1"]));   /* written back unchanged */
  out.push("CAUSE: indent\n" + block(head, tag, body.map((l) => l.replace(/^[ \t]+/, ""))));                 /* lost indentation */
  out.push("CAUSE: out of range\n" + block(whole ? "FILE other.txt" : "REGION 9", tag, body));
  out.push("CAUSE: comments\n" + block(head, tag, ["# only a comment", "// another"]));
  out.push("");
  out.push("The answer is to change the loop: for (i = 0; i < n; i++) { total = total + i; } return total;");   /* code without fences */
  out.push("**" + head.replace(" ", ":** ") + "\n```" + tag + "\n" + body.join("\n") + "\n```");          /* bold header with a colon */
  if (!whole && tg.length > 1) {
    const r1 = tg[1], b1 = edited(ctx.files.filter((f) => f.path === r1.file)[0].L, r1.a, r1.b);
    out.push("CAUSE: two places\n" + block("REGION 1", tag, body) + "\n" + block("REGION 2", tag, b1));
  }
  return out;
}

const sha = (s) => crypto.createHash("sha256").update(String(s), "utf8").digest("hex").slice(0, 16);
const caseOf = (k) => ({ lang: k.lang, error: { text: k.error, exit: k.exit }, expect: k.expect, run: { build: k.lang === "c" ? "cc -o main main.c" : "", cmd: "run " + k.files[0].path }, files: k.files.map((f) => ({ path: f.path, broken: f.lines.join("\n") })) });

(async () => {
  const cases = [], answers = [];
  for (let i = 0; i < progs.length; i++) {
    const k = progs[i], c = caseOf(k), roles = ["fixer", "helper", "judge"], role = roles[i % 3];
    const o = { role: role };
    if (k.files.length > 1 && i % 2) o.editable = [k.files[1].path];
    if (i % 5 === 0) o.minimal = true;
    if (i % 4 === 1) o.debug = "line 3: x = 4\nline 4: y = 9";
    if (i % 7 === 2) o.goal = "the test file is broken, fix only it";
    /* earlier attempts: the newest three in full, older ones as one-line changes; Core's lessons */
    if (i % 3 === 1) {
      const f0 = k.files[0], alt = f0.lines.slice(); alt[0] = alt[0] + " ";
      const alt2 = f0.lines.slice(); alt2[1] = (alt2[1] || "") + "1";
      o.history = [{ files: [{ path: f0.path, text: alt.join("\n") }], error: "still wrong\nexit 1", by: "fixer" },
        { files: [{ path: f0.path, text: alt2.join("\n") }], error: "Traceback: boom", trace: "3: x=1\n4: y=2" },
        { files: [{ path: f0.path, text: f0.lines.join("\n") }], error: "" }, { files: [{ path: f0.path, text: alt.join("\n") }], error: "again" }];
    }
    let prep = await I.prepare(c, o);
    /* Core's lesson for this error: the change the first reply makes already failed once, so it must not run again */
    if (i % 3 === 1 && !prep.done) {
      const tg = I.targets(prep), whole = prep.mode === "whole", f = whole ? prep.files.filter((x) => x.path === tg[0])[0] : tg[0] && prep.files.filter((x) => x.path === tg[0].file)[0];
      if (f) {
        const a = whole ? 1 : tg[0].a, b = whole ? f.L.length : tg[0].b, L = f.L.slice(a - 1, b), j = L.findIndex((l) => /\d/.test(l));
        if (j >= 0) o.lessons = [{ kind: "lesson", lang: k.lang, wrong: L[j], tried: L[j].replace(/\d+/, (d) => String(Number(d) + 1)), outcome: "failed in the Sandbox" }, { kind: "note", wrong: "a", tried: "b" }];
        prep = await I.prepare(c, o);
      }
    }
    if (prep.done) { cases.push({ c: c, o: o, replies: [] }); answers.push({ done: prep.done.note }); continue; }
    const ctx = prep, rs = replies(ctx, c.lang);
    const parsed = rs.map((r) => { const p = I.parseReply(r, ctx); return { edits: p.edits.map((e) => [e.file, e.a, e.b, sha(e.lines.join("\n")), e.lines.length]), cause: p.cause, why: p.why }; });
    /* the ladder: n samples (wide in some cases), each answered in turn by the fake model */
    let at = 0; D.fix.setModel(() => rs[at++ % rs.length]);
    const n = i % 6 === 0 ? 5 : 3, oc = Object.assign({}, o, n > 3 ? { wide: true } : {}, i % 8 === 3 ? { maxLines: 1 } : {});
    const list = await D.fixCandidates(c, n, oc);
    const cands = list.map((r) => ({ changed: !!r.changed, note: r.note, temperature: r.temperature, model: r.model || "", key: r.key || "", format: r.format || "", repeat: !!r.repeat, files: (r.files || []).map((f) => sha(f.text)) }));
    D.fix.setModel(null);
    cases.push({ c: c, o: oc, n: n, replies: rs });
    answers.push({ system: ctx.p.system, user: sha(ctx.p.user), userText: i < 12 ? ctx.p.user : undefined, grammar: ctx.p.grammar, thinkGrammar: sha(ctx.p.think_grammar), maxTokens: ctx.p.maxTokens,
      mode: ctx.mode, regions: ctx.regs.map((r) => [r.file, r.a, r.b, r.name]), parsed: parsed, candidates: cands });
  }
  /* one-off rules: garbage, thinking, numbers, the model's profile, the context budget */
  const texts = ["", "<think>a</think>b", "<think>open", "x\r\ny", "CAUSE: <one sentence>", "the corrected code goes here", "the corrected code\n```\nx\n```", "12| a\n13| b", "  7|a\n\n8| b", "1| a\nb"];
  const profiles = ["", "qwen2.5-coder-1.5b-instruct-q4_k_m", "DeepSeek-R1-Distill-Qwen-1.5B", "deepcoder-14b", "QwQ-32B", "llama-3.2-3b", "phi-4-reasoning-14b", "starcoder2-7b"];
  const fits = [[null, "x".repeat(100)], [{ ctx: 512 }, "x".repeat(4000)], [{ ctx: 2048, name: "small" }, "What the debugger saw when it ran the program (real values, not guesses):\n" + "v=1 ".repeat(2000) + "\n\nrest"], [{ ctx: 32768 }, "y".repeat(50000)], [{ ctx: 8192 }, "z".repeat(30000)]];
  const one = {
    garbage: texts.map((t) => I.isGarbage(t)), strip: texts.map((t) => I.stripThink(t)), unnumber: texts.map((t) => I.unnumber(t)), unusable: texts.map((t) => [I.unusable(t, 0), I.unusable(t, 1)]),
    profile: profiles.map((n) => I.modelProfile(n)),
    fit: fits.map(([e, u]) => { const r = I.fitModelContext({ system: "s", user: u, maxTokens: 3000 }, e, "fixer"); return r.ok ? { ok: true, user: sha(r.request.user), maxTokens: r.request.maxTokens, context: r.context, inputTokens: r.inputTokens, maxInput: r.maxInput } : { ok: false, why: r.why }; })
  };
  fs.writeFileSync(outDir + "/repair-cases.json.gz", zlib.gzipSync(JSON.stringify({ cases: cases, texts: texts, profiles: profiles, fits: fits }), { level: 9 }));
  fs.writeFileSync(outDir + "/golden-repair.json", JSON.stringify({ answers: answers, one: one }));
  console.log("model-repair golden: " + cases.length + " cases, " + answers.reduce((n, a) => n + (a.candidates ? a.candidates.length : 0), 0) + " candidates, " + answers.reduce((n, a) => n + (a.parsed ? a.parsed.length : 0), 0) + " replies parsed");
})().catch((e) => { console.error(e); process.exit(1); });
