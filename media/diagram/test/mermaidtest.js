/* Mermaid blocks read into this station's diagram: the examples of Mermaid's own documentation, what each line means, and
   that a block it cannot read is refused with its line, never half drawn.   node tools/check/test_stations.js media/diagram */
"use strict";
const path = require("path"), K = require("../../../tools/check/testkit.js");
globalThis.window = globalThis;
["media/render/web/meridian-render.js", "media/diagram/web/meridian-diagram.js", "media/diagram/web/meridian-mermaid.js"].forEach((f) => require(path.join(K.root, f)));
const D = globalThis.MeridianDiagram, P = globalThis.MeridianMermaid, E = globalThis.MeridianEngines, ex = require("./mermaid-examples.json");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 600) : "")); if (!c) fails++; };
const over = (l) => l.nodes.some((a, i) => l.nodes.some((b, j) => i < j && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h));
for (const k of Object.keys(ex)) {
  if (k[0] === "_") continue;
  const bad = ex[k].map((s) => { const r = P.parse(s); if (!r.ok) return r.why; if (!D.check(r.ir).ok) return "not a diagram"; const l = D.layout(r.ir); return !l.nodes.length ? "nothing" : r.ir.kind !== "timeline" && over(l) ? "boxes cover each other: " + s.slice(0, 80) : D.scene(r.ir).ok ? "" : "not painted"; }).filter(Boolean);
  ok(ex[k].length >= 5 && !bad.length, k + ": " + ex[k].length + " examples of its documentation are drawn, no box over another", bad);
}
const ir = (s) => { const r = P.parse(s); if (!r.ok) throw new Error(r.why); return r.ir; }, lab = (d) => { const n = {}; d.entities.forEach((e) => { n[e.id] = e.label; }); return d.relations.map((r) => n[r.from] + (r.dash ? "..>" : r.plain ? "--" : r.both ? "<->" : "->") + n[r.to] + (r.label ? ":" + r.label : "")).join(" | "); };
let d = ir("flowchart LR\n  a[Draft text] -->|Yes| b{Ready?}; b -- \"no, wait\" --> c((Stop))\n  b -.-> d & e ==> f\n  c --- a\n  subgraph one [Group one]\n    a\n    d\n  end\n  style a fill:#f9f\n  click a \"https://x\"\n  %% a comment");
ok(lab(d) === "Draft text->Ready?:Yes | Ready?->Stop:no, wait | Ready?..>d | Ready?..>e | d->f | e->f | Stop--Draft text", "flowchart: shapes, words on arrows, dotted, chains with &, plain lines", lab(d));
ok(d.dir === "LR" && /Group one: Draft text, d/.test(d.limits.join()), "flowchart: the direction and the groups are kept", d.limits);
d = ir("sequenceDiagram\n  participant A as Alice\n  actor B\n  A->>+B: Hello there\n  loop every minute\n    B-->>-A: Hi\n  end\n  Note over A,B: both\n  A-)A: think");
ok(lab(d) === "Alice->B:Hello there | Alice->Alice:loop: every minute | B..>Alice:Hi | Alice->B:both | Alice->Alice:think", "sequence: names, order, answers, a block and a note", lab(d));
const sl = D.layout(d); ok(sl.frames.length === 1 && sl.notes.length === 1 && sl.edges.every((e, i) => !i || e.y1 > sl.edges[i - 1].y1), "sequence: every message is under the one before; a block and a note are words, not arrows");
d = ir("classDiagram\n  Animal <|-- Duck\n  class Duck {\n    +String beak\n    +swim() void\n  }\n  Shape <|.. Square\n  Car *-- Wheel : has\n  Animal : +int age\n  <<interface>> Shape");
ok(lab(d) === "Duck->Animal:extends | Square..>Shape:implements | Wheel->Car:has" && d.entities.find((e) => e.label === "Duck").fields.join("|") === "+String beak|+swim() void" && d.entities.find((e) => e.label === "Shape").fields[0] === "«interface»", "class: who extends whom, members, an interface", lab(d));
const cl = D.layout(d), y = (n) => cl.nodes.find((x) => x.label === n).y; ok(y("Animal") < y("Duck") && y("Shape") < y("Square"), "class: what is extended stands over what extends it");
d = ir("stateDiagram-v2\n  [*] --> Still\n  Still --> Moving : go\n  Moving --> [*]\n  state \"In the air\" as Air\n  Moving --> Air");
ok(lab(d) === "Start->Still | Still->Moving:go | Moving->End | Moving->In the air", "state: start and end are two, words and names", lab(d));
d = ir("erDiagram\n  CUSTOMER ||--o{ ORDER : places\n  CUSTOMER {\n    string name PK \"the name\"\n  }\n  ORDER }|..|{ ITEM : has");
ok(d.kind === "erd" && lab(d) === "CUSTOMER->ORDER:places, one to zero or more | ORDER..>ITEM:has, one or more to one or more" && d.entities[0].fields[0] === "name: string PK", "ER: how many of each, and the attributes", lab(d));
d = ir("gantt\n  title Plan\n  dateFormat YYYY-MM-DD\n  section One\n  A :a1, 2026-01-01, 3d\n  B :after a1, 2d\n  C :crit, 2026-01-02, 2026-01-05");
const day = 864e5, e0 = d.entities[0].t0; ok(d.entities.map((e) => [(e.t0 - e0) / day, (e.t1 - e0) / day].join("-")).join() === "0-3,3-5,1-4" && d.title === "Plan" && /3 days/.test(JSON.stringify(D.layout(d))), "gantt: lengths, after and dates give the bars", d.entities);
d = ir("mindmap\n  root((Meridian))\n    Core\n      Ports\n    Chat");
ok(lab(d) === "Meridian->Core | Core->Ports | Meridian->Chat", "mindmap: the indent says what hangs on what", lab(d));

[["pie title Pets\n\"Dogs\" : 3", /not drawn here \(pie\)/], ["flowchart TD\n  A --> B\n  A --> ", /^Line 3/], ["flowchart TD\n A[open --> B", /^Line 2/], ["sequenceDiagram\n A->>B: x\n loop y\n B->>A: z", /not closed/], ["gantt\n A : after nobody, 3d", /no task nobody/], ["", /empty/]].forEach(([s, rx]) => {
  const r = P.parse(s); ok(!r.ok && rx.test(r.why) && !r.ir, "refused with its reason: " + s.split("\n")[0].slice(0, 20) + "… " + r.why, r);
});

/* what this station writes as Mermaid it can read again */
const lad = { schemaVersion: 1, kind: "workflow", title: "x", entities: [{ id: "a", label: "Say \"hi\"" }, { id: "b", label: "B [1]" }], relations: [{ from: "a", to: "b", label: "then" }] }, back = P.parse(D.mermaid(lad));
ok(back.ok && lab(back.ir) === 'Say "hi"->B [1]:then', "a diagram copied as Mermaid text reads back the same", D.mermaid(lad));
const run = D.mermaid({ schemaVersion: 1, kind: "timeline", title: "Run: 1", entities: [{ id: "a", label: "Read, then: go", t0: 5000, t1: 6000, state: "done" }, { id: "b", label: "Check", t0: 6000, t1: 9000, state: "failed" }], relations: [] }), rb = P.parse(run);
ok(rb.ok && rb.ir.entities.map((e) => e.t1 - e.t0).join() === "1000,3000", "a run's times copied as a gantt read back the same", run);

(async () => {
  let r = await E.ask("media", "diagram", { mermaid: "flowchart TD\n A-->B" }, { from: "test" });
  ok(r.state === "done" && r.output.boxes === 2 && /A → B/.test(r.output.text) && /^flowchart/.test(r.output.mermaid) && r.output.shown === false, "media.diagram answers a Mermaid block with its words and boxes", r);
  r = await E.ask("media", "diagram", { mermaid: "pie\n x" }, {}); ok(r.state === "failed" && /not drawn here/.test(r.why), "and says why it cannot", r);
  r = await E.ask("media", "diagram", {}, {}); ok(r.state === "failed" && /nothing to draw/.test(r.why), "with nothing in hand nothing is drawn");
  /* in Chat: a block of an answer is drawn, one that cannot be read stays text with the reason, one still being written is code */
  const a = K.app("chat"), md = (s) => a.run("md(" + JSON.stringify(s) + ")");
  ok(/class="mdg-in"/.test(md("x\n```mermaid\nflowchart TD\n A-->B\n```\ny")) && /<details><summary>Source/.test(md("x\n```mermaid\nflowchart TD\n A-->B\n```\ny")), "Chat draws a mermaid block of an answer, with its source under it");
  ok(/Shown as text: This kind/.test(md("```mermaid\npie\n x\n```")) && !/mdg-in/.test(md("```mermaid\npie\n x\n```")), "a block it cannot read stays text, with the reason");
  ok(!/mdg-in/.test(md("```mermaid\nflowchart TD\n A-->B")) && /<pre>/.test(md("```mermaid\nflowchart TD\n A-->B")), "a block that is still being written is code");
  ok(!/<img|onerror=/.test(md("```mermaid\nflowchart TD\n A[\"<img src=x onerror=alert(1)>\"]-->B\n```").replace(/data-(mmd|copy)="[^"]*"|<pre>[\s\S]*?<\/pre>/g, "")), "nothing of a block runs as HTML");
  ok(/data-mmd=/.test(md("```mermaid\nflowchart TD\n A-->B\n```")), "a tap opens it on the whole page");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
