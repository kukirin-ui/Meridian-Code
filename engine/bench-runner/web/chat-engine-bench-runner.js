/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. This station's functions, in their old order. */

function benchScript(m, tu) {   /* tu: the settings to test with (the reader passes its own) */
  tu = tu || meshTuneFor(m); const ngl = meshNgl(m, tu);
  return 'F=' + sq(meshPath(m.file)) + '\n[ -f "$F" ] || { echo "MISSING $F"; exit 3; }\n'
    + llamaEnv(tu)
    + 'command -v llama-bench >/dev/null 2>&1 || { echo "NOBENCH"; exit 4; }\npkill -x llama-server; sleep 1\n'
    + meshTs(tu)
    + 'echo "CFG ngl=' + ngl + ' t=' + tu.threads + ' cores=' + (tu.cores || "all") + '"\n'
    /* 3.0.32 each row as it finishes (the live window reads them); llama.cpp's errors after the table */
    + 'E=$HOME/.meridian/speed.err; mkdir -p $HOME/.meridian\n'
    + 'timeout 400 $TS llama-bench -m "$F" -ngl ' + ngl + ' -t ' + tu.threads + ' -p 128 -n 32 -r 1' + (tu.fa === "on" ? " -fa 1" : "") + ' 2>"$E" | while IFS= read -r l; do echo "$l"; done\n'
    + 'grep -iE "error|fail|abort|unable|not supported|out of memory" "$E" | tail -n 3; true';
}
/* ---- speed test: parse llama-bench into numbers ---- */
function benchParse(o) {
  const r = { pp: 0, tg: 0, backend: "", ngl: "", threads: "", size: "" }; let head = null;
  String(o || "").split("\n").forEach(function (l) {
    if (l.trim().charAt(0) !== "|" || /^\|\s*-/.test(l.trim())) return;
    const c = l.trim().replace(/^\||\|$/g, "").split("|").map(function (x) { return x.trim(); });
    if (c.indexOf("test") >= 0 && c.join(" ").indexOf("t/s") >= 0) { head = c; return; }
    const col = function (n, def) { const k = head ? head.indexOf(n) : -1; return k >= 0 ? c[k] : def; };
    const test = col("test", c.filter(function (x) { return /^(pp|tg)\d+/.test(x); })[0] || ""), ts = parseFloat(col("t/s", c[c.length - 1]));
    if (!/^(pp|tg)\d+/.test(test) || !isFinite(ts)) return;
    if (/^pp/.test(test)) r.pp = ts; else r.tg = ts;
    r.backend = col("backend", c[3] || ""); r.ngl = col("ngl", ""); r.threads = col("threads", ""); r.size = col("size", c[1] || "");
  });
  return r;
}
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
function benchRun(m, tu, role) {
  if (benchBusy) return Promise.resolve(false);
  tu = tu || meshTuneFor(m); benchBusy = m.id;
  X.mesh.loaded = ""; rolesDown(); saveX();
  const side = tu.backend === "cpu" ? "CPU" : tu.backend === "hybrid" ? "CPU+GPU" : "GPU", bin = tu.bin === "build" ? "your build" : tu.bin === "package" ? "Termux's package" : "";
  const lv = window.MeridianLive;
  if (lv) { lv.open({ title: "Speed test", model: m.name }); lv.test({ label: (role === "reader" ? "Reader · " : "") + "llama-bench pp128 / tg32 · " + tu.threads + " threads", side: side, bin: bin, n: 1, tot: 1 }); }
  return (lv ? lv.run(wakeWrite() + benchScript(m, tu), { max: 450 }) : termuxRun(wakeWrite() + benchScript(m, tu), 900)).then(function (r) {
    benchBusy = "";
    const o = String(r.out || "");
    const raw = o.split("\n").filter(function (l) { return l.trim() && !/^CFG /.test(l); }).join("\n").slice(-1500);
    m.benchErr = ""; m.bench = "";
    if (r.stopped) m.benchErr = "Stopped.";
    else if (r.crashed) { m.benchErr = "The model crashed: " + String(r.crashed).slice(0, 160); m.bench = raw; }
    else if (/MISSING/.test(o)) m.benchErr = "Model file not found.";
    else if (/NOBENCH/.test(o)) m.benchErr = "llama-bench is not installed. In Termux: pkg install llama-cpp";
    else {
      const p = benchParse(o);
      if (p.pp || p.tg) { p.cores = tu.cores; p.mode = tu.backend; p.fa = tu.fa === "on"; p.at = Date.now(); p.raw = raw; if (role) p.role = role; m.benchRuns = [p].concat(m.benchRuns || []).slice(0, 5); }
      else { m.benchErr = "The test did not finish. See the raw output." + (/NOTE ([^\n]*)/.test(o) ? " " + o.match(/NOTE ([^\n]*)/)[1] : ""); m.bench = raw || "(no output)"; }
    }
    if (lv) { const b0 = (m.benchRuns || [])[0]; if (b0 && b0.at > Date.now() - 5000) lv.result({ label: "llama-bench pp128 / tg32", side: side, bin: bin, pp: b0.pp || 0, tg: b0.tg || 0 }); lv.done(m.benchErr || (b0 ? "Writing " + benchFmt(b0.tg) + " tok/s · reading " + benchFmt(b0.pp) + " tok/s" : "")); }
    saveX(); return true;
  });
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
  const tu = meshTuneFor(m), on = Object.assign({}, m.tune || {}, { spec: advOk(tu, "spec") && tu.adv.spec !== "off" ? tu.adv.spec : "auto", n: "" }), off = Object.assign({}, m.tune || {}, { spec: "off", n: "" });
  const req = 'P="Write a Python function that reads a CSV file of orders with the columns id, customer, amount and date, groups the orders by customer, and returns a list of customers sorted by their total amount. Then explain each step of the function."\n'
    + 'printf \'{"prompt":"%s","n_predict":160,"cache_prompt":false,"temperature":0}\' "$P" > ~/.meridian/spec-req.json\n'
    + 'R=$(curl -s -m 400 http://127.0.0.1:8080/completion -H "Content-Type: application/json" -d @$HOME/.meridian/spec-req.json)\n';
  const line = function (tag) { return 'echo "SPT|' + tag + '|$(echo "$R" | grep -o \'"predicted_per_second":[0-9.]*\' | head -1 | cut -d: -f2)|$(echo "$R" | grep -o \'"draft_n":[0-9]*\' | head -1 | tr -dc 0-9)|$(echo "$R" | grep -o \'"draft_n_accepted":[0-9]*\' | head -1 | tr -dc 0-9)|${SPECT:-off}"\n'; };
  const run = function (t, tag) { return '(\n' + srvThen(meshScript(Object.assign({}, m, { tune: t }), { kill: 'pkill -x llama-server; ' })) + '\n' + req + line(tag) + ')\n'; };
  X.mesh.loaded = ""; rolesDown(); saveX();
  return termuxRun(wakeWrite() + run(on, "on") + run(off, "off") + 'pkill -x llama-server; true', 1800).then(function (r) {
    specBusy = false;
    const t = specParse(r.out);
    m.specTest = t ? Object.assign(t, { at: Date.now() }) : { err: "The test did not finish: " + String(r.out || "").split("\n").filter(Boolean).slice(-2).join(" ").slice(0, 160) };
    saveX(); paint(); return !!t;
  });
}
/* 3.0.00 the thread count that writes fastest and the one that reads the prompt fastest, measured once with llama-bench on
   this phone (writing often peaks at fewer threads than reading); fills Threads (-t) and Prompt threads (-tb) */
function sweepThreads(nCores) { const n = Math.max(1, Number(nCores) || 8); return [1, 2, 3, 4, 6, 8, 10, 12].filter(function (t) { return t <= n; }).join(","); }
function sweepParse(o) {
  const rows = {}; let head = null;
  String(o || "").split("\n").forEach(function (l) {
    if (l.trim().charAt(0) !== "|" || /^\|\s*-/.test(l.trim())) return;
    const c = l.trim().replace(/^\||\|$/g, "").split("|").map(function (x) { return x.trim(); });
    if (c.indexOf("test") >= 0 && c.join(" ").indexOf("t/s") >= 0) { head = c; return; }
    if (!head) return;
    const t = Number(c[head.indexOf("threads")]), test = c[head.indexOf("test")], ts = parseFloat(c[head.indexOf("t/s")]);
    if (!t || !/^(pp|tg)\d+/.test(test || "") || !isFinite(ts)) return;
    const r = rows[t] = rows[t] || { t: t, pp: 0, tg: 0 }; if (/^pp/.test(test)) r.pp = ts; else r.tg = ts;
  });
  const list = Object.keys(rows).map(function (k) { return rows[k]; }).sort(function (a, b) { return a.t - b.t; });
  if (!list.length) return null;
  const best = function (k) { return list.reduce(function (a, b) { return b[k] > a[k] ? b : a; }); };
  return { rows: list, tg: best("tg").t, pp: best("pp").t };
}
function sweepRun(m) {
  if (busy || sweepBusy || benchBusy || specBusy) { toast("Wait for the current job"); return Promise.resolve(false); }
  const tu = meshTuneFor(m), ngl = meshNgl(m, tu), ts = sweepThreads((readPhone().cores || []).length);
  sweepBusy = true; X.mesh.loaded = ""; rolesDown(); saveX(); paint();
  const sc = 'F=' + sq(meshPath(m.file)) + '\n[ -f "$F" ] || { echo "MISSING $F"; exit 3; }\n' + llamaEnv(tu)
    + 'command -v llama-bench >/dev/null 2>&1 || { echo "NOBENCH"; exit 4; }\npkill -x llama-server; sleep 1\n'
    + 'timeout 900 llama-bench -m "$F" -ngl ' + ngl + ' -t ' + ts + ' -p 64 -n 32 -r 1' + (tu.fa === "on" ? " -fa 1" : "") + ' 2>&1 | grep "|"; true';
  return termuxRun(wakeWrite() + sc, 2000).then(function (r) {
    sweepBusy = false;
    const o = String(r.out || ""), s = sweepParse(o);
    if (/NOBENCH/.test(o)) m.sweep = { err: "llama-bench is not installed. In Termux: pkg install llama-cpp" };
    else if (/MISSING/.test(o)) m.sweep = { err: "Model file not found." };
    else if (!s) m.sweep = { err: "The sweep did not finish." };
    else {
      m.sweep = Object.assign(s, { at: Date.now() });
      mSet(X.mesh.models.indexOf(m), "threads", String(s.tg));
      mSet(X.mesh.models.indexOf(m), "tb", String(s.pp));
    }
    saveX(); paint(); return !!s;
  });
}
function fitTest(m, ctx, ctk) {
  if (busy || fitUi.busy) { toast("Wait for the current job"); return; }
  const i = X.mesh.models.indexOf(m);
  fitUi.busy = i + "|" + ctx; fitUi.msg = "Testing " + m.name + " at " + (ctx / 1024) + "k (" + ctk + ")…"; paint();
  const tune = Object.assign({}, m.tune || {}, { ctx: ctx, ctk: ctk, n: "" });
  const mm = Object.assign({}, m, { tune: tune });
  const lines = Math.max(16, Math.floor((ctx - 160) / 10.2));
  const script = srvThen(meshScript(mm, { kill: 'pkill -x llama-server; ' }))
    + '\n' + 'curl -s -m 2 http://127.0.0.1:8080/health | grep -q ok || { echo "TESTFAIL server did not start"; tail -8 $L; exit 1; }\n'
    + 'P=$(yes "The quick brown fox jumps over the lazy dog near the river bank" | head -n ' + lines + ' | tr "\\n" " ")\n'
    + 'printf \'{"prompt":"%s","n_predict":16,"cache_prompt":false}\' "$P" > ~/.meridian/fit-req.json\n'
    + 'R=$(curl -s -m 600 http://127.0.0.1:8080/completion -H "Content-Type: application/json" -d @$HOME/.meridian/fit-req.json)\n'
    + 'PID=$(pgrep -x llama-server | head -n 1); HWM=$(grep VmHWM /proc/$PID/status 2>/dev/null | tr -dc 0-9)\n'
    + 'BK=CPU; grep -qiE "offloaded [1-9][0-9]*/" $L && { grep -qi opencl $L && BK=OpenCL || BK=Vulkan; }\n'
    + 'echo "TEST|$(echo "$R" | grep -o \'"prompt_n":[0-9]*\' | head -1 | tr -dc 0-9)|$(echo "$R" | grep -o \'"predicted_per_second":[0-9.]*\' | head -1 | cut -d: -f2)|$(echo "$R" | grep -o \'"prompt_per_second":[0-9.]*\' | head -1 | cut -d: -f2)|${HWM:-0}|$BK|$(getprop ro.product.model)"\n'
    + 'echo "$R" | grep -o \'"error"[^}]*\' | head -1\n';
  X.mesh.loaded = ""; rolesDown(); saveX();   /* the test stops every llama-server, the helper and judge too */
  termuxRun(script, 1600).then(function (r) {
    fitUi.busy = "";
    const o = String(r.out || ""), t = (o.match(/TEST\|([^\n]*)/) || [])[1];
    if (/MISSING/.test(o)) { fitUi.msg = m.name + ": file not found."; paint(); return; }
    const rec = { file: meshPath(m.file), name: m.name, params: paramsOf(m), ctx: ctx, ctk: ctk, date: new Date().toISOString().slice(0, 10) };
    if (!t) { rec.ok = false; rec.why = (o.match(/TESTFAIL ([^\n]*)/) || [])[1] || o.split("\n").filter(Boolean).slice(-2).join(" ").slice(0, 140) || "no answer"; rec.backend = fitBackendName(m); fitSave(rec); fitUi.msg = m.name + " " + (ctx / 1024) + "k: did not run (" + rec.why + ")."; paint(); return; }
    const f = t.split("|");
    rec.promptN = Number(f[0]) || 0; rec.tg = Math.round((Number(f[1]) || 0) * 10) / 10; rec.pp = Math.round(Number(f[2]) || 0); rec.peakMB = Math.round((Number(f[3]) || 0) / 1024); rec.backend = f[4] || "?"; rec.device = f[5] || "";
    rec.ok = rec.promptN >= ctx * 0.9;
    if (!rec.ok) rec.why = "processed " + rec.promptN + " of " + ctx + " tokens";
    fitSave(rec);
    fitUi.msg = rec.ok ? m.name + " " + (ctx / 1024) + "k: tested on this phone." : m.name + " " + (ctx / 1024) + "k: " + rec.why + ".";
    paint();
  });
}
