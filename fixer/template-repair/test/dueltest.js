/* The duel, for real programs: a repair that is right only for the one run is thrown out by a second question; two repairs that
   part where nobody can say who is right are both handed over; a circle that falls over does not take the other with it; and
   the school finds what changed and why.   node tools/check/test_stations.js fixer/template-repair */
"use strict";
const path = require("path"), K = require(path.join(__dirname, "../../../tools/check/testkit.js"));
let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 700) : "")); if (!c) fails++; };
globalThis.window = globalThis; const store = {}; globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
globalThis.MeridianSandbox = require(path.join(__dirname, "../../flow/test/_localsandbox.js"));
["meridian-fix-audit.js", "meridian-diag.js", "meridian-struct.js", "meridian-repair.js", "meridian-experts.js", "meridian-firstaid.js", "meridian-forms.js", "meridian-prober.js", "meridian-duel.js", "meridian-diag-fix.js", "meridian-gen.js", "meridian-autofeed.js", "meridian-school.js", "meridian-school-tasks.js"].forEach((f) => require(K.web(f)));
const R = MeridianRepair, D = R._duel, py = (broken, expect) => ({ id: "t", lang: "python", files: [{ path: "main.py", broken }], run: { cmd: "python3 main.py", timeoutS: 5 }, expect, faults: [] });
(async () => {
  const say = (r) => [r.ok, r.sure, r.why, r.desc];
  let r = await R.duel(py("def total(xs):\n    s = 0\n    for x in xs:\n        s = x\n    return s\n\nprint(total([1, 2, 3, 4]))\n", "10\n"));
  ok(r.ok && /s \+= x/.test(r.files[0].text) && r.sure === "won" && /known answer/.test(r.why), "a sum is repaired and answers right on inputs it had not seen", say(r));
  /* the readings: what the program is for, out of its names and the expected output */
  const f = [{ path: "a.py", text: "def total(xs):\n    return sum(xs)\n\nprint(total([1, 2, 3, 4]))\n" }], s = D.sites(f, "python"); ok(s.length === 1 && s[0].kind === "list", "what goes into the program is found", s);
  const rd = D.readings(s[0], "10\n", f[0].text); ok(rd.length === 1 && rd[0][0] === "sum" && D.known(s[0], rd, [5, 6])[0] === "11", "total of [5, 6] is known to be 11", rd);
  ok(D.readings(s[0], "10\n", "def f(xs): pass").length === 1 && D.readings({ kind: "number", v: 4 }, "16\n", "def f(n): pass").length === 0, "a lone number without a telling name is not read as anything");
  /* a written-in answer against a worked-out one: points */
  const rows = [5, 6, 7].map((n) => ({ input: "[" + n + "]", fair: true, known: null, said: [{ fell: false, text: "10" }, { fell: false, text: String(n) }] }));
  const w = D.weigh(rows, [{ files: f, pattern: "a" }, { files: f, pattern: "a" }], f, "python"); ok(w[0].n <= -3 && w[1].n === 0, "one that prints the same whatever it is given loses", w);
  /* the first repair the reader finds passes the run and is wrong: the duel looks further */
  const keep = R.firstAid; R.firstAid = (ctx) => [R._kit.cand("trick", "the answer written in", ctx.prog[0], 5, 1, ["    return 10"])].concat(keep(ctx));
  r = await R.duel(py("def total(xs):\n    s = 0\n    for x in xs:\n        s = x\n    return s\n\nprint(total([1, 2, 3, 4]))\n", "10\n")); R.firstAid = keep;
  ok(r.ok && !/return 10/.test(r.files[0].text) && /s \+= x/.test(r.files[0].text), "an answer written into the program is thrown out, though it passes the run", [say(r), r.files]);
  /* a circle that falls over */
  const real = R.repair, heard = []; R.repair = (c, o) => o.circle === "reader" ? Promise.reject(new Error("fell")) : real(c, o);
  r = await R.duel(py("def total(xs):\n    s = 0\n    for x in xs:\n        s = x\n    return s\n\nprint(total([1, 2, 3, 4]))\n", "10\n"), { onStep: (x) => heard.push(x) }); R.repair = real;
  ok(r.ok && heard.filter((x) => x.at === "fell").length === 2, "a circle that falls over is started again, then the other one goes on alone", [say(r), heard]);
  R.expert("broken", "*", () => { throw new Error("no"); }); const warn = console.warn; console.warn = () => { };
  r = await R.repair(py("x = 3\nprint(y)\n", "3\n")); console.warn = warn; ok(r.ok, "an expert that falls over is left out, the others go on", r); R.expert("broken", "none", () => { });
  /* the school */
  const S = MeridianSchool, T = MeridianSchoolTasks, st = { last: {}, days: [] }; st.last[T[3].id] = { r: "no", at: 1 }; st.last[T[0].id] = { r: "ok", at: Date.now() };
  const d = S.day(T, st, { python: true }, 5); ok(d.length === 5 && d[0] === T[3] && d.every((t) => t.lang === "python") && !d.includes(T[0]), "a day starts with what went wrong and leaves what was just asked", d.map((t) => t.id));
  ok(/from 4.1.9 to 4.2.0/.test(S.reason({ v: "4.1.9", t: "a" }, "4.2.0", "a")) && /tool/.test(S.reason({ v: "4.2.0", t: "a" }, "4.2.0", "b")) && /phone/.test(S.reason({ v: "4.2.0", t: "a" }, "4.2.0", "a")), "why something changed: Meridian, a tool, or the phone");
  /* a sample of the school that fits in a test; the whole of it: node tools/bench/fixer/run.js */
  const quick = T.filter((t, i) => /^(python|javascript|bash)$/.test(t.lang) && i % 7 === 0), t0 = Date.now(); let good = 0, asked = 0, wrong = 0;
  for (const t of quick) { if (Date.now() - t0 > 14000) break; asked++; const x = await S.one(t); if (x.r === "ok") good++; if (x.r === "wrong") wrong++; }
  ok(asked >= 8 && good / asked >= 0.85 && !wrong, "the school's sample is done right: " + good + " of " + asked, [good, asked, wrong]);
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
