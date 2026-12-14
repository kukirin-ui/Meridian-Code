#!/usr/bin/env node
/* Every read-only step Parallel's doctor can offer (level "inspect" in meridian-diag-methods.js and meridian-diag.js), as
   the command it runs (its lines joined by ␤), with each value the doctor fills in (a package name, a path) shown as xyz. ReadOnlyGuardTest reads
   the list and asserts Core's guard lets every one run as a check: the doctor never sends its own reads to review.

   node tools/gen/doctor_steps.js            write fixer/checks/src/test/resources/doctor-read-steps.txt
   node tools/gen/doctor_steps.js --check    exit 1 when that file is not what the doctor's code gives (tools/check/check.py) */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.resolve(__dirname, "..", "..");
const NM = process.env.MERIDIAN_NODE_MODULES || path.join(__dirname, "..", "node_modules");
const acorn = require(path.join(NM, "acorn"));
const OUT = path.join(ROOT, "fixer", "checks", "src", "test", "resources", "doctor-read-steps.txt");
const FILES = ["fixer/flow/web/meridian-diag-methods.js", "fixer/flow/web/meridian-diag.js"];

/* a value that stands for anything the doctor fills in: "xyz" in a string, itself when called or read, true when tested */
function any() {
  const f = function () { return p; };
  const p = new Proxy(f, { get: (t, k) => k === Symbol.toPrimitive ? h => h === "number" ? 7 : "xyz" : k === "toString" || k === "valueOf" ? () => "xyz" : k === "length" ? 3 : k === "then" ? undefined : p,
    apply: () => p, has: () => true });
  return p;
}
function steps() {
  const out = new Set();
  for (const f of FILES) {
    const text = fs.readFileSync(path.join(ROOT, f), "utf8");
    const ast = acorn.parse(text, { ecmaVersion: "latest", sourceType: "script", ranges: true });
    (function walk(n) {
      if (!n || typeof n.type !== "string") return;
      if (n.type === "ObjectExpression") {
        const prop = k => n.properties.find(p => p.type === "Property" && !p.computed && (p.key.name === k || p.key.value === k));
        const lv = prop("level"), cmd = prop("cmd");
        if (lv && cmd && lv.value.type === "Literal" && lv.value.value === "inspect") {
          const src = text.slice(cmd.value.range[0], cmd.value.range[1]);
          const ctx = new Proxy({ String, JSON, Math, Number, Array, Object, RegExp }, { has: () => true, get: (t, k) => k in t ? t[k] : k === Symbol.unscopables ? undefined : any() });
          let v; try { v = vm.runInNewContext("with (scope) { (" + src + ") }", { scope: ctx }); } catch (e) { v = null; }
          const s = v == null ? "" : String(v);
          if (s.trim()) out.add(s.replace(/\r/g, "").split("\n").map(l => l.trimEnd()).join(" \u2424 "));
        }
      }
      for (const k in n) { const c = n[k]; if (Array.isArray(c)) c.forEach(walk); else if (c && typeof c.type === "string") walk(c); }
    })(ast);
  }
  return [...out].sort();
}
const text = "# Parallel's doctor: every read-only step it can offer (tools/gen/doctor_steps.js); \u2424 between lines, xyz a value it fills in\n" + steps().join("\n") + "\n";
if (process.argv.includes("--check")) {
  const cur = fs.existsSync(OUT) ? fs.readFileSync(OUT, "utf8") : "";
  if (cur !== text) { console.log("fixer/checks/src/test/resources/doctor-read-steps.txt is out of date: run node tools/gen/doctor_steps.js"); process.exit(1); }
} else { fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, text); console.log("doctor-read-steps.txt: " + (text.split("\n").length - 2) + " read-only steps"); }
