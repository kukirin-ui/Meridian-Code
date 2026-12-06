// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 2544-2548 (meshTune)
function meshTune() {
  const t = X.mesh.tune || {};
  return { threads: Number(t.threads) || 2, ngl: t.ngl == null || t.ngl === "" ? 99 : Number(t.ngl), ctx: Number(t.ctx) || 8192, think: !!t.think, freeRam: t.freeRam !== false, auto: t.auto !== false,
    n: /^\d+$/.test(String(t.n)) ? String(t.n) : "", heatC: Number(t.heatC) >= 30 ? Number(t.heatC) : 0 };   /* 0 = off until the owner sets it */
}

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 2495-2501 (meshTuneFor)
function meshTuneFor(m) {
  const d = meshTune(), t = tuneMigrate((m && m.tune) || {});
  const v = function (k, def) { return t[k] === undefined || t[k] === "" ? def : t[k]; };
  const be = v("backend", "gpu"), s26 = be !== "cpu" && xclipse();
  return { backend: be, threads: Number(v("threads", d.threads)) || 2, ngl: Number(v("ngl", d.ngl)), ctx: Number(v("ctx", d.ctx)) || 8192,
    b: v("b", ""), ub: v("ub", ""), fa: v("fa", s26 ? "off" : "auto"), ctk: v("ctk", "f16"), bin: v("bin", ""), s26: s26 && (t.fa === undefined || t.fa === ""), n: v("n", d.n), think: v("think", d.think) === true || v("think", d.think) === "true", extra: v("extra", ""), sme: smeMode(v("sme", "")), adv: ADV_KEYS.reduce(function (o, k) { o[k] = String(v(k, "")); return o; }, {}), cores: (String(v("cores", "")).replace(/\s+/g, "").match(/^\d+(-\d+)?(,\d+(-\d+)?)*/) || [""])[0] };
}

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 2968-2974 (portTune)
/* 3.0.33 a seat's role preset (ports-page.js ROLE) on a 10-core Xclipse phone: cores and threads only where the model's own
   settings are empty */
function portTune(tu, m, port) {
  const big = xclipse() && (Number(navigator.hardwareConcurrency) || 0) >= 10;
  const r = window.MeridianPorts && MeridianPorts.role ? MeridianPorts.role(port, (m && m.tune) || {}, big) : {};
  return Object.keys(r).length ? Object.assign({}, tu, r) : tu;
}

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 2266-2276 (samplingFor)
/* 3.0.00 the sampling the model's makers recommend, per request (Chat sent none, so llama-server's generic defaults ran:
   temperature 0.8, top-k 40, min-p 0.05, no presence penalty). The values per family are in model-cards.js. Every value
   the owner typed in Tweaks (Sampling) wins: a request value would override the server flag, so that key is left out. */
function samplingFor(lm, think) {
  const want = lm && window.MeridianModelCards ? MeridianModelCards.sampling(String(lm.file || lm.name || ""), think) : {};
  if (!Object.keys(want).length) return {};
  const tu = meshTuneFor(lm), a = tu.adv || {}, out = {};
  const own = { temperature: "temp", top_p: "topp", top_k: "topk", min_p: "minp" };
  Object.keys(want).forEach(function (k) { const v = a[own[k]]; if (v === undefined || v === null || String(v).trim() === "") out[k] = want[k]; });
  return out;
}
