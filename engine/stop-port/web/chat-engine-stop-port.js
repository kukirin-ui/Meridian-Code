/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* 3.0.00 chats kept on disk (--slot-save-path): the chat in the server's slot is saved to a file before the server is
   replaced (engine/start-port slotKeep), and the first answer after a restart restores it, so a long chat is not read again
   from the start. One file per model file and chat; llama-server drops a cache that does not fit the model. */
function slotFile(m, chatId) { return String((m && m.file) || "").replace(/^.*\//, "").replace(/\.gguf$/i, "").replace(/[^A-Za-z0-9._-]/g, "").slice(0, 80) + "__" + String(chatId || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) + ".bin"; }
function slotCall(lm, action, chatId) {
  const tu = lm && meshTuneFor(lm);
  if (!tu || !slotsOn(tu) || !window.MeridianWork) return Promise.resolve(false);
  const id = "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), file = slotFile(lm, chatId);
  let r = ""; try { r = String(MeridianWork.start("http", id, JSON.stringify({ url: "http://127.0.0.1:" + MAIN_PORT + "/slots/0?action=" + action, body: JSON.stringify({ filename: file }) }))); } catch (e) { r = ""; }
  if (r !== "ok") return Promise.resolve(false);
  return new Promise(function (res) {
    let n = 0;
    const t = window.MeridianClock.every(1, function () {
      n++; const rec = coreRecord(id);
      if (rec && rec.state === "running" && n < 30) return;
      if (!rec && n < 30) return;
      t.stop(); res(!!(rec && rec.state === "done"));
    }, { name: "engine.slot" });
  });
}
/* engine/stop-port is the one stop: the Termux line that runs its stop.sh (a port, or "all" before a llama-bench run).
   The script's own line is the result. STOPPED and NONE mean nothing is left. A wrapper must not print STOPPED itself. */
function killPort(port) { return 'sh "$HOME/.meridian/engine/stop-port/script/stop.sh" ' + (port === "all" ? "all" : Number(port)) + '\n'; }
function portStopResult(port, out) {
  /* the script's own word, wherever it stands: Termux's "exit 0" comes after it, and read as the result it left a stopped
     model on the screen as running (S26, 27 December) */
  const id = port === "all" ? "all" : String(Number(port)), said = String(out || "").split("\n").map(function (l) { return l.trim(); }).filter(Boolean);
  const mine = said.filter(function (l) { return new RegExp("^(STOPPED|NONE|STILL) " + id + "$").test(l) || l === "BADPORT"; }).pop();
  const line = mine || said.filter(function (l) { return !/^exit \d+$/.test(l); }).pop() || "";
  return { line: line, gone: line === "STOPPED " + id || line === "NONE " + id };
}
function roleStop(r) {
  const p = pipeState(); if (!p.up[r]) return Promise.resolve(true);
  const port = ROLES[r].port;
  return MeridianEngines.script(killPort(port), 20, { from: "models" }).then(function (res) {
    const g = portStopResult(port, res && res.out);
    if (!g.gone) return false;
    p.up[r] = ""; p.nctx[r] = 0; saveX();
    return true;
  });
}

/* A model leaves Chat's list only after every server of it has stopped: its helper and judge roles, then port 8080.
   The list's state (meshDropId, meshBusy, meshStarting) is the page ground's (front/chat-kit); the stopping is here. */
function meshDrop(m) {
  if (!m || !(X.mesh && X.mesh.models || []).some(function (x) { return x.id === m.id; })) return Promise.resolve({ ok: false, why: "That model is not in the list." });
  if (meshDropId) return Promise.resolve({ ok: false, why: meshBusy() });
  const startHold = meshStarting();
  if (startHold) return Promise.resolve({ ok: false, why: startHold });
  meshDropId = m.id;
  const p = pipeState();
  const roles = ROLE_KEYS.filter(function (r) { return p.up[r] === m.id; });
  const stopped = [], still = [];
  let step = "";
  let chain = Promise.resolve(true);
  roles.forEach(function (r) {
    chain = chain.then(function (prev) {
      if (prev === false) { still.push(r); return false; }
      step = r;
      return roleStop(r).then(function (ok) {
        if (ok === false) { still.push(r); return false; }
        stopped.push(r); return true;
      });
    });
  });
  const fail = function (why) {
    if (step && stopped.indexOf(step) < 0 && still.indexOf(step) < 0) still.push(step);
    if (X.mesh.loaded) X.mesh.phase = still.indexOf("fixer") >= 0 ? "unknown" : "running";
    else X.mesh.phase = still.length ? "unknown" : "stopped";
    meshDropId = "";
    saveX(); chatFire("engine"); if (typeof paint === "function") paint();
    return { ok: false, partial: stopped.length > 0, stopped: stopped.slice(), still: still.slice(), why: why };
  };
  /* A rejection from roleStop or the port-8080 stop skips the next then's success.
     MDN: the onRejected of the following then receives it. Returning a result here fulfills the caller's promise,
     so a toast cannot treat a thrown stop as a removal. The list is still untouched. */
  return chain.then(function (ok) {
    if (ok !== false && X.mesh && X.mesh.loaded === m.id) {
      step = "fixer";
      return MeridianEngines.script(killPort(MAIN_PORT), 20, { from: "models" }).then(function (res) {
        if (!portStopResult(MAIN_PORT, res && res.out).gone) { still.push("fixer"); return false; }
        X.mesh.loaded = ""; stopped.push("fixer"); return true;
      });
    }
    return ok !== false;
  }).then(function (ok) {
    if (ok === false) return fail(m.name + " was not removed. " + (still.length ? still.join(" and ") : "the server") + " is still running it.");
    const i = X.mesh.models.findIndex(function (x) { return x.id === m.id; });
    if (i >= 0) X.mesh.models.splice(i, 1);
    if (X.mesh.lock === m.id) X.mesh.lock = "";
    if (X.mesh.loaded === m.id) X.mesh.loaded = "";
    ["fixer", "helper", "judge"].forEach(function (k) { if (p[k] === m.id) p[k] = ""; });
    if (typeof chats !== "undefined") chats.forEach(function (c) { if (c.meshOn) delete c.meshOn[m.id]; });
    if (typeof saveChats === "function" && typeof chats !== "undefined") saveChats(chats);
    if (!X.mesh.loaded) X.mesh.phase = "stopped";
    meshDropId = "";
    saveX(); chatFire("engine"); chatFire("ports"); if (typeof paint === "function") paint();
    return { ok: true, partial: false, stopped: stopped.slice(), still: [], why: m.name + " was removed from the list. The file stays." };
  }, function () { return fail(m.name + " was not removed. The stop did not finish."); });
}
