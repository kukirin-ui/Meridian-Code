/* Aurora's chips, seen (steps 3 and 4), in Parallel's real page through her test hook (_chips, _tap):
   the verb chips under her greeting however she was opened, a verb chip then a text going where the chip says, and the
   "Give it to another part…" chip: once under her answer when the door kept a request for Chat by a guess, never after a rule
   (small talk), listing the engines without Chat, and a pick learned and sent.   node voice/aurora/test/chiptest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(typeof x === "string" ? x : JSON.stringify(x)).slice(0, 500) : "")); if (!c) fails++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async function () {
  const a = K.app("parallel");
  const J = (code) => JSON.parse(a.run("JSON.stringify(" + code + ")"));
  a.run("window.MeridianData = { available: function () { return '1'; }, get: function (ns, k) { return ns === 'auralis' && k === 'enabled' ? '1' : ns === 'aurora' && k === 'intro' ? 'off' : null; }, put: function () { return 'ok'; }, list: function () { return '{}'; } }");
  a.run("function DOMMatrixReadOnly(){ this.e = 0; this.f = 0; } window.DOMMatrixReadOnly = DOMMatrixReadOnly; window.MeridianVoice = { ready: function () { return true; }, say: function () {}, stop: function () {} };");
  a.run("window.MeridianJobs = { available: function () { return true; }, cap: function (n) { return n; }, words: function (t) { return JSON.parse(t).choices[0].message.content; }, "
    + "run: function () { return Promise.resolve({ ok: true, text: '8080' }); }, model: function () { return Promise.resolve({ ok: true, text: JSON.stringify({ choices: [{ message: { content: 'Here is my answer.' } }] }) }); } };");
  /* her introduction is off (Core's aurora.intro), so opening her greets instead of introducing herself */
  /* the door's answers and what it was asked to learn and send, under the test's control */
  a.run("window.__door = { next: null, learned: [], went: [] }; MeridianDoor.pick = function (t, o) { if (o && o.route) return Promise.resolve({ route: o.route, by: 'verb' }); return Promise.resolve(__door.next); };"
    + "MeridianDoor.learn = function (t, r) { __door.learned.push([t, r]); return true; }; MeridianDoor.go = function (r, t) { __door.went.push([r, t]); return { ok: true, fills: true }; };");
  const VERBS = J("MeridianDoor.VERBS.map(function (v) { return v.label + '…'; })");

  /* step 3: her button opens her: her greeting, her own chips first, then the verb chips */
  a.run("MeridianAurora.close(); MeridianAurora.open()");
  let c = J("MeridianAurora._chips()");
  ok(VERBS.length >= 6 && VERBS.every((v) => c.indexOf(v) >= 0), "opened with her button: the verb chips are under her greeting", c);
  ok(c.indexOf("What should I do?") === 0 && c.indexOf("What should I do?") < c.indexOf(VERBS[0]), "her own chips come first, the verbs after them", c);
  /* "Aurora" with nothing else: the same verbs */
  a.run("MeridianAurora.hear('Aurora')");
  await wait(20);
  c = J("MeridianAurora._chips()");
  ok(VERBS.every((v) => c.indexOf(v) >= 0), "said \"Aurora\" with nothing else: the verb chips too", c);
  /* a verb chip, then a text: it goes where the chip says, nothing guessed */
  a.run("MeridianAurora.close(); MeridianAurora.open()");
  const draw = VERBS.filter((v) => /^Draw/.test(v))[0];
  ok(J("MeridianAurora._tap(" + JSON.stringify(draw) + ")"), "the Draw chip is tapped");
  a.run("MeridianAurora.hear('a lighthouse in a storm', true)");
  await wait(30);
  c = J("MeridianAurora._chips()");
  ok(c.indexOf("Send it") >= 0, "the chip's route is offered with Send it", c);
  a.run("MeridianAurora._tap('Send it')");
  ok(J("__door.went").some((w) => w[0] === "media" && w[1] === "a lighthouse in a storm"), "a verb chip then a text goes where the chip says (Draw: Media)", J("__door.went"));

  /* step 4: "Give it to another part…" under her answer when the door kept it for Chat by a guess */
  a.run("__door.next = { route: 'chat', by: 'embed', score: 0.41, margin: 0.01 }");
  a.run("MeridianAurora.hear('my garden looks strange this week', true)");
  await wait(60);
  c = J("MeridianAurora._chips()");
  ok(c.filter((x) => x === "Give it to another part…").length === 1, "kept for Chat by a guess: the chip is under her answer, once", c);
  /* only on that answer: the next thing she says has none */
  a.run("MeridianAurora.say('Anything else?', [])");
  ok(J("MeridianAurora._chips()").indexOf("Give it to another part…") < 0, "and nowhere later");
  /* by a rule (small talk): no chip */
  a.run("__door.next = { route: 'chat', by: 'rule', why: 'small talk' }");
  a.run("MeridianAurora.hear('my cat says hello to you', true)");
  await wait(60);
  ok(J("MeridianAurora._chips()").indexOf("Give it to another part…") < 0, "kept for Chat by a rule: no chip", J("MeridianAurora._chips()"));
  /* tapping it: the engines without Chat; a pick is learned and sent */
  a.run("__door.next = { route: 'chat', by: 'words', why: 'a guess' }");
  a.run("MeridianAurora.hear('one page site for a pizza place', true)");
  await wait(60);
  ok(J("MeridianAurora._tap('Give it to another part…')"), "the chip is tapped");
  c = J("MeridianAurora._chips()");
  const names = J("Object.keys(MeridianDoor.ROUTES).filter(function (k) { return k !== 'chat'; }).map(function (k) { return MeridianDoor.ROUTES[k].name; })");
  ok(c.length === names.length && names.every((n) => c.indexOf(n) >= 0) && c.indexOf(J("MeridianDoor.ROUTES.chat.name")) < 0, "it lists every engine but Chat", c);
  const gen = J("MeridianDoor.ROUTES.codegen.name");
  a.run("MeridianAurora._tap(" + JSON.stringify(gen) + ")");
  ok(J("__door.learned").some((l) => l[0] === "one page site for a pizza place" && l[1] === "codegen") && J("__door.went").some((w) => w[0] === "codegen" && w[1] === "one page site for a pizza place"),
    "the pick is learned and the request is sent there", { learned: J("__door.learned"), went: J("__door.went") });

  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL threw " + (e && e.stack || e)); process.exit(1); });
