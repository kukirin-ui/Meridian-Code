/* Aurora in conversation (meridian-aurora.js, meridian-room.js): a question about any station is answered from that
   station's own words, not guessed; a short station name (Hub, Fit, Pdf) is an everyday word unless the question is about
   it; her model gets the conversation so far and is told to follow it, to talk warmly, to answer at length when needed,
   and to say plainly when it does not know, never inventing a feature.   node tools/check/test_stations.js voice/aurora */
"use strict";
const K = require("../../../tools/check/testkit.js"), fs = require("fs"), path = require("path");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 600) : "")); if (!c) fails++; };
(async function () {
  const a = K.app("parallel");
  const parts = JSON.parse(a.run("JSON.stringify(MeridianRoom.parts())"));
  const missed = parts.filter((p) => { const r = JSON.parse(a.run("JSON.stringify(MeridianRoom.about(" + JSON.stringify("what is the " + p.name + " station?") + "))") || "null"); return !r || r.text.indexOf(p.manual) < 0; });
  ok(parts.length > 150 && !missed.length, "every station (" + parts.length + ") is answered from its own words when asked about by name", missed.map((p) => p.id).join(", "));
  const sb = JSON.parse(a.run("JSON.stringify(MeridianRoom.about('what is the Sandbox?'))"));
  ok(sb && /^Sandbox: /.test(sb.text) && sb.text.indexOf(parts.filter((p) => p.id === "fixer/sandbox")[0].manual) >= 0, "\"What is the Sandbox?\" is the Sandbox station's own words");
  const kt = JSON.parse(a.run("JSON.stringify(MeridianRoom.about('how does the Knowledge Tree work?'))"));
  ok(kt && kt.text.indexOf(parts.filter((p) => p.id === "library/tree-link")[0].manual) >= 0, "\"How does the Knowledge Tree work?\" is the Knowledge tree's station");
  ok(a.run("MeridianRoom.about('does it fit in ram')") === null && JSON.parse(a.run("JSON.stringify(MeridianRoom.about('what is the fit'))")).text.indexOf("Fit: ") === 0, "\"fit\" in a sentence is not the Fit station; \"what is the Fit\" is");
  /* her model: the conversation so far, and how to talk */
  a.run("window.MeridianData = { available: function () { return '1'; }, get: function (ns, k) { return ns === 'auralis' && k === 'enabled' ? '1' : null; }, put: function () { return 'ok'; } }");
  a.run("function DOMMatrixReadOnly(){ this.e = 0; this.f = 0; } window.DOMMatrixReadOnly = DOMMatrixReadOnly; window.__said = []; window.MeridianVoice = { ready: function () { return true; }, say: function (t) { window.__said.push(t); }, stop: function () { }, speaking: function () { return false; } }");
  a.run("window.__bodies = []; window.MeridianJobs = { available: function () { return true; }, cap: function (n) { return n; }, words: function (t) { return JSON.parse(t).choices[0].message.content; }, "
    + "run: function () { return Promise.resolve({ ok: true, text: '8080' }); }, model: function (job, path, body) { window.__bodies.push(body); "
    + "return Promise.resolve({ ok: true, text: JSON.stringify({ choices: [{ message: { content: window.__bodies.length === 1 ? 'Background apps and the screen use it most.' : 'I don\\'t know that one; Gaming › Battery shows the readings.' } }] }) }); } }");
  a.run("MeridianAurora.hear('why does my battery drain so fast at night')");
  await new Promise((r) => setTimeout(r, 150));
  a.run("MeridianAurora.hear('and what about during the day')");
  await new Promise((r) => setTimeout(r, 150));
  const bodies = JSON.parse(a.run("JSON.stringify(window.__bodies)"));
  ok(bodies.length === 2, "both questions went to her model", bodies.length);
  const sys = bodies[1] ? bodies[1].messages[0].content : "";
  ok(/Follow the conversation/.test(sys) && /warmly and naturally/.test(sys) && /answer fully, step by step/.test(sys), "she is told to follow the conversation, talk warmly and answer at length when needed", sys.slice(0, 400));
  ok(/say plainly that you don't know/.test(sys) && /Never guess, and never invent features/.test(sys), "she is told to say plainly when she does not know, and never to invent a feature");
  const turns = bodies[1] ? bodies[1].messages.slice(1).map((m) => m.role + ": " + m.content) : [];
  ok(turns.join(" | ").indexOf("user: why does my battery drain so fast at night") >= 0 && turns.join(" | ").indexOf("assistant: Background apps and the screen use it most.") >= 0
    && /^user: and what about during the day$/.test(turns[turns.length - 1]), "the second question carries the first question and her answer", turns.join(" | "));
  ok(/I don't know that one/.test(a.run("window.__said.join(' || ')")), "what the model says is what she says");
  /* S26, 28 December: "what is my name" went to a model that did not run, and in Core she said "no Core here" */
  a.run("window.MeridianData = { available: function () { return '1'; }, get: function (ns, k) { return ns === 'auralis' && k === 'enabled' ? '1' : ns === 'auralis' && k === 'name' ? 'Alen' : null; }, put: function () { return 'ok'; } }; window.__bodies = [];");
  for (const [q, w] of [["What's my name?", "Your name is Alen."], ["do you know who am i", "Your name is Alen."], ["Kako se zovem?", "Zoveš se Alen."], ["znaš li kako se ja zovem", "Zoveš se Alen."]]) { a.run("window.__said = []; MeridianAurora.hear(" + JSON.stringify(q) + ")"); ok(a.run("window.__said.join('|')") === w, q + " is answered without a model", a.run("window.__said.join('|')")); }
  ok(a.run("window.__bodies.length") === 0, "and no model was asked");
  const c = K.app("core"), calls = "window.__calls";
  c.run(calls + " = []; window.__kv = { 'auralis/name': 'Alen' }; window.MeridianCore = { call: function (m, j) { var q = JSON.parse(j || '{}'); " + calls + ".push([m, q]); if (m === 'kv.get') return window.__kv[q.ns + '/' + q.k] || ''; if (m === 'kv.put') { window.__kv[q.ns + '/' + q.k] = q.v; return '1'; } if (m === 'model.start') return 'ok'; return ''; }, start: function () { } }; delete window.MeridianData; delete window.MeridianWork;");
  c.run(fs.readFileSync(path.join(K.root, "front/core/web/core-bridge.js"), "utf8"));
  c.run("var keep = window.MeridianCore.call; window.MeridianCore.call = function () { return '{\"ok\":false,\"why\":\"not connected\"}'; };");
  ok(c.run("MeridianData.get('auralis', 'name')") === "", "a refusal is never taken for a name", c.run("MeridianData.get('auralis', 'name')")); c.run("window.MeridianCore.call = keep;");
  ok(c.run("MeridianData.get('auralis', 'name')") === "Alen", "Core's page reads the family's own name, not a copy of its own");
  ok(c.run("MeridianWork.start('http', 'aurora-1', JSON.stringify({ job: 'aurora', path: '/v1/chat/completions', body: '{}' }))") === "ok" && c.run("MeridianWork.start('http', 'x', JSON.stringify({ url: 'http://127.0.0.1:8080/slots' }))") !== "ok" && c.run("MeridianWork.start('termux', 'x', '{}')") !== "ok", "Core's page can ask a model by a job, and nothing else through this way");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
