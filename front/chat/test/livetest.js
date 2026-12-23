/* Live benchmark exits, Auto-tweak's done state, and a port stop that believes only stop.sh.
   The poll is a real timer queue: each turn fires one scheduled read, it does not call waitPoll by hand.
   node tools/check/test_stations.js front/chat */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const a = K.app("chat");
/* Core's judge of an answer (engine.judge; native/learning tries the real one) */
a.run(`(function () { var d = window.MeridianData || (window.MeridianData = {}), own = d.call; d.call = function (m, js) { if (m === "engine.judge") { var no = /do not know/.test(JSON.parse(js).reply); return JSON.stringify({ ok: true, weak: no, why: no ? "said it does not know" : "" }); } return own ? own.call(d, m, js) : ""; }; })()`);
a.ctx.btoa = (s) => Buffer.from(s, "binary").toString("base64");

const Q = [];
let seq = 1, running = null;
function clearTimer(id) {
  if (running && running.id === id) running.dead = true;
  const t = Q.find((x) => x.id === id); if (t) t.dead = true;
}
a.ctx.setTimeout = (fn, ms) => { const id = seq++; if (!(ms > 20000)) Q.push({ id, fn }); return id; };   /* a time limit of an ask (over 20 s) never passes here */
a.ctx.AbortController = AbortController; if (a.ctx.window) a.ctx.window.AbortController = AbortController;
a.run("window.__ownRun = window.termuxRun;");
a.ctx.setInterval = (fn) => { const id = seq++; Q.push({ id, fn, every: true }); return id; };
a.ctx.clearTimeout = clearTimer;
a.ctx.clearInterval = clearTimer;
/* The page clock armed its beat on the stand-in browser, which drops timers. A poll now rides MeridianClock, so each
   turn fires one clock job the way it used to fire one setInterval. */
a.ctx.MeridianClock.every = (seconds, fn) => {
  const id = seq++;
  const item = { id, every: true, fn: () => { if (!item.dead) fn(); } };
  Q.push(item);
  return { stop() { item.dead = true; }, setEvery() { return this; } };
};

async function turn() {
  await new Promise((r) => setTimeout(r, 0));
  const batch = Q.splice(0, Q.length);
  for (const t of batch) {
    if (t.dead) continue;
    running = t;
    t.fn();
    running = null;
    if (t.every && !t.dead) Q.push(t);
  }
}

function poll(lines) {
  let n = 0;
  a.run("window.__n = 0; window.__reads = 0; window.__res = null; window.__sc = ''; MeridianLive.POLL = 1;"
    + "window.termuxRun = function (sc) { __n++; __sc = String(sc); if (String(sc).indexOf('setsid') >= 0) return Promise.resolve({ ok: true, out: 'STARTED' }); __reads++; return Promise.resolve({ ok: true, out: " + JSON.stringify(lines) + "[__reads - 1] }); };"
    + "MeridianLive.run('echo hi', {}).then(function (r) { __res = r; });");
}

(async function () {
  poll(["EXIT 0\n---OUT\nok\n---END"]);
  for (let i = 0; i < 6; i++) await turn();
  ok(a.run("__res && __res.ok") === true && Number(a.run("__reads")) === 1, "EXIT 0 is a success after a real poll", a.run("JSON.stringify(__res)"));

  poll(["RUNNING\n---OUT\npartial\n---END", "EXIT 0\n---OUT\ndone\n---END"]);
  for (let i = 0; i < 8; i++) await turn();
  ok(a.run("__res && __res.ok") === true && Number(a.run("__reads")) === 2, "a running read is polled again, then EXIT 0 finishes it", a.run("JSON.stringify([__reads,__res])"));

  poll(["EXIT 2\n---OUT\nboom\n---END"]);
  for (let i = 0; i < 6; i++) await turn();
  ok(a.run("__res && __res.ok") === false && a.run("__res && __res.bad") !== true && /exit 2/.test(String(a.run("__res && __res.out"))), "a non-zero exit code is a failure", a.run("JSON.stringify(__res)"));

  poll(["EXIT\n---OUT\n\n---END"]);
  for (let i = 0; i < 6; i++) await turn();
  ok(a.run("__res && __res.ok") === false && a.run("__res && __res.bad") === true, "a bare EXIT is a bad line, not a success", a.run("JSON.stringify(__res)"));

  poll(["EXIT nope\n---OUT\n\n---END"]);
  for (let i = 0; i < 6; i++) await turn();
  ok(a.run("__res && __res.ok") === false && a.run("__res && __res.bad") === true, "EXIT with a word is a bad line", a.run("JSON.stringify(__res)"));

  poll(["EXIT stopped\n---OUT\n\n---END"]);
  for (let i = 0; i < 6; i++) await turn();
  ok(a.run("__res && __res.ok") === false && a.run("__res && __res.stopped") === true, "EXIT stopped stays a stop, not a success and not a bad line", a.run("JSON.stringify(__res)"));

  a.run("window.__n = 0; window.__res = null; window.termuxRun = function () { __n++; return Promise.resolve(null); }; MeridianLive.run('echo hi', {}).then(function (r) { __res = r; });");
  for (let i = 0; i < 4; i++) await turn();
  ok(a.run("__res && __res.ok") === false && Number(a.run("__n")) === 1 && a.run("MeridianLive.polling()") === false, "no Termux answer does not start a watched job", a.run("JSON.stringify(__res)"));

  const speeds = '{"n_prompt":8,"avg_ts":10}\\n{"n_gen":4,"avg_ts":5}\\n';
  const partial = '{"n_prompt":8,"avg_ts":10}\\n';
  a.run("window.__full = MeridianAutoTune.parseOne('" + speeds + "'); window.__part = MeridianAutoTune.parseOne('" + partial + "');"
    + "window.__bad = MeridianAutoTune.parseOne('" + speeds + "');"
    + "window.__stFull = MeridianAutoTune.measureState({ ok: true, out: 'exit 0' }, __full);"
    + "window.__stFail = MeridianAutoTune.measureState({ ok: false, out: 'exit 1' }, __bad);"
    + "window.__stPart = MeridianAutoTune.measureState({ ok: true, out: 'exit 0' }, __part);"
    + "window.__ranked = MeridianAutoTune.rank([{ state: 'fail', r: { pp: 10, tg: 5, hot: 0 } }, { state: 'done', r: { pp: 3, tg: 3, hot: 0 } }]);");
  ok(a.run("__stFull") === "done", "both speeds and a successful run are done");
  ok(a.run("__stFail") === "fail" && !!a.run("__bad.err"), "speeds from a failed run are not a finished measurement", a.run("JSON.stringify([__stFail,__bad.err])"));
  ok(a.run("__stPart") === "fail", "a prompt speed without a write speed is not done", a.run("__stPart"));
  ok(a.run("__ranked.length") === 1 && a.run("__ranked[0].state") === "done", "rank keeps only a done measurement", a.run("JSON.stringify(__ranked)"));

  a.ctx.__benchOut = '{"avg_ts":40}';
  a.run("window.__emb = MeridianSearchModel.readBench({ ok: false, out: __benchOut }); window.__embOk = MeridianSearchModel.readBench({ ok: true, out: __benchOut });");
  ok(a.run("__emb.pp") === 0 && !!a.run("__emb.err"), "a failed embedding bench does not keep its speed", a.run("JSON.stringify(__emb)"));
  ok(a.run("__embOk.pp") === 40 && a.run("__embOk.err") === "", "a successful embedding bench keeps its read speed", a.run("JSON.stringify(__embOk)"));

  async function stopWith(out) {
    const lit = out === null ? "null" : JSON.stringify({ out: out });
    a.run("window.termuxFree = function () { return true; }; window.__sc = '';"
      + "window.termuxRun = function (sc) { __sc = String(sc); return Promise.resolve(" + lit + "); };"
      + "X.portUp = { 19999: 'm1' }; MeridianPortWin.stop(19999);");
    for (let i = 0; i < 8; i++) await turn();
  }
  await stopWith(null);
  ok(a.run("X.portUp[19999]") === "m1" && a.run("__sc").indexOf("echo STOPPED") < 0, "no answer leaves the port up and does not invent STOPPED", a.run("__sc").slice(0, 80));
  await stopWith("STOPPED");
  ok(a.run("X.portUp[19999]") === "m1", "a bare STOPPED is not a confirmed stop", a.run("JSON.stringify(X.portUp)"));
  await stopWith("STILL 19999");
  ok(a.run("X.portUp[19999]") === "m1", "STILL leaves the port up", a.run("JSON.stringify(X.portUp)"));
  await stopWith("NONE 19999");
  ok(a.run("X.portUp[19999]") == null, "NONE means the port is clear", a.run("JSON.stringify(X.portUp)"));
  await stopWith("STOPPED 19999");
  a.run("X.portUp = { 19999: 'm1' };");
  await stopWith("STOPPED 19999");
  ok(a.run("X.portUp[19999]") == null, "STOPPED with this port clears it", a.run("JSON.stringify(X.portUp)"));

  a.run("pipeState().up.helper = 'old'; window.__role = null;"
    + "window.termuxRun = function (sc) { __sc = String(sc); return Promise.resolve({ out: 'STILL 8081' }); };"
    + "roleStop('helper').then(function (v) { __role = v; });");
  for (let i = 0; i < 6; i++) await turn();
  ok(a.run("__role") === false && a.run("pipeState().up.helper") === "old" && a.run("__sc").indexOf("echo STOPPED") < 0, "a role stays up when stop.sh says STILL", a.run("JSON.stringify([__role, pipeState().up.helper])"));

  Q.length = 0;
  a.run("X.mesh.models = [{ id: 'hold', name: 'Hold', file: 'hold.gguf' }, { id: 'next', name: 'Next', file: 'next.gguf' }, { id: 'jhold', name: 'JHold', file: 'jhold.gguf' }, { id: 'jnext', name: 'JNext', file: 'jnext.gguf' }];"
    + "var hp = ROLES.helper.port, jp = ROLES.judge.port; X.framework = {}; X.framework[hp] = { keep: 'demand' }; X.framework[jp] = { keep: 'demand' };"
    + "var p = pipeState(); p.up.helper = 'hold'; p.helper = 'next'; p.up.judge = 'jhold'; p.judge = 'jnext';"
    + "window.__fires = []; window.__stops = []; window.chatFire = function (n) { __fires.push(n); };"
    + "window.termuxRun = function (sc) { __stops.push(String(sc)); var m = String(sc).match(/(\\d+)\\s*$/); var port = m ? Number(m[1]) : 0;"
    + "return Promise.resolve({ out: port === hp ? 'STILL ' + port : 'STOPPED ' + port }); };"
    + "window.__sync = null; pipeSync().then(function (v) { __sync = v; });");
  for (let i = 0; i < 8; i++) await turn();
  ok(a.run("__sync && __sync.ok") === false && a.run("__sync.partial") === false && a.run("__stops.filter(function (s) { return s.indexOf('stop.sh') >= 0; }).length") === 1
    && a.run("__fires.indexOf('ports')") < 0 && a.run("__fires.filter(function (x) { return x === 'engine'; }).length") === 1
    && a.run("pipeState().helper") === "hold" && a.run("pipeState().judge") === "jhold" && a.run("pipeState().up.judge") === "jhold",
    "a failed stop does not stop the next role, does not rewrite scripts, and puts seats back only to models still in the list",
    a.run("JSON.stringify([__sync,__stops.length,__fires,pipeState().helper,pipeState().judge])"));

  a.run("X.mesh.models = []; var p = pipeState(); p.up.helper = 'ghost'; p.helper = 'also-gone'; p.up.judge = ''; p.judge = '';"
    + "window.__stops = []; window.termuxRun = function (sc) { __stops.push(String(sc)); var m = String(sc).match(/(\\d+)\\s*$/); return Promise.resolve({ out: 'STILL ' + (m ? m[1] : '') }); };"
    + "window.__sync = null; pipeSync().then(function (v) { __sync = v; });");
  for (let i = 0; i < 6; i++) await turn();
  ok(a.run("pipeState().helper") === "" && a.run("pipeState().up.helper") === "ghost",
    "a seat is not put back on a model that is no longer in the list", a.run("JSON.stringify([pipeState().helper, pipeState().up.helper])"));

  Q.length = 0;
  a.run("X.mesh.models = [{ id: 'hold', name: 'Hold', file: 'hold.gguf' }, { id: 'next', name: 'Next', file: 'next.gguf' }, { id: 'jhold', name: 'JHold', file: 'jhold.gguf' }, { id: 'jnext', name: 'JNext', file: 'jnext.gguf' }];"
    + "var hp = ROLES.helper.port, jp = ROLES.judge.port; var p = pipeState(); p.up.helper = 'hold'; p.helper = 'next'; p.up.judge = 'jhold'; p.judge = 'jnext';"
    + "window.__fires = []; window.__stops = [];"
    + "window.termuxRun = function (sc) { __stops.push(String(sc)); var m = String(sc).match(/(\\d+)\\s*$/); var port = m ? Number(m[1]) : 0;"
    + "return Promise.resolve({ out: port === hp ? 'STOPPED ' + port : 'STILL ' + port }); };"
    + "window.__sync = null; pipeSync().then(function (v) { __sync = v; });");
  for (let i = 0; i < 8; i++) await turn();
  ok(a.run("__sync && __sync.partial") === true && a.run("__sync.ok") === false && a.run("__stops.filter(function (s) { return s.indexOf('stop.sh') >= 0; }).length") === 2
    && a.run("__fires.indexOf('ports')") < 0 && a.run("__fires.filter(function (x) { return x === 'engine'; }).length") === 1
    && a.run("pipeState().up.helper") === "" && a.run("pipeState().helper") === "next"
    && a.run("pipeState().up.judge") === "jhold" && a.run("pipeState().judge") === "jhold",
    "the port that stopped stays down, the one that did not is put back, and only the snapshot is published",
    a.run("JSON.stringify([__sync,__fires,pipeState().helper,pipeState().up,pipeState().judge])"));

  a.run("var hp = ROLES.helper.port, jp = ROLES.judge.port; var p = pipeState(); p.up.helper = 'hold'; p.helper = 'next'; p.up.judge = 'jhold'; p.judge = 'jnext';"
    + "window.__fires = []; window.__stops = [];"
    + "window.termuxRun = function (sc) { __stops.push(String(sc)); var m = String(sc).match(/(\\d+)\\s*$/); var port = m ? m[1] : ''; return Promise.resolve({ out: 'STOPPED ' + port }); };"
    + "window.__sync = null; pipeSync().then(function (v) { __sync = v; });");
  for (let i = 0; i < 8; i++) await turn();
  ok(a.run("__sync && __sync.ok") === true && a.run("__stops.length") === 2 && a.run("__fires.indexOf('ports')") >= 0
    && a.run("pipeState().helper") === "next" && a.run("pipeState().up.helper") === "" && a.run("pipeState().up.judge") === "",
    "both stops succeeding still rewrites scripts and keeps the new seats",
    a.run("JSON.stringify([__sync,__stops.length,__fires,pipeState().helper,pipeState().up])"));

  a.run("X.mesh.models = [{ id: 'm1', name: 'One', file: 'one.gguf' }]; X.mesh.loaded = ''; X.mesh.lock = '';"
    + "var p = pipeState(); p.helper = 'm1'; p.up.helper = 'm1'; p.judge = ''; p.up.judge = '';"
    + "window.__toasts = []; window.toast = function (s) { __toasts.push(s); };"
    + "window.termuxRun = function (sc) { var m = String(sc).match(/(\\d+)\\s*$/); return Promise.resolve({ out: 'STILL ' + (m ? m[1] : '') }); };"
    + "window.__drop = null; meshDrop(X.mesh.models[0]).then(function (r) { __drop = r; });");
  for (let i = 0; i < 8; i++) await turn();
  ok(a.run("__drop && __drop.ok") === false && /was not removed/.test(String(a.run("__drop && __drop.why")))
    && a.run("X.mesh.models.some(function (m) { return m.id === 'm1'; })") === true
    && a.run("pipeState().helper") === "m1" && a.run("pipeState().up.helper") === "m1",
    "a model stays in the list when its server does not stop, and the reason says so",
    a.run("JSON.stringify(__drop)"));

  a.run("window.__toasts = []; window.termuxRun = function (sc) { var m = String(sc).match(/(\\d+)\\s*$/); return Promise.resolve({ out: 'STOPPED ' + (m ? m[1] : '') }); };"
    + "window.__drop = null; var m = X.mesh.models.filter(function (x) { return x.id === 'm1'; })[0]; meshDrop(m).then(function (r) { __drop = r; });");
  for (let i = 0; i < 8; i++) await turn();
  ok(a.run("__drop && __drop.ok") === true && /was removed/.test(String(a.run("__drop && __drop.why")))
    && a.run("X.mesh.models.some(function (m) { return m.id === 'm1'; })") === false
    && a.run("pipeState().helper") === "" && a.run("pipeState().up.helper") === "",
    "the model leaves the list only after the server has stopped",
    a.run("JSON.stringify(__drop)"));

  a.run("X.mesh.models = [{ id: 'm2', name: 'Two', file: 'two.gguf' }]; var p = pipeState(); p.helper = 'm2'; p.up.helper = 'm2'; p.judge = 'keep';"
    + "window.__gate = null; window.termuxRun = function () { return new Promise(function (res) { __gate = res; }); };"
    + "window.__drop = null; window.__second = null; var m = X.mesh.models[0];"
    + "meshDrop(m).then(function (r) { __drop = r; }); meshDrop(m).then(function (r) { __second = r; });"
    + "PhonePage.setSlot(m, 3);");
  for (let i = 0; i < 4; i++) await turn();
  ok(a.run("__second && __second.ok") === false && /being removed/.test(String(a.run("__second && __second.why")))
    && a.run("pipeState().judge") === "keep" && a.run("X.mesh.models.some(function (m) { return m.id === 'm2'; })") === true,
    "a second removal and a seat change wait while the first removal is still stopping",
    a.run("JSON.stringify([__second, pipeState().judge])"));
  a.run("var hp = ROLES.helper.port; __gate({ out: 'STOPPED ' + hp });");
  for (let i = 0; i < 6; i++) await turn();
  ok(a.run("__drop && __drop.ok") === true && a.run("X.mesh.models.some(function (m) { return m.id === 'm2'; })") === false,
    "the removal that was in progress finishes and then takes the model off the list", a.run("JSON.stringify(__drop)"));

  Q.length = 0;
  a.run("X.mesh.models = [{ id: 'm3', name: 'Three', file: 'three.gguf' }, { id: 'm4', name: 'Four', file: 'four.gguf' }];"
    + "X.mesh.loaded = 'm4'; X.mesh.lock = 'm4'; var p = pipeState(); p.fixer = 'm4'; p.helper = 'm3'; p.up.helper = 'm3'; p.judge = ''; p.up.judge = '';"
    + "window.__rej = null; window.__starts = 0; window.__busy0 = roleBusy;"
    + "window.MeridianEngine = window.MeridianEngine || {}; MeridianEngine.start = function () { __starts++; return Promise.resolve({ out: '' }); };"
    + "window.termuxRun = function () { return new Promise(function (res, rej) { __rej = rej; }); };"
    + "window.__fires = []; window.chatFire = function (n) { __fires.push(n); };"
    + "window.__drop = null; window.__load = null; window.__role = null;"
    + "var ms = X.mesh.models; meshDrop(ms[0]).then(function (r) { __drop = r; });"
    + "meshLoad(ms[1]).then(function (r) { __load = r; }); roleStart('helper').then(function (r) { __role = r; });");
  for (let i = 0; i < 4; i++) await turn();
  ok(a.run("__load && __load.ok") === false && /being removed/.test(String(a.run("__load && __load.msg"))) && a.run("__starts") === 0
    && a.run("__role && __role.ok") === false && a.run("roleBusy") === a.run("__busy0") && a.run("X.mesh.loaded") === "m4",
    "a load and a role start do not run while a removal is stopping",
    a.run("JSON.stringify([__load,__role,__starts,X.mesh.loaded])"));
  a.run("__rej(new Error('no termux'));");
  for (let i = 0; i < 6; i++) await turn();
  ok(a.run("__drop && __drop.ok") === false && a.run("__drop.partial") === false && /was not removed/.test(String(a.run("__drop && __drop.why")))
    && a.run("X.mesh.models.some(function (m) { return m.id === 'm3'; })") === true
    && a.run("pipeState().up.helper") === "m3" && a.run("meshBusy()") === ""
    && a.run("__fires.indexOf('engine')") >= 0 && a.run("__fires.indexOf('ports')") < 0,
    "a stop that rejects before anything ends keeps the model, publishes the snapshot, and frees the removal",
    a.run("JSON.stringify([__drop,__fires])"));

  a.run("X.mesh.models = [{ id: 'm5', name: 'Five', file: 'five.gguf' }]; X.mesh.loaded = ''; X.mesh.lock = '';"
    + "var p = pipeState(); p.fixer = ''; p.helper = 'm5'; p.up.helper = 'm5'; p.judge = 'm5'; p.up.judge = 'm5';"
    + "var hp = ROLES.helper.port, jp = ROLES.judge.port; window.__fires = [];"
    + "window.termuxRun = function (sc) { var m = String(sc).match(/(\\d+)\\s*$/); var port = m ? Number(m[1]) : 0;"
    + "if (port === hp) return Promise.resolve({ out: 'STOPPED ' + port }); return Promise.reject(new Error('no termux')); };"
    + "window.__drop = null; meshDrop(X.mesh.models[0]).then(function (r) { __drop = r; });");
  for (let i = 0; i < 8; i++) await turn();
  ok(a.run("__drop && __drop.ok") === false && a.run("__drop.partial") === true
    && a.run("__drop.stopped.indexOf('helper')") >= 0 && a.run("__drop.still.indexOf('judge')") >= 0
    && a.run("pipeState().up.helper") === "" && a.run("pipeState().up.judge") === "m5"
    && a.run("X.mesh.models.some(function (m) { return m.id === 'm5'; })") === true
    && a.run("meshBusy()") === "" && a.run("__fires.indexOf('ports')") < 0 && a.run("__fires.indexOf('engine')") >= 0,
    "after one server stops, a rejected next stop keeps that server down and keeps the model",
    a.run("JSON.stringify(__drop)"));
  a.run("window.termuxRun = function (sc) { var m = String(sc).match(/(\\d+)\\s*$/); return Promise.resolve({ out: 'STOPPED ' + (m ? m[1] : '') }); };"
    + "window.__again = null; meshDrop(X.mesh.models.filter(function (m) { return m.id === 'm5'; })[0]).then(function (r) { __again = r; });");
  for (let i = 0; i < 8; i++) await turn();
  ok(a.run("__again && __again.ok") === true && a.run("X.mesh.models.some(function (m) { return m.id === 'm5'; })") === false,
    "a removal can be tried again after a rejected stop", a.run("JSON.stringify(__again)"));

  Q.length = 0;
  a.run("X.mesh.models = [{ id: 'old', name: 'Old', file: 'old.gguf' }, { id: 'new', name: 'New', file: 'new.gguf' }];"
    + "X.mesh.loaded = 'old'; X.mesh.phase = 'running'; X.mesh.lock = ''; X.mesh.on = true;"
    + "var p = pipeState(); p.fixer = ''; p.helper = ''; p.up.helper = ''; p.judge = ''; p.up.judge = '';"
    + "window.__go = null; window.quietFirst = function () { return new Promise(function (r) { __go = r; }); };"
    + "window.__load = null; window.__drop = null;"
    + "meshLoad(X.mesh.models[1]).then(function (r) { __load = r; });");
  for (let i = 0; i < 4; i++) await turn();
  ok(a.run("loadBusy") === "new" && a.run("meshPhase()") === "starting" && a.run("X.mesh.loaded") === "old" && !!a.run("meshStarting()"),
    "a load claims the port before Quiet the phone returns, and does not clear the model that is still running",
    a.run("JSON.stringify([loadBusy, meshPhase(), X.mesh.loaded, meshStarting()])"));
  a.run("meshDrop(X.mesh.models[0]).then(function (r) { __drop = r; });");
  for (let i = 0; i < 4; i++) await turn();
  ok(a.run("__drop && __drop.ok") === false && /is starting/.test(String(a.run("__drop && __drop.why")))
    && a.run("X.mesh.loaded") === "old" && a.run("X.mesh.models.some(function (m) { return m.id === 'old'; })") === true,
    "a removal does not start while a load is past its first check and still in Quiet the phone",
    a.run("JSON.stringify(__drop)"));
  a.run("window.MeridianEngine = window.MeridianEngine || {}; MeridianEngine.start = function () { return Promise.resolve({ ok: false, out: 'NOCORE no', why: 'Core did not answer' }); }; __go();");
  for (let i = 0; i < 6; i++) await turn();
  ok(a.run("__load && __load.ok") === false && a.run("X.mesh.loaded") === "old" && a.run("meshPhase()") === "unknown" && a.run("loadBusy") === "",
    "a start that never reached the kill leaves the last confirmed model and says it is not confirmed",
    a.run("JSON.stringify([__load, X.mesh.loaded, meshPhase(), loadBusy])"));

  a.run("X.mesh.loaded = 'old'; X.mesh.phase = 'running'; window.__go = null; window.__load = null;"
    + "MeridianEngine.start = function () { return Promise.resolve({ ok: false, out: 'FAIL 8080' }); };"
    + "meshLoad(X.mesh.models[1]).then(function (r) { __load = r; });");
  for (let i = 0; i < 4; i++) await turn();
  a.run("__go();");
  for (let i = 0; i < 6; i++) await turn();
  ok(a.run("__load && __load.ok") === false && a.run("X.mesh.loaded") === "" && a.run("meshPhase()") === "stopped",
    "FAIL means start.sh already stopped the old server, so the port is stopped",
    a.run("JSON.stringify([__load, X.mesh.loaded, meshPhase()])"));

  a.run("X.mesh.models = [{ id: 'old', name: 'Old', file: 'old.gguf' }]; X.mesh.loaded = ''; X.mesh.lock = ''; X.mesh.phase = 'stopped';"
    + "var p = pipeState(); p.fixer = ''; p.helper = 'old'; p.up.helper = 'old'; p.judge = ''; p.up.judge = '';"
    + "window.__go = null; window.__role = null; window.__drop = null;"
    + "window.termuxRun = function () { return new Promise(function () {}); };"
    + "roleStart('helper').then(function (r) { __role = r; });");
  for (let i = 0; i < 4; i++) await turn();
  a.run("window.__drop = null; meshDrop(X.mesh.models[0]).then(function (r) { __drop = r; });");
  for (let i = 0; i < 3; i++) await turn();
  ok(a.run("roleBusy") === "helper" && a.run("__drop && __drop.ok") === false && /is starting/.test(String(a.run("__drop && __drop.why"))) && a.run("pipeState().up.helper") === "old",
    "a helper start holds the role across Quiet the phone, and a removal waits",
    a.run("JSON.stringify([roleBusy, __drop, pipeState().up.helper])"));
  a.run("MeridianEngine.start = function () { return Promise.resolve({ ok: false, out: 'MISSING /nope' }); }; __go();");
  for (let i = 0; i < 6; i++) await turn();
  ok(a.run("__role && __role.ok") === false && a.run("pipeState().up.helper") === "old" && a.run("roleBusy") === "",
    "MISSING is before the kill, so the helper that was up stays up",
    a.run("JSON.stringify([__role, pipeState().up.helper, roleBusy])"));

  a.run("var hp = ROLES.helper.port, jp = ROLES.judge.port; X.framework[hp] = { keep: 'demand' }; X.framework[jp] = { keep: 'demand' };"
    + "pipeState().up.helper = 'hold'; pipeState().up.judge = 'jhold'; window.__stops = [];"
    + "window.termuxRun = function (sc) { __stops.push(String(sc)); var m = String(sc).match(/(\\d+)\\s*$/); return Promise.resolve({ out: 'STILL ' + (m ? m[1] : '') }); };"
    + "window.__alone = null; fwAlone().then(function (v) { __alone = v; });");
  for (let i = 0; i < 8; i++) await turn();
  ok(a.run("__alone") === false && a.run("__stops.length") === 1 && a.run("pipeState().up.judge") === "jhold",
    "the lab's stop chain ends at the first port that stays up", a.run("JSON.stringify([__alone,__stops.length])"));

  a.run("window.__loaded = false; window.meshLoad = function () { __loaded = true; return Promise.resolve({ ok: true }); };"
    + "window.MeridianJobs = { available: function () { return true; } };"
    + "window.__ready = null; ModelLab.ready({ id: 'm', name: 'M', file: 'm.gguf' }).then(function (r) { __ready = r; });");
  for (let i = 0; i < 8; i++) await turn();
  ok(a.run("__ready && __ready.ok") === false && a.run("__loaded") === false && /did not stop/.test(String(a.run("__ready && __ready.why"))),
    "the lab does not load a model when a port did not stop", a.run("JSON.stringify(__ready)"));

  const turnSrc = require("fs").readFileSync(require("path").join(__dirname, "../../../agent/turn/web/chat-agent-turn.js"), "utf8");
  ok(!/X\.mesh\.loaded = ""/.test(turnSrc.slice(turnSrc.indexOf("stopped answering"), turnSrc.indexOf("stopped answering") + 500))
    && !/X\.mesh\.loaded = ""; const lr = await meshLoad/.test(turnSrc),
    "a reconnect and a context reload do not forget the running model before start.sh answers");

  a.run("window.__oldNow = coreAnswerNow; window.__oldSlot = slotCall; window.__asked = 0;"
    + "coreAnswerNow = function () { __asked++; return Promise.resolve({ ok: true, content: 'hi' }); };"
    + "slotCall = function () { return Promise.resolve(false); };"
    + "X.slotChat = ''; X.slotSaved = {};"
    + "var lm = { id: 'm', file: 'model.gguf', name: 'M', tune: {} };"
    + "X.slotSaved[slotFile(lm, 'c1')] = 1; view.id = 'c1'; window.__slot = null;"
    + "coreAnswer({ messages: [], chat: view.id }, { name: 'M' }, {}, lm).then(function (r) { __slot = { ok: !!(r && r.ok), chat: X.slotChat, asked: __asked }; });");
  for (let i = 0; i < 4; i++) await turn();
  ok(a.run("__slot && __slot.ok") === true && a.run("__slot.chat") === "" && a.run("__slot.asked") === 1,
    "a failed slot restore is not recorded as this chat, and the question is still asked", a.run("JSON.stringify(__slot)"));
  a.run("slotCall = function () { return Promise.resolve(true); }; X.slotChat = ''; window.__slot = null;"
    + "coreAnswer({ messages: [], chat: view.id }, { name: 'M' }, {}, { id: 'm', file: 'model.gguf', name: 'M', tune: {} }).then(function (r) { __slot = { ok: !!(r && r.ok), chat: X.slotChat }; });");
  for (let i = 0; i < 4; i++) await turn();
  ok(a.run("__slot && __slot.ok") === true && a.run("__slot.chat") === "c1",
    "a finished slot restore is recorded as this chat", a.run("JSON.stringify(__slot)"));
  a.run("X.slotSaved = {}; X.slotChat = ''; window.__slot = null;"
    + "coreAnswer({ messages: [], chat: view.id }, { name: 'M' }, {}, { id: 'm', file: 'model.gguf', name: 'M', tune: {} }).then(function (r) { __slot = { chat: X.slotChat }; });");
  for (let i = 0; i < 4; i++) await turn();
  ok(a.run("__slot && __slot.chat") === "c1",
    "a turn with no saved slot still records the chat the answer occupies", a.run("JSON.stringify(__slot)"));
  a.run("coreAnswerNow = __oldNow; slotCall = __oldSlot; X.slotChat = ''; X.slotSaved = {};");

  a.run("X.framework[ROLES.helper.port] = { keep: 'manual' }; X.framework[ROLES.judge.port] = { keep: 'manual' }; window.__loaded = false;"
    + "window.__ready = null; ModelLab.ready({ id: 'm', name: 'M', file: 'm.gguf' }).then(function (r) { __ready = r; });");
  for (let i = 0; i < 6; i++) await turn();
  ok(a.run("__ready && __ready.ok") === true && a.run("__loaded") === true, "with no demand port to stop, the lab still loads the model", a.run("JSON.stringify(__ready)"));

  a.run("window.__oldStart = startTurn; startTurn = function () { return Promise.resolve({ ok: true, content: '   ' }); };"
    + "window.__empty = null; agentTurn([], { name: 'S' }).then(function () { __empty = 'ok'; }, function (e) { __empty = String(e && e.message); });");
  for (let i = 0; i < 4; i++) await turn();
  ok(a.run("__empty") === "The model wrote no answer.", "an empty completion is not an answer", a.run("JSON.stringify(__empty)"));
  a.run("startTurn = function () { return Promise.resolve({ ok: true, content: 'Hello from the model' }); }; window.__empty = null;"
    + "agentTurn([], { name: 'S' }).then(function (t) { __empty = t; }, function (e) { __empty = String(e && e.message); });");
  for (let i = 0; i < 4; i++) await turn();
  ok(a.run("__empty") === "Hello from the model", "a real completion is returned as written", a.run("JSON.stringify(__empty)"));
  a.run("startTurn = __oldStart;");

  a.run("window.__oldAsk = agentTurn; window.__oldWeb = webBlock; window.__asks = 0; window.__searched = 0;"
    + "agentTurn = function () { __asks++; return Promise.resolve(__asks === 1 ? 'NEED_WEB: copper price' : 'SHOULD NOT ASK'); };"
    + "webBlock = function () { __searched++; userStop = true; return { text: 'Web results\\n[1] x\\nhttp://x\\n', sources: [{ t: 'x', u: 'http://x' }], engine: 'DuckDuckGo' }; };"
    + "X.choice = 'online'; X.mesh.on = false; X.web = 'on'; X.me = false; cfg.vpnOnly = false;"
    + "cfg.seats = [{ id: 's1', name: 'Online', mode: 'online', provider: 'groq', model: 'm', stay: false }]; cfg.activeSeat = 's1';"
    + "chats = []; view = { name: 'room', id: '' }; draft = 'What is the copper price today?'; busy = false; pendingAtt = []; userStop = false;"
    + "window.__sent = null; sendMessage().then(function () { var c = chats[0]; __sent = { asks: __asks, searched: __searched, text: c && c.messages.filter(function (m) { return m.role === 'assistant'; }).map(function (m) { return m.content; }).join('\\n') }; }, function (e) { __sent = { err: String(e && e.message) }; });");
  for (let i = 0; i < 30; i++) await turn();
  ok(a.run("__sent && __sent.asks") === 0 && a.run("__sent.searched") === 1 && a.run("__sent.text") === "Stopped by you.",
    "Stop during the web search does not ask the model again", a.run("JSON.stringify(__sent)"));

  a.run("window.__asks = 0; window.__loads = 0; X.choice = 'local'; X.mesh.on = true; X.mesh.lock = ''; X.web = 'off'; X.me = false;"
    + "X.mesh.models = [{ id: 'small', name: 'Small', file: 'small.gguf', on: true, params: 2, jobs: [1, 2, 3, 4] }, { id: 'big', name: 'Big', file: 'big.gguf', on: true, params: 8, jobs: [1, 2, 3, 4] }];"
    + "X.mesh.loaded = 'small'; X.mesh.phase = 'running'; var p = pipeState(); p.fixer = ''; p.helper = ''; p.up.helper = ''; p.judge = ''; p.up.judge = '';"
    + "agentTurn = function () { __asks++; return Promise.resolve('I do not know the answer to that.'); };"
    + "meshLoad = function () { __loads++; return Promise.resolve({ ok: false, msg: 'Big did not start.' }); };"
    + "chats = []; view = { name: 'room', id: '' }; draft = 'Why is the sky blue?'; busy = false; userStop = false; window.__sent = null;"
    + "sendMessage().then(function () { var c = chats[0]; var a = c && c.messages.filter(function (m) { return m.role === 'assistant'; })[0]; __sent = { asks: __asks, loads: __loads, text: a && a.content }; }, function (e) { __sent = { err: String(e && e.message) }; });");
  for (let i = 0; i < 30; i++) await turn();
  ok(a.run("__sent && __sent.asks") === 1 && a.run("__sent.loads") === 1 && /I do not know/.test(String(a.run("__sent && __sent.text"))) && /did not start/.test(String(a.run("__sent && __sent.text"))),
    "a bigger model that does not start leaves the answer the smaller one already gave", a.run("JSON.stringify(__sent)"));

  function toolSeat() {
    a.run("window.termuxRun = __ownRun;");   /* the real way to Termux again, over the stand-in for Core below */
    a.run("window.__jobs = []; window.__cancels = 0; window.__asks = 0; window.__jobMode = 'ok'; window.__onHeat = null; window.__replies = null;"
      + "window.MeridianJobs = { available: function () { return true; }, cancel: function () { __cancels++; return Promise.resolve({ ok: true }); },"
      + " run: function (kind, body, o) { __jobs.push(String(body && body.script || ''));"
      + " if (o && o.onStart) o.onStart('c' + __jobs.length);"
      + " if (__jobMode === 'hang') return new Promise(function () {});"
      + " if (__jobMode === 'heat') { if (__onHeat) __onHeat({ what: 'CPU', t: 91, lim: 80 }); return new Promise(function () {}); }"
      + " if (__jobMode === 'empty') return Promise.resolve({ ok: true, code: 0, text: '' });"
      + " if (__jobMode === 'fail') return Promise.resolve({ ok: true, code: 1, text: 'no such file' });"
      + " if (__jobMode === 'stop') { userStop = true; return new Promise(function () {}); }"
      + " if (__jobMode === 'core') return Promise.resolve({ ok: false, text: '', code: 0, err: 'Meridian Core did not take the request.' });"
      + " return Promise.resolve({ ok: true, code: 0, text: 'hello-from-termux' }); } };"
      + "agentTurn = function () { __asks++; var list = window.__replies; return Promise.resolve(list && list.length ? (list[__asks - 1] || 'The command output is in the answer.') : (__asks === 1 ? __first : 'The command output is in the answer.')); };"
      + "X.choice = 'online'; X.mesh.on = false; X.web = 'off'; X.me = true; cfg.vpnOnly = false;"
      + "cfg.seats = [{ id: 's1', name: 'Online', mode: 'online', provider: 'groq', model: 'm', stay: false }]; cfg.activeSeat = 's1';"
      + "chats = []; view = { name: 'room', id: '' }; busy = false; pendingAtt = []; userStop = false; meAuto = null; meChain = 0;");
  }
  async function sendTool(first, turns) {
    a.run("window.__first = " + JSON.stringify(first) + "; draft = 'Run the safe check.'; window.__sent = null;"
      + "sendMessage().then(function () { var c = chats[0]; var msgs = c && c.messages || [];"
      + " __sent = { asks: __asks, jobs: __jobs.slice(), cancels: __cancels, texts: msgs.map(function (m) { return m.role + ':' + String(m.content).slice(0, 240); }),"
      + " tools: msgs.filter(function (m) { return m.tool; }).length }; }, function (e) { __sent = { err: String(e && e.message || e) }; });");
    for (let i = 0; i < (turns || 40); i++) await turn();
  }

  toolSeat();
  await sendTool("```termux\necho hi\n```");
  ok(a.run("__sent && __sent.asks") === 2 && a.run("__sent.jobs.length") === 1 && a.run("__sent.jobs[0]") === "echo hi"
    && a.run("__sent.tools") === 2 && /hello-from-termux/.test(String(a.run("__sent.texts.join('\\n')")))
    && /The command output is in the answer/.test(String(a.run("__sent.texts.join('\\n')"))),
    "a safe command runs in the same turn and its output is what the model answers from", a.run("JSON.stringify(__sent)"));

  toolSeat();
  a.run("window.__jobMode = 'empty';");
  await sendTool("```termux\necho hi\n```");
  ok(a.run("__sent && __sent.asks") === 2 && /exit 0/.test(String(a.run("__sent.texts.join('\\n')"))) && a.run("__sent.jobs.length") === 1,
    "an empty command result is a real exit 0, not a missing run", a.run("JSON.stringify(__sent)"));

  toolSeat();
  a.run("window.__jobMode = 'fail';");
  await sendTool("```termux\necho hi\n```");
  ok(a.run("__sent && __sent.asks") === 2 && /exit 1/.test(String(a.run("__sent.texts.join('\\n')"))) && /no such file/.test(String(a.run("__sent.texts.join('\\n')"))),
    "a non-zero exit is returned to the model and is not called a success by silence", a.run("JSON.stringify(__sent)"));

  toolSeat();
  await sendTool("```termux\necho one\n```\n\n```termux\necho two\n```");
  ok(a.run("__sent && __sent.asks") === 2 && a.run("__sent.jobs.length") === 2 && a.run("__sent.jobs[0]") === "echo one" && a.run("__sent.jobs[1]") === "echo two",
    "two safe commands in one reply both run before the model continues", a.run("JSON.stringify(__sent)"));

  toolSeat();
  a.run("window.__lessons = 0; window.__trains = 0; MeridianEngines.answer('knowledge', 'reply', function (i) { if (i.lessons) __lessons++; return { verdict: 'nothing', clean: i.reply, open: [], saved: [] }; });");
  await sendTool("```termux\nrm notes.txt\n```");
  ok(a.run("__sent && __sent.asks") === 1 && a.run("__sent.jobs.length") === 0 && /rm notes\.txt/.test(String(a.run("__sent.texts.join('\\n')")))
    && !/exit /.test(String(a.run("__sent.texts.join('\\n')"))) && a.run("__lessons") === 1,
    "a command that needs a tap is left in the answer and is not run", a.run("JSON.stringify(__sent)"));

  toolSeat();
  a.run("window.__lessons = 0; window.__trains = 0; MeridianEngines.answer('knowledge', 'reply', function (i) { if (i.lessons) __lessons++; return { verdict: 'nothing', clean: i.reply, open: [], saved: [] }; });"
    + "MeridianJobs.available = function () { return false; }; window.MeridianPhone = window.MeridianPhone || {}; MeridianPhone.startJob = function () { return 'missing'; };");
  await sendTool("```termux\necho hi\n```");
  ok(a.run("__sent && __sent.asks") === 1 && a.run("__jobs.length") === 0 && /did not run/.test(String(a.run("__sent.texts.join('\\n')"))) && a.run("__lessons") === 0 && a.run("__trains") === 0,
    "Termux not taking the job is not a result, a lesson or a training row", a.run("JSON.stringify(__sent)"));

  toolSeat();
  a.run("window.__jobMode = 'stop';");
  await sendTool("```termux\necho hi\n```");
  ok(a.run("__sent && __sent.asks") === 1 && a.run("__sent.text") == null && a.run("__sent.texts.join('\\n')") === "user:Run the safe check.\nassistant:Stopped by you." && a.run("__cancels") >= 1,
    "Stop during a command cancels it and does not ask the model again", a.run("JSON.stringify(__sent)"));

  toolSeat();
  a.run("X.mesh.on = true; X.mesh.lock = ''; X.mesh.loaded = 'small'; X.mesh.phase = 'running';"
    + "X.mesh.models = [{ id: 'small', name: 'Small', file: 'small.gguf', on: true, params: 2, jobs: [1, 2, 3, 4] }];"
    + "var p = pipeState(); p.helper = ''; p.up.helper = ''; p.fixer = ''; p.up.fixer = '';"
    + "meshLoad = function () { return Promise.resolve({ ok: true }); };"
    + "var phone = MeridianPage.need('chat.phonepage'); phone.guardStart = function (fn) { __onHeat = fn; }; phone.guardStop = function () {};"
    + "window.__jobMode = 'heat';");
  await sendTool("```termux\necho hi\n```");
  ok(a.run("__sent && __sent.asks") === 1 && /Stopped: CPU/.test(String(a.run("__sent.texts.join('\\n')"))) && a.run("__cancels") >= 1 && a.run("__sent.jobs.length") === 1,
    "Heat Guard during a command stops the turn and cancels the job", a.run("JSON.stringify(__sent)"));

  toolSeat();
  a.run("window.__jobMode = 'hang'; window.__lost = null; toolExec('echo hi').then(function (r) { __lost = r; }); JOBS.live = {}; JOBS.cur = 0;");
  for (let i = 0; i < 4; i++) await turn();
  ok(a.run("__lost && __lost.started") === false && /no longer running/.test(String(a.run("__lost && __lost.why"))),
    "a job that is no longer this chat's is not reported as finished", a.run("JSON.stringify(__lost)"));

  toolSeat();
  a.run("window.__jobMode = 'hang'; window.__late = null; toolExec('echo hi').then(function (r) { __late = r; });");
  for (let i = 0; i < 250; i++) await turn();
  ok(a.run("__late && __late.started") === false && /2 minutes/.test(String(a.run("__late && __late.why"))) && a.run("__cancels") >= 1,
    "a command that never answers is cancelled and is not a result", a.run("JSON.stringify(__late)"));

  toolSeat();
  a.run("window.__replies = ['```termux\\necho one\\n```', '```termux\\necho two\\n```', 'Both commands finished.'];");
  await sendTool("```termux\necho one\n```", 60);
  ok(a.run("__sent && __sent.asks") === 3 && a.run("__sent.jobs.length") === 2 && a.run("__sent.jobs[0]") === "echo one" && a.run("__sent.jobs[1]") === "echo two"
    && /Both commands finished/.test(String(a.run("__sent.texts.join('\\n')"))),
    "a later reply can ask for another command in the same turn", a.run("JSON.stringify(__sent)"));

  toolSeat();
  a.run("window.__replies = ['```termux\\necho 1\\n```', '```termux\\necho 2\\n```', '```termux\\necho 3\\n```', '```termux\\necho 4\\n```', 'should not be asked'];");
  await sendTool("```termux\necho 1\n```", 80);
  ok(a.run("__sent && __sent.asks") === 4 && a.run("__sent.jobs.length") === 3 && a.run("__sent.jobs.join('|')") === "echo 1|echo 2|echo 3"
    && /waits for a tap/.test(String(a.run("__sent.texts.join('\\n')"))) && String(a.run("__sent.texts.join('\\n')")).indexOf("should not be asked") < 0,
    "three commands is the limit; a fourth is not started", a.run("JSON.stringify(__sent)"));

  toolSeat();
  a.run("agentTurn = function () { __asks++; userStop = true; return Promise.resolve(__first); };");
  await sendTool("```termux\necho hi\n```");
  ok(a.run("__sent && __sent.asks") === 1 && a.run("__sent.jobs.length") === 0 && /Stopped by you/.test(String(a.run("__sent.texts.join('\\n')"))) && !/exit /.test(String(a.run("__sent.texts.join('\\n')"))),
    "Stop before a command runs does not start it", a.run("JSON.stringify(__sent)"));

  toolSeat();
  a.run("agentTurn = function () { __asks++; if (__asks >= 2) userStop = true; return Promise.resolve(__asks === 1 ? __first : 'should not remain'); };");
  await sendTool("```termux\necho hi\n```");
  ok(a.run("__sent && __sent.asks") === 2 && a.run("__sent.jobs.length") === 1 && /hello-from-termux/.test(String(a.run("__sent.texts.join('\\n')")))
    && /Stopped by you/.test(String(a.run("__sent.texts.join('\\n')"))) && String(a.run("__sent.texts.join('\\n')")).indexOf("should not remain") < 0,
    "Stop after a command finished keeps the output and does not keep the next answer", a.run("JSON.stringify(__sent)"));

  toolSeat();
  a.run("window.__jobMode = 'core'; window.__lessons = 0; window.__trains = 0; MeridianEngines.answer('knowledge', 'reply', function (i) { if (i.lessons) __lessons++; return { verdict: 'nothing', clean: i.reply, open: [], saved: [] }; });");
  await sendTool("```termux\necho hi\n```");
  ok(a.run("__sent && __sent.asks") === 1 && /did not run/.test(String(a.run("__sent.texts.join('\\n')"))) && /did not take the request/.test(String(a.run("__sent.texts.join('\\n')")))
    && a.run("__lessons") === 0 && a.run("__trains") === 0,
    "Core refusing the job is not a result, a lesson or a training row", a.run("JSON.stringify(__sent)"));

  /* Run and Me-mode file writes use runTermux, not the same-turn loop. A refusal must not become "Continue with this output." */
  toolSeat();
  a.run("window.__oldToast = toast; window.__oldSend = chatSlots.send; window.__oldTrain = trainAll; X.teacher = false;"
    + "window.__drafts = []; window.__toasts = []; window.__rows = [{ outcome: null, reply: 'please write notes.txt', role: 'chat', prompt: 'save it' }];"
    + "trainAll = function () { return __rows; }; toast = function (m) { __toasts.push(String(m)); };"
    + "chatSlots.send = function () { __drafts.push(String(draft).slice(0, 500)); };"
    + "window.__jobMode = 'core'; busy = false; meChain = 0;"
    + "runTermux({ cmd: 'printf %s hello > \"$HOME/notes.txt\"', label: 'write notes.txt (checked in the sandbox)', hold: false }, true);");
  for (let i = 0; i < 8; i++) await turn();
  ok(a.run("__drafts.length") === 0 && /did not take the request/.test(String(a.run("__toasts.join('\\n')")))
    && a.run("__jobs.length") === 1 && a.run("__rows[0].outcome") == null
    && !/Continue with this output/.test(String(a.run("__drafts.join('\\n')"))),
    "a confirmed write that Core did not take is not sent back as command output", a.run("JSON.stringify({ drafts: __drafts, toasts: __toasts, jobs: __jobs.length, outcome: __rows[0].outcome })"));

  toolSeat();
  a.run("X.teacher = false; window.__drafts = []; window.__toasts = [];"
    + "toast = function (m) { __toasts.push(String(m)); }; chatSlots.send = function () { __drafts.push(String(draft).slice(0, 500)); };"
    + "window.__jobMode = 'fail'; busy = false; meChain = 0; runTermux('echo hi', true);");
  for (let i = 0; i < 8; i++) await turn();
  ok(a.run("__drafts.length") === 1 && /no such file/.test(String(a.run("__drafts[0]"))) && /Continue with this output/.test(String(a.run("__drafts[0]"))) && /exit 1/.test(String(a.run("__drafts[0]"))),
    "a real non-zero exit on the confirm path still goes back to the model", a.run("JSON.stringify(__drafts)"));

  toolSeat();
  a.run("X.teacher = false; window.__drafts = []; chatSlots.send = function () { __drafts.push(String(draft).slice(0, 500)); };"
    + "window.__jobMode = 'ok'; busy = false; meChain = 0; runTermux('echo hi', true);");
  for (let i = 0; i < 8; i++) await turn();
  ok(a.run("__drafts.length") === 1 && /hello-from-termux/.test(String(a.run("__drafts[0]"))) && /exit 0/.test(String(a.run("__drafts[0]"))),
    "a real exit 0 on the confirm path still goes back to the model", a.run("JSON.stringify(__drafts)"));
  a.run("toast = __oldToast; chatSlots.send = __oldSend; trainAll = __oldTrain;");

  toolSeat();
  a.run("try { Object.defineProperty(document, 'hidden', { configurable: true, get: function () { return true; } }); } catch (e) {}");
  await sendTool("```termux\necho hi\n```");
  ok(a.run("__sent && __sent.asks") === 2 && a.run("__sent.jobs.length") === 1 && /hello-from-termux/.test(String(a.run("__sent.texts.join('\\n')"))) && a.run("__cancels") === 0,
    "hiding Chat does not cancel a command or drop its result", a.run("JSON.stringify(__sent)"));

  const badCall = JSON.stringify({ choices: [{ message: { role: "assistant", content: "", tool_calls: [
    { type: "function", function: { name: "run_command", arguments: "{bad" } },
    { type: "function", function: { name: "explode", arguments: "{}" } },
    { type: "function", function: { name: "run_command", arguments: "{\"command\":\"echo ok\"}" } }
  ] } }] });
  a.run("window.__core = coreResult({ state: 'done', text: " + JSON.stringify(badCall) + ", code: 200 });");
  ok(a.run("__core && __core.ok") === true && /Not run:/.test(String(a.run("__core && __core.content"))) && /unknown tool/.test(String(a.run("__core && __core.content")))
    && /```termux\necho ok\n```/.test(String(a.run("__core && __core.content"))) && !/```termux\n\{bad/.test(String(a.run("__core && __core.content"))),
    "invalid tool arguments and an unknown tool are not run; a valid command becomes the one block", a.run("JSON.stringify(__core)"));

  toolSeat();
  a.run("window.__jobMode = 'core'; window.__ran = null; jobRun('echo hi').then(function (r) { __ran = r; });");
  for (let i = 0; i < 6; i++) await turn();
  ok(a.run("__ran && __ran.done") === false && /did not take the request/.test(String(a.run("__ran && __ran.out"))) && a.run("__ran && __ran.code") == null,
    "the teacher's runner does not report a Core refusal as a finished exit", a.run("JSON.stringify(__ran)"));

  toolSeat();
  a.run("window.__jobMode = 'fail'; window.__ran = null; jobRun('echo hi').then(function (r) { __ran = r; });");
  for (let i = 0; i < 6; i++) await turn();
  ok(a.run("__ran && __ran.done") === true && Number(a.run("__ran && __ran.code")) === 1 && /no such file/.test(String(a.run("__ran && __ran.out"))),
    "a real non-zero exit is still a finished job for the teacher", a.run("JSON.stringify(__ran)"));

  async function teach(mode) {
    a.run("window.__jobMode = " + JSON.stringify(mode) + "; window.__teach = null; window.__trains = 0; window.__drafts = [];"
      + "meTainted = false; X.me = true; busy = false; meChain = 0;"
      + "trainLog = function () { __trains++; };"
      + "chatSlots.send = function () { __drafts.push(String(draft).slice(0, 400)); };"
      + "window.MeridianPhone = window.MeridianPhone || {}; MeridianPhone.hasProviderKey = function () { return true; };"
      + "cfg.seats = [{ id: 's1', name: 'Online', mode: 'online', provider: 'groq', model: 'm' }];"
      + "if (!window.__oldTeacherAsk) window.__oldTeacherAsk = teacherAsk;"
      + "teacherAsk = function () { return Promise.resolve({ ok: true, text: '```termux\\necho hi\\n```' }); };"
      + "teacherRescue({ prompt: 'save it', role: 'chat' }, 'echo hi', 'no such file', 1).then(function (r) { __teach = r; }, function (e) { __teach = { err: String(e && e.message || e) }; });");
    for (let i = 0; i < 10; i++) await turn();
  }
  toolSeat();
  await teach("core");
  ok(a.run("__teach && __teach.ok") === false && /did not take the request/.test(String(a.run("__teach && __teach.why")))
    && !/fix failed/.test(String(a.run("__teach && __teach.why"))) && a.run("__trains") === 0 && a.run("__drafts.length") === 0,
    "a teacher fix that Core did not take is not a failed command and is not sent on", a.run("JSON.stringify({ teach: __teach, trains: __trains, drafts: __drafts })"));

  toolSeat();
  await teach("fail");
  ok(a.run("__teach && __teach.ok") === false && /fix failed/.test(String(a.run("__teach && __teach.why"))) && /exit 1/.test(String(a.run("__teach && __teach.why")))
    && a.run("__trains") === 0 && a.run("__drafts.length") === 0,
    "a teacher fix that really exits 1 is a failed fix, not a Core refusal", a.run("JSON.stringify(__teach)"));

  toolSeat();
  await teach("ok");
  ok(a.run("__teach && __teach.ok") === true && a.run("__drafts.length") === 1 && /hello-from-termux/.test(String(a.run("__drafts.join('\\n')")))
    && /Continue with this output/.test(String(a.run("__drafts.join('\\n')"))) && a.run("__trains") === 1,
    "a teacher fix that exits 0 still goes back to the model", a.run("JSON.stringify({ teach: __teach, drafts: __drafts, trains: __trains })"));
  a.run("if (window.__oldTeacherAsk) teacherAsk = __oldTeacherAsk; if (window.__oldSend) chatSlots.send = __oldSend;");

  a.run("agentTurn = __oldAsk; webBlock = __oldWeb; X.me = false;");

  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})();
