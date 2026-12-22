/* Diagrams: a missing fact stays missing, and the picture is the media painter's.
   node tools/check/test_stations.js media/diagram */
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
ok(/built-in capitals/.test(pic.note) && !/painter's own capitals/.test(pic.note), "with no page canvas the note says the built-in capitals drew the letters", pic.note);
const many = { schemaVersion: 1, kind: "architecture", entities: [], relations: [] };
for (let i = 0; i < 30; i++) many.entities.push({ id: "n" + i, label: "N" + i });
for (let i = 0; i < 29; i++) many.relations.push({ from: "n" + i, to: "n" + (i + 1) });
const fat = D.scene(many);
ok(fat.ok && fat.scene.ops.filter((o) => o.op === "text").length === 30 && fat.scene.ops.filter((o) => o.op === "line").length === 29 && !fat.why, "a diagram under 1024 marks is drawn, not refused", fat.why + " " + (fat.scene && fat.scene.ops.length));
const word = D.scene({ schemaVersion: 1, kind: "architecture", entities: [{ id: "a", label: "Čćžšđ-longer-than-twelve" }], relations: [] });
ok(word.ok && word.scene.ops.some((o) => o.op === "text" && o.text === "Čćžšđ-longer-than-twelve"), "a label is not cut to 12 letters");
/* the picture follows the layout: a wide diagram is wide, a huge one is shrunk to the painter's 2048 a side */
const wide = { schemaVersion: 1, kind: "workflow", entities: [], relations: [] };
for (let i = 0; i < 12; i++) { wide.entities.push({ id: "w" + i, order: i }); if (i) wide.relations.push({ from: "w" + (i - 1), to: "w" + i }); }
const ws = D.scene(wide), wideLay = D.layout(wide);
let wx = 0, wy = 0; wideLay.nodes.forEach((nd) => { wx = Math.max(wx, nd.x + nd.w); wy = Math.max(wy, nd.y + nd.h); });
ok(ws.ok && ws.scene.scale === 1 && ws.scene.w === wx + 20 && ws.scene.h === wy + 20 && ws.scene.w > 2 * ws.scene.h, "a wide diagram's picture is its layout's size, not a squeezed square", JSON.stringify({ w: ws.scene.w, h: ws.scene.h, lay: [wx, wy] }));
const wpic = D.paint(wide);
ok(wpic.ok && wpic.png.slice(0, 8) === "iVBORw0K", "the painter draws the wide picture whole");
const long = { schemaVersion: 1, kind: "workflow", entities: [], relations: [] };
for (let i = 0; i < 60; i++) { long.entities.push({ id: "l" + i, order: i }); if (i) long.relations.push({ from: "l" + (i - 1), to: "l" + i }); }
const ls = D.scene(long);
ok(ls.ok && ls.scene.scale < 1 && ls.scene.w <= 2048 && ls.scene.h <= 2048 && ls.scene.w >= 2000, "past 2048 a side the picture is shrunk to fit, not cut", JSON.stringify({ w: ls.scene.w, h: ls.scene.h, s: ls.scene.scale }));
const huge = { schemaVersion: 1, kind: "architecture", entities: [], relations: [] };
for (let i = 0; i < 342; i++) huge.entities.push({ id: "n" + i, label: "N" + i });
for (let i = 0; i < 341; i++) huge.relations.push({ from: "n" + i, to: "n" + (i + 1) });
const cut = D.scene(huge);
ok(cut.ok && cut.scene.ops.length === 1025 && /Cut to 1024 marks/.test(cut.why) && /Not drawn:/.test(cut.why), "past 1024 marks the diagram stays, and the note names the cut", cut.why);
const sheet = D.html(huge);
ok(sheet.indexOf(">N341<") >= 0 && /Cut to 1024 marks/.test(sheet), "the page still shows every box");

const df = { schemaVersion: 1, kind: "dataflow", entities: [{ id: "a" }, { id: "b" }, { id: "c" }], relations: [{ id: "f", from: "a", to: "b", kind: "flows" }, { id: "g", from: "b", to: "c", kind: "calls" }] };
const dfl = D.layout(df);
ok(dfl.edges.some((e) => e.from === "a" && e.to === "b") && !dfl.edges.some((e) => e.from === "b") && dfl.skipped.some((s) => s.id === "g" && /not a flows/.test(s.why)), "a data flow draws only a flows line");

const lc = { schemaVersion: 1, kind: "lifecycle", entities: [{ id: "boot", order: 0 }, { id: "run", order: 1 }, { id: "gone" }], relations: [{ id: "n", from: "boot", to: "run" }, { id: "m", from: "run", to: "gone" }] };
const lcl = D.layout(lc);
ok(lcl.nodes.map((n) => n.id).join(",") === "boot,run" && lcl.nodes[0].x < lcl.nodes[1].x && lcl.skipped.some((s) => s.id === "gone") && lcl.skipped.some((s) => s.id === "m" && /no order/.test(s.why)), "a lifecycle with no order is not given one");

const er = { schemaVersion: 1, kind: "erd", entities: [{ id: "user", label: "User", fields: ["id", { name: "name" }, { nope: 1 }] }, { id: "post", label: "Post", fields: ["id"] }, { id: "tag", label: "Tag" }, { id: "bare", label: "Bare" }], relations: [{ id: "r", from: "post", to: "user", kind: "many" }, { id: "x", from: "tag", to: "user" }] };
const erl = D.layout(er);
const eu = erl.nodes.filter((n) => n.id === "user")[0], eb = erl.nodes.filter((n) => n.id === "bare")[0];
let erOver = false;
erl.nodes.forEach((a) => erl.nodes.forEach((b) => { if (a.id < b.id && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) erOver = true; }));
ok(!erOver && eu.fields.join(",") === "id,name" && eu.h === 36 + 28 && eb.fields.length === 0 && eu.y > eb.y && erl.edges.length === 1 && erl.skipped.some((s) => s.id === "x" && /no relation kind/.test(s.why)), "an ERD draws only the fields it was given, and a relation with no kind is not drawn");
ok(/id, name/.test(D.html(er)) && /Nothing to draw yet\. Nothing was invented\./.test(D.html(null)), "the sheet shows the fields, and an empty ask invents nothing");

const cls = D.fromClasses([
  { path: "a.py", text: "# class Skip(Bar):\nclass Bar:\nclass Foo(Bar, Qux):\nclass Zed(models.Model):\ndef not_a_class():\n    pass\n" },
  { path: "b.js", text: "// class Hidden extends Bar\nexport class View extends Foo implements Tap {\n" }
]);
ok(cls.kind === "class" && cls.entities.map((e) => e.label).sort().join(",") === "Bar,Foo,View,Zed", "class lines are boxes; a comment and a function are not", cls.entities.map((e) => e.label));
ok(cls.relations.some((r) => r.kind === "extends" && r.from === "a.py:Foo" && r.to === "a.py:Bar") && cls.relations.some((r) => r.from === "b.js:View" && r.to === "a.py:Foo" && r.kind === "extends"), "a base that is one class in these files is an arrow");
ok(!cls.relations.some((r) => /Qux|Model|Tap|Skip|Hidden/.test(r.to)) && cls.unknown.some((u) => u.spec === "Qux" && u.verb === "names") && cls.unknown.some((u) => u.spec === "models.Model" && /not a single class name/.test(u.why)) && cls.unknown.some((u) => u.spec === "Tap"), "a base that is not one class here is not an arrow");
ok(/names Qux/.test(D.html(cls)) && !/imports Qux/.test(D.html(cls)), "a class that was not found is not called an import");
const two = D.fromClasses([{ path: "a.py", text: "class Bar:\nclass Foo(Bar):\n" }, { path: "b.py", text: "class Bar:\n" }]);
ok(!two.relations.length && two.unknown.some((u) => /more than one class/.test(u.why)), "two classes with one name are not joined");
const self = D.fromClasses([{ path: "a.py", text: "class Foo(Foo):\n" }]);
ok(self.entities.length === 1 && !self.relations.length, "a class does not extend itself");
const mapped = D.classesFromMap("a.py (3 lines)\n  1: class Bar:\n  2: def add\n  3: class Foo(Bar):\n");
ok(mapped.entities.length === 2 && mapped.relations.length === 1 && mapped.relations[0].kind === "extends", "the Coder's map is read for class lines only");
const calls = D.layout({ schemaVersion: 1, kind: "class", entities: [{ id: "a" }, { id: "b" }], relations: [{ id: "e", from: "a", to: "b", kind: "extends" }, { id: "c", from: "b", to: "a", kind: "calls" }] });
ok(calls.edges.length === 1 && calls.edges[0].id === "e" && calls.skipped.some((s) => s.id === "c" && /not a extends or implements/.test(s.why)), "a class diagram draws extends and implements, nothing else");

const run = { engine: "Fixer", title: "main.py", steps: [
  { id: "a", title: "Read", t0: 10, end: 20, ok: true },
  { id: "b", title: "Check", t0: 20, end: 30, ok: false },
  { id: "c", title: "Wait", t0: 30, end: 40, cut: true, ok: null },
  { id: "d", title: "Open", t0: 40 },
  { id: "e", title: "No time" }
] };
const drawn = D.fromRun(run, 50), at = {};
drawn.entities.forEach((e) => { at[e.id] = e; });
ok(drawn.kind === "timeline" && drawn.producer === "Fixer" && at.a.state === "done" && at.a.t1 === 20 && at.b.state === "failed" && at.c.state === "waiting" && at.d.state === "running" && at.d.t1 === 50 && !at.e, "a steps run keeps done, failed, waiting and running");
ok(drawn.limits.some((x) => /e: no start time/.test(x)), "a step with no start is not drawn");
const openRun = D.fromRun({ engine: "Lab", steps: [{ id: "d", title: "Open", t0: 40 }] });
ok(!openRun.entities.length && openRun.limits.some((x) => /still running, no end was given/.test(x)) && !/Date\.now/.test(D.fromRun.toString()), "no clock is read, and an open step is not given an end");
ok(/No step with a start time/.test(D.fromRun({ steps: [] }).limits.join(" ")), "a run with no steps draws nothing");

const work = D.fromWork([{ line: "Reading the file." }, { pct: 40 }, { line: "Painting.", order: 5 }]);
ok(work.kind === "workflow" && work.producer === "media" && work.entities.length === 2 && work.entities[0].order === 0 && work.entities[1].order === 5 && work.entities.every((e) => !("t0" in e)), "work lines keep the order they were written and gain no times");
const wl2 = D.layout(work), wAt2 = {};
wl2.nodes.forEach((n) => { wAt2[n.id] = n; });
ok(wAt2.w0.x < wAt2.w2.x, "an earlier work line sits to the left");
ok(/No work line was written/.test(D.fromWork([]).limits.join(" ")) && D.layout(D.fromWork([])).nodes.length === 0, "an empty work log draws nothing");
ok(JSON.stringify(D.layout(cls)) === JSON.stringify(D.layout(cls)), "the same class facts land in the same places");

let ink = "", usedFont = "";
globalThis.getComputedStyle = function () {
  return { getPropertyValue: function (p) { return p === "--mf-mono" ? "MeridianTest, sans-serif" : ""; }, fontFamily: "nope" };
};
globalThis.document = {
  body: {},
  createElement: function () {
    const ctx = {
      font: "", textBaseline: "", fillStyle: "",
      measureText: function (s) { return { width: Math.max(8, String(s).length * 8) }; },
      fillText: function (s) { ink = s; usedFont = this.font; },
      getImageData: function (x, y, w, h) {
        const data = new Uint8ClampedArray(w * h * 4);
        data[0] = 255; data[3] = 255;
        return { data: data };
      }
    };
    return { getContext: function () { return ctx; } };
  }
};
const letters = D.paint({ schemaVersion: 1, kind: "architecture", entities: [{ id: "a", label: "Čćžšđ" }], relations: [] });
ok(letters.ok && /page canvas/.test(letters.note) && ink === "Čćžšđ" && /MeridianTest/.test(usedFont), "when a canvas exists the diagram's letters are drawn with it, and the note says so", letters.note + " | " + ink);
delete globalThis.document;
delete globalThis.getComputedStyle;

const R = globalThis.MeridianRender;
function marks(n) {
  const ops = [];
  for (let i = 0; i < n; i++) ops.push({ op: "rect", x: 0, y: 0, w: 1, h: 1, fill: [1, 1, 1] });
  return R.render({ w: 8, h: 8, ops: ops });
}
ok(marks(1000).ok && !/Cut to 1024 marks/.test(marks(1000).note), "a thousand marks are drawn");
const overMarks = marks(1100);
ok(/Cut to 1024 marks/.test(overMarks.note) && /Not drawn: rect/.test(overMarks.note), "1100 marks are cut to 1024 and the rest is named", overMarks.note);
const whole = R.render({ w: 1024, h: 1024, ops: [{ op: "rect", x: 0, y: 0, w: 4, h: 4, fill: [3, 3, 3] }] });
const wholeBuf = Buffer.from(whole.png, "base64");
ok(wholeBuf.readUInt32BE(16) === 1024 && wholeBuf.readUInt32BE(20) === 1024 && !/Cut to/.test(whole.note), "a 1024 picture is drawn whole", whole.note);
const anim = R.render({ w: 1024, h: 1024, frames: 30, bg: [1, 1, 1], ops: [{ op: "rect", x: 0, y: 0, w: 2, h: 2, fill: [2, 2, 2] }] });
ok(anim.frames.length === 24 && /Cut to 24 frames so it fits in memory/.test(anim.note), "a long animation is cut by the memory budget, and the note says so", anim.frames.length + " " + anim.note);

/* the diagram view's Share: the painter's picture, as a PNG, through Android's share sheet (front/shell ShareOut) */
{
  const ir = { schemaVersion: 1, kind: "workflow", title: "Fix: calc/add", entities: [{ id: "a", label: "Read" }, { id: "b", label: "Check" }], relations: [{ from: "a", to: "b" }] };
  delete globalThis.MeridianShareOut;
  ok(/Sharing works in the app/.test(D.share(ir)), "without the app's share sheet it says so and shares nothing");
  const sent = [];
  globalThis.MeridianShareOut = { file: (n, m, b) => { sent.push([n, m, b]); return "ok"; } };
  ok(D.share(ir) === "ok" && sent.length === 1 && sent[0][0] === "Fix: calc/add.png" && sent[0][1] === "image/png", "Share sends the picture as a PNG named after the diagram", sent.map((x) => x[0]));
  const png = Buffer.from(sent[0][2], "base64");
  ok(png.slice(1, 4).toString() === "PNG" && png.length > 100, "the file is the painter's PNG");
  ok(D.share({ schemaVersion: 1, kind: "workflow", entities: [], relations: [] }) !== "ok" && sent.length === 1, "an empty diagram is not shared");
  delete globalThis.MeridianShareOut;
}

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
