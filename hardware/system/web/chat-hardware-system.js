/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. This station's functions, in their old order. */

function sys(p) { try { return String(MeridianPhone.sysRead(p) || ""); } catch (e) { return ""; } }
function readPhone() {
  const out = { cores: [] };
  const mi = sys("/proc/meminfo");
  const kb = function (k) { const m = mi.match(new RegExp("^" + k + ":\\s+(\\d+)", "m")); return m ? Number(m[1]) : 0; };
  out.memTotal = kb("MemTotal"); out.memAvail = kb("MemAvailable"); out.swapTotal = kb("SwapTotal"); out.swapFree = kb("SwapFree");
  for (let i = 0; i < 16; i++) {
    const cur = Number(sys("/sys/devices/system/cpu/cpu" + i + "/cpufreq/scaling_cur_freq").trim());
    const max = Number(sys("/sys/devices/system/cpu/cpu" + i + "/cpufreq/cpuinfo_max_freq").trim());
    if (!cur && !max) { if (i > 0 && !sys("/sys/devices/system/cpu/cpu" + i + "/online")) break; out.cores.push({ i: i, off: true }); continue; }
    out.cores.push({ i: i, cur: Math.round(cur / 1000), max: Math.round(max / 1000) });
  }
  /* 2.4.5: Now, Limit (the current cap) and Hardware max, each with its file (kit/hubweb/mclock.js) */
  const ck = window.MClock ? MClock.fromRead(sys) : { gpu: null, cpu: [] };
  out.clusters = ck.cpu;
  if (ck.gpu) { out.gpu = ck.gpu; out.gpuMhz = ck.gpu.now; }
  const useCore = function (raw) { if (!window.MClock) return; const mc = MClock.parse(raw); if (mc.gpu && mc.gpu.now) { out.gpu = mc.gpu; out.gpuMhz = mc.gpu.now; out.viaCore = true; } if (mc.cpu.length) out.clusters = mc.cpu; };
  const GPU_CMD = "cd /sys/kernel/gpu 2>/dev/null && for f in gpu_busy gpu_utilization gpu_tmu; do printf '%s=%s\\n' $f \"$(head -c 40 $f 2>/dev/null)\"; done; cd /\n" + (window.MClock ? MClock.SH : "");
  if (!out.gpuMhz && window.MeridianAsync) {
    /* the helper reads the GPU in the background; the sheet shows the last answer */
    if (!coreUpNow()) out.coreDown = true;
    else {
      if (!gpuCache.busy && Date.now() - gpuCache.at > 1500) { gpuCache.busy = true; coreAsync("live", GPU_CMD, function (r) { gpuCache.busy = false; gpuCache.at = Date.now(); gpuCache.out = String((r && r.out) || ""); const g = {}; String((r && r.out) || "").split("\n").forEach(function (l) { const k = l.split("="); if (k[1]) g[k[0]] = k[1].trim(); }); gpuCache.g = g; }); }
      const g = gpuCache.g || {};
      useCore(gpuCache.out || "");
      const busyV = g.gpu_utilization || g.gpu_busy; if (busyV) out.gpuBusy = Number(String(busyV).replace(/[^\d.]/g, "")) || 0;
      if (g.gpu_tmu) { const tv = Number(String(g.gpu_tmu).split(/\s+/)[0]); if (tv) out.gpuC = tv > 1000 ? Math.round(tv / 1000) : tv; }
    }
  } else if (!out.gpuMhz && window.MeridianElevate) {
    /* Android hides the GPU from apps; Meridian Core's shell helper can read it (same as Gaming). */
    try {
      if (MeridianElevate.state() === 1) {
        const r = JSON.parse(MeridianElevate.run(GPU_CMD) || "{}");
        const g = {}; String(r.out || "").split("\n").forEach(function (l) { const k = l.split("="); if (k[1]) g[k[0]] = k[1].trim(); });
        useCore(String(r.out || ""));
        const busyV = g.gpu_utilization || g.gpu_busy; if (busyV) out.gpuBusy = Number(String(busyV).replace(/[^\d.]/g, "")) || 0;
        if (g.gpu_tmu) { const tv = Number(String(g.gpu_tmu).split(/\s+/)[0]); if (tv) out.gpuC = tv > 1000 ? Math.round(tv / 1000) : tv; }
      } else out.coreDown = true;
    } catch (e) {}
  }
  try { const t = Number(MeridianPhone.batteryTemp()); if (t > -1000) out.battC = t / 10; } catch (e) {}
  /* the local model is the mesh model loaded in Termux */
  const lm = X.mesh ? meshModels().find(function (m) { return m.id === X.mesh.loaded; }) : null, ltu = lm ? meshTuneFor(lm) : meshTune();
  out.model = lm ? lm.name : ""; out.modelFile = lm ? meshPath(lm.file) : ""; out.loaded = !!lm; out.loadedDesc = lm ? "llama-server in Termux" : "";
  out.threads = ltu.threads; out.ctx = lm && lm.nctx ? lm.nctx : ltu.ctx; out.ctxSet = ltu.ctx;
  return out;
}
function gb(kbv) { return (kbv / 1048576).toFixed(1) + " GB"; }
function phoneFacts(r) {
  const on = r.cores.filter(function (c) { return !c.off; });
  const lines = [];
  if (r.memTotal) lines.push("RAM: " + gb(r.memTotal) + " total, " + gb(r.memAvail) + " free right now" + (r.swapTotal ? "; swap " + gb(r.swapTotal) + " (" + gb(r.swapFree) + " free)" : "") + ".");
  if (r.cores.length) lines.push("CPU: " + r.cores.length + " cores, " + on.length + " online. Current/max MHz per core: " + r.cores.map(function (c) { return "cpu" + c.i + " " + (c.off ? "off" : c.cur + "/" + c.max); }).join(", ") + ".");
  (r.clusters || []).forEach(function (c) { const fx = MClock.facts(c); lines.push("CPU " + MClock.label(c) + " (one kernel policy, " + c.name + (fx ? ", " + fx : "") + "): " + MClock.text(c) + "."); });
  lines.push("GPU clock: " + (r.gpu ? MClock.text(r.gpu) : "not readable by an app on this phone (Meridian Gaming reads it through Core)") + ".");
  if (r.battC != null) lines.push("Battery temperature: " + r.battC + " °C.");
  lines.push("Local model: " + (r.model ? r.modelFile + (r.loaded ? " (loaded" + (r.loadedDesc ? ", " + r.loadedDesc : "") + ")" : " (selected, not loaded yet)") + ", " + r.threads + " threads, context " + r.ctx : "none selected") + ".");
  return "Live readings from this phone (measured just now by Meridian Chat, use these numbers and do not guess others):\n" + lines.join("\n");
}
function gpuName() {
  if (GPU_NAME) return GPU_NAME;
  try { GPU_NAME = localStorage.getItem("m-gpu") || ""; } catch (e) { GPU_NAME = ""; }
  if (!GPU_NAME) {
    try {
      const c = document.createElement("canvas"), g = c.getContext("webgl");
      if (g) { const x = g.getExtension("WEBGL_debug_renderer_info"); GPU_NAME = String((x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER)) || ""); const l = g.getExtension("WEBGL_lose_context"); if (l) l.loseContext(); }
    } catch (e) { }
    try { if (GPU_NAME) localStorage.setItem("m-gpu", GPU_NAME); } catch (e) { }
  }
  return GPU_NAME || "";
}
