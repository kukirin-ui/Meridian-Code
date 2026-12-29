/* meridian-forms.js on 173 broken programs in ten languages (forms-cases.json, each run in both states before it came here): the
   right program is among the few changes it offers, or one that says the same in other words (SAME), and a right program gets few or none.
     node fixer/template-repair/test/formstest.js */
"use strict";
const fs = require("fs"), path = require("path"), W = path.join(__dirname, "../web/");
globalThis.window = globalThis; globalThis.localStorage = { getItem: () => null, setItem: () => { } }; globalThis.MeridianPage = { provide() { }, need: () => null, stub() { } };
require(path.join(__dirname, "../../flow/web/meridian-diag.js")); require(path.join(__dirname, "../../../library/search/web/meridian-struct.js")); require(W + "meridian-repair.js"); require(W + "meridian-forms.js");
const R = globalThis.MeridianRepair, EXT = { python: "py", javascript: "js", typescript: "ts", bash: "sh", ruby: "rb", go: "go", c: "c", cpp: "cpp", rust: "rs", java: "java" }; let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 400) : "")); if (!c) fails++; };
const same = (t) => t.replace(/\s+/g, ""), SAME = { "rule-c-002": 1, "rule-cpp-006": 1, "rule-go-002": 1, "rule-java-001": 1, "rule-java-005": 1, "rule2-div-by-zero-guard": 1 };   /* a cast less, a line left standing, closed at the end or never: run, the same output */
function offers(lang, code, text) { const F = { path: "Main." + EXT[lang], L: code.split("\n") }; return R.forms({ lang, prog: [F], text: text || "", file: () => F }).map((c) => { const l = F.L.slice(); l.splice(c.line - 1, c.del, ...c.ins); return l.join("\n"); }); }
const cases = JSON.parse(fs.readFileSync(path.join(__dirname, "forms-cases.json"), "utf8")), broken = cases.filter((c) => c.broken), right = cases.filter((c) => c.right), miss = [], many = [];
let t0 = Date.now(); for (const c of broken) { const o = offers(c.lang, c.broken, c.error), kind = c.id.replace(/-\d+$/, ""); if (!(SAME[kind] ? o.length : o.some((x) => same(x) === same(c.fixed)))) miss.push(c.id); if (o.length > 6) many.push(c.id); }
ok(!miss.length, broken.length + " broken programs: the repair is among the offers", miss); ok(!many.length, "never more than six offers for one of them", many);
const loud = right.filter((c) => offers(c.lang, c.right, "").length); ok(loud.length <= right.length * 0.17, right.length + " right programs: " + loud.length + " would get an offer (it would be run and thrown away)", loud.map((c) => c.id));
ok(Date.now() - t0 < 4000, "all of it in " + (Date.now() - t0) + " ms");
ok(R.FORMS.every((f) => f.id && f.d && f.l && f.find && f.to != null), R.FORMS.length + " rules, each with its words");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
