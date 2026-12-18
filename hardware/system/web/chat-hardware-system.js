/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* The phone as Core read it last (MeridianTelemetry, tlm.phone): memory, clusters and their clocks, the GPU, temperatures.
   Chat reads nothing itself; without a reading from Core (Core not installed, its helper off) coreDown is set and the
   numbers are missing. */

/* 3.0.32 the owner's measured S26 set (github.com/kukirin-ui/s26-llamacpp-tuning, RESULTS.md sections 5, 6, 7 and 10): on
   an Xclipse GPU (Samsung's Vulkan driver) flash attention cuts prompt reading about ten times once the chat holds 4K
   tokens (two small models measured: ~80 vs ~800 tok/s), whatever the ubatch, threads, llama.cpp version or KV place;
   with it off generation is about 24 % lower at 4K and the same with an empty chat. So on Xclipse, with the GPU in use, a
   model that has no flash attention setting of its own starts with it off, and its KV cache stays f16 (a quantized V cache
   needs flash attention; a quantized K alone was 3 to 6 times slower there). GPU layers, threads and cores are the
   owner's own and are never set from here. Any phone's GPU name: the speed test's vulkaninfo, else the WebView's WebGL. */
let GPU_NAME = null;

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

MeridianPage.provide("hardware.gpuName", function () { return gpuName; });
