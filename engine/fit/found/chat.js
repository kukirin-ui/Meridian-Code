// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 3612-3612 (KVB)
const KVB = { f16: 2, q8_0: 34 / 32, q4_0: 18 / 32 };

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 3668-3670 (kvLayers)
/* 3.0.00 layers that keep a KV cache: a hybrid model (full attention on every Nth layer, a recurrent state on the rest) only
   those; 2.x counted every layer, about 4x too much for such a model with N = 4 */
function kvLayers(meta) { return meta.fullAttn > 1 ? Math.ceil(meta.layers / meta.fullAttn) : meta.layers; }

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 3671-3676 (recurrentBytes)
/* the fixed recurrent state of the other layers (f32): the delta-rule state plus the short convolution's state */
function recurrentBytes(meta) {
  if (!(meta && meta.fullAttn > 1 && meta.ssmInner && meta.ssmState)) return 0;
  const n = meta.layers - kvLayers(meta), conv = Math.max(0, (meta.ssmConv || 4) - 1) * (meta.ssmInner + 2 * (meta.ssmGroups || 1) * meta.ssmState);
  return n * (meta.ssmInner * meta.ssmState + conv) * 4;
}

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 3677-3703 (fitEstimate)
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

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 3704-3704 (fitBackendName)
function fitBackendName(m) { const tu = meshTuneFor(m), b = tu.backend; return b === "cpu" ? "CPU" : b === "auto" ? "Vulkan, CPU if it fails" : b === "hybrid" || b === "gpu-ffn" || b === "gpu-attn" ? meshSplit(m, tu).text : "Vulkan"; }

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 3413-3413 (realCtx)
function realCtx(m) { return (m && m.nctx) || meshTuneFor(m).ctx; }

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 3416-3417 (estTok)
/* about 3.2 characters per token; Chat has no tokenizer, so it stays on the safe side */
function estTok(chars) { return Math.ceil(Number(chars) / 3.2); }

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 3419-3436 (fitToContext)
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
