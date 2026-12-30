/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("bench.specVerdict", function () { return specVerdict; });

let specBusy = false;
let sweepBusy = false;

function benchFmt(v) { return v >= 100 ? String(Math.round(v)) : (Math.round(v * 10) / 10).toFixed(1); }
function benchCfg(r) { return [r.mode === "hybrid" ? "CPU+GPU" : r.mode === "cpu" ? "CPU" : (r.backend || "?"), (r.ngl === "" ? "" : r.ngl + " GPU layers"), (r.threads ? r.threads + " threads" : ""), (r.cores ? "cores " + r.cores : "all cores"), (r.fa ? "FA on" : "")].filter(Boolean).join(" · "); }
function benchCard(m) {
  const runs = m.benchRuns || [];
  if (!runs.length && !m.bench && !m.benchErr) return "";
  let h = '<div class="x-bench"><div class="x-benchh"><b>' + esc("Speed test") + '</b></div>';
  if (m.benchErr) h += '<p class="x-bencherr">' + esc(m.benchErr) + '</p>';
  if (runs.length) {
    const r = runs[0]; let best = 0; runs.forEach(function (x, k) { if (x.tg > runs[best].tg) best = k; });
    const tps = esc("tokens/s");
    h += '<div class="x-benchnums"><div><span>' + esc("Prompt") + '</span><b>' + benchFmt(r.pp) + '</b><small>' + tps + '</small></div><div><span>' + esc("Generation") + '</span><b>' + benchFmt(r.tg) + '</b><small>' + tps + '</small></div></div>'
      + '<p class="x-benchcfg">' + esc(benchCfg(r)) + (best === 0 && runs.length > 1 ? ' · <b>' + esc("best so far") + '</b>' : '') + '</p>';
    if (runs.length > 1) h += '<div class="x-benchhist"><span>' + esc("Earlier runs") + '</span>' + runs.slice(1).map(function (x, k) { return '<div' + (best === k + 1 ? ' class="best"' : '') + '><b>' + benchFmt(x.pp) + ' / ' + benchFmt(x.tg) + '</b><small>' + esc(benchCfg(x)) + (best === k + 1 ? ' · ' + esc("best") : '') + '</small></div>'; }).join("") + '</div>';
  }
  const raw = runs.length ? runs[0].raw : m.bench;
  if (raw) h += '<details class="x-benchrawd"><summary>' + esc("Raw output") + '</summary><pre class="x-benchraw">' + esc(raw) + '</pre></details>';
  return h + '</div>';
}
/* the speed test: the settings now, measured by the optimizer the way Auto-tweak measures (its goal "speed"), so the two
   numbers can be compared */
function benchRun(m, tu, role) {
  const AT = MeridianPage.need("bench.autotune"); if (benchBusy || !AT) return Promise.resolve(false);
  tu = tu || meshTuneFor(m); benchBusy = m.id;
  X.mesh.loaded = ""; rolesDown(); saveX();
  if (!role && window.MeridianPreset && MeridianPreset.large(m)) return benchLarge(m);
  return AT.optimize({ goal: "speed", m: m, now: AT.settings(m, tu), title: role === "reader" ? "Speed test · reader" : "Speed test" }).then(function (r) {
    benchBusy = ""; m.benchErr = ""; m.bench = "";
    const s = r.now && r.now.speed, raw = String(r.out || "").split("\n").filter(function (l) { return /^(\{|ERR|TIME)/.test(l); }).join("\n").slice(-1500);
    if (r.stopped) m.benchErr = "Stopped.";
    else if (!s) { m.benchErr = r.why || "The test did not finish."; m.bench = raw; }
    else {
      const p = { pp: s.pp, tg: s.tg, pp2: s.pp2, tg2: s.tg2, hot: s.hot, backend: r.now.side === "CPU" ? "CPU" : "Vulkan", ngl: String(r.now.set.ngl || 0), threads: String(tu.threads), cores: tu.cores, mode: tu.backend, fa: tu.fa === "on", at: Date.now(), raw: raw };
      if (role) p.role = role; m.benchRuns = [p].concat(m.benchRuns || []).slice(0, 5);
      const lv = MeridianPage.need("chat.live"); if (lv) lv.done("Writing " + benchFmt(s.tg) + " tok/s · reading " + benchFmt(s.pp) + " tok/s");
    }
    saveX(); return true;
  });
}
/* a large mixture is measured as port 8080 runs it: its engine, its preset, the server's own timings. llama-bench is the package's, puts every
   layer on the graphics chip and does not know the store for experts (the owner's 35B, 30 December) */
function benchLarge(m) {
  const lv = MeridianPage.need("chat.live"), E = window.MeridianEngine, pre = MeridianPreset.forModel(MAIN_PORT, m);
  const get = function (k) { return (pre.match(new RegExp("^" + k + "='([^']*)'", "m")) || [])[1] || ""; };
  let th = get("THREADS"), co = get("CORES");
  const off = function (why) { benchBusy = ""; m.benchErr = why; saveX(); if (lv) lv.done(why); return true; };
  if (!lv || !E || !E.benchLine) return Promise.resolve(off("The speed test is not loaded."));
  lv.open({ title: "Speed test", model: m.name });
  lv.test({ label: th + " threads" + (co ? " · cores " + co : "") + " · as port " + MAIN_PORT + " runs it", side: "CPU", bin: "Large MoE", n: 1, tot: 1, stage: "" });
  return MeridianEngineSetup.install().then(function () {
    return lv.run(killPort("all") + E.benchLine(MAIN_PORT, pre), { max: 1200, cmd: "bench.sh, port " + MAIN_PORT + ": " + get("MODEL").replace(/^.*\//, "") });
  }).then(function (r) {
    const out = String((r && r.out) || ""), s = E.benchKeep(pre, E.benchRead(out)), own = out.match(/NOTE cores ([0-9,-]+), measured fastest/);
    if (r && r.stopped) { MeridianEngines.script(killPort(MAIN_PORT), 40, { from: "models", quiet: true }); return off("Stopped."); }
    if (!s.ok) return off("The test did not finish: " + s.why);
    if (own) co = own[1];
    benchBusy = ""; m.benchErr = ""; m.bench = "";
    m.benchRuns = [{ pp: s.pp, tg: s.tg, backend: "CPU", ngl: "0", threads: th, cores: co, mode: "cpu", fa: false, at: Date.now(), raw: out.slice(-1500) }].concat(m.benchRuns || []).slice(0, 5);
    lv.result({ label: "As port " + MAIN_PORT + " runs it", side: "CPU", bin: "Large MoE", pp: s.pp, tg: s.tg });
    lv.done("Writing " + benchFmt(s.tg) + " tok/s · reading " + benchFmt(s.pp) + " tok/s"); saveX(); return true;
  }).catch(function (x) { return off("The test did not finish: " + String((x && x.message) || x)); });
}
/* the last run of one model, for one role (reader runs are marked; any other run counts for the model that answers) */
function benchLast(m, role) {
  const runs = (m && m.benchRuns) || [];
  return runs.find(function (r) { return role === "reader" ? r.role === "reader" : r.role !== "reader"; }) || null;
}
/* one line: writing and reading speed, then the settings it ran with */
function benchLine(r) { return r ? "Writing " + benchFmt(r.tg) + " tok/s · reading " + benchFmt(r.pp) + " tok/s · " + benchCfg(r) : ""; }
/* 3.0.00 speculative decoding, measured on this phone: the same prompt with it (the chosen method) and without, writing speed
   and how many drafted tokens the model kept. Slower with it: Chat says so with the numbers; the test never turns it off itself (Auto-tweak does, with Undo). */
function specParse(o) {
  const r = {};
  String(o || "").split("\n").forEach(function (l) {
    const q = l.match(/^SPT\|(on|off)\|([\d.]*)\|(\d*)\|(\d*)\|(\S*)/); if (!q) return;
    r[q[1]] = { tps: Math.round((Number(q[2]) || 0) * 10) / 10, dn: Number(q[3]) || 0, da: Number(q[4]) || 0, how: q[5] || "" };
  });
  return r.on && r.off && r.on.tps && r.off.tps ? r : null;
}
function specVerdict(t) {
  if (!t) return "";
  const acc = t.on.dn ? Math.round(100 * t.on.da / t.on.dn) : 0, x = t.off.tps ? t.on.tps / t.off.tps : 0;
  return "With " + (t.on.how || "speculative decoding") + ": " + t.on.tps + " tok/s, without: " + t.off.tps + " tok/s (" + x.toFixed(2) + "x" + (t.on.dn ? ", " + acc + "% of drafted tokens kept" : "") + ")."
    + (x < 0.97 ? " Slower on this phone: Off is recommended (Method, Off)." : x > 1.03 ? " Faster on this phone." : " About the same on this phone.");
}
function specTest(m) {
  if (busy || specBusy || fitUi.busy || benchBusy) { toast("Wait for the current job"); return Promise.resolve(false); }
  specBusy = true; paint();
  const tu = meshTuneFor(m), mode = advOk(tu, "spec") && tu.adv.spec !== "off" ? tu.adv.spec : "auto";
  const base = MeridianPreset.forModel(MAIN_PORT, m), on = base.replace(/^SPEC='[^']*'$/m, "SPEC='" + (mode === "draft" ? "auto" : mode) + "'"), off = base.replace(/^SPEC='[^']*'$/m, "SPEC='off'");
  X.mesh.loaded = ""; rolesDown(); saveX();
  /* engine/bench-runner measures each exactly as the port would run it; the answer keeps specParse's shape */
  return MeridianEngine.bench(MAIN_PORT, on).then(function (a) { return MeridianEngine.bench(MAIN_PORT, off).then(function (b) { return [a, b]; }); }).then(function (ab) {
    specBusy = false;
    const a = ab[0], b = ab[1], spt = (a.out.match(/^SPEC (\S+)$/m) || [])[1] || "off";
    const t = a.ok && b.ok ? specParse("SPT|on|" + a.tg + "|" + a.draft + "|" + a.accepted + "|" + spt + "\nSPT|off|" + b.tg + "|0|0|off\n") : null;
    m.specTest = t ? Object.assign(t, { at: Date.now() }) : { err: "The test did not finish: " + String((a.ok ? b : a).why || "").slice(0, 160) };
    saveX(); paint(); return !!t;
  });
}
/* the thread count that writes fastest and the one that reads the prompt fastest (writing often peaks at fewer threads
   than reading): the optimizer's goal "threads", one llama-bench run over the counts; fills Threads (-t) and Prompt
   threads (-tb) */
function sweepRun(m) {
  const AT = MeridianPage.need("bench.autotune");
  if (busy || sweepBusy || benchBusy || specBusy || !AT) { toast("Wait for the current job"); return Promise.resolve(false); }
  sweepBusy = true; X.mesh.loaded = ""; rolesDown(); saveX(); paint();
  return AT.optimize({ goal: "threads", m: m, now: AT.settings(m), title: "Thread sweep" }).then(function (r) {
    sweepBusy = false;
    const b = r.best && r.best.set;
    if (!b) m.sweep = { err: r.stopped ? "Stopped." : r.why || "The sweep did not finish." };
    else {
      m.sweep = { tg: Number(b.threads), pp: Number(b.tb) || Number(b.threads), rows: r.table.map(function (c) { return { t: Number(c.set.threads), pp: c.speed.pp, tg: c.speed.tg }; }), at: Date.now() };
      const lv = MeridianPage.need("chat.live"); if (lv) lv.done(r.why);
      meshTuneSet(m, "threads", String(m.sweep.tg));
      meshTuneSet(m, "tb", String(m.sweep.pp));
    }
    saveX(); paint(); return !!b;
  });
}
function fitTest(m, ctx, ctk) {
  if (busy || fitUi.busy) { toast("Wait for the current job"); return; }
  const i = X.mesh.models.indexOf(m);
  fitUi.busy = i + "|" + ctx; fitUi.msg = "Testing " + m.name + " at " + (ctx / 1024) + "k (" + ctk + ")…"; paint();
  const tune = Object.assign({}, m.tune || {}, { ctx: ctx, ctk: ctk, n: "" }), mm = Object.assign({}, m, { tune: tune });
  const lines = Math.max(16, Math.floor((ctx - 160) / 10.2));
  X.mesh.loaded = ""; rolesDown(); saveX();   /* the test stops every llama-server, the helper and judge too */
  /* engine/bench-runner: the port's start with this context, a prompt that fills it, the process's peak memory */
  MeridianEngine.bench(MAIN_PORT, MeridianPreset.forModel(MAIN_PORT, mm), lines, 1600).then(function (r) {
    fitUi.busy = "";
    if (/MISSING/.test(r.out || "")) { fitUi.msg = m.name + ": file not found."; paint(); return; }
    const rec = { file: meshPath(m.file), name: m.name, params: paramsOf(m), ctx: ctx, ctk: ctk, date: new Date().toISOString().slice(0, 10) };
    if (!r.ok) { rec.ok = false; rec.why = String(r.why || "no answer").slice(0, 140); rec.backend = fitBackendName(m); fitSave(rec); fitUi.msg = m.name + " " + (ctx / 1024) + "k: did not run (" + rec.why + ")."; paint(); return; }
    rec.promptN = r.promptN; rec.tg = Math.round(r.tg * 10) / 10; rec.pp = Math.round(r.pp); rec.peakMb = r.peakMb; rec.peakMB = r.peakMb;
    rec.backend = /BACKEND cpu/.test(r.out) ? "CPU" : fitBackendName(m); rec.device = (readPhone().model || "");
    rec.ok = rec.promptN >= ctx * 0.9;
    if (!rec.ok) rec.why = "processed " + rec.promptN + " of " + ctx + " tokens";
    fitSave(rec);
    fitUi.msg = rec.ok ? m.name + " " + (ctx / 1024) + "k: tested on this phone." : m.name + " " + (ctx / 1024) + "k: " + rec.why + ".";
    paint();
  });
}
