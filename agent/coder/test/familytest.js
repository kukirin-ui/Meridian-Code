/* The Coder and Media together on the family's real page modules (meridian-jobs, meridian-struct, meridian-render,
   meridian-media, meridian-coder), with only Core and Termux stood in: Core answers model jobs by name the way its
   WorkService does (the answer on tlm.work.parallel), Termux is a real shell. Nothing here is the tests' own env: the
   Coder runs with the page's env, so this checks the wiring itself: the job names, the 64k ceiling and the model's
   context from Chat's engine record, the family's Ochiai, the outcome and the card going to Core, Media's repair round
   through the same Core job.   node tools/check/test_stations.js agent/coder */
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), cp = require("child_process");
globalThis.window = globalThis;
require(path.join(__dirname, "..", "..", "..", "kernel", "clock", "web", "meridian-clock.js"));
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(typeof x === "string" ? x : JSON.stringify(x)).slice(0, 700) : "")); if (!c) fails++; };
const R = (p) => path.join(__dirname, "..", "..", "..", p);

/* ---------------------------------------------------------------- Core, stood in at its boundary */
const bus = {}, jobs = [], outcomes = [], cards = [], subs = {};
function put(port, key, data) { (bus[port] = bus[port] || {})[key] = { data: data }; (subs[port] || []).forEach((f) => f()); }
const replies = { agent: [], judge: [], media: [] };
globalThis.MeridianBus = {
  read: (port, key) => (key === undefined ? (bus[port] || {})._ : (bus[port] || {})[key]) || null,
  subscribe: (port, f) => { (subs[port] = subs[port] || []).push(f); return () => {}; }, me: () => "parallel"
};
bus["prm.engine"] = { _: { data: { url: "http://127.0.0.1:8080", name: "MiniCPM5-15B-A2.5B-Q4_K_M.gguf", ctx: 16384, helper: { url: "http://127.0.0.1:8081", ctx: 8192 } } } };
globalThis.MeridianWork = {
  available: () => "1", app: () => "parallel", cancel: () => "ok",
  start: (kind, id, reqJson) => {
    const req = JSON.parse(reqJson); jobs.push({ kind, id, req });
    if (kind === "termux") { let r; try { r = { text: cp.execSync(req.script, { shell: "/bin/sh", env: Object.assign({}, process.env, { HOME: home }), encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }), code: 0 }; } catch (e) { r = { text: String(e.stdout || ""), err: String(e.stderr || ""), code: e.status || 1 }; } put("tlm.work.parallel", id, Object.assign({ state: "done" }, r)); return "ok"; }
    if (kind !== "http" || req.url) { setTimeout(() => put("tlm.work.parallel", id, { state: "error", err: "the stand-in Core answers model jobs only" }), 5); return "ok"; }
    const body = JSON.parse(req.body), port = { agent: 8080, judge: 8082, media: 8080 }[req.job] || 0;
    let text = "";
    if (req.job === "agent" && /You plan coding work/.test(body.messages[0].content)) text = "1. Look where the tests point\n2. Fix it\n3. Check";
    else if (req.job === "agent" && /^You fix code\./.test(body.messages[0].content)) text = "no patch in the script";   /* 1d's samples: the loop does the work here */
    else text = (replies[req.job] || []).shift() || (req.job === "judge" ? "OK" : "TOOL: finish\nSUMMARY: out of script");
    setTimeout(() => put("tlm.work.parallel", id, { state: "done", code: 200, route: { job: req.job, port: port }, text: JSON.stringify({ choices: [{ message: { content: "<think>working</think>" + text } }] }) }), 10);
    return "ok";
  }
};
require(R("kernel/page/web/meridian-page.js"));
const finds = [];
globalThis.MeridianEngines.answer("knowledge", "find", (q) => finds.push(q) && ({ verdict: "found", used: ["K-1"], text: "CARD K-1 [VERIFIED] off-by-one: compare with <, not <=", cards: [{ id: "K-1", title: "Off by one", status: "verified", from: "library" }] }));
globalThis.MeridianEngines.answer("knowledge", "keep", (i) => { if (i.card) cards.push(Object.assign({ said: i.evidence }, i.card)); return { verdict: "kept", id: i.card ? "L-" + cards.length : "F-1" }; });
globalThis.MeridianEngines.answer("knowledge", "outcome", (o) => { outcomes.push(o); return { verdict: "kept" }; });

/* Termux: Core's own jobs, run by a real shell with its own home folder (MeridianWork above) */
const home = fs.mkdtempSync(path.join(os.tmpdir(), "family-"));

/* ---------------------------------------------------------------- the family's real page modules */
["phone/termux-jobs/web/meridian-jobs.js", "library/search/web/meridian-struct.js", "media/render/web/meridian-render.js", "media/stage/web/meridian-media.js", "kernel/model-tools/web/meridian-tools.js", "agent/coder/web/meridian-coder.js"].forEach((f) => require(R(f)));
const C = globalThis.MeridianCoder, M = globalThis.MeridianMedia, J = globalThis.MeridianJobs;

(async function () {
  /* a project with an off-by-one: the last item is never counted */
  const proj = path.join(home, "projects", "count"); fs.mkdirSync(proj, { recursive: true });
  fs.writeFileSync(path.join(proj, "count.py"), "def total(xs):\n    s = 0\n    for i in range(len(xs) - 1):\n        s += xs[i]\n    return s\n\n\ndef biggest(xs):\n    return max(xs)\n");
  fs.writeFileSync(path.join(proj, "test_count.py"), "import count\n\ndef test_total():\n    assert count.total([1, 2, 3]) == 6\n\ndef test_one():\n    assert count.total([5]) == 5\n\ndef test_biggest():\n    assert count.biggest([1, 9, 3]) == 9\n");
  fs.writeFileSync(path.join(proj, "MERIDIAN.md"), "# count\nCheck: python3 -c \"import test_count as t; t.test_total(); t.test_one(); t.test_biggest()\" && echo PASS\n");
  replies.agent.push("TOOL: read\nPATH: count.py",
    "TOOL: edit\nPATH: count.py\n<<<<<<< SEARCH\n    for i in range(len(xs) - 1):\n=======\n    for i in range(len(xs)):\n>>>>>>> REPLACE",
    "TOOL: finish\nSUMMARY: the loop now counts the last item");
  const s = C.session({ root: "~/projects/count", task: "total() misses the last item", mode: "all" });   /* the page's own env */
  const st = await s.start();
  const first = s._msgs()[1].content, agentJobs = jobs.filter((j) => j.req.job === "agent");
  ok(st.status === "done", "the Coder finished on the page's own wiring", st.note + " | " + st.log.map((l) => l.title).join(" / "));
  ok(fs.readFileSync(path.join(proj, "count.py"), "utf8").includes("range(len(xs)):"), "the file is fixed in the project folder");
  ok(/WHERE THE FAILING TESTS POINT:\nOchiai, from 2 failing and 1 passing tests[\s\S]*\ncount\.py:4  1\.00  s \+= xs\[i\]/.test(first) || /count\.py:3  1\.00/.test(first), "the family's Ochiai ranked the loop first, before the model read anything", (first.match(/WHERE[\s\S]{0,420}/) || [""])[0]);
  ok(/CARD K-1 \[VERIFIED\] off-by-one/.test(first), "Core's card text went to the model");
  ok(agentJobs.length >= 3 && agentJobs.every((j) => !j.req.url && j.req.path === "/v1/chat/completions"), "every model call is a Core job by name (agent), never a port");
  ok(finds[0].chars === 3000 && finds[0].career === 3 && finds.slice(1).every((f) => f.proven && f.proven.cards === 12 && f.proven.lang === "python" && f.q === undefined), "the page's own wiring asks the Knowledge engine for the cards, inside the room they get", finds);
  ok(outcomes.filter((o) => o.cards).map((o) => o.cards.join() + "=" + o.reward).join() === "K-1=1", "and tells it once that the card in the prompt helped", outcomes);
  const turn = JSON.parse(agentJobs.filter((j) => JSON.parse(j.req.body).messages.length > 2)[0].req.body);
  ok(turn.max_tokens > 8000 && turn.max_tokens < 16384 && turn.max_tokens <= J.ANSWER && turn.grammar, "a turn asks for what Chat's 16k context leaves (under the family's 64k ceiling), with the grammar", turn.max_tokens);
  ok(jobs.some((j) => j.req.job === "judge") && st.review === "OK", "the second model reviewed through Core (judge)");
  ok(outcomes.some((o) => o.action === "coder:run" && o.reward === 1) && cards.length === 1 && cards[0].category === "code" && /passed/.test(cards[0].said) && st.card === "L-1", "the outcome and the proven card went to Core's own paths", { outcomes, cards: cards.length });
  ok(!/<think>/.test(JSON.stringify(s._msgs())), "the model's thinking never reaches the conversation (MeridianJobs.words)");

  /* Media, on the same Core: a scene the renderer refuses goes back once, through the same job */
  replies.media.push("SCENE:\n{\"w\":48,\"h\":48,\"bg\":[0,0,0],\"ops\":[{\"op\":\"glow\",\"x\":10,\"y\":10}]}\nCODE:\n/* sun */\nDRAW:\nNONE",
    "SCENE:\n{\"w\":48,\"h\":48,\"bg\":[0,0,0],\"ops\":[{\"op\":\"disc\",\"x\":24,\"y\":20,\"r\":9,\"fill\":[250,200,40]}]}\nCODE:\n/* sun */\nDRAW:\nNONE");
  const before = jobs.length;
  const r = await M.solve("image", "a yellow sun", {});
  const mediaJobs = jobs.slice(before).filter((j) => j.req.job === "media");
  ok(r.ok && r.rendered && mediaJobs.length === 2, "Media asked Core's media job, the renderer refused the first scene, the second was painted", { steps: r.steps && r.steps.map((x) => x.name), n: mediaJobs.length });
  ok(JSON.parse(mediaJobs[0].req.body).max_tokens === J.ANSWER && /Skipped: glow/.test(JSON.parse(mediaJobs[1].req.body).messages[1].content), "Media asks with the family ceiling, and the repair carries the renderer's own words");
  ok(r.work.some((w) => /Tool: run\.model, job media/.test(w.line)) && r.work[r.work.length - 1].pct === 100, "Media writes which tool it used, step by step, to 100 %");
  const mk = M.make("image", "red circle");
  ok(mk.ok && mk.png && M.make("image", "red circle").png === mk.png, "the stage's own marks come from the one renderer, the same words the same picture");

  /* without Core: both say so instead of guessing */
  const save = globalThis.MeridianWork; globalThis.MeridianWork = { available: () => "0", start: () => "", cancel: () => "" };
  const s2 = C.session({ root: "~/projects/count", task: "x", mode: "all" }); await s2.start();
  ok(s2.state.status === "failed" && /Meridian Core is needed/.test(s2.state.note), "the Coder without Core: it stops and says Core is needed", s2.state.note);
  globalThis.MeridianWork = save;

  fs.rmSync(home, { recursive: true, force: true });
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL threw " + (e && e.stack || e)); process.exit(1); });
