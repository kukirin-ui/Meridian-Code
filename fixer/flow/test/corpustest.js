/* Diagnose against failures collected independently from GitHub issues, Stack Overflow, documentation and forums:
   four collections (tests/corpus/diagnose-corpus.jsonl, field "source": first, gemini, grok, gpt6), 240 cases, each labelled
   by its collector with an area and the cause the source settled on. Duplicates of an earlier case are skipped.
   Each case is classified with no phone checks (the worst case: Termux did not answer) and scored against the label:
     right    the primary family is the labelled area (or an "accept" family whose reason is the collector's own cause);
              for "outside" cases: the engine says it does not know
     partly   the labelled area is a contributing family
     missed   the engine does not recognise the error
     wrong    another family, with low or medium confidence
     confidently wrong   another family with a high-confidence cause
   Cases whose error text was described rather than copied ("quality": "described") are run but not scored: a sentence
   such as "Termux app 28.5 GB" is not something a user pastes. The thresholds are the scores of 2026-11-15; a change may
   raise them, never lower them.   node tests/corpustest.js */
const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
const path = require("path"), fs = require("fs");
globalThis.window = globalThis;
const W = path.join(__dirname, "../apps/parallel/web/");
require(__K.web("meridian-diag.js")); require(__K.web("meridian-diag-methods.js")); require(__K.web("meridian-diag-code.js"));
const D = globalThis.MeridianDiag; let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (x ? "  | " + x : "")); if (!c) fails++; };
const store = () => ({ m: {}, getItem(k) { return k in this.m ? this.m[k] : null; }, setItem(k, v) { this.m[k] = String(v); } });
const all = fs.readFileSync(path.join(__dirname, "corpus/diagnose-corpus.jsonl"), "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l));
const res = all.filter(r => !r.duplicate_of).map(r => {
  const body = (r.error_output || "") + (/\nexit -?\d+\s*$/.test(r.error_output || "") ? "" : "\nexit 1");
  const s = D.snapshot({ cmd: r.command || "", out: body, cwd: "" }, store()), c = D.classify(s), a = D.analyse(s, c, D.judgeChecks(D.planChecks(s, c), null, s));
  const top = a.finding.causes[0] || {}, want = r.want, alt = r.accept;
  let v;
  if (want === "unknown") v = c.primary === "unknown" ? "right" : top.confidence === "high" ? "confidently wrong" : "wrong";
  else if (c.primary === want || (alt && c.primary === alt)) v = "right"; else if (c.contributing.includes(want)) v = "partly"; else if (c.primary === "unknown") v = "missed";
  else v = top.confidence === "high" ? "confidently wrong" : "wrong";
  return { id: r.id, src: r.source, q: r.quality, link: r.link, want, got: c.primary, v, fixes: a.fixes.length };
});
const scored = res.filter(x => x.q === "copied"), tally = list => { const t = { right: 0, partly: 0, wrong: 0, missed: 0, "confidently wrong": 0 }; list.forEach(x => t[x.v]++); return t; };
const line = (name, list) => { const t = tally(list); console.log(name + ": " + list.length + " cases, " + t.right + " right, " + t.partly + " partly, " + t.wrong + " wrong, " + t.missed + " missed, " + t["confidently wrong"] + " confidently wrong"); return t; };
const T = line("all copied cases", scored);
["first", "gemini", "grok", "gpt6"].forEach(s => line("  " + s, scored.filter(x => x.src === s)));
line("  with a real GitHub issue link", scored.filter(x => x.link === "github issue"));
ok(all.length === 240, "the corpus has its 240 cases", all.length);
ok(T["confidently wrong"] === 0, "never confidently wrong", scored.filter(x => x.v === "confidently wrong").map(x => x.id + "->" + x.got).join(" "));
ok(scored.filter(x => x.want === "unknown").every(x => x.v === "right"), "cases outside its areas: it says it does not know", scored.filter(x => x.want === "unknown" && x.v !== "right").map(x => x.id + "->" + x.got).join(" "));
ok(T.right >= 175, "at least 175 right", T.right);
ok(T.right + T.partly >= 193, "at least 193 right or partly right", T.right + T.partly);
ok(T.missed <= 1, "at most 1 not recognised", scored.filter(x => x.v === "missed").map(x => x.id).join(" "));
ok(res.every(x => x.fixes > 0), "every case, scored or not, gets at least one next step");
/* the code check, on six snippets collected the same way (tests/corpus/code-corpus.jsonl). B001 is a schema mistake in valid
   YAML and B006 is TypeScript that is also valid JavaScript: nothing to find in either. B003 is a single line that is valid
   Python as well as TOML; it is recognised once it carries its ```toml fence, as it does when copied from a chat. */
const C = D.code, code = fs.readFileSync(path.join(__dirname, "corpus/code-corpus.jsonl"), "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l));
const finds = (t) => { const d = C.detect(t); return d ? { lang: d.lang, F: C.patterns(d.lang, t).map(f => f.title) } : { lang: null, F: [] }; };
const byId = id => code.find(r => r.id === id).error_output;
ok(finds(byId("B001")).F.length === 0, "B001 valid YAML: no false finding", finds(byId("B001")).F.join(" ; "));
ok(finds(byId("B002")).F.some(t => /spaces and no quotes/.test(t)), "B002 .env: the unquoted value with spaces is found");
ok(finds(byId("B004")).F.some(t => /_ separators/.test(t)), "B004 JavaScript: the 50_000 separator is flagged for old runtimes");
ok(finds(byId("B005")).lang === "sql" && finds(byId("B005")).F.some(t => /Markdown fence/.test(t)), "B005 SQL in a Markdown fence: recognised as SQL, the fence is found");
ok(finds("```toml\n" + byId("B003") + "\n```").F.some(t => /single-quoted TOML/.test(t)), "B003 TOML with its fence: the \\' inside single quotes is found");
ok(finds(byId("B006")).F.length === 0, "B006 TypeScript: no false finding");
process.exit(fails ? 1 : 0);
