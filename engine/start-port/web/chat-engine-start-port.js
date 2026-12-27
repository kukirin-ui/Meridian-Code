/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* 3.0.33 a seat's role preset (ports-page.js ROLE) on a 10-core Xclipse phone: cores and threads only where the model's own
   settings are empty */

/* ---------- 2.4.5: old built-in entries, real context, prompt fit, errors ---------- */
/* ids of the three models that 2.1-2.4 put in the list by themselves; dropped when their file is not on the phone */

/* Free RAM before a model loads: Core's helper asks Android to drop background apps (hardware/task-killer, MeridianStopApps).
   The start waits for it (12 s at most): the Fit reads the free memory next, and read before the apps were gone it refused a
   model that would have fitted (S26, 27 December: 230 MB short). */
function meshFreeRam() {
  if (!meshTune().freeRam || !window.MeridianStopApps || !MeridianCap.has("shell")) return Promise.resolve(false);
  return Promise.race([MeridianStopApps.run({ how: "kill", running: false, what: "Free RAM" }).then(function (r) { return !!(r && r.ok); }, function () { return false; }),
    new Promise(function (res) { setTimeout(function () { res(false); }, 12000); })]);
}

function fwTable() { try { return (window.MeridianBus && MeridianBus.models && MeridianBus.models()) || null; } catch (e) { return null; } }
function fwPorts() { const t = fwTable(); return t && t.servers ? Object.keys(t.servers).filter(function (p) { return t.servers[p].role !== "search"; }).map(Number).sort() : []; }
function rerankPort() { try { return window.MeridianBus && MeridianBus.model ? MeridianBus.model("rerank") : 0; } catch (e) { return 0; } }
function fwOf(port) {
  const t = fwTable(), s = (t && t.servers[String(port)]) || {}, own = (X.framework || {})[String(port)] || {};
  const keep = /^(always|demand|manual)$/.test(own.keep) ? own.keep : /^(always|demand|manual)$/.test(s.keep) ? s.keep : "manual";
  let idle = /^\d{1,3}$/.test(String(own.idle)) ? Number(own.idle) : Number(s.idle) || 0;
  if (rerankPort() && Number(port) === rerankPort() && MeridianPage.need("chat.portwin")) idle = Number(MeridianPage.need("chat.portwin").semCfg(port).idle) || 0;   /* the search index puts the reranker to sleep */
  return { keep: keep, idle: keep === "demand" ? Math.min(720, idle) : 0 };
}
function fwState() { const o = {}; fwPorts().forEach(function (p) { o[p] = fwOf(p); }); return o; }
/* each port's idle minutes, read by its keeper every minute (0 = never); the reranker's by the search index */
function fwIdleScript() { const fw = fwState(); return Object.keys(fw).map(function (p) { return 'mkdir -p "$HOME/.meridian/ports/' + p + '"; echo ' + fw[p].idle + ' > "$HOME/.meridian/ports/' + p + '/idle"\n'; }).join(""); }
/* what every job writes first: each port's idle minutes (small). The port's own keeper reads them (engine/start-port start.sh,
   meridian-hold) and stops a server that did nothing for that long. The presets are written per port, by the start itself. */
function wakeWrite() {
  const f = fixerModel(), tu = f && !f.missing ? meshTuneFor(f) : null;   /* the owner's size for chats on disk, MB (start.sh keeps to it) */
  return 'mkdir -p "$HOME/.meridian/ports" "$HOME/.meridian/slots"; echo ' + (tu && advOk(tu, "slotcap") ? tu.adv.slotcap : "2048") + ' > "$HOME/.meridian/slots/cap"\n' + fwIdleScript();
}
/* 3.0.37 Guard › Quiet the phone: when it is on, the apps a model does not need stop before any model loads */
function quietFirst() { return MeridianPage.need("chat.phonefocus") && MeridianPage.need("chat.phonefocus").auto() ? MeridianPage.need("chat.phonefocus").run().then(function (r) { if (r && r.ok && r.msg) toast(r.msg); }, function () { }) : Promise.resolve(); }

const OLD_BUILTIN = ["q4", "q9", "g4"];

function startKilled(out) { return /^(FAIL|SLOW|BADMODEL)\b/m.test(String(out || "")); }
function meshLoad(m) {
  const hold = typeof meshBusy === "function" ? meshBusy() : "";
  if (hold) return Promise.resolve({ ok: false, msg: hold });
  if (typeof loadBusy !== "undefined" && loadBusy) return Promise.resolve({ ok: false, msg: typeof meshStarting === "function" ? meshStarting() : "A model is starting." });
  if (typeof loadBusy !== "undefined") loadBusy = m && m.id || "1";
  if (X.mesh) X.mesh.phase = "starting";
  return quietFirst().then(function () {
    const again = typeof meshBusy === "function" ? meshBusy() : "";
    if (again) return { ok: false, msg: again };
    return meshLoadNow(m);
  }).then(function (r) {
    if (typeof loadBusy !== "undefined") loadBusy = "";
    if (r && r.ok && X.mesh) X.mesh.phase = "running";
    else if (X.mesh && X.mesh.phase === "starting") X.mesh.phase = X.mesh.loaded ? "unknown" : "unknown";
    return r || { ok: false, msg: "The model did not start." };
  }, function () {
    if (typeof loadBusy !== "undefined") loadBusy = "";
    if (X.mesh && X.mesh.phase === "starting") X.mesh.phase = "unknown";
    return { ok: false, msg: "The load did not finish." };
  });
}
/* Chats on disk: before the main server is replaced, the chat in its slot is saved, so its next answer after the restart does
   not read the whole chat again (agent/turn restores it). Nothing saved: the chat is read again, as without this. */
function slotKeep() {
  const was = X.mesh && X.mesh.loaded ? meshModels().find(function (x) { return x.id === X.mesh.loaded; }) : null, chat = X.slotChat;
  if (!was || !chat || !slotsOn(meshTuneFor(was))) return Promise.resolve(false);
  return slotCall(was, "save", chat).then(function (ok) {
    if (!ok) return false;
    X.slotSaved = X.slotSaved || {}; X.slotSaved[slotFile(was, chat)] = Date.now();
    Object.keys(X.slotSaved).sort(function (a, b) { return X.slotSaved[b] - X.slotSaved[a]; }).slice(50).forEach(function (k) { delete X.slotSaved[k]; });
    return true;
  }, function () { return false; });
}
function meshLoadNow(m) {
  return slotKeep().then(function () { return new Promise(function (resolve) {
    if (live) { live.status = "Freeing RAM, then loading " + m.name + "…"; paint(); }
    meshFreeRam().then(function () { return MeridianEngine.start(MAIN_PORT, MeridianPreset.forModel(MAIN_PORT, m), 900); }).then(function (res) {
      if (res.why) { resolve({ ok: false, msg: res.why }); return; }
      const out = String(res.out || "");
      if (/READY/.test(out)) { if (/STANDALONE/.test(out)) watchSay(m.name + " started by Chat itself: Meridian Core is not running, so no memory check ran first", "warn"); m.loraIds = null; const li = out.match(/LORA_IDS (\[.*\])/); if (li) { try { const ids = {}; JSON.parse(li[1]).forEach(function (a) { if (a && a.path != null) ids[a.path] = a.id; }); m.loraIds = Object.keys(ids).length ? ids : null; } catch (e) { } }
        /* 3.0.00: what the server runs with: speculative decoding (method or off), the file's MTP head, the GPU's matrix cores;
           a chat saved before the restart can come back from disk, the new server's slot is empty */
        const sp = out.match(/SPEC (\S+)/), mt = out.match(/MTP (\d)/), vk = out.match(/VKINFO ([^\n]*)/);
        m.specOn = sp ? sp[1] : ""; m.mtp = mt ? Number(mt[1]) : -1; m.vkinfo = vk ? vk[1].slice(0, 120) : (m.vkinfo || ""); m.moeOn = /MOE experts/.test(out);
        X.slotChat = "";
        const nc = out.match(/NCTX (\d+)/); m.nctx = nc ? Number(nc[1]) : 0; m.ctxAsked = meshTuneFor(m).ctx; m.sig = tuneSig(meshTuneFor(m)); X.mesh.loaded = m.id; X.mesh.phase = "running"; m.dirty = false; m.missing = false; m.ran = /BACKEND cpu\+gpu/.test(out) ? "CPU+GPU" : /BACKEND cpu/.test(out) ? "CPU" : "GPU"; m.note = (out.match(/NOTE ([^\n]*)/) || [])[1] || ""; saveX(); watchSay(m.name + " is running" + (m.ran ? " (" + m.ran + ")" : ""), "info"); resolve({ ok: true }); return; }
      if (startKilled(out)) { X.mesh.loaded = ""; X.mesh.phase = "stopped"; }
      else X.mesh.phase = "unknown";
      saveX();
      if (/MISSING/.test(out) && OLD_BUILTIN.indexOf(m.id) >= 0) { X.mesh.models = X.mesh.models.filter(function (x) { return x !== m; }); saveX(); resolve({ ok: false, missing: true, msg: m.name + " was a built-in example and its file is not on the phone, so it was removed from the list." }); }
      else if (/MISSING/.test(out)) { m.missing = true; saveX(); resolve({ ok: false, missing: true, msg: m.name + (": the file is not on the phone (" + meshPath(m.file) + "). Fix the path in Models, or remove it.") }); }
      else if (/^NOCORE/m.test(out)) { const why = String(res.why || "").trim() || "Meridian Core starts the model servers: install or open Meridian Core, then load the model again."; watchSay(m.name + " did not start", "error"); resolve({ ok: false, msg: m.name + " did not start. " + why }); }
      else if (/ARCH_UNKNOWN/.test(out)) { const a = out.match(/ARCH_UNKNOWN (\S+) ?(\S*)/) || []; resolve({ ok: false, msg: m.name + ": the llama.cpp that would run it (" + (a[2] || "llama-server") + ") does not know its architecture, " + (a[1] || "?") + ". In Tweaks › Ports give this port a build preset (GPU or CPU build) and press Build now: a build from today's llama.cpp knows it." }); }
      else if (/^(NOFIT|TIGHT)\b/m.test(out)) {   /* Core's Fit: said in words, and the turn takes a smaller one */
        const f = out.match(/^(?:NOFIT|TIGHT) (?:(\d+) (\d+)|the Governor: ([^\n]*))/m) || [], gb = function (mb) { return (Number(mb) / 1024).toFixed(1); };
        const why = f[1] ? "needs about " + gb(f[1]) + " GB and " + gb(f[2]) + " GB is free" : f[3] || "does not fit into the free memory";
        watchSay(m.name + " did not start: " + why, "warn"); resolve({ ok: false, nofit: true, msg: m.name + (f[3] ? ": " : " ") + why + "." });
      }
      else { watchSay(m.name + " did not start", "error"); if (MeridianPage.need("catalog.moe")) MeridianPage.need("catalog.moe").failed(m.id); resolve({ ok: false, msg: MeridianEngine.why(MAIN_PORT, m.name, out) || m.name + " did not start." + "\n```\n" + (out || "(no answer from the start script)").slice(-1500) + "\n```" }); }
    });
  }); });
}
/* start (or restart with another model or settings) one of them; one Termux job, like loading the main model */
function roleStart(r) {
  const m = roleModel(r);
  if (!m) return Promise.resolve({ ok: true });
  const hold = typeof meshBusy === "function" ? meshBusy() : "";
  if (hold) return Promise.resolve({ ok: false, msg: hold });
  if (typeof roleBusy !== "undefined" && roleBusy) return Promise.resolve({ ok: false, msg: "Another model is starting." });
  roleBusy = r;
  return meshFreeRam().then(quietFirst).then(function () {
    const again = typeof meshBusy === "function" ? meshBusy() : "";
    if (again) return { ok: false, msg: again, held: true };
    return MeridianEngine.start(ROLES[r].port, MeridianPreset.forModel(ROLES[r].port, m));
  }).then(function (res) {
    roleBusy = "";
    if (res && res.held) return { ok: false, msg: res.msg };
    const out = String(res.out || ""), p = pipeState();
    if (/READY/.test(out)) {
      const nc = out.match(/NCTX (\d+)/);
      p.up[r] = m.id; p.nctx[r] = nc ? Number(nc[1]) : 0; p.sig[r] = tuneSig(meshTuneFor(m)); p.ran[r] = /BACKEND cpu\+gpu/.test(out) ? "CPU+GPU" : /BACKEND cpu/.test(out) ? "CPU" : "GPU";
      /* its adapters' ids, so a line 2 turn in Chat names its adapter the way a line 1 turn does */
      m.loraIds = null; const li = out.match(/LORA_IDS (\[.*\])/); if (li) { try { const ids = {}; JSON.parse(li[1]).forEach(function (a) { if (a && a.path != null) ids[a.path] = a.id; }); m.loraIds = Object.keys(ids).length ? ids : null; } catch (e) { } }
      p.note = (out.match(/NOTE ([^\n]*)/) || [])[1] || ""; saveX(); chatFire("engine");
      return { ok: true };
    }
    if (startKilled(out)) { p.up[r] = ""; p.nctx[r] = 0; }
    if (/MISSING/.test(out)) { m.missing = true; p.note = m.name + ": the file is not on the phone."; }
    else p.note = MeridianEngine.why(ROLES[r].port, m.name, out) || m.name + " did not start as " + ROLES[r].title + ". " + (out.replace(/\n?exit \d+\s*$/, "").split("\n").filter(Boolean).slice(-2).join(" ").slice(0, 200) || res.out || "");
    saveX(); chatFire("engine");
    return { ok: false, msg: p.note };
  }, function () {
    roleBusy = "";
    return { ok: false, msg: "The start did not finish." };
  });
}
