/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* The phone as Core read it last (MeridianTelemetry, tlm.phone): memory, clusters and their clocks, the GPU, temperatures.
   Chat reads nothing itself; without a reading from Core (Core not installed, its helper off) coreDown is set and the
   numbers are missing. */
function readPhone() {
  const out = { cores: [] }, T = window.MeridianTelemetry, d = T ? T.now() : null;
  if (!d) out.coreDown = true;
  const v = d || {};
  out.memTotal = v.memTotal || 0; out.memAvail = v.memAvail || 0; out.swapTotal = v.swapTotal || 0; out.swapFree = v.swapFree || 0;
  const ck = d && T ? T.clocks() : { gpu: null, cpu: [] };
  out.clusters = ck.cpu;
  ck.cpu.forEach(function (c) { c.ids.forEach(function (i) { out.cores.push({ i: i, cur: c.now, max: c.hw }); }); });
  out.cores.sort(function (a, b) { return a.i - b.i; });
  if (ck.gpu) { out.gpu = ck.gpu; out.gpuMhz = ck.gpu.now; }
  if (v.gpuBusy != null) out.gpuBusy = v.gpuBusy;
  if (v.gpu != null) out.gpuC = v.gpu;
  if (v.battery != null) out.battC = v.battery;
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
  lines.push("GPU clock: " + (r.gpu ? MClock.text(r.gpu) : r.coreDown ? "not known: Meridian Core reads the phone and is not answering" : "not readable on this phone") + ".");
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
