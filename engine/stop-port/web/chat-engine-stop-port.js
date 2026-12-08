/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. This station's functions, in their old order. */

/* 3.0.00 chats kept on disk (--slot-save-path): the chat in the server's slot is saved to a file before the server stops
   (the start script, slotSaveBeforeKill), and the first answer after a restart restores it, so a long chat is not read again
   from the start. One file per model file and chat; llama-server drops a cache that does not fit the model. */
function slotFile(m, chatId) { return String((m && m.file) || "").replace(/^.*\//, "").replace(/\.gguf$/i, "").replace(/[^A-Za-z0-9._-]/g, "").slice(0, 80) + "__" + String(chatId || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) + ".bin"; }
function slotSaveBeforeKill() {
  const lm = X.mesh && X.mesh.loaded ? meshModels().find(function (x) { return x.id === X.mesh.loaded; }) : null;
  if (!lm || !X.slotChat || !slotsOn(meshTuneFor(lm))) { X.slotPending = ""; return ""; }
  X.slotPending = slotFile(lm, X.slotChat);
  return 'curl -s -m 30 -X POST -H "Content-Type: application/json" -d ' + sq(JSON.stringify({ filename: X.slotPending })) + ' "http://127.0.0.1:' + MAIN_PORT + '/slots/0?action=save" 2>/dev/null | grep -q n_saved && echo SLOT_SAVED\n';
}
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
/* stop only the llama-server on one port: pgrep -x matches the process name, so this job's own shell is never hit, and the
   command line names the port (it is the last argument of every start, hence the trailing space after tr) */
/* 3.0.34 loading on 8080 stops what runs on 8080 and any llama-server on a port Chat does not know (a stray one holding
   RAM); every other port (8081, 8082, the search model, ports the owner added) keeps running: each port is its own */
function killMain() {
  const keep = ((window.MeridianPorts && MeridianPorts.syncExtra) ? MeridianPorts.syncExtra() : []).map(function (x) { return x.port; }).filter(function (p) { return p !== MAIN_PORT; });
  return 'for p in $(pgrep -x llama-server); do C=$(tr "\\0" " " < /proc/$p/cmdline); case "$C" in ' + (keep.length ? keep.map(function (p) { return '*"--port ' + p + ' "*'; }).join("|") + ') ;; ' : '') + '*) kill $p;; esac; done; ';
}
function killPort(port, sig) { return 'for p in $(pgrep -x llama-server); do tr "\\0" " " < /proc/$p/cmdline | grep -q -- "--port ' + port + ' " && kill ' + (sig ? sig + " " : "") + '$p; done\n'; }
function roleStop(r) {
  const p = pipeState(); if (!p.up[r]) return Promise.resolve(true);
  p.up[r] = ""; p.nctx[r] = 0; saveX(); brainSync();
  return termuxRun(killPort(ROLES[r].port) + "echo STOPPED", 40).then(function (res) { return /STOPPED/.test(String(res.out || "")); });
}
