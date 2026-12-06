// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 109-114 (fitCtx)
  function fitCtx(m, d, tu) {
    if (typeof fitEstimate !== "function" || !d.memAvail) return 0;
    var avail = d.memAvail * 1024, cap = (m.meta && m.meta.trainCtx) || 32768, best = 0;
    CTX_STEPS.forEach(function (c) { if (c <= cap && fitEstimate(m, c, tu.ctk || "f16").need <= avail * 0.85) best = c; });
    return best > (tu.ctx || 0) ? best : 0;
  }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 116-117 (layers)
  /* ---------------------------------------------------------------- llama-bench */
  function layers(m) { return (m.meta && m.meta.layers) || 32; }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 118-118 (nglOf)
  function nglOf(m, s) { return s.backend === "cpu" ? 0 : s.backend === "gpu-ffn" || s.backend === "gpu-attn" ? 99 : s.backend === "hybrid" ? (Number(s.ngl) > 0 && Number(s.ngl) < layers(m) ? Number(s.ngl) : Math.max(1, Math.floor(layers(m) / 2))) : Number(s.ngl) > 0 ? Number(s.ngl) : 99; }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 119-123 (coresMask)
  /* Chat's taskset core list ("6-8", "4,5,6") as a -C mask, so "your settings now" is measured on the same cores */
  function coresMask(c) {
    var ids = []; String(c || "").split(",").forEach(function (p) { var r = p.trim().match(/^(\d+)(?:-(\d+))?$/); if (!r) return; for (var i = Number(r[1]); i <= Number(r[2] || r[1]); i++) ids.push(i); });
    return ids.length ? mask(ids) : "";
  }
