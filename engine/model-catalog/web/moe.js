/* Meridian Chat 3.0.32: MoE models and the Master (Tweaks › Framework › MoE master).
   A mixture-of-experts model keeps most of its weights in experts and uses only a few per token, so a file far bigger than
   the phone's memory can run: attention and the shared weights stay in real RAM (and on the GPU), the experts stay in the
   file and are read as needed (llama.cpp --cpu-moe; mapped memory). What decides if it fits is the part that must stay in
   RAM, not the file size.
     info(m)   from the GGUF: experts, experts used per token, total and active parameters, the experts' share of the file
     probe()   one Termux read: real RAM, RAM Plus (swap: its own category, never counted as RAM), free storage
     tier(p)   50 GB of MoE files when the phone has the memory and storage for it, else the smaller 20 GB tier
     fit(m, p) the file within the tier, and the part that must stay in RAM within the real-RAM budget (6 GB: the rest of the
               phone keeps running); RAM Plus is never counted for it. Experts read from storage, or held in memory where
               RAM Plus may take the cold ones (the owner's choice, measured by Auto-tweak), never the attention part.
     master    the advanced engine: the MoE model picked as Master answers every turn while it runs. When it is not active
               (none picked, its file missing, it does not fit, or it failed to start in the last 10 minutes) the model on
               line 1 answers, as before, and the family status says so once.
   Nothing here sets threads, cores or GPU layers: they stay the owner's (Tweaks › llama.cpp). */
(function (W) {
  "use strict";
  var REAL_BUDGET_MB = 6144, TIER_BIG = 50, TIER_SMALL = 20, FAIL_MS = 10 * 60000;
  var failedAt = {}, saidOff = "";
  function e(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function gb(b) { return Math.round(b / 1e8) / 10; }
  function st() { if (!X.moe || typeof X.moe !== "object") X.moe = {}; return X.moe; }

  /* ---------------------------------------------------------------- what the file says */
  function info(m) {
    var me = m && m.meta || {}, E = Number(me.experts) || 0;
    if (E < 2) return null;
    var used = Number(me.expertsUsed) || 2, L = Number(me.layers) || 0, d = Number(me.nEmb) || 0, ef = Number(me.expFfn) || Number(me.ffn) || 0;
    var totalB = typeof paramsOf === "function" ? Number(paramsOf(m)) || 0 : 0;
    var expAll = L * E * 3 * d * ef / 1e9, expUsed = L * used * 3 * d * ef / 1e9;
    if (!totalB || expAll > totalB) totalB = Math.max(totalB, expAll * 1.08);
    var share = totalB ? Math.min(0.97, expAll / totalB) : 0.9, bytes = Number(m.bytes) || 0;
    return { experts: E, used: used, layers: L, totalB: Math.round(totalB * 10) / 10, activeB: Math.round((totalB - expAll + expUsed) * 10) / 10,
      fileGB: gb(bytes), expertGB: gb(bytes * share), restGB: gb(bytes * (1 - share)), share: share };
  }
  /* the KV cache at the owner's context, in MB (meshKvMB when Chat has it, else a plain estimate) */
  function kvMB(m) {
    var me = m.meta || {}, tu = typeof meshTuneFor === "function" ? meshTuneFor(m) : { ctx: 8192, ctk: "f16" }, ctx = tu.ctx || 8192;
    var L = typeof kvLayers === "function" && me.layers ? kvLayers(me) : (me.layers || 32), kb = tu.ctk === "q8_0" ? 1.06 : tu.ctk === "q4_0" ? 0.56 : 2;
    return Math.round(L * (me.nKv || 8) * ((me.kDim || 128) + (me.vDim || me.kDim || 128)) * ctx * kb / 1048576);
  }

  /* ---------------------------------------------------------------- the phone */
  var PROBE = 'awk \'/^MemTotal:/{t=$2}/^MemAvailable:/{a=$2}/^SwapTotal:/{s=$2}/^SwapFree:/{f=$2}END{print "MEM|" t "|" a "|" s "|" f}\' /proc/meminfo\n'
    + 'echo "DISK|$(df -k "$HOME/models" 2>/dev/null | awk \'NR==2{print $4}\')"';
  function parse(out) {
    var t = String(out || ""), m = /MEM\|(\d+)\|(\d+)\|(\d*)\|(\d*)/.exec(t), d = /DISK\|(\d+)/.exec(t);
    if (!m) return null;
    return { ramMB: Math.round(m[1] / 1024), availMB: Math.round(m[2] / 1024), plusMB: Math.round((Number(m[3]) || 0) / 1024), plusFreeMB: Math.round((Number(m[4]) || 0) / 1024), diskGB: d ? Math.round(d[1] / 1048576) : 0, at: Date.now() };
  }
  function probe() {
    if (typeof W.termuxRun !== "function") return Promise.resolve(null);
    return W.termuxRun(PROBE, 30).then(function (r) { var p = parse(r.out); if (p) { st().probe = p; saveX(); } return p; });
  }
  function tier(p) { p = p || st().probe; if (!p) return TIER_SMALL; return p.ramMB >= 11000 && p.diskGB >= TIER_BIG + 10 ? TIER_BIG : TIER_SMALL; }
  function fit(m, p) {
    var i = info(m); if (!i) return { ok: false, why: "not a MoE model" };
    p = p || st().probe; var t = tier(p), needMB = Math.round(i.restGB * 1024 + kvMB(m) + 400);
    if (i.fileGB > t) return { ok: false, tier: t, needMB: needMB, why: "the file is " + i.fileGB + " GB, over the " + t + " GB MoE tier" + (t === TIER_SMALL ? " this phone gets (50 GB needs 11 GB RAM and 60 GB free storage)" : "") };
    if (needMB > REAL_BUDGET_MB) return { ok: false, tier: t, needMB: needMB, why: "about " + needMB + " MB must stay in real RAM (attention, shared weights, KV cache), over the " + REAL_BUDGET_MB + " MB budget; RAM Plus does not count" };
    if (p && p.availMB && needMB > p.availMB + 1024) return { ok: true, tier: t, needMB: needMB, tight: true, why: "fits the budget, but only " + p.availMB + " MB is free now: Release RAM first" };
    return { ok: true, tier: t, needMB: needMB, why: "fits: about " + needMB + " MB in real RAM, " + i.expertGB + " GB of experts read from " + (st().inMem ? "memory (RAM Plus may hold the cold ones)" : "storage") };
  }

  /* ---------------------------------------------------------------- the Master */
  function masterModel() { try { var p = pipeState(); return p.master ? (meshModels().find(function (x) { return x.id === p.master; }) || null) : null; } catch (x) { return null; } }
  function active(m) {
    m = m || masterModel(); if (!m) return { on: false, why: "" };
    if (m.missing) return { on: false, why: m.name + "'s file is not on the phone" };
    if (Date.now() - (failedAt[m.id] || 0) < FAIL_MS) return { on: false, why: m.name + " did not start a few minutes ago" };
    var f = fit(m); if (!f.ok) return { on: false, why: m.name + ": " + f.why };
    return { on: true, why: "" };
  }
  /* meshRoute asks this first: the Master while it is active; else the model on line 1, said once */
  function route(on) {
    var m = masterModel(); if (!m) return null;
    var a = active(m), inList = (on || []).find(function (x) { return x.id === m.id; });
    if (a.on && inList) { saidOff = ""; return { m: inList, why: "Master", need: 0 }; }
    var l1 = typeof fixerModel === "function" ? fixerModel() : null, l1on = l1 && (on || []).find(function (x) { return x.id === l1.id; });
    var why = a.why || m.name + " is not usable now";
    if (saidOff !== why) { saidOff = why; try { if (W.MeridianWatch) MeridianWatch.say("Master is off (" + why + "); " + (l1on ? l1on.name + " on line 1 answers" : "the usual models answer"), "warn"); } catch (x) { } }
    return l1on ? { m: l1on, why: "line 1 · Master is off", need: 0 } : null;
  }
  function failed(id) { failedAt[id] = Date.now(); }

  /* ---------------------------------------------------------------- the card (in Tweaks › Framework › MoE master) */
  function card() {
    var p = (typeof pipeState === "function") ? pipeState() : {}, s = st(), pr = s.probe, list = (typeof meshModels === "function" ? meshModels() : []).filter(function (m) { return info(m); });
    var mm = masterModel(), a = mm ? active(mm) : null;
    var h = '<div class="x-card" id="moecard"><div class="x-cardh"><b>Master · MoE</b><span>the advanced engine</span></div>'
      + '<p class="x-muted">Only a few experts work on each word, so a file bigger than RAM can run; picked as Master it answers every turn while it runs.</p>';
    if (pr) h += '<div class="moe-mem"><div><span>Real RAM</span><b>' + Math.round(pr.ramMB / 102.4) / 10 + ' GB</b><small>' + Math.round(pr.availMB / 102.4) / 10 + ' GB free now</small></div>'
      + '<div><span>RAM Plus</span><b>' + (pr.plusMB ? Math.round(pr.plusMB / 102.4) / 10 + " GB" : "none") + '</b><small>its own category: for Meridian\'s other pages and apps, never a model\'s RAM</small></div>'
      + '<div><span>Storage</span><b>' + pr.diskGB + ' GB free</b><small>where the experts are read from</small></div>'
      + '<div><span>MoE tier</span><b>' + tier(pr) + ' GB</b><small>' + (tier(pr) === TIER_BIG ? "files up to 50 GB" : "files up to 20 GB (50 GB needs 11 GB RAM and 60 GB free)") + '</small></div></div>';
    else h += '<p class="x-muted">Check this phone once to see its tier.</p>';
    h += '<label class="x-muted" style="display:block;margin-top:8px">Master<select id="moemaster"><option value="">None (line 1 answers)</option>' + list.map(function (m) { return '<option value="' + e(m.id) + '"' + (p.master === m.id ? " selected" : "") + '>' + e(m.name) + '</option>'; }).join("") + '</select></label>';
    if (!list.length) h += '<p class="x-muted">No MoE model in Models yet (a file with experts, e.g. Qwen3-30B-A3B or gpt-oss).</p>';
    list.forEach(function (m) {
      var i = info(m), f = fit(m);
      h += '<div class="moe-m' + (p.master === m.id ? " on" : "") + '"><b>' + e(m.name) + '</b><small>' + i.experts + ' experts, ' + i.used + ' per token · ' + i.totalB + 'B total, ' + i.activeB + 'B active · file ' + i.fileGB + ' GB (experts ' + i.expertGB + ' GB, the rest ' + i.restGB + ' GB)</small>'
        + '<p class="moe-fit ' + (f.ok ? (f.tight ? "tight" : "ok") : "no") + '">' + e(f.ok ? "Fits. " + f.why : "Does not fit: " + f.why) + '</p></div>';
    });
    if (mm) h += '<p class="moe-state ' + (a.on ? "ok" : "no") + '">' + e(a.on ? "Master active: " + mm.name + " answers." : "Master off: " + a.why + ". The model on line 1 answers.") + '</p>';
    h += '<div class="tw-opt"><div class="tw-l"><b>Hold the experts in memory</b><span>RAM Plus keeps the cold ones instead of reading them from storage again.</span></div><label class="tw-tg"><input type="checkbox" id="moeinmem"' + (s.inMem ? " checked" : "") + '><i></i></label></div>'
      + '<div class="x-btns"><button type="button" class="x-btn ghost" id="moeprobe">' + (pr ? "Check again" : "Check this phone") + '</button></div></div>';
    return h;
  }
  function wire(repaint) {
    var g = function (id) { return document.getElementById(id); };
    if (g("moemaster")) g("moemaster").onchange = function () { var p = pipeState(); p.master = this.value; saidOff = ""; saveX(); repaint(); };
    /* the owner's choice goes to every MoE model's own load setting (Tweaks › llama.cpp: memory map off = held in memory) */
    if (g("moeinmem")) g("moeinmem").onchange = function () { var on = this.checked; st().inMem = on; meshModels().forEach(function (m) { if (info(m)) { m.tune = Object.assign({}, m.tune || {}); m.tune.mmap = on ? "off" : ""; } }); saveX(); repaint(); };
    if (g("moeprobe")) g("moeprobe").onclick = function () { this.disabled = true; probe().then(function () { repaint(); }); };
    css();
  }
  function css() {
    if (document.getElementById("moe-css")) return;
    var s = document.createElement("style"); s.id = "moe-css";
    s.textContent = ".moe-mem{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:8px 0}.moe-mem div{display:grid;padding:8px;border-radius:10px;border:1px solid var(--x-line,#333)}.moe-mem span{font-size:11px;opacity:.7}.moe-mem b{font-size:15px}.moe-mem small{font-size:10.5px;opacity:.7}"
      + ".moe-m{margin:8px 0;padding:8px 10px;border-radius:10px;border:1px solid var(--x-line,#333)}.moe-m.on{border-color:var(--x-acc,#48d8ff)}.moe-m small{display:block;opacity:.75;font-size:11.5px}"
      + ".moe-fit,.moe-state{margin:6px 0 0;font-size:12.5px}.moe-fit.ok,.moe-state.ok{color:#5ee08f}.moe-fit.tight{color:#ffb020}.moe-fit.no,.moe-state.no{color:#ff8a8a}";
    (document.head || document.documentElement).appendChild(s);
  }
  W.MeridianMoE = { info: info, parse: parse, probe: probe, tier: tier, fit: fit, route: route, active: active, failed: failed, card: card, wire: wire, BUDGET: REAL_BUDGET_MB };
})(window);
