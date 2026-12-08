/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. This station's functions, in their old order. */


/* 3.0.33 a seat's role preset (ports-page.js ROLE) on a 10-core Xclipse phone: cores and threads only where the model's own
   settings are empty */
function portTune(tu, m, port) {
  const big = xclipse() && (Number(navigator.hardwareConcurrency) || 0) >= 10;
  const r = window.MeridianPorts && MeridianPorts.role ? MeridianPorts.role(port, (m && m.tune) || {}, big) : {};
  return Object.keys(r).length ? Object.assign({}, tu, r) : tu;
}
function meshLoad(m) { return quietFirst().then(function () { return meshLoadNow(m); }); }
function meshLoadNow(m) {
  return new Promise(function (resolve) {
    if (live) { live.status = "Freeing RAM, then loading " + m.name + "…"; paint(); }
    meshFreeRam();
    MeridianEngine.start(MAIN_PORT, MeridianPreset.forModel(MAIN_PORT, m), 900).then(function (res) {
      if (res.why) { resolve({ ok: false, msg: termuxWhy(res.why) || res.why }); return; }
      const out = String(res.out || "");
      if (/READY/.test(out)) { m.loraIds = null; const li = out.match(/LORA_IDS (\[.*\])/); if (li) { try { const ids = {}; JSON.parse(li[1]).forEach(function (a) { if (a && a.path != null) ids[a.path] = a.id; }); m.loraIds = Object.keys(ids).length ? ids : null; } catch (e) { } }
        /* 3.0.00: what the server runs with: speculative decoding (method or off), the file's MTP head, the GPU's matrix cores;
           a chat saved before the restart can come back from disk, the new server's slot is empty */
        const sp = out.match(/SPEC (\S+)/), mt = out.match(/MTP (\d)/), vk = out.match(/VKINFO ([^\n]*)/);
        m.specOn = sp ? sp[1] : ""; m.mtp = mt ? Number(mt[1]) : -1; m.vkinfo = vk ? vk[1].slice(0, 120) : (m.vkinfo || ""); m.moeOn = /MOE experts/.test(out);
        if (/SLOT_SAVED/.test(out) && X.slotPending) { X.slotSaved = X.slotSaved || {}; X.slotSaved[X.slotPending] = Date.now(); const ks = Object.keys(X.slotSaved).sort(function (a, b) { return X.slotSaved[b] - X.slotSaved[a]; }); ks.slice(50).forEach(function (k) { delete X.slotSaved[k]; }); }
        X.slotChat = ""; X.slotPending = "";
        const nc = out.match(/NCTX (\d+)/); m.nctx = nc ? Number(nc[1]) : 0; m.ctxAsked = meshTuneFor(m).ctx; m.sig = tuneSig(meshTuneFor(m)); X.mesh.loaded = m.id; m.missing = false; m.ran = /BACKEND cpu\+gpu/.test(out) ? "CPU+GPU" : /BACKEND cpu/.test(out) ? "CPU" : "GPU"; m.note = (out.match(/NOTE ([^\n]*)/) || [])[1] || ""; saveX(); watchSay(m.name + " is running" + (m.ran ? " (" + m.ran + ")" : ""), "info"); resolve({ ok: true }); return; }
      X.mesh.loaded = ""; saveX();
      if (/MISSING/.test(out) && OLD_BUILTIN.indexOf(m.id) >= 0) { X.mesh.models = X.mesh.models.filter(function (x) { return x !== m; }); saveX(); resolve({ ok: false, missing: true, msg: m.name + " was a built-in example and its file is not on the phone, so it was removed from the list." }); }
      else if (/MISSING/.test(out)) { m.missing = true; saveX(); resolve({ ok: false, missing: true, msg: m.name + (": the file is not on the phone (" + meshPath(m.file) + "). Fix the path in Models, or remove it.") }); }
      else if (/ARCH_UNKNOWN/.test(out)) { const a = out.match(/ARCH_UNKNOWN (\S+) ?(\S*)/) || []; resolve({ ok: false, msg: m.name + ": the llama.cpp that would run it (" + (a[2] || "llama-server") + ") does not know its architecture, " + (a[1] || "?") + ". In Tweaks › Ports give this port a build preset (GPU or CPU build) and press Build now: a build from today's llama.cpp knows it." }); }
      else { watchSay(m.name + " did not start", "error"); if (window.MeridianMoE) MeridianMoE.failed(m.id); resolve({ ok: false, msg: m.name + " did not start." + "\n```\n" + (out || "(no answer from the start script)").slice(-1500) + "\n```" }); }
    });
  });
}
function startDetached(port, sc, maxSec) {
  const D = '"$HOME/.meridian/ports/' + port + '"';
  /* the start runs detached in Termux (run.sh: this start's own lines), so the page reads its output while it loads */
  const launch = wakeWrite() + 'mkdir -p ' + D + '; printf %s ' + sq(btoa(unescape(encodeURIComponent(sc + "\n")))) + ' | base64 -d > ' + D + '/run.sh\n'
    + 'cd ' + D + ' && rm -f start.out start.end && (setsid nohup sh -c \'sh run.sh > start.out 2>&1; echo "EXIT $?" > start.end\' > /dev/null 2>&1 < /dev/null &) && echo STARTED';
  return termuxRun(launch, 60).then(function (r) {
    if (!/STARTED/.test(String(r.out || ""))) { const why = String(r.out || "").trim() || "Termux did not take the start"; return { ok: false, out: why, why: why }; }
    startReads++;
    const t0 = Date.now(), max = (maxSec || 900) * 1000, me = { port: port, t0: t0 };
    starting.push(me); jobShow();
    let shown = 0;
    return new Promise(function (resolve) {
      const end = function (res) { startReads = Math.max(0, startReads - 1); const k = starting.indexOf(me); if (k >= 0) starting.splice(k, 1); jobShow(); resolve(res); };
      const step = function () {
        termuxRun('cd ' + D + ' 2>/dev/null || exit 0; cat start.end 2>/dev/null; echo ---OUT; tail -c 60000 start.out 2>/dev/null', 40, 0, true).then(function (q) {
          const t = String(q.out || ""), k = t.indexOf("---OUT\n"), st = k >= 0 ? t.slice(0, k).trim() : "", out = k >= 0 ? t.slice(k + 7) : "";
          const lines = out.split("\n"); if (/[^\n]$/.test(out) && !/^EXIT/.test(st)) lines.pop();
          if (lines.length > shown && window.MeridianPortWin && MeridianPortWin.say) MeridianPortWin.say(port, lines.slice(shown).filter(Boolean).join("\n"));
          shown = Math.max(shown, lines.length);
          if (/^EXIT/.test(st)) { end({ ok: true, out: out + "\n" + st.toLowerCase() }); return; }
          if (Date.now() - t0 > max) { end({ ok: false, out: out + "\nstill starting after " + Math.round(max / 1000) + " s" }); return; }
          setTimeout(step, 2000);
        });
      };
      setTimeout(step, 800);
    });
  });
}
/* start (or restart with another model or settings) one of them; one Termux job, like loading the main model */
function roleStart(r) {
  const m = roleModel(r);
  if (!m) return Promise.resolve({ ok: true });
  if (roleBusy) return Promise.resolve({ ok: false, msg: "Another model is starting." });
  roleBusy = r; meshFreeRam();
  return quietFirst().then(function () { return MeridianEngine.start(ROLES[r].port, MeridianPreset.forModel(ROLES[r].port, m)); }).then(function (res) {
    roleBusy = "";
    const out = String(res.out || ""), p = pipeState();
    if (/READY/.test(out)) {
      const nc = out.match(/NCTX (\d+)/);
      p.up[r] = m.id; p.nctx[r] = nc ? Number(nc[1]) : 0; p.sig[r] = tuneSig(meshTuneFor(m)); p.ran[r] = /BACKEND cpu\+gpu/.test(out) ? "CPU+GPU" : /BACKEND cpu/.test(out) ? "CPU" : "GPU";
      /* its adapters' ids, so a line 2 turn in Chat names its adapter the way a line 1 turn does */
      m.loraIds = null; const li = out.match(/LORA_IDS (\[.*\])/); if (li) { try { const ids = {}; JSON.parse(li[1]).forEach(function (a) { if (a && a.path != null) ids[a.path] = a.id; }); m.loraIds = Object.keys(ids).length ? ids : null; } catch (e) { } }
      p.note = (out.match(/NOTE ([^\n]*)/) || [])[1] || ""; saveX(); brainSync();
      return { ok: true };
    }
    p.up[r] = ""; p.nctx[r] = 0;
    if (/MISSING/.test(out)) { m.missing = true; p.note = m.name + ": the file is not on the phone."; }
    else p.note = m.name + " did not start as " + ROLES[r].title + ". " + (out.split("\n").filter(Boolean).slice(-2).join(" ").slice(0, 200) || res.out || "");
    saveX(); brainSync();
    return { ok: false, msg: p.note };
  });
}
