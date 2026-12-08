// found: clean-meridian@26d29d4 apps/chat/web/moe.js lines 21-21 (gb)
  function gb(b) { return Math.round(b / 1e8) / 10; }

// found: clean-meridian@26d29d4 apps/chat/web/moe.js lines 22-22 (st)
  function st() { if (!X.moe || typeof X.moe !== "object") X.moe = {}; return X.moe; }

// found: clean-meridian@26d29d4 apps/chat/web/moe.js lines 24-35 (info)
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

// found: clean-meridian@26d29d4 apps/chat/web/moe.js lines 36-41 (kvMB)
  /* the KV cache at the owner's context, in MB (meshKvMB when Chat has it, else a plain estimate) */
  function kvMB(m) {
    var me = m.meta || {}, tu = typeof meshTuneFor === "function" ? meshTuneFor(m) : { ctx: 8192, ctk: "f16" }, ctx = tu.ctx || 8192;
    var L = typeof kvLayers === "function" && me.layers ? kvLayers(me) : (me.layers || 32), kb = tu.ctk === "q8_0" ? 1.06 : tu.ctk === "q4_0" ? 0.56 : 2;
    return Math.round(L * (me.nKv || 8) * ((me.kDim || 128) + (me.vDim || me.kDim || 128)) * ctx * kb / 1048576);
  }

// found: clean-meridian@26d29d4 apps/chat/web/moe.js lines 46-50 (parse)
  function parse(out) {
    var t = String(out || ""), m = /MEM\|(\d+)\|(\d+)\|(\d*)\|(\d*)/.exec(t), d = /DISK\|(\d+)/.exec(t);
    if (!m) return null;
    return { ramMB: Math.round(m[1] / 1024), availMB: Math.round(m[2] / 1024), plusMB: Math.round((Number(m[3]) || 0) / 1024), plusFreeMB: Math.round((Number(m[4]) || 0) / 1024), diskGB: d ? Math.round(d[1] / 1048576) : 0, at: Date.now() };
  }

// found: clean-meridian@26d29d4 apps/chat/web/moe.js lines 51-54 (probe)
  function probe() {
    if (typeof W.termuxRun !== "function") return Promise.resolve(null);
    return W.termuxRun(PROBE, 30).then(function (r) { var p = parse(r.out); if (p) { st().probe = p; saveX(); } return p; });
  }

// found: clean-meridian@26d29d4 apps/chat/web/moe.js lines 55-55 (tier)
  function tier(p) { p = p || st().probe; if (!p) return TIER_SMALL; return p.ramMB >= 11000 && p.diskGB >= TIER_BIG + 10 ? TIER_BIG : TIER_SMALL; }

// found: clean-meridian@26d29d4 apps/chat/web/moe.js lines 56-63 (fit)
  function fit(m, p) {
    var i = info(m); if (!i) return { ok: false, why: "not a MoE model" };
    p = p || st().probe; var t = tier(p), needMB = Math.round(i.restGB * 1024 + kvMB(m) + 400);
    if (i.fileGB > t) return { ok: false, tier: t, needMB: needMB, why: "the file is " + i.fileGB + " GB, over the " + t + " GB MoE tier" + (t === TIER_SMALL ? " this phone gets (50 GB needs 11 GB RAM and 60 GB free storage)" : "") };
    if (needMB > REAL_BUDGET_MB) return { ok: false, tier: t, needMB: needMB, why: "about " + needMB + " MB must stay in real RAM (attention, shared weights, KV cache), over the " + REAL_BUDGET_MB + " MB budget; RAM Plus does not count" };
    if (p && p.availMB && needMB > p.availMB + 1024) return { ok: true, tier: t, needMB: needMB, tight: true, why: "fits the budget, but only " + p.availMB + " MB is free now: Release RAM first" };
    return { ok: true, tier: t, needMB: needMB, why: "fits: about " + needMB + " MB in real RAM, " + i.expertGB + " GB of experts read from " + (st().inMem ? "memory (RAM Plus may hold the cold ones)" : "storage") };
  }

// found: clean-meridian@26d29d4 apps/chat/web/moe.js lines 65-66 (masterModel)
  /* ---------------------------------------------------------------- the Master */
  function masterModel() { try { var p = pipeState(); return p.master ? (meshModels().find(function (x) { return x.id === p.master; }) || null) : null; } catch (x) { return null; } }

// found: clean-meridian@26d29d4 apps/chat/web/moe.js lines 67-73 (active)
  function active(m) {
    m = m || masterModel(); if (!m) return { on: false, why: "" };
    if (m.missing) return { on: false, why: m.name + "'s file is not on the phone" };
    if (Date.now() - (failedAt[m.id] || 0) < FAIL_MS) return { on: false, why: m.name + " did not start a few minutes ago" };
    var f = fit(m); if (!f.ok) return { on: false, why: m.name + ": " + f.why };
    return { on: true, why: "" };
  }

// found: clean-meridian@26d29d4 apps/chat/web/moe.js lines 74-83 (route)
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

// found: clean-meridian@26d29d4 apps/chat/web/moe.js lines 84-84 (failed)
  function failed(id) { failedAt[id] = Date.now(); }
