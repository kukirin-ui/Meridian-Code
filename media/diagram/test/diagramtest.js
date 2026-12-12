/* Diagrams: a missing fact stays missing, and the picture is the media painter's.
   node tools/test_stations.js media/diagram */
"use strict";
const path = require("path");
globalThis.window = globalThis;
require(path.join(__dirname, "..", "..", "render", "web", "meridian-render.js"));
require(path.join(__dirname, "..", "web", "meridian-diagram.js"));
const D = globalThis.MeridianDiagram;
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(typeof x === "string" ? x : JSON.stringify(x)).slice(0, 400) : "")); if (!c) fails++; };

ok(D.importSpec("import a from './b.js'") === "./b.js", "a javascript import");
ok(D.importSpec("const x = require('./c')") === "./c", "a require");
ok(D.importSpec("from calc import add") === "calc", "a python from");
ok(D.importSpec("import calc") === "calc", "a python import");
ok(D.importSpec("def add(a, b):") === null && D.importSpec("# import os") === null, "a definition or a comment is not an import");

const bad = D.check({ schemaVersion: 1, kind: "architecture", entities: [{ id: "a", evidence: [{ how: "source", path: "a.js", line: 1 }] }], relations: [{ id: "e", from: "a", to: "missing" }] });
ok(!bad.ok && /missing/.test(bad.errors.map((e) => e.message).join(" ")) && D.layout({ schemaVersion: 1, kind: "architecture", entities: [{ id: "a" }], relations: [{ from: "a", to: "missing" }] }) === null, "a relation to nowhere is refused and no node is added for it");

const src = D.fromSources([
  { path: "a.js", text: "import b from './b.js'\nimport fs from 'fs'\n" },
  { path: "b.js", text: "import a from './a.js'\n" },
  { path: "c.js", text: "import h from './h.js'\n" },
  { path: "d.js", text: "const h = require('./h.js')\n" },
  { path: "e.js", text: "import h from './h.js'\n" },
  { path: "h.js", text: "export function h() {}\n" }
]);
ok(src.relations.some((r) => r.from === "a.js" && r.to === "b.js") && src.relations.some((r) => r.from === "b.js" && r.to === "a.js"), "resolved imports are arrows");
ok(!src.relations.some((r) => r.to === "fs" || r.to === "fs.js") && src.unknown.some((u) => u.spec === "fs" && u.why === "not a file in this map"), "an import that is not in the file list is not an arrow");
ok(src.findings.some((f) => f.code === "cycle" && f.how === "source" && !/runtime/.test(f.text)), "a cycle is from the source, not a runtime failure");
ok(src.findings.some((f) => f.code === "hub" && f.ids[0] === "h.js"), "three importers make a hub");
const lay1 = D.layout(src), lay2 = D.layout(src);
ok(JSON.stringify(lay1) === JSON.stringify(lay2), "the same facts land in the same places");
const nodes = {};
lay1.nodes.forEach((n) => { nodes[n.id] = n; });
let overlap = false;
lay1.nodes.forEach((a) => lay1.nodes.forEach((b) => { if (a.id < b.id && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) overlap = true; }));
ok(!overlap && nodes["a.js"] && nodes["b.js"], "boxes do not cover each other");

const map = D.fromMap("a.js (2 lines)\n  1: export function a\n  import 2: ./b.js\nb.js (1 lines)\n  import 1: ./a.js\n");
ok(map.relations.length === 2 && map.entities.length === 2 && map.findings.some((f) => f.code === "cycle"), "the Coder's map is read the same way");
const bare = D.fromMap("solo.py (2 lines)\n  1: def add\n");
ok(bare.relations.length === 0 && /no import line/.test(bare.limits.join(" ")), "a map with no import line draws no arrow");

const seq = { schemaVersion: 1, kind: "sequence", entities: [{ id: "p", label: "P" }, { id: "q", label: "Q" }], relations: [{ id: "m", from: "p", to: "q" }, { id: "n", from: "q", to: "p", order: 1 }] };
const sl = D.layout(seq);
ok(sl.skipped.some((s) => s.id === "m" && /no order/.test(s.why)) && sl.edges.length === 1 && sl.edges[0].id === "n", "a message with no order is not given one");

const time = { schemaVersion: 1, kind: "timeline", title: "Steps", entities: [{ id: "run", label: "Run", t0: 0, t1: 2, state: "running" }, { id: "gap", label: "Gap" }], relations: [] };
const tl = D.layout(time);
ok(tl.nodes.length === 1 && tl.nodes[0].id === "run" && tl.nodes[0].state === "running" && tl.skipped.some((s) => s.id === "gap"), "a bar with no times is not drawn; a state is kept");

const fall = { schemaVersion: 1, kind: "waterfall", entities: [{ id: "a", label: "A", order: 0, dur: 2 }, { id: "b", label: "B", order: 1, dur: 3 }, { id: "c", label: "C" }], relations: [] };
const fl = D.layout(fall);
const fa = {}, fb = fl.nodes.forEach((n) => { fa[n.id] = n; });
ok(fa.a && fa.b && fa.a.x < fa.b.x && !fa.c && fl.skipped.some((s) => s.id === "c"), "a waterfall uses the durations it was given and skips a step with none");

const tr = { schemaVersion: 1, kind: "tree", entities: [{ id: "r" }, { id: "c1" }, { id: "c2" }, { id: "x" }], relations: [{ id: "1", kind: "parent", from: "r", to: "c1" }, { id: "2", kind: "parent", from: "r", to: "c2" }, { id: "3", kind: "parent", from: "c1", to: "x" }, { id: "4", kind: "parent", from: "c2", to: "x" }] };
const trl = D.layout(tr);
ok(trl.nodes.some((n) => n.id === "c1") && !trl.nodes.some((n) => n.id === "x") && trl.skipped.some((s) => s.id === "x"), "two parents are not collapsed into one");

const flow = { schemaVersion: 1, kind: "workflow", entities: [{ id: "first", order: 0 }, { id: "second", order: 1 }], relations: [{ from: "first", to: "second" }] };
const wl = D.layout(flow);
const wAt = {};
wl.nodes.forEach((n) => { wAt[n.id] = n; });
ok(wAt.first.x < wAt.second.x, "a workflow step sits before the one that follows it");

const pic = D.paint(bare);
ok(pic.ok && pic.png.slice(0, 8) === "iVBORw0K", "a small diagram is the media painter's PNG");
const many = { schemaVersion: 1, kind: "architecture", entities: [], relations: [] };
for (let i = 0; i < 30; i++) many.entities.push({ id: "n" + i, label: "N" + i });
for (let i = 0; i < 29; i++) many.relations.push({ from: "n" + i, to: "n" + (i + 1) });
const fat = D.scene(many);
ok(!fat.ok && /64 marks/.test(fat.why), "over the painter's 64 marks, the picture is refused instead of clipped into a lie", fat.why);

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
