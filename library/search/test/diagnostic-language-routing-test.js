/* Java and Kotlin diagnostics must reach a real, shipped Knowledge Tree contract. */
"use strict";
const fs = require("fs"), path = require("path");
const root = path.resolve(__dirname, "../../..");
let fails = 0;
const ok = (condition, name, detail) => {
  console.log((condition ? "ok   " : "FAIL ") + name + (!condition && detail ? " | " + detail : ""));
  if (!condition) fails++;
};
const read = p => fs.readFileSync(path.join(root, p), "utf8");
const router = read("library/search/web/meridian-cardrouter.js");
const tree = read("library/tree-link/web/skill-trees.js");
const cards = read("library/pack/web/skill-cards.js");
const card = read("library/tree-link/web/skills-workspace/agents/1-code/tier-3-specialisations/L-25-mobile-and-android-development/references/L-25.md");
const repairSource = read("fixer/template-repair/web/meridian-repair.js");
const vm = require("vm");
const repairSandbox = { window: {}, MeridianPage: { provide: function () {} }, module: { exports: {} } };
vm.runInNewContext(repairSource, repairSandbox);
const repair = repairSandbox.module.exports;

ok(/var LANG_CARD = \{[^}]*java:\s*"L-25"[^}]*kotlin:\s*"L-25"/.test(router),
  "Java and Kotlin diagnostics pin the Android/JVM language contract");
ok(/var LANG_NAME = \{[^}]*java:\s*"Java"[^}]*kotlin:\s*"Kotlin"/.test(router),
  "Java and Kotlin retain explicit language labels in routing");
ok(/"L-25":\s*\["java",\s*"kotlin"\]/.test(router),
  "the language index advertises Java and Kotlin for the pinned contract");
ok(/"id":"L-25","title":"Mobile and Android development"/.test(tree),
  "the pinned skill exists in the Knowledge Tree index");
ok(/"L-25":\{"t":"code","title":"Mobile and Android development"/.test(cards),
  "the pinned skill body is shipped in the lazy card bundle");
ok(/Kotlin or Java/.test(card) && /Proof of mastery/.test(card),
  "the shipped contract covers both JVM languages and defines proof");

ok(repair.skillsFor("java", "crash").includes("L-25"),
  "Fixer includes the Java language card alongside crash diagnostics");
 ok(repair.skillsFor("kotlin", "type").includes("L-25"),
  "Fixer includes the Kotlin language card alongside type diagnostics");

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
