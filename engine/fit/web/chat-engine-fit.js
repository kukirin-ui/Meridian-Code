/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. This station's functions, in their old order. */

function meshNeed(text, hasImg, hasFiles) {
  const t = String(text || "").trim();
  if (!t && hasImg) return 2;
  if (GREET_RX.test(t)) return 1;
  if (t.length > 1500) return 4;
  if (HARD_RX.test(t) || hasFiles || CODE_RX.test(t) || REASON_RX.test(t) || t.length > 220) return 3;
  if (t.split(/\s+/).length <= 3 && !/\?/.test(t)) return 1;
  return 2;
}
/* a new context only counts after llama-server restarts with it */
function ctxRestart(m) {
  if (!m) return;
  const want = meshTuneFor(m).ctx;
  /* a redraw replaces the toast, so the sheet is drawn first */
  if (X.mesh.loaded !== m.id) { paint(); toast("Saved. Context " + want + " applies when " + m.name + " loads next."); return; }
  if (busy) { X.mesh.loaded = ""; saveX(); paint(); toast("Saved. " + m.name + " restarts with context " + want + " after this answer."); return; }
  toast("Restarting " + m.name + " with context " + want + "…");
  meshLoad(m).then(function (r) { paint(); toast(r.ok ? m.name + " restarted. Real context: " + (m.nctx ? m.nctx + " tokens." : "not reported by llama-server.") : String(r.msg).split("\n")[0]); });
}
function realCtx(m) { return (m && m.nctx) || meshTuneFor(m).ctx; }
/* small: a short system prompt, few cards, short history */
function smallModel(m) { return !!m && (realCtx(m) <= 2048 || paramsOf(m) <= 2); }
/* about 3.2 characters per token; Chat has no tokenizer, so it stays on the safe side */
function estTok(chars) { return Math.ceil(Number(chars) / 3.2); }
function msgChars(list) { return list.reduce(function (n, x) { return n + String(typeof x.content === "string" ? x.content : JSON.stringify(x.content)).length + 8; }, 0); }
/* room for the reply, the native agent's own prompt and tools (m.overhead, learned from real token counts), then the rest */
function fitToContext(messages, m) {
  const tu = meshTuneFor(m), ctx = realCtx(m);
  const reply = /^\d+$/.test(String(tu.n)) && Number(tu.n) > 0 ? Number(tu.n) : Math.min(1024, Math.floor(ctx / 4));
  const over = m.overhead == null ? 600 : m.overhead;
  const room = Math.max(200, ctx - reply - over);
  let cut = false;
  while (estTok(msgChars(messages)) > room) {   /* the oldest history goes first */
    const k = messages.findIndex(function (x, i) { return x.role !== "system" && i < messages.length - 1; });
    if (k < 0) break; messages.splice(k, 1); cut = true;
  }
  const last = messages[messages.length - 1];
  if (estTok(msgChars(messages)) > room && last && typeof last.content === "string") {   /* then the material attached to the message */
    const drop = Math.ceil((estTok(msgChars(messages)) - room) * 3.2) + 60;
    last.content = last.content.slice(0, Math.max(160, last.content.length - drop)) + "\n\n[Material cut to fit the model's context]"; cut = true;
  }
  return { model: m.id, est: estTok(msgChars(messages)), room: room, ctx: ctx, reply: reply, cut: cut };
}
function fitStore() { try { return JSON.parse(localStorage.getItem(FIT_KEY) || "[]") || []; } catch (e) { return []; } }
function fitSave(r) { const a = fitStore().filter(function (x) { return !(x.file === r.file && x.ctx === r.ctx && x.ctk === r.ctk && x.backend === r.backend); }); a.unshift(r); try { localStorage.setItem(FIT_KEY, JSON.stringify(a.slice(0, 200))); } catch (e) {} }
/* 3.0.00 layers that keep a KV cache: a hybrid model (full attention on every Nth layer, a recurrent state on the rest) only
   those; 2.x counted every layer, about 4x too much for such a model with N = 4 */
function kvLayers(meta) { return meta.fullAttn > 1 ? Math.ceil(meta.layers / meta.fullAttn) : meta.layers; }
/* the fixed recurrent state of the other layers (f32): the delta-rule state plus the short convolution's state */
function recurrentBytes(meta) {
  if (!(meta && meta.fullAttn > 1 && meta.ssmInner && meta.ssmState)) return 0;
  const n = meta.layers - kvLayers(meta), conv = Math.max(0, (meta.ssmConv || 4) - 1) * (meta.ssmInner + 2 * (meta.ssmGroups || 1) * meta.ssmState);
  return n * (meta.ssmInner * meta.ssmState + conv) * 4;
}
function fitEstimate(m, ctx, ctk) {
  const meta = m.meta, pb = paramsOf(m), w = m.bytes || pb * 0.62e9, kb = KVB[ctk] || 2;
  let perTok;
  if (meta && meta.layers && meta.nKv && meta.kDim) perTok = kvLayers(meta) * meta.nKv * (meta.kDim + meta.vDim);
  else { const L = pb <= 1 ? 28 : pb <= 2.5 ? 28 : pb <= 5 ? 36 : pb <= 10 ? 40 : pb <= 35 ? 64 : 80; perTok = L * 8 * 128 * 2; }
  const kv = perTok * ctx * kb, rec = recurrentBytes(meta);
  const work = 300e6 + ctx * ((meta && meta.nEmb) || 3072) * 4 * 2;
  /* speculative decoding: the MTP head's own KV layer and buffer, or a draft model (its file and its KV) */
  const tu = meshTuneFor(m), sp = advOk(tu, "spec") ? tu.adv.spec : "auto";
  let extra = 0;
  if (sp !== "off" && sp !== "ngram") {
    if ((m.mtp > 0 || (meta && meta.nextn > 0)) && sp !== "draft") extra = (meta && meta.nKv ? meta.nKv * (meta.kDim + meta.vDim) : 2048) * ctx * kb + 64e6;
    else { const d = sp === "draft" ? draftFor(m, tu) : null; if (d) { const dm = d.meta; extra = (d.bytes || 0.53e9) + (dm && dm.layers && dm.nKv ? kvLayers(dm) * dm.nKv * (dm.kDim + dm.vDim) : 6 * 2 * 512) * ctx * kb + 64e6; } }
  }
  /* 3.0.00 a mixture-of-experts model bigger than free RAM can still run: llama.cpp maps the file (mmap), so only what a
     token touches has to be in RAM and the rest stays in storage until the router picks it (Magnitude's "expert streaming",
     design/icn/performance-estimation.md). Resident then: the shared weights plus a working set of experts (4x the active
     ones). Not with mmap off or mlock on (the whole file is read into RAM then). */
  let stream = 0;
  const mm = advOk(tu, "mmap") ? tu.adv.mmap : "", ml = advOk(tu, "mlock") ? tu.adv.mlock : "";
  if (meta && meta.experts > 1 && meta.expertsUsed > 0 && mm !== "off" && mm !== "0" && !(ml === "on" || ml === "1") && window.MeridianSpeed) {
    const per = MeridianSpeed.bytesPerToken(m), sh = 1 - meta.expertsUsed / meta.experts;   /* per = shared + active experts */
    const expertsAll = sh > 0 ? (w - per) / sh : 0, shared = Math.max(0, w - expertsAll);
    stream = shared + Math.min(expertsAll, expertsAll * 4 * meta.expertsUsed / meta.experts) + kv + rec + work + extra;
  }
  return { need: w + kv + rec + work + extra, stream: stream, kv: kv, rec: rec, spec: extra, exact: !!(meta && meta.layers) };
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
      const e = fitEstimate(m, c, ctk), be = fitBackendName(m);
      const st2 = !avail ? ["", "—"] : e.need <= avail * 0.85 ? ["ok", "Fits"] : e.need <= avail ? ["warn", "Tight"]
        : e.stream && e.stream <= avail * 0.85 ? ["warn", "Runs by streaming experts from storage (" + (e.stream / 1073741824).toFixed(1) + " GB in RAM; slower, most at the start)"] : ["bad", "Too big"];
      const tested = store.find(function (x) { return x.file === meshPath(m.file) && x.ctx === c && x.ctk === ctk && x.ok; });
      const fail = !tested && store.find(function (x) { return x.file === meshPath(m.file) && x.ctx === c && x.ctk === ctk && !x.ok; });
      h += '<div class="x-memrow"><span><b>' + (c / 1024) + 'k context · ' + esc(ctk) + ' cache · ' + esc(tested ? tested.backend : be) + '</b><small>' + (e.need / 1073741824).toFixed(2) + ' GB needed (model ' + ((m.bytes || paramsOf(m) * 0.62e9) / 1073741824).toFixed(1) + (m.bytes ? '' : ' est.') + ' + KV ' + (e.kv / 1073741824).toFixed(2) + (e.rec ? ' + state ' + (e.rec / 1073741824).toFixed(2) : '') + (e.spec ? ' + speculative ' + (e.spec / 1073741824).toFixed(2) : '') + ')' + (e.exact ? (m.meta && !m.meta.v ? " · read the details again for this model type" : "") : " · rough") + ' · ' + st2[1]
        + (tested ? '<br><b>Tested on this phone</b> ' + esc(tested.date) + ': ' + tested.tg + ' t/s · prompt ' + tested.pp + ' t/s · peak ' + (tested.peakMB / 1024).toFixed(2) + ' GB · ' + tested.promptN + ' tokens' : fail ? '<br>Test did not pass: ' + esc(fail.why || "") : '<br>Estimated') + '</small></span>'
        + '<span class="x-mini"><button type="button" data-xfittest="' + i + '|' + c + '|' + ctk + '"' + (fitUi.busy ? " disabled" : "") + '>' + (fitUi.busy === i + "|" + c ? "Testing…" : tested ? "Test again" : "Test") + '</button></span></div>';
    });
    h += '<div class="x-btns"><button type="button" class="x-btn ghost" data-xfitmeta="' + i + '">' + (m.meta ? "Read details again" : "Read model details") + '</button></div></div>';
  });
  if (fitUi.msg) h += '<p class="x-muted" role="status">' + esc(fitUi.msg) + '</p>';
  h += '<p class="x-muted">A test loads the model with that context, cache and backend, sends a prompt that fills the context, and keeps the result only if llama-server really processed at least 90% of it. The loaded chat model is unloaded during the test.</p>';
  return h;
}
