#!/usr/bin/env node
/* Removes top-level functions (with the comments right before them) from a page script, once nothing calls them.
   Usage: node tools/remove_functions.js <file> <name> [name ...]  Refuses a name that is not a top-level function there. */
"use strict";
const fs = require("fs"), path = require("path"), acorn = require(path.join(__dirname, "node_modules", "acorn"));
const [file, ...names] = process.argv.slice(2);
let src = fs.readFileSync(file, "utf8");
const ast = acorn.parse(src, { ecmaVersion: "latest" });
const cut = [];
let prevEnd = 0;
for (const n of ast.body) {
  const nm = n.type === "FunctionDeclaration" ? n.id.name : null;
  if (nm && names.includes(nm)) {
    /* from the end of the statement before (keeping its line), so the comment block in front of this one goes too */
    const lineStart = src.lastIndexOf("\n", n.start) + 1, from = Math.max(prevEnd, src.indexOf("\n", prevEnd) + 1 || lineStart);
    cut.push([Math.min(from, lineStart), src[n.end] === "\n" ? n.end + 1 : n.end, nm]);
  }
  prevEnd = n.end;
}
const found = cut.map(c => c[2]); const missing = names.filter(n => !found.includes(n));
if (missing.length) { console.error("not a top-level function in " + file + ": " + missing.join(", ")); process.exit(1); }
for (const [a, b] of cut.reverse()) src = src.slice(0, a) + src.slice(b);
fs.writeFileSync(file, src); console.log("removed from " + path.basename(file) + ": " + found.join(", "));
