/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on).
   The fit numbers are Core's. meshNeed stays here: Core does not decide it. */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("fit.store", function () { return fitStore; });

function bySize(a, b) { return paramsOf(a) - paramsOf(b); }

const CODE_RX = /```|\b(error|exception|traceback|stack ?trace|segfault|npm|pip|pkg|apt|gradle|kotlin|java|python|bash|shell|termux|adb|smali|apk|json|regex|sql|function|class|import|compile|build|bug|debug|script|code|kod|greška|greske|skript|naredb)/i;
const REASON_RX = /\b(why|prove|calculate|solve|math|equation|logic|compare|analy[sz]|explain|plan|strategy|zašto|dokaži|izračunaj|riješi|matemati|jednadžb|logik|usporedi|analiz|objasni|strategij)|\d\s*[-+*\/^=]\s*\d/i;
const HARD_RX = /\b(kernel|compile|cross.?compil|toolchain|bootloader|firmware|rom|architect|design (a|an|the)|prove|derive|optimi[sz]|refactor|algorithm|reverse.?engineer|exploit|security audit|strategy|business plan|step.by.step|in detail|detailed|thesis|essay|research|kompajl|izgradi|detaljno|korak po korak|arhitektur|strategij|optimiz)/i;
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

function meshNeed(text, hasImg, hasFiles) {
  const t = String(text || "").trim();
  if (!t && hasImg) return 2;
  if (GREET_RX.test(t)) return 1;
  if (t.length > 1500) return 4;
  if (HARD_RX.test(t) || hasFiles || CODE_RX.test(t) || REASON_RX.test(t) || t.length > 220) return 3;
  if (t.split(/\s+/).length <= 3 && !/\?/.test(t)) return 1;
  return 2;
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
/* the RAM a run needs: Core's (engine.memory). This only reads the settings the owner already chose. */
function fitEstimate(m, ctx, ctk) {
  const tu = meshTuneFor(m), sp = advOk(tu, "spec") ? tu.adv.spec : "auto";
  const mm = advOk(tu, "mmap") ? tu.adv.mmap : "", ml = advOk(tu, "mlock") ? tu.adv.mlock : "";
  const mmapOff = mm === "off" || mm === "0", mlockOn = ml === "on" || ml === "1";
  let draft = null;
  if (sp === "draft") { const d = draftFor(m, tu); if (d) draft = { bytes: d.bytes || 0, params: typeof paramsOf === "function" ? Number(paramsOf(d)) || 0 : 0, meta: d.meta || null }; }
  let per = null;
  if (m && m.meta && m.meta.experts > 1 && m.meta.expertsUsed > 0 && !mmapOff && !mlockOn && MeridianPage.need("speed.predictor")) per = MeridianPage.need("speed.predictor").bytesPerToken(m);
  const r = engineAsk("engine.memory", {
    bytes: (m && m.bytes) || 0, params: typeof paramsOf === "function" ? Number(paramsOf(m)) || 0 : 0,
    mtp: m && typeof m.mtp === "number" ? m.mtp : null, meta: (m && m.meta) || null,
    ctx: ctx, ctk: ctk || "f16", spec: sp, mmapOff: mmapOff, mlockOn: mlockOn, bytesPerToken: per, draft: draft
  });
  if (!r || r.ok === false || typeof r.need !== "number") return { need: Infinity, stream: 0, kv: 0, rec: 0, spec: 0, exact: false };
  return { need: r.need, stream: r.stream, kv: r.kv, rec: r.rec, spec: r.spec, exact: !!r.exact };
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
      const e = fitEstimate(m, c, ctk), be = fitBackendName(m), known = e && isFinite(e.need);
      const st2 = !avail || !known ? ["", "—"] : e.need <= avail * 0.85 ? ["ok", "Fits"] : e.need <= avail ? ["warn", "Tight"]
        : e.stream && e.stream <= avail * 0.85 ? ["warn", "Runs by streaming experts from storage (" + (e.stream / 1073741824).toFixed(1) + " GB in RAM; slower, most at the start)"] : ["bad", "Too big"];
      const tested = store.find(function (x) { return x.file === meshPath(m.file) && x.ctx === c && x.ctk === ctk && x.ok; });
      const fail = !tested && store.find(function (x) { return x.file === meshPath(m.file) && x.ctx === c && x.ctk === ctk && !x.ok; });
      h += '<div class="x-memrow"><span><b>' + (c / 1024) + 'k context · ' + esc(ctk) + ' cache · ' + esc(tested ? tested.backend : be) + '</b><small>' + (known ? (e.need / 1073741824).toFixed(2) + ' GB needed' + (m.bytes ? ' (file ' + (m.bytes / 1073741824).toFixed(1) + ' GB)' : '') + ' + KV ' + (e.kv / 1073741824).toFixed(2) + (e.rec ? ' + state ' + (e.rec / 1073741824).toFixed(2) : '') + (e.spec ? ' + speculative ' + (e.spec / 1073741824).toFixed(2) : '') + (e.exact ? (m.meta && !m.meta.v ? " · read the details again for this model type" : "") : " · rough") : "Core did not answer") + ' · ' + st2[1]
        + (tested ? '<br><b>Tested on this phone</b> ' + esc(tested.date) + ': ' + tested.tg + ' t/s · prompt ' + tested.pp + ' t/s · peak ' + (tested.peakMB / 1024).toFixed(2) + ' GB · ' + tested.promptN + ' tokens' : fail ? '<br>Test did not pass: ' + esc(fail.why || "") : '<br>Estimated') + '</small></span>'
        + '<span class="x-mini"><button type="button" data-xfittest="' + i + '|' + c + '|' + ctk + '"' + (fitUi.busy ? " disabled" : "") + '>' + (fitUi.busy === i + "|" + c ? "Testing…" : tested ? "Test again" : "Test") + '</button></span></div>';
    });
    h += '<div class="x-btns"><button type="button" class="x-btn ghost" data-xfitmeta="' + i + '">' + (m.meta ? "Read details again" : "Read model details") + '</button></div></div>';
  });
  if (fitUi.msg) h += '<p class="x-muted" role="status">' + esc(fitUi.msg) + '</p>';
  h += '<p class="x-muted">A test loads the model with that context, cache and backend, sends a prompt that fills the context, and keeps the result only if llama-server really processed at least 90% of it. The loaded chat model is unloaded during the test.</p>';
  return h;
}
