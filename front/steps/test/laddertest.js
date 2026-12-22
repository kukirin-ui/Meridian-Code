/* The run as its branches (the sheet's Diagram button, "Steps"): what the Fixer and the Auto feed really write becomes the
   ladder (templates, debugger, Reasoner, each seat), a failed try says why, the one that passed is marked, a run that is a
   part of another is drawn in it, work that went to another engine shows it, and a quiet run stays off the pill.
   node tools/check/test_stations.js front/steps */
"use strict";
const path = require("path"), fs = require("fs");
const ROOT = path.join(__dirname, "..", "..", "..");
globalThis.window = globalThis;
["kernel/clock/web/meridian-clock.js", "kernel/page/web/meridian-page.js", "media/render/web/meridian-render.js", "media/diagram/web/meridian-diagram.js", "front/steps/web/meridian-steps.js"].forEach((f) => require(path.join(ROOT, f)));
const S = globalThis.MeridianSteps, D = globalThis.MeridianDiagram, E = globalThis.MeridianEngines;
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 700) : "")); if (!c) fails++; };
const of = (ir, id) => ir.entities.find((e) => e.id === id), label = (ir, t) => ir.entities.find((e) => e.label === t);

/* a run as the ladder writes it: titles and details in the engine's own words, times given */
let t = 1000;
const step = (title, kind, ms, okay, detail, more) => { const s = Object.assign({ id: "s" + t, kind, title, detail: detail || "", t0: t, end: ms == null ? 0 : t + ms, ok: ms == null ? null : okay !== false }, more || {}); t += (ms || 0) + 100; return s; };
const run = { id: "r", engine: "Auto feed", title: "Case py-1 (python)", t0: 1000, end: 0, ok: null, steps: [
  step("Template: swap < for <=", "tool", 800, false, "stdout differs from the expected output at line 3\nexpected: 15\ngot:      21"),
  step("Template: range(n) to range(n + 1)", "tool", 700, false, "IndexError: list index out of range"),
  step("debugger: The debugger runs the program", "note", 0, true),
  step("line: Loading model seat 1 (other seats are stopped first only when memory is short)", "note", 0, true),
  step("Model: Core's job fixer", "model", 9000, true, "Port 8080. Answered in 9 s."),
  step("Fix by fixer", "model", 0, true, "Changed line 12"),
  step("Model: Core's job fixer", "model", 8000, true),
  step("Fix by fixer", "model", 0, false, "No answer in time"),
  step("line: Loading model seat 2", "note", 0, true),
  step("Model: Core's job helper", "model", null)] };
let ir = D.fromLadder(run, t + 5000, {});
ok(D.check(ir).ok && ir.entities.filter((e) => !e.depth).map((e) => e.label).join(" | ") === "Case py-1 (python) | Templates | Debugger | Model seat 1 | Model seat 2", "the stages are the spine, in the order they came", ir.entities.filter((e) => !e.depth).map((e) => e.label));
const tpl = label(ir, "swap < for <=");
ok(tpl.state === "failed" && tpl.parent === label(ir, "Templates").id && /did not pass · 800 ms/.test(tpl.sub[0].s) && /stdout differs/.test(tpl.sub[1].s) && /got: +21/.test(tpl.detail.words), "a template that failed hangs on its stage with its time and the Sandbox's reason; the panel has all of it", tpl);
const patches = ir.entities.filter((e) => e.label === "Patch");
ok(patches[0].state === "failed" && /did not pass/.test(patches[0].sub[0].s) && patches[1].state === "failed" && /no change/.test(patches[1].sub[0].s), "a patch the ladder went on after did not pass; no change is said as no change", patches.map((p) => p.sub[0].s));
const seat2 = ir.entities[ir.entities.length - 1];
ok(seat2.state === "running" && /working now · 5\.\d s…/.test(seat2.sub[0].s) && seat2.tag === "→ Models" && !label(ir, "end"), "the step that works now is running, and the call that left the engine says where it went", seat2);
ok(ir.entities.every((e) => !e.win), "nothing has passed yet, so nothing is marked as passed");

run.steps[run.steps.length - 1].end = t + 6000; run.steps[run.steps.length - 1].ok = true; t += 7000;
run.steps.push(step("Fix by helper", "model", 0, true, "Changed line 13", { diff: "-a\n+b", cards: ["py-slice"] }));
ir = D.fromLadder(run, t, {});
ok(ir.entities[ir.entities.length - 1].state === "running" && /being checked/.test(ir.entities[ir.entities.length - 1].sub[0].s), "a patch nothing came after is still being checked, not passed");
run.end = t + 900; run.ok = true; run.summary = "Fixed: the Sandbox passed it";
ir = D.fromLadder(run, t + 90000, {});
const win = ir.entities.filter((e) => e.win), end = ir.entities[ir.entities.length - 1];
ok(win.map((e) => e.label).join(",") === "Model seat 2,Patch" && win[1].detail.diff === "-a\n+b" && win[1].detail.cards[0] === "py-slice" && end.via === "win" && end.state === "done", "the last patch of a run that ended well is the one that passed, with its change and its card", win.map((e) => e.label));
const lay = D.layout(ir);
ok(lay.edges.some((e) => e.state === "win" && e.to === "end") && lay.edges.some((e) => e.state === "win" && e.to === win[1].id) && lay.nodes.every((n) => n.x + n.w <= 372), "the way that worked is marked to the end, and nothing is wider than a phone");
run.ok = false; run.summary = "Not fixed";
ir = D.fromLadder(run, t, {});
ok(!ir.entities.some((e) => e.win) && ir.entities[ir.entities.length - 1].state === "failed", "a run that ended badly has no winner");
run.steps[5].judged = true;
ok(D.fromLadder(run, t, {}).entities.filter((e) => e.label === "Patch")[0].state === "done", "a verdict the step recorded is used before anything is read from the order");

/* the stages the Auto feed writes are the stages the ladder knows */
const feed = fs.readFileSync(path.join(ROOT, "fixer/autofeed/web/meridian-autofeed.js"), "utf8"), stages = new Set([...feed.matchAll(/emit\("try", \{[^}]*?stage: "([a-z]+)"/g)].map((m) => m[1]));
const lost = [...stages].filter((g) => D.fromLadder({ engine: "Auto feed", t0: 1, steps: [{ id: "a", kind: "note", title: g + ": x", t0: 1, end: 2, ok: true }] }, 3, {}).entities[1].label === g + ": x");
ok(stages.size >= 7 && !lost.length, "every stage the Auto feed names has its place on the ladder", lost);
ok(/r\.note\(d\.pattern \? "Template: "/.test(feed) && /lane: seat\[d\.by\]/.test(feed) && /judged: !!d\.pass, undone: !d\.pass/.test(feed), "the Auto feed still writes a template and a fix the way they are read here");

/* a long stage shows its last tries and the rest on a tap */
const many = { id: "m", engine: "Auto feed", title: "x", t0: 1, end: 0, steps: [] };
for (let i = 0; i < 40; i++) many.steps.push({ id: "k" + i, kind: "tool", title: "Template: t" + i, detail: "", t0: 1 + i, end: 30 + i, ok: false });
ir = D.fromLadder(many, 100, {});
const more = ir.entities.find((e) => e.more);
ok(ir.entities.length < 12 && more && more.label === "34 before" && /34 did not work/.test(more.sub[0].s) && D.fromLadder(many, 100, { open: { [more.more]: 1 } }).entities.filter((e) => e.depth).length === 40, "a stage of forty tries shows the last six; the others open", ir.entities.length);

/* the words and the Mermaid text of a run */
run.steps[5].judged = undefined; run.ok = true;
const words = D.text(D.fromLadder(run, t, {})), mm = D.mermaid(D.fromLadder(run, t, {}));
ok(/- Templates \(2 steps · 2 did not work/.test(words) && /\n {2}- swap < for <= \(did not pass/.test(words), "the text form has every step with its state, moved in under its stage", words.slice(0, 300));
ok(/^flowchart TD\n/.test(mm) && /==>/.test(mm) && !/[^#]"[^"\n]*"[^"\n]*"\]/.test(mm.split("\n")[2]), "and it can be copied as a Mermaid flowchart");

/* on the sheet: parts of a run, quiet runs, engines asked */
const feedRun = S.begin("Auto feed", "Case 1"), first = feedRun.step("note", "fixer: Model seat 1 tries", "");
const part = S.begin("Fixer", "Fix main.py", { parent: feedRun.id });
ok(S.current() && S.current().id === part.id, "while a part works, the part is the run that works, so its model calls are recorded and not lost");
part.note("Candidate 1 at temperature 0.15: a change", "", true, "model"); part.end(true, "");
ok(S.current().id === feedRun.id && S.runs().find((r) => r.id === part.id).parent === feedRun.id, "then the run itself again");
feedRun.end(true, "");
const own = S.begin("Fixer", "Your code").holds("Fixer"), inside = S.begin("Fixer", "Fix main.py"), lab = S.begin("Lab", "x");
ok(S.runs().find((r) => r.id === inside.id).parent === own.id && !S.runs().find((r) => r.id === lab.id).parent, "a run that holds an engine takes its next run as a part; another engine's run is its own");
inside.end(true, ""); lab.end(true, ""); own.end(true, "");
const said = []; S.listen((w, r) => said.push(w + ":" + r.engine));
const quiet = S.begin("Chat", "hello", { quiet: true });
ok(S.current().id === quiet.id && !said.length, "a quiet run is on the sheet and takes its calls, and is not told to the family's log");
const loud = S.begin("Coder", "x"); ok(S.current().id === loud.id, "with other work on, the other work is the one that works"); loud.end(true, "");
for (let i = 0; i < 8; i++) S.begin("Chat", "m" + i, { quiet: true }).end(true, "");
ok(S.runs().filter((r) => r.quiet).length <= 5 && S.runs().some((r) => r.engine === "Fixer"), "quiet runs do not push the other work off the sheet", S.runs().map((r) => r.engine));
quiet.end(true, "");

(async () => {
  E.answer("knowledge", "find", () => new Promise((r) => setTimeout(() => r({}), 20)));
  E.answer("models", "choose", () => Promise.reject(new Error("no model is running")));
  const r = S.begin("Coder", "crossing");
  await E.ask("knowledge", "find", { secret: 1 }, { from: "coder" }); await E.ask("models", "choose", {}, { from: "coder" }); await E.ask("models", "outcome", {}, { from: "coder" });
  const st = S.runs().find((x) => x.id === r.id).steps;
  ok(st.length === 2 && st[0].engine === "knowledge" && st[0].ok === true && !/secret/.test(JSON.stringify(st)) && st[1].ok === false && /no model is running/.test(st[1].detail), "an engine that is asked is a step of the run, with its reason when it failed and never what was asked", st);
  const w = S.work("Models", "Start the model", "tool", { engine: "models" }); w.end(false, "It did not start.\nmore", "");
  const wr = S.runs().find((x) => x.engine === "Models");
  ok(wr.ok === false && wr.summary === "It did not start." && wr.steps[0].engine === "models" && wr.steps[0].ok === false, "one piece of work is a run of one step", wr);
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
