#!/usr/bin/env node
/*
 * Moves the old Chat page (apps/chat/web/chat.js) onto the map, byte for byte. Usage:
 *   node tools/split_chatjs.js <clean-meridian checkout>          write the pieces and front/chat/web/chat.load.json
 *   node tools/split_chatjs.js <clean-meridian checkout> --check  exit 1 when the pieces are not exactly the old file's
 *
 * Every top-level function (a function declaration, or a const/let/var whose value is a function) goes to the station
 * tools/chatjs_map.json names, into <station>/web/chat-<area>-<station>.js, in its old order, with the comments in front
 * of it. Everything else (state, data, start-up code) goes to front/chat/web/chat-main.js in its old order. The page loads
 * the station files first, chat-main.js last (front/chat/web/chat.load.json): function declarations are global in a
 * classic script, so every function exists before the start-up code runs, as it did when one file held them all.
 * --check proves it: the pieces hold every statement of the old file exactly once, the same text, each in order.
 */
"use strict";
const fs = require("fs"), path = require("path");
const acorn = require(path.join(__dirname, "node_modules", "acorn"));
const ROOT = path.dirname(__dirname);
const old = process.argv[2]; if (!old) { console.error("usage: node tools/split_chatjs.js <clean-meridian> [--check]"); process.exit(2); }
const SRC = path.join(old, "apps/chat/web/chat.js");
const src = fs.readFileSync(SRC, "utf8");
const map = JSON.parse(fs.readFileSync(path.join(__dirname, "chatjs_map.json"), "utf8"));
const owner = {};
for (const k of Object.keys(map)) if (k !== "_doc") for (const n of map[k]) owner[n] = k;

const ast = acorn.parse(src, { ecmaVersion: "latest", sourceType: "script", allowHashBang: true });
/* each statement with the text before it since the previous statement (its comments and blank lines) */
const pieces = []; let at = 0;
for (const n of ast.body) {
  let name = null, fn = false;
  if (n.type === "FunctionDeclaration") { name = n.id.name; fn = true; }
  else if (n.type === "VariableDeclaration" && n.declarations.length === 1 && n.declarations[0].id.type === "Identifier") {
    const init = n.declarations[0].init; name = n.declarations[0].id.name;
    fn = !!init && (init.type === "FunctionExpression" || init.type === "ArrowFunctionExpression");
  }
  pieces.push({ text: src.slice(at, n.end), name, fn, to: fn ? (owner[name] || "front/chat") : "front/chat/main" });
  at = n.end;
}
const tail = src.slice(at);

const files = {};   // file -> [pieces]
for (const p of pieces) {
  const f = p.to === "front/chat/main" ? "front/chat/web/chat-main.js" : p.to + "/web/chat-" + p.to.replace("/", "-") + ".js";
  (files[f] = files[f] || []).push(p);
}
const order = Object.keys(files).filter(f => !f.endsWith("chat-main.js")).sort().concat(["front/chat/web/chat-main.js"]);
const head = f => "/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before\n"
  + "   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. " + (f.endsWith("chat-main.js") ? "The page's state, data and start-up, in their old order; loaded last." : "This station's functions, in their old order.") + " */\n";
const out = {};
for (const f of order) out[f] = head(f) + files[f].map(p => p.text).join("") + (f.endsWith("chat-main.js") ? tail : "\n");

if (process.argv.includes("--check")) {
  let bad = 0;
  for (const f of order) { const p = path.join(ROOT, f); if (!fs.existsSync(p) || fs.readFileSync(p, "utf8") !== out[f]) { console.log("not as the old file: " + f); bad++; } }
  /* every statement once: the pieces put back in the old order are the old file, character for character */
  const back = pieces.map(p => p.text).join("") + tail;
  if (back !== src) { console.log("the pieces do not rebuild chat.js"); bad++; }
  const load = JSON.parse(fs.readFileSync(path.join(ROOT, "front/chat/web/chat.load.json"), "utf8"));
  if (JSON.stringify(load.order) !== JSON.stringify(order)) { console.log("chat.load.json is stale"); bad++; }
  if (bad) process.exit(1);
  console.log("chat.js on the map: " + pieces.filter(p => p.fn).length + " functions in " + (order.length - 1) + " stations, " + pieces.filter(p => !p.fn).length + " statements in chat-main.js; rebuilds the old file exactly");
  process.exit(0);
}
for (const f of order) { fs.mkdirSync(path.dirname(path.join(ROOT, f)), { recursive: true }); fs.writeFileSync(path.join(ROOT, f), out[f]); }
fs.writeFileSync(path.join(ROOT, "front/chat/web/chat.load.json"), JSON.stringify({ _doc: "The order the Chat page loads its pieces in: the stations' functions, then chat-main.js. Written by tools/split_chatjs.js.", order }, null, 1) + "\n");
const unmapped = pieces.filter(p => p.fn && !owner[p.name]).map(p => p.name);
console.log("written " + order.length + " files; functions not in the map (went to front/chat): " + (unmapped.join(", ") || "none"));
