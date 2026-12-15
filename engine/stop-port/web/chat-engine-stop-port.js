/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* 3.0.00 chats kept on disk (--slot-save-path): the chat in the server's slot is saved to a file before the server stops
   (the start script, slotSaveBeforeKill), and the first answer after a restart restores it, so a long chat is not read again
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
    const t = setInterval(function () {
      n++; const rec = coreRecord(id);
      if (rec && rec.state === "running" && n < 120) return;
      if (!rec && n < 120) return;
      clearInterval(t); res(!!(rec && rec.state === "done"));
    }, 250);
  });
}
/* engine/stop-port is the one stop: the Termux line that runs its stop.sh (a port, or "all" before a llama-bench run).
   The script's own line is the result. STOPPED and NONE mean nothing is left. A wrapper must not print STOPPED itself. */
function killPort(port) { return 'sh "$HOME/.meridian/engine/stop-port/script/stop.sh" ' + (port === "all" ? "all" : Number(port)) + '\n'; }
function portStopResult(port, out) {
  const line = String(out || "").trim().split("\n").filter(Boolean).pop() || "";
  const id = port === "all" ? "all" : String(Number(port));
  return { line: line, gone: line === "STOPPED " + id || line === "NONE " + id };
}
function roleStop(r) {
  const p = pipeState(); if (!p.up[r]) return Promise.resolve(true);
  const port = ROLES[r].port;
  return termuxRun(killPort(port), 40).then(function (res) {
    const g = portStopResult(port, res && res.out);
    if (!g.gone) return false;
    p.up[r] = ""; p.nctx[r] = 0; saveX(); chatFire("engine");
    return true;
  });
}
