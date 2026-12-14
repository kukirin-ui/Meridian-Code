#!/usr/bin/env node
/* Moves top-level declarations between an app's page scripts, unchanged, so a global ends up in the station that owns it.

   A plan is a JSON list: [{ "name": "HARD_RX", "to": "engine/fit/web/chat-engine-fit.js" }, ...]. For each name the tool
   finds the one top-level statement that declares it (function, class, var/let/const) in the app's scripts, takes it with
   the comment lines directly above it, and puts it at the top of the target file (after the file's opening comment), in
   the order the statements had. A var/let/const statement that declares several names is split when only some move.
   The text of every statement is kept byte for byte, so the page runs the same code; tools/check/pageload.js proves it.

   Usage: node tools/jsmove.js <app> <plan.json>            apply
          node tools/jsmove.js <app> <plan.json> --dry      say what would move */
"use strict";
const fs = require("fs"), path = require("path");
const ROOT = path.dirname(__dirname);
const NM = process.env.MERIDIAN_NODE_MODULES || path.join(__dirname, "node_modules");
const acorn = require(path.join(NM, "acorn"));
const { units } = require("./jsgraph.js");

function parse(text) {
  const comments = [];
  const ast = acorn.parse(text, { ecmaVersion: "latest", sourceType: "script", ranges: true, locations: true, allowReturnOutsideFunction: true, onComment: comments });
  return { ast, comments };
}
/* the start of a statement including the comment lines directly above it (no blank line between) */
function leadStart(text, comments, st, prevEnd) {
  let start = st.range[0];
  for (let i = comments.length - 1; i >= 0; i--) {
    const c = comments[i];
    if (c.end > start || c.start < prevEnd) continue;
    /* a comment that ends the line before (after another statement) is that statement's, not this one's */
    const ls = text.lastIndexOf("\n", c.start - 1) + 1;
    if (!/^[ \t]*$/.test(text.slice(ls, c.start))) break;
    /* the file's own opening comment stays with the file */
    if (prevEnd === 0 && !/\S/.test(text.slice(0, c.start))) break;
    const gap = text.slice(c.end, start);
    if (!/^[ \t]*\r?\n?[ \t]*$/.test(gap)) break;   /* only whitespace and at most one newline between */
    start = c.start;
  }
  /* to the start of its line */
  while (start > 0 && text[start - 1] !== "\n" && /[ \t]/.test(text[start - 1])) start--;
  return start;
}
/* the end of a statement including a comment on the same line and the newline */
function tailEnd(text, comments, st) {
  let end = st.range[1];
  for (const c of comments) if (c.start >= end && !/\n/.test(text.slice(end, c.start))) { end = c.end; }
  const nl = text.indexOf("\n", end);
  const rest = nl < 0 ? text.slice(end) : text.slice(end, nl);
  if (/^[ \t;]*$/.test(rest)) end = nl < 0 ? text.length : nl + 1;
  return end;
}

function main() {
  const app = process.argv[2], plan = JSON.parse(fs.readFileSync(process.argv[3], "utf8")), dry = process.argv.includes("--dry");
  const us = units(app).units.filter(u => !u.name.startsWith("index.html"));
  const files = {};   /* rel -> { text, ast, comments } */
  const get = rel => files[rel] || (files[rel] = (() => { const text = fs.existsSync(path.join(ROOT, rel)) ? fs.readFileSync(path.join(ROOT, rel), "utf8") : null; if (text == null) return { text: null }; const p = parse(text); return { text, ast: p.ast, comments: p.comments }; })());
  const want = new Map(plan.map(p => [p.name, p.to]));
  /* find each declaration */
  const found = new Map();   /* name -> { file, st, decl } */
  for (const u of us) {
    const f = get(u.file); if (!f.ast) continue;
    for (const st of f.ast.body) {
      const names = st.type === "FunctionDeclaration" || st.type === "ClassDeclaration" ? [st.id.name]
        : st.type === "VariableDeclaration" ? st.declarations.map(d => d.id.type === "Identifier" ? d.id.name : null) : [];
      names.forEach((n, i) => { if (n && want.has(n) && !found.has(n)) found.set(n, { file: u.file, st, idx: i }); });
    }
  }
  const missing = [...want.keys()].filter(n => !found.has(n));
  if (missing.length) { console.error("not found as a top-level declaration: " + missing.join(", ")); process.exit(1); }
  /* group by statement: a statement moves whole when every name in it goes to the same file */
  const byStmt = new Map();
  for (const [n, f] of found) { const k = f.file + ":" + f.st.range[0]; if (!byStmt.has(k)) byStmt.set(k, { file: f.file, st: f.st, names: [] }); byStmt.get(k).names.push(n); }
  const cuts = {};      /* source file -> [{start, end, replacement}] */
  const adds = {};      /* target file -> [{order, text}] */
  const order = us.map(u => u.file);
  for (const [, g] of byStmt) {
    const src = get(g.file), st = g.st;
    const prevEnd = (() => { let e = 0; for (const s of src.ast.body) { if (s.range[1] <= st.range[0]) e = s.range[1]; } return e; })();
    const start = leadStart(src.text, src.comments, st, prevEnd), end = tailEnd(src.text, src.comments, st);
    const all = st.type === "VariableDeclaration" ? st.declarations.map(d => d.id.name) : [st.id.name];
    const targets = new Set(g.names.map(n => want.get(n)));
    const key = order.indexOf(g.file) * 1e7 + st.range[0];
    if (all.every(n => g.names.includes(n)) && targets.size === 1) {
      (cuts[g.file] = cuts[g.file] || []).push({ start, end, replacement: "" });
      (adds[[...targets][0]] = adds[[...targets][0]] || []).push({ key, text: src.text.slice(start, end).replace(/\s*$/, "") + "\n" });
      continue;
    }
    /* split: each moving declarator becomes its own statement of the same kind; the rest stay */
    const kind = st.kind, stay = st.declarations.filter(d => !g.names.includes(d.id.name));
    for (const d of st.declarations) {
      if (!g.names.includes(d.id.name)) continue;
      const t = want.get(d.id.name);
      (adds[t] = adds[t] || []).push({ key: key + st.declarations.indexOf(d), text: kind + " " + src.text.slice(d.range[0], d.range[1]) + ";\n" });
    }
    const lead = src.text.slice(start, st.range[0]);
    const keep = stay.length ? lead + kind + " " + stay.map(d => src.text.slice(d.range[0], d.range[1])).join(", ") + ";" + src.text.slice(st.range[1], end).replace(/^;/, "") : "";
    (cuts[g.file] = cuts[g.file] || []).push({ start, end, replacement: keep });
  }
  for (const f in adds) adds[f].sort((a, b) => a.key - b.key);
  for (const f in cuts) {
    const cs = cuts[f].slice().sort((a, b) => a.start - b.start);
    for (let i = 1; i < cs.length; i++) if (cs[i].start < cs[i - 1].end) { console.error("overlapping cuts in " + f + " at " + cs[i - 1].start + "-" + cs[i - 1].end + " and " + cs[i].start + "-" + cs[i].end + ": " + JSON.stringify(get(f).text.slice(cs[i].start, cs[i].start + 60))); process.exit(1); }
  }
  if (dry) {
    for (const f in adds) console.log(f + " <- " + adds[f].length + " statements");
    for (const f in cuts) console.log(f + " -> " + cuts[f].length + " statements out");
    return;
  }
  for (const f in cuts) {
    let t = get(f).text;
    cuts[f].sort((a, b) => b.start - a.start).forEach(c => { t = t.slice(0, c.start) + c.replacement + t.slice(c.end); });
    files[f].text = t.replace(/\n{3,}/g, "\n\n");
  }
  for (const f in adds) {
    const g = get(f);
    let t = g.text;
    if (t == null) t = "/* " + f.split("/").slice(0, 2).join("/") + "'s part of the page. */\n";
    /* after the file's opening comment */
    const m = /^(?:\s*\/\*[\s\S]*?\*\/[^\n]*\n|\s*\/\/[^\n]*\n)*/.exec(t);
    const at = m ? m[0].length : 0;
    t = t.slice(0, at) + "\n" + adds[f].map(a => a.text).join("") + "\n" + t.slice(at);
    files[f].text = t.replace(/\n{3,}/g, "\n\n");
  }
  for (const f of new Set(Object.keys(cuts).concat(Object.keys(adds)))) { fs.mkdirSync(path.dirname(path.join(ROOT, f)), { recursive: true }); fs.writeFileSync(path.join(ROOT, f), files[f].text); }
  console.log("moved " + found.size + " names in " + byStmt.size + " statements into " + Object.keys(adds).length + " files");
}
main();
