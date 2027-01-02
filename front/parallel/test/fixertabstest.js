/* The Fixer page's tabs (index.html, parallel-fixer-tabs-js): Program, Error, Reproduce and Recipes on one page; Reproduce and
   Recipes are fixer/repro's pages, gone from Labs and from Tools. node tools/check/test_stations.js front/parallel */
"use strict";
const fs = require("fs"), path = require("path");
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const page = fs.readFileSync(path.join(__dirname, "..", "web", "index.html"), "utf8");
const labs = fs.readFileSync(path.join(__dirname, "..", "..", "..", "lab", "lab", "web", "meridian-labs.js"), "utf8");

const a = K.app("parallel");
const tabs = (h) => [...h.matchAll(/data-fxtab="([a-z]+)"/g)].map((m) => m[1]).join(",");
let h = a.run("localStorage.setItem('pm-fix-tab', 'fix'); diagnosePage()");
ok(tabs(h) === "program,fix,repro,recipes,apps", "the Fixer page has Program, Error, Reproduce and Recipes", tabs(h));
ok(/id="dgin"/.test(h) && /Practice and generate/.test(h), "Error is where a pasted error goes, with the practice options");
h = a.run("localStorage.setItem('pm-fix-tab', 'program'); diagnosePage()");
ok(/aria-selected="true"[^>]*>Program/.test(h) && /id="fpcode"/.test(h) && /id="fpexp"/.test(h) && /data-fp="go"/.test(h) && !/id="dgin"/.test(h) && !/owncode/.test(page), "Program takes a whole program and what it should print; the old card for it is gone");
h = a.run("localStorage.setItem('pm-fix-tab', 'repro'); diagnosePage()");
ok(/aria-selected="true"[^>]*>Reproduce/.test(h) && !/id="dgin"/.test(h) && /id="plab"/.test(h), "Reproduce shows Repro Lab's page in place of the Fixer's");
h = a.run("localStorage.setItem('pm-fix-tab', 'recipes'); diagnosePage()");
ok(/aria-selected="true"[^>]*>Recipes/.test(h) && /id="plab"/.test(h), "Recipes shows the Recipe Compiler's page");
h = a.run("localStorage.setItem('pm-fix-tab', 'nonsense'); diagnosePage()");
ok(/aria-selected="true"[^>]*>Program/.test(h), "an unknown tab falls back to Program");
ok(a.run("typeof MeridianPage.need('parallel.fixerTab')") === "function", "the Fixer's tabs are handed in to other pages (parallel.fixerTab)");
ok(!/\["repro", "Reproduce"/.test(labs) && !/reproHtml/.test(labs), "Labs no longer has a Reproduce tab");
ok(!/tile\("recipes"/.test(page) && !/recipes: function \(\) \{ return window\.ParallelLab/.test(page), "Tools no longer has its own Recipes and Repro pages");

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
