/* The Career Library in the Knowledge Tree (tools/career_library_import.py): 30 profession cards P-01..P-30, each linked into
   its ONE_TREE slot, unassessed, and their workflows and questions found by Chat's Knowledge Tree search.
   node tools/check/test_stations.js library/pack */
"use strict";
const K = require("../../../tools/check/testkit.js");
const fs = require("fs");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const a = K.app("chat");
a.run(fs.readFileSync(K.web("kt-qa.js"), "utf8"));
const ids = a.run("Object.keys(window.SKILL_CARDS).filter(function (k) { return /^P-\\d\\d$/.test(k); })");
ok(ids.length === 30, "30 profession cards", ids.length);
ok(a.run("Object.keys(window.SKILL_CARDS).filter(function (k) { return /^P-/.test(k) && !/\\*\\*Evidence U: unassessed\\*\\*/.test(window.SKILL_CARDS[k].body); }).length") === 0,
   "every profession card says it is unassessed (never VERIFIED)");
ok(a.run("[].concat.apply([], window.ONE_TREE.branches.map(function (b) { return [].concat.apply([], b.subs.map(function (s) { return s.cards; })); })).filter(function (c) { return /^P-/.test(c); }).length") === 30,
   "each one is linked into one ONE_TREE slot");
ok(a.run("cardBranch('P-25')") === "3" && a.run("cardBranch('P-18')") === "6", "a card's branch is its field (healthcare: life and health sciences; finance: social sciences)");
const pick = (q) => a.run("pickTreeQA(" + JSON.stringify(q) + ", 3, [], '').map(function (d) { return d.sid + ' ' + d.q; })");
const h = pick("how is a clinical handover done");
ok(h.length && /^P-25\.1 /.test(h[0]), "a workflow question finds its family's workflow first", JSON.stringify(h));
const f = pick("what is accrual accounting");
ok(f.some(function (x) { return /^P-18\.2 What is accrual accounting/.test(x); }), "a family's own question is found", JSON.stringify(f));
const t = a.run("treeQAText(pickTreeQA('what is accrual accounting', 1, [], ''), 1500)");
ok(/parent P-18, Evidence U: unassessed; this answer: authored, not assessed/.test(t), "the prompt says the parent's evidence and that the answer is not assessed", t);
const tmpl = a.run("Object.keys(window.KT_QA).filter(function (k) { return /^P-/.test(k); }).map(function (k) { return JSON.stringify(window.KT_QA[k]); }).join(' ')");
ok(!/Use the relevant workflow, verify assumptions/.test(tmpl) && !/Task brief, scope and expected output are available/.test(tmpl), "the package's repeated template is not imported");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
