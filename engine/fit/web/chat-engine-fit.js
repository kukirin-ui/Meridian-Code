/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on).
   The fit numbers are Core's. */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("fit.store", function () { return fitStore; });

function bySize(a, b) { return paramsOf(a) - paramsOf(b); }

/* ---------- Fit check: will this model run here, at this context? Estimated vs tested on this phone ---------- */
const FIT_KEY = "m-fit-tested", CTXS = [2048, 4096, 8192];

function engineAsk(method, body) {
  try {
    var d = window.MeridianData;
    if (!d || typeof d.call !== "function") return null;
    var s = d.call(method, JSON.stringify(body == null ? {} : body));
    if (!s) return null;
    var o = JSON.parse(s);
    return o && o.ok === false ? null : o;
  } catch (e) { return null; }
}

/* one setting of a model's tune: kept, marked for the next load when the model is loaded now, saved; a new context
   restarts the model (ctxRestart). The model list (meshSet) and the thread sweep (bench-runner) both set it here. */
function meshTuneSet(m, k, v) {
  m.tune = Object.assign({}, m.tune || {}); m.tune[k] = v;
  if (X.mesh.loaded === m.id) m.dirty = true;
  saveX();
  if (k === "ctx") { ctxRestart(m); return true; }
}
/* a new context only counts after llama-server restarts with it */
function ctxRestart(m) {
  if (!m) return;
  const want = meshTuneFor(m).ctx;
  /* a redraw replaces the toast, so the sheet is drawn first */
  if (X.mesh.loaded !== m.id) { paint(); toast("Saved. Context " + want + " applies when " + m.name + " loads next."); return; }
  if (busy) { var hold = (typeof meshBusy === "function" && meshBusy()) || (typeof meshStarting === "function" && meshStarting()); if (hold) { paint(); toast(hold); return; } m.dirty = true; saveX(); paint(); toast("Saved. " + m.name + " is still running. It restarts with context " + want + " after this answer."); return; }
  toast("Restarting " + m.name + " with context " + want + "…");
  meshLoad(m).then(function (r) { paint(); toast(r.ok ? m.name + " restarted. Real context: " + (m.nctx ? m.nctx + " tokens." : "not reported by llama-server.") : String(r.msg).split("\n")[0]); });
}
function realCtx(m) { return (m && m.nctx) || meshTuneFor(m).ctx; }
/* small: a short system prompt, few cards, short history */
function smallModel(m) { return !!m && (realCtx(m) <= 2048 || paramsOf(m) <= 2); }
/* about 3.2 characters per token; the count is Core's (engine.tokens) */
function estTok(chars) {
  var r = engineAsk("engine.tokens", { chars: Number(chars) || 0 });
  return r && typeof r.tokens === "number" ? r.tokens : 0;
}
/* room for the reply and the agent's own prompt, then the oldest history, then the attached material: Core's (engine.fit) */
function fitToContext(messages, m) {
  const tu = meshTuneFor(m), ctx = realCtx(m);
  const r = engineAsk("engine.fit", { messages: messages, ctx: ctx, n: tu && tu.n, overhead: m && m.overhead == null ? null : m.overhead });
  if (!r || r.ok === false || typeof r.est !== "number") return { model: m && m.id, est: 0, room: 0, ctx: ctx, reply: 0, cut: false };
  if (Array.isArray(r.messages)) { messages.length = 0; r.messages.forEach(function (x) { messages.push(x); }); }
  return { model: m && m.id, est: r.est, room: r.room, ctx: r.ctx, reply: r.reply, cut: !!r.cut };
}
function fitStore() { try { return JSON.parse(localStorage.getItem(FIT_KEY) || "[]") || []; } catch (e) { return []; } }
function fitSave(r) { const a = fitStore().filter(function (x) { return !(x.file === r.file && x.ctx === r.ctx && x.ctk === r.ctk && x.backend === r.backend); }); a.unshift(r); try { localStorage.setItem(FIT_KEY, JSON.stringify(a.slice(0, 200))); } catch (e) {} }
/* what Core's Fit is asked about a model: its file, and the settings the owner chose (or tu, the ones to try) */
function fitQuestion(m, ctx, ctk, tu, free) {
  tu = tu || meshTuneFor(m); const sp = advOk(tu, "spec") ? tu.adv.spec : "auto", meta = (m && m.meta) || null, L = (meta && meta.layers) || 0;
  const mm = advOk(tu, "mmap") ? tu.adv.mmap : "", ml = advOk(tu, "mlock") ? tu.adv.mlock : "", nc = advOk(tu, "ncmoe") ? Number(tu.adv.ncmoe) : -1;
  const mmapOff = mm === "off" || mm === "0", mlockOn = ml === "on" || ml === "1", ngl = m ? meshNgl(m, tu) : 0, moe = !!(meta && meta.experts > 1);
  let draft = null, per = null;
  if (sp === "draft") { const d = draftFor(m, tu); if (d) draft = { bytes: d.bytes || 0, params: typeof paramsOf === "function" ? Number(paramsOf(d)) || 0 : 0, meta: d.meta || null }; }
  if (moe && meta.expertsUsed > 0 && !mmapOff && !mlockOn && MeridianPage.need("speed.predictor")) per = MeridianPage.need("speed.predictor").bytesPerToken(m);
  return {
    bytes: (m && m.bytes) || 0, params: typeof paramsOf === "function" ? Number(paramsOf(m)) || 0 : 0,
    mtp: m && typeof m.mtp === "number" ? m.mtp : null, meta: meta,
    ctx: ctx, ctk: ctk || "f16", spec: sp, mmapOff: mmapOff, mlockOn: mlockOn, bytesPerToken: per, draft: draft,
    /* the part of the layers on the GPU, whose buffers are real RAM; a MoE's experts stay mapped (start-port's --cpu-moe) */
    gpuShare: ngl <= 0 ? 0 : !L || ngl >= L ? 1 : ngl / L, cpuMoe: moe && ngl > 0 && (nc >= 0 ? nc >= L : !(advOk(tu, "moe") && tu.adv.moe === "off")), freeBytes: free || 0,
    /* the virtual RAM that is free now: other apps move there, so less has to stay free beside the model (engine/fit Policy.virtual) */
    virtualFreeBytes: free ? (readPhone().swapFree || 0) * 1024 : 0
  };
}
/* the RAM a run needs and, when free (bytes) is given, the one Fit's word on it: FIT, TIGHT, NO_FIT or UNKNOWN (engine.memory) */
function fitEstimate(m, ctx, ctk, free) {
  const r = engineAsk("engine.memory", fitQuestion(m, ctx, ctk, null, free));
  if (!r || r.ok === false || typeof r.need !== "number") return { need: Infinity, stream: 0, kv: 0, rec: 0, spec: 0, exact: false };
  return { need: r.need, stream: r.stream, kv: r.kv, rec: r.rec, spec: r.spec, exact: !!r.exact, status: r.status || "", realMb: Number(r.realMb) > 0 ? Number(r.realMb) : 0 };
}
/* the largest context the memory has room for with these settings, and the KV cache type for it (engine.room). The type is
   lowered to q8_0 only when the owner left it open, flash attention is not off (a quantized V cache needs it) and it helps */
function fitRoom(m, set, free) {
  if (!(free > 0)) return null;
  const own = Object.assign({}, m, { tune: Object.assign({}, m.tune || {}, set || {}) }), tu = meshTuneFor(own);
  const r = engineAsk("engine.room", Object.assign(fitQuestion(own, tu.ctx, tu.ctk, tu, free), { trainCtx: (m.meta && m.meta.trainCtx) || 0, lower: !(m.tune && m.tune.ctk) && tu.fa !== "off" }));
  return r && typeof r.ctx === "number" ? { ctx: r.ctx, ctk: r.ctk, status: r.status } : null;
}
function fitBackendName(m) { const tu = meshTuneFor(m), b = tu.backend; return b === "cpu" ? "CPU" : b === "auto" ? "Vulkan, CPU if it fails" : b === "hybrid" || b === "gpu-ffn" || b === "gpu-attn" ? meshSplit(m, tu).text : "Vulkan"; }
function fitBody() {
  const r = readPhone(), avail = (r.memAvail || 0) * 1024, store = fitStore();
  const ms = meshModels().slice().sort(bySize);
  let h = '<p class="x-muted">Will a model run on this phone, and at which context? <b>Estimated</b> comes from the file and this phone\'s free RAM. <b>Tested</b> appears only after the model really ran a prompt of the full length at that context here; it saves speed and peak RAM.</p>'
    + '<div class="x-card"><div class="x-cardh"><b>This phone now</b><span>' + (avail ? (avail / 1073741824).toFixed(1) + " GB free" : "—") + '</span></div><p class="x-muted">' + (r.memTotal ? (r.memTotal / 1048576).toFixed(1) + " GB RAM. " : "") + 'Free RAM changes with what is open; Release RAM in Phone and model frees more.</p>'
    + '<label class="x-muted">KV cache for the estimate<select class="field" id="xfitctk"><option value="">Each model\'s own setting</option><option value="f16">f16</option><option value="q8_0">q8_0</option><option value="q4_0">q4_0</option></select></label></div>';
  if (!ms.length) return h + '<p class="x-muted">No local models yet. Add them in Local models, then come back.</p>';
  ms.forEach(function (m) {
    const i = X.mesh.models.indexOf(m), tu = meshTuneFor(m), ctk = fitUi.ctk || tu.ctk || "f16";
    h += '<div class="x-card"><div class="x-cardh"><b>' + esc(m.name) + '</b><span>' + paramsOf(m) + 'B' + (m.bytes ? " · " + (m.bytes / 1073741824).toFixed(1) + " GB" : "") + '</span></div>'
      + '<p class="x-muted">' + (m.meta ? esc(m.meta.arch) + " · " + m.meta.layers + " layers · " + m.meta.nKv + " KV heads" + (m.meta.trainCtx ? " · trained to " + Math.round(m.meta.trainCtx / 1024) + "k" : "") : "Model details not read yet (estimate uses its size).") + '</p>';
    CTXS.forEach(function (c) {
      const e = fitEstimate(m, c, ctk, avail), be = fitBackendName(m), known = e && isFinite(e.need);
      const st2 = !known ? ["", "—"] : { FIT: ["ok", "Fits"], TIGHT: ["warn", "Tight"], NO_FIT: ["bad", "Too big"] }[e.status] || ["", "—"];
      const tested = store.find(function (x) { return x.file === meshPath(m.file) && x.ctx === c && x.ctk === ctk && x.ok; });
      const fail = !tested && store.find(function (x) { return x.file === meshPath(m.file) && x.ctx === c && x.ctk === ctk && !x.ok; });
      h += '<div class="x-memrow"><span><b>' + (c / 1024) + 'k context · ' + esc(ctk) + ' cache · ' + esc(tested ? tested.backend : be) + '</b><small>' + (known ? (e.realMb ? e.realMb / 1024 : e.need / 1073741824).toFixed(2) + ' GB of RAM needed' + (m.bytes ? ' (file ' + (m.bytes / 1073741824).toFixed(1) + ' GB' + (e.realMb && e.need / 1048576 - e.realMb > 200 ? ', ' + ((e.need / 1048576 - e.realMb) / 1024).toFixed(1) + ' GB of it stays mapped' : '') + ')' : '') + ' + KV ' + (e.kv / 1073741824).toFixed(2) + (e.rec ? ' + state ' + (e.rec / 1073741824).toFixed(2) : '') + (e.spec ? ' + speculative ' + (e.spec / 1073741824).toFixed(2) : '') + (e.exact ? (m.meta && !m.meta.v ? " · read the details again for this model type" : "") : " · rough") : "Core did not answer") + ' · ' + st2[1]
        + (tested ? '<br><b>Tested on this phone</b> ' + esc(tested.date) + ': ' + tested.tg + ' t/s · prompt ' + tested.pp + ' t/s · peak ' + (tested.peakMB / 1024).toFixed(2) + ' GB · ' + tested.promptN + ' tokens' : fail ? '<br>Test did not pass: ' + esc(fail.why || "") : '<br>Estimated') + '</small></span>'
        + '<span class="x-mini"><button type="button" data-xfittest="' + i + '|' + c + '|' + ctk + '"' + (fitUi.busy ? " disabled" : "") + '>' + (fitUi.busy === i + "|" + c ? "Testing…" : tested ? "Test again" : "Test") + '</button></span></div>';
    });
    h += '<div class="x-btns"><button type="button" class="x-btn ghost" data-xfitmeta="' + i + '">' + (m.meta ? "Read details again" : "Read model details") + '</button></div></div>';
  });
  if (fitUi.msg) h += '<p class="x-muted" role="status">' + esc(fitUi.msg) + '</p>';
  h += '<p class="x-muted">A test loads the model with that context, cache and backend, sends a prompt that fills the context, and keeps the result only if llama-server really processed at least 90% of it. The loaded chat model is unloaded during the test.</p>';
  return h;
}
