// found: clean-meridian@26d29d4 apps/chat/web/port-windows.js lines 32-32 (SEM_DEF)
  var SEM_DEF = { rerank: { threads: 2, ctx: 4096, b: 4096, ub: 4096, ngl: 0, cores: "0-5", idle: 10 } };

// found: clean-meridian@26d29d4 apps/chat/web/port-windows.js lines 33-37 (semCfg)
  function semCfg(port) {
    var all = pmap("semPorts");
    if (!all[port] || typeof all[port] !== "object") all[port] = Object.assign({ file: "" }, SEM_DEF.rerank);
    return all[port];
  }

// found: clean-meridian@26d29d4 apps/chat/web/port-windows.js lines 38-41 (semModel)
  function semModel(port) {
    var c = semCfg(port); if (!c.file) return null;
    return { id: "sem:" + port, sem: true, file: c.file, name: String(c.file).replace(/^.*\//, "").replace(/\.gguf$/i, ""), missing: !!c.missing };
  }

// found: clean-meridian@26d29d4 apps/chat/web/port-windows.js lines 42-42 (semFound)
  function semFound(port) { return ((X.mesh && X.mesh.semantic) || []).filter(function (f) { return /rerank/i.test(f.path); }); }

// found: clean-meridian@26d29d4 apps/chat/web/port-windows.js lines 43-56 (semScript)
  /* a closed port: it runs only what its build preset says. A build preset runs the port's own build and nothing else (not
     ready yet: it says so and does not start); "Termux package" runs Termux's. The same script is the one 8086 wakes. */
  function semScript(port) {
    var c = semCfg(port), P = pdir(port), n = function (v, d) { v = parseInt(v, 10); return v > 0 || v === 0 ? v : d; };
    var tu = { backend: n(c.ngl, 0) > 0 ? "gpu" : "cpu", cores: c.cores, threads: n(c.threads, 2) }, pkg = MP() && MP().profile(port) === "package";
    return 'F=' + sh(c.file) + '\n[ -f "$F" ] || { echo "MISSING $F"; exit 3; }\n'
      + 'termux-wake-lock 2>/dev/null; ' + killPort(port) + 'sleep 1; mkdir -p ' + P + '; L=' + P + '/server.log\n'
      + llamaEnv(tu, port) + meshTs(tu)
      + (pkg ? 'S=$PREFIX/bin/llama-server\n' : 'S=' + P + '/bin/llama-server; [ -x "$S" ] || { echo "NOBUILD port ' + port + ' runs only its own build and it is not ready yet (Build)"; exit 5; }\n')
      + 'setsid nohup $TS "$S" -m "$F" --reranking -c ' + n(c.ctx, 4096) + ' -b ' + n(c.b, 4096) + ' -ub ' + n(c.ub, 4096) + ' -t ' + n(c.threads, 2) + ' -ngl ' + n(c.ngl, 0)
      + ' --host 127.0.0.1 --port ' + port + ' > $L 2>&1 < /dev/null & PID=$!\n'
      + 'i=0; while [ $i -lt 120 ]; do curl -s -m 2 http://127.0.0.1:' + port + '/health 2>/dev/null | grep -q ok && { echo READY; exit 0; }; kill -0 $PID 2>/dev/null || break; sleep 1; i=$((i+1)); done\n'
      + 'echo FAIL; tail -12 $L; exit 1\n';
  }

// found: clean-meridian@26d29d4 apps/chat/web/port-windows.js lines 57-64 (semWriteSoon)
  /* what 8086 needs to wake and sleep it: the start script and the idle minutes, written a moment after the last change */
  function semWriteSoon(port) {
    clearTimeout(S.semT); S.semT = setTimeout(function () {
      var c = semCfg(port), P = pdir(port);
      if (!c.file || typeof termuxFree === "function" && !termuxFree()) { if (c.file) semWriteSoon(port); return; }
      quiet(); termuxRun('mkdir -p ' + P + '; echo ' + btoa(unescape(encodeURIComponent(semScript(port)))) + ' | base64 -d > ' + P + '/start.sh; echo ' + (parseInt(c.idle, 10) >= 0 ? parseInt(c.idle, 10) : 10) + ' > ' + P + '/idle; echo OK', 20);
    }, 1500);
  }

// found: clean-meridian@26d29d4 apps/chat/web/port-windows.js lines 65-75 (semStart)
  function semStart(port) {
    var c = semCfg(port), m = semModel(port);
    return termuxRun(semScript(port), 300).then(function (r) {
      var out = String(r.out || ""), up = pmap("portUp");
      if (/READY/.test(out)) { up[port] = m.id; c.missing = false; saveX(); return { ok: true }; }
      delete up[port];
      if (/MISSING/.test(out)) { c.missing = true; saveX(); return { ok: false, msg: m.name + ": the file is not on the phone (" + c.file + ")." }; }
      if (/NOBUILD/.test(out)) { saveX(); return { ok: false, msg: "Port " + port + " runs only its own build, and it is not ready yet: llama.cpp › " + port + " › Build › Build now." }; }
      saveX(); return { ok: false, msg: m.name + " did not start on " + port + ".\n" + (out || "(no answer from Termux)").slice(-1200) };
    });
  }

// found: clean-meridian@26d29d4 apps/chat/web/port-windows.js lines 486-494 (rerankScript)
  /* a reranker must rank the card that answers above the one that does not (index 0 is the right one) */
  function rerankScript(U) {
    return "R=$(curl -s -m 60 -H 'Content-Type: application/json' -d '{\"query\":\"What is the capital of France?\",\"documents\":[\"Paris is the capital of France.\",\"Bananas are yellow fruit.\"]}' " + U + "/v1/rerank)\n"
      + String.raw`[ -n "$R" ] || { echo "No answer from the server."; exit 0; }
echo "$R" | tr '{}' '

' | grep -oE '"index":[0-9]+,"relevance_score":-?[0-9.eE+-]+' | sed -E 's/"index":([0-9]+),"relevance_score":/SCORE \1 /'
`;
  }

// found: clean-meridian@26d29d4 apps/chat/web/port-windows.js lines 495-500 (rerankVerdict)
  function rerankVerdict(o) {
    var sc = {}; String(o || "").replace(/^SCORE (\d+) (\S+)/gm, function (_, i, v) { sc[i] = Number(v); return ""; });
    if (sc[0] == null || sc[1] == null) return "No scores in the answer:\n" + String(o || "").slice(-500);
    var f = function (x) { return Math.abs(x) < 0.001 && x !== 0 ? x.toExponential(1) : x.toFixed(3); };
    return (sc[0] > sc[1] && sc[0] > 0.01 ? "Right: the card that answers scores higher, " : sc[0] > sc[1] ? "The order is right, but both scores are near 0: this GGUF may be a broken conversion; try another file. " : "Wrong order: this file does not rerank; try another GGUF. ") + f(sc[0]) + " against " + f(sc[1]) + ".";
  }
