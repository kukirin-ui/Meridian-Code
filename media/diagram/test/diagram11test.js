/* Part 5: Mermaid subgraph frames (nested) and tall diagram multi-page splitting (> 2048 px). */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

let pass = 0, fail = 0;
function ok(c, name, detail) {
  if (c) pass++;
  else { fail++; console.error("FAIL:", name, detail || ""); }
}

const root = path.resolve(__dirname, "../../..");
const shared = [], sheets = [];
const sandbox = {
  console, setTimeout, clearTimeout, Math, Date, JSON, Array, Object, String, Number, Boolean, RegExp, Error, Promise,
  btoa: (s) => Buffer.from(s, "binary").toString("base64"),
  unescape, encodeURIComponent,
  MeridianShareOut: {
    file: (name, mime, b64) => { shared.push({ name, mime, len: b64.length }); return "ok"; },
    files: (title, mime, parts) => { sheets.push({ title, mime, parts: JSON.parse(parts) }); return "ok"; },
    text: (name, t) => { shared.push({ name, mime: "text/plain", len: t.length }); return "ok"; }
  }
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
for (const rel of [
  "media/render/web/meridian-render.js",
  "media/diagram/web/meridian-diagram.js",
  "media/diagram/web/meridian-mermaid.js"
]) {
  vm.runInContext(fs.readFileSync(path.join(root, rel), "utf8"), sandbox, { filename: rel });
}
const D = sandbox.MeridianDiagram;
const M = sandbox.MeridianMermaid;

/* 1. Nested Mermaid subgraph: framed boxes, no non-member inside, no arrow label under group title */
const nestedSrc = [
  "flowchart TD",
  "  ext[External Caller]",
  "  subgraph outer [Outer Pipeline]",
  "    entry[Entry Gate]",
  "    subgraph inner [Inner Worker]",
  "      w1[Decode Input]",
  "      w2[Run Model]",
  "      w1 -->|tokens| w2",
  "    end",
  "    entry -->|dispatch| w1",
  "  end",
  "  ext -->|request| entry",
  "  w2 -->|reply| out[Response Sink]"
].join("\n");

const parsed = M.parse(nestedSrc);
ok(parsed.ok, "nested subgraph parses cleanly", parsed.why);
const ir = parsed.ir;
ok(Array.isArray(ir.groups) && ir.groups.length === 2, "IR records outer and inner groups", JSON.stringify(ir.groups));
const outerG = ir.groups.find((g) => g.key === "outer");
const innerG = ir.groups.find((g) => g.key === "inner");
ok(outerG && innerG && innerG.parent === outerG.id && innerG.depth === 1 && outerG.depth === 0, "inner group links to outer parent with depth 1");

const lay = D.layout(ir);
ok(lay && Array.isArray(lay.groups) && lay.groups.length === 2, "layout emits 2 framed group boxes");
const fgOuter = lay.groups.find((g) => g.key === "outer");
const fgInner = lay.groups.find((g) => g.key === "inner");
ok(fgInner.x > fgOuter.x && fgInner.y > fgOuter.y + 20 && fgInner.x + fgInner.w < fgOuter.x + fgOuter.w && fgInner.y + fgInner.h < fgOuter.y + fgOuter.h,
  "inner group frame lies strictly inside outer group frame", JSON.stringify({ fgOuter, fgInner }));

/* every member lies inside its frame (below title); no non-member overlaps any frame */
function overlaps(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}
for (const g of lay.groups) {
  const memSet = new Set(g.members);
  for (const nd of lay.nodes) {
    if (memSet.has(nd.id)) {
      const inside = nd.x >= g.x && nd.x + nd.w <= g.x + g.w && nd.y >= g.y + (g.titleH || 24) && nd.y + nd.h <= g.y + g.h;
      ok(inside, "member " + nd.label + " is inside group " + g.title, JSON.stringify({ nd, g }));
    } else {
      ok(!overlaps(nd, g), "non-member " + nd.label + " does NOT lie inside group " + g.title, JSON.stringify({ nd, g }));
    }
  }
}

/* no arrow label overlaps any group title strip */
const htmlStr = D.html(ir);
ok(htmlStr.includes("mdg-grp") && htmlStr.includes("Outer Pipeline") && htmlStr.includes("Inner Worker"), "HTML renders group frames and titles");
const nestedScene = D.scene(ir);
/* verify arrow label ops do not overlap any group title strip */
const labelTexts = new Set(["request", "dispatch", "tokens", "reply"]);
const arrowOps = nestedScene.scene.ops.filter((o) => o.op === "text" && labelTexts.has(o.text));
ok(arrowOps.length === 4, "all 4 arrow labels are drawn in scene", arrowOps.length);
for (const op of arrowOps) {
  for (const g of lay.groups) {
    const gx1 = 10 + g.x, gx2 = 10 + g.x + g.w, gy1 = 10 + g.y, gy2 = 10 + g.y + (g.titleH || 26);
    const ox1 = op.x, ox2 = op.x + op.text.length * 7, oy1 = op.y, oy2 = op.y + 16;
    const hit = ox1 < gx2 && ox2 > gx1 && oy1 < gy2 && oy2 > gy1;
    ok(!hit, "arrow label '" + op.text + "' does not overlap group title '" + g.title + "'", JSON.stringify({ op, g }));
  }
}
ok(nestedScene.ok && nestedScene.scene.ops.some((o) => o.op === "text" && o.text === "Outer Pipeline") && nestedScene.scene.ops.some((o) => o.op === "text" && o.text === "Inner Worker"),
  "PNG/SVG scene draws both group titles");

/* 2. Tall 120-step diagram (> 2048 px): splits cleanly between boxes, <= 2048 px a side, "X of N" on each page, one page painted at a time */
const tallIr = { schemaVersion: 1, kind: "architecture", title: "120-Step Run", entities: [], relations: [] };
for (let i = 0; i < 120; i++) {
  tallIr.entities.push({ id: "s" + i, label: "Step " + (i + 1) + " work" });
  if (i > 0) tallIr.relations.push({ from: "s" + (i - 1), to: "s" + i });
}
const tallLay = D.layout(tallIr);
const tallPages = D.scenes(tallIr, { scale: 1 });
ok(tallPages.ok && tallPages.pages.length >= 2, "120-step diagram splits into multiple pages", tallPages.pages.length);
for (let i = 0; i < tallPages.pages.length; i++) {
  const pg = tallPages.pages[i];
  const label = (i + 1) + " of " + tallPages.pages.length;
  ok(pg.scene.w <= 2048 && pg.scene.h <= 2048, "page " + (i + 1) + " fits within 2048x2048", pg.scene.w + "x" + pg.scene.h);
  ok(pg.scene.ops.some((o) => o.op === "text" && o.text === label), "page " + (i + 1) + " carries '" + label + "'", label);
  /* check cut line does not slice any box in half */
  if (i < tallPages.pages.length - 1) {
    const cutY = pg.y1;
    const sliced = tallLay.nodes.filter((nd) => nd.y < cutY && nd.y + nd.h > cutY);
    ok(sliced.length === 0, "cut at y=" + cutY + " does not slice any box", sliced.length);
  }
}

/* paintPages paints one page at a time */
let streamed = 0;
const pp = D.paintPages(tallIr, { scale: 1 }, (pic, idx, total) => {
  streamed++;
  ok(pic.ok && pic.png.slice(0, 8) === "iVBORw0K" && pic.page === idx + 1 && pic.total === total, "streamed page " + (idx + 1) + " is a valid PNG");
});
ok(pp.ok && streamed === tallPages.pages.length && pp.pages.length === 0, "paintPages streams one page at a time without retaining all buffers", streamed);

/* share() on tall diagram shares each page as "(k of N).png" */
shared.length = 0;
const tallPages2x = D.scenes(tallIr, { scale: 2 });
const shTall = D.share(tallIr, "1");
const names = sheets.length ? sheets[0].parts.map((x) => x.name) : [], N = tallPages2x.pages.length;
ok(shTall === "ok" && shared.length === 0 && sheets.length === 1 && names.length === N && names[0].endsWith(" 1 of " + N + ".png") && names[N - 1].endsWith(" " + N + " of " + N + ".png") && sheets[0].parts.every((x) => x.b64.length > 100),
  "all pages of a tall diagram go out in one share sheet, numbered", JSON.stringify({ names, sheets: sheets.length, single: shared.length }));

/* 3. Small 5-step diagram (<= 2048 px): stays ONE picture, no "1 of 1" footer */
const smallIr = { schemaVersion: 1, kind: "architecture", title: "5-Step Run", entities: [], relations: [] };
for (let i = 0; i < 5; i++) {
  smallIr.entities.push({ id: "k" + i, label: "Step " + (i + 1) });
  if (i > 0) smallIr.relations.push({ from: "k" + (i - 1), to: "k" + i });
}
const smallPages = D.scenes(smallIr, { scale: 1 });
ok(smallPages.ok && smallPages.pages.length === 1, "5-step diagram stays 1 page", smallPages.pages.length);
ok(!smallPages.pages[0].scene.ops.some((o) => o.op === "text" && /\bof\b/.test(o.text)), "1-page diagram has no '1 of 1' label");
shared.length = 0;
const shSmall = D.share(smallIr, "1");
ok(shSmall === "ok" && shared.length === 1 && shared[0].name === "5-Step Run.png", "share() on 5-step diagram sends one plain PNG", JSON.stringify(shared));

/* 6. An arrow's words are never over a box, a title or another arrow's words, on the page and in the picture */
const busy = M.parse(["flowchart TD", " o[Owner] -->|asks for a fix| w", " subgraph core[Meridian Core]", "  w[Work service] --> g{Memory free?}", "  subgraph eng[Repair engine]", "   t[Template repair] -->|not fixed| m[Local model]", "   m --> x[Sandbox run]", "   x -->|fails| m", "  end", "  g -->|yes| t", " end", " g -->|no| q[Waits]", " x -->|passes| l[(Card)]", " l --> o"].join("\n")).ir;
const bl = D.layout(busy), sc = D.scene(busy).scene, M0 = 10;
const lab = ["asks for a fix", "not fixed", "fails", "yes", "no", "passes"].map((t) => sc.ops.filter((o) => o.op === "text" && o.text === t)[0]);
const box = (o) => [o.x - M0, o.y - M0, o.x - M0 + o.text.length * 4, o.y - M0 + 12], hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
ok(lab.every(Boolean), "every arrow's words are in the picture");
ok(lab.every((o) => !bl.nodes.some((n) => hit(box(o), [n.x, n.y, n.x + n.w, n.y + n.h]))), "no words over a box");
ok(lab.every((o) => !bl.groups.some((g) => hit(box(o), [g.x, g.y, g.x + g.w, g.y + g.titleH]))), "no words over a group's title");
ok(lab.every((o, i) => lab.every((p, k) => i === k || !hit(box(o), box(p)))), "no words over other words");

console.log("diagram11test:", pass, "passed,", fail, "failed");
process.exit(fail ? 1 : 0);
