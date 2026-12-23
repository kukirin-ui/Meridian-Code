/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* 3.0.37 a CPU mask (0x3C0) as cores (6-9); settings saved before 3.0.37 move into the merged options once */
function maskCores(mask) {
  let n = parseInt(String(mask || "").replace(/^0x/i, ""), 16); if (!n) return "";
  const on = []; for (let c = 0; n; c++, n = Math.floor(n / 2)) if (n & 1) on.push(c);
  const r = []; on.forEach(function (c) { const l = r[r.length - 1]; if (l && l[1] === c - 1) l[1] = c; else r.push([c, c]); });
  return r.map(function (x) { return x[0] === x[1] ? String(x[0]) : x[0] + "-" + x[1]; }).join(",");
}
/* the GPU's name as the browser says it, kept once found */
let GPU_NAME = null;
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
