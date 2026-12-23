/* engine/bench-runner: a measured configuration as library/mind's BuildCard, written through Core (MeridianMind), so the
   page's benchmarks and Core's land in one shape (DUPLICATES.md C5). The id, the body and its Data line are the ones Java's
   BuildCard makes for the same configuration (BuildCardTest and tools/check/test_pages.js pin the id on both sides).

   MeridianBenchCard.put(r) -> Promise<{ ok, id } | { ok:false, why }>
     r: { method: "server" | "llama-bench", port, role, model (file name), modelBytes, build, ctx, threads, cores, ngl,
          args, ok, why?, pp, tg, rssMb (the server's real RAM; 0 for llama-bench: not measured), fitNeedMb?, tempC? }
   MeridianBenchCard.best(port, n) a port's best measured settings, as Core ranks them (proven.best), at most n (3)
   MeridianBenchCard.device()  the phone's model as Android names it (Build.MODEL, from the WebView's user agent)
   MeridianBenchCard.fromPreset(text) the configuration fields of a port's preset.env text
   MeridianBenchCard.read(port, {model, method, ok}) the cards Core keeps for a port, newest first (what Model Lab shows)

   method "server": llama-server's own timings, the whole serving path (MeridianEngine.bench: bench.sh, with the server's
   RAM). method "llama-bench": the kernels at fixed sizes (Auto-tweak). The numbers are not comparable: a llama-bench card
   has its own id, and the proven settings rank only server cards. Trust: the card goes in as SOURCE, its outcome
   (scope "measured") makes it OBSERVED in Core when the run worked. */
(function (W) {
  "use strict";
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ("0" + b.toString(16)).slice(-2); }).join(""); }
  function sha256(s) {
    var c = W.crypto && W.crypto.subtle;
    if (!c || typeof TextEncoder !== "function") return Promise.reject(new Error("this WebView has no SHA-256"));
    return c.digest("SHA-256", new TextEncoder().encode(String(s))).then(hex);
  }
  function device() { var m = String((W.navigator && navigator.userAgent) || "").match(/;\s*([^;)]+?)\s+Build\//); return m ? m[1] : "unknown"; }
  /* KEY='value' lines (preset.env) -> the card's configuration */
  function fromPreset(text) {
    var o = {};
    String(text || "").split("\n").forEach(function (l) { var m = l.match(/^([A-Z_]+)='?(.*?)'?$/); if (m) o[m[1]] = m[2]; });
    return { port: o.PORT || "", role: o.ROLE || "", model: String(o.MODEL || "").replace(/^.*\//, ""), build: o.BUILD || "", ctx: o.CTX || "", threads: o.THREADS || "",
      cores: o.CORES || "", ngl: o.NGL || "", args: o.ARGS || "" };
  }
  function f1(n) { return (Math.round(Number(n) * 10) / 10).toFixed(1); }
  function id(r) {
    var conf = [r.port, r.role, r.model, String(Math.round(Number(r.modelBytes) || 0)), r.build, r.device, r.ctx, r.threads, r.cores, r.ngl, r.args].join("\n");
    return sha256(r.method === "server" ? conf : conf + "\n" + r.method).then(function (h) { return "build-" + r.port + "-" + h.slice(0, 16); });
  }
  function problem(r) {
    if (!/^\d{4,5}$/.test(String(r.port))) return "a build card needs its port";
    var miss = ["role", "model", "build", "device"].filter(function (k) { return !r[k]; });
    if (miss.length) return "a build card needs its " + miss[0];
    if (r.method !== "server" && r.method !== "llama-bench") return "a build card's method is server or llama-bench";
    if (r.ok && !(r.pp > 0 && r.tg > 0 && (r.method === "server" ? r.rssMb > 0 : r.rssMb >= 0))) return "a successful run carries its speeds and, on the server, its RAM";
    return "";
  }
  function put(r0) {
    var M = W.MeridianMind;
    if (!M || typeof M.put !== "function" || (M.available && !M.available())) return Promise.resolve({ ok: false, why: "Meridian Core's Mind is not there: the result stays on this page" });
    var r = Object.assign({ method: "server", why: "", rssMb: 0, fitNeedMb: 0, device: device() }, r0);
    ["port", "role", "model", "build", "ctx", "threads", "cores", "ngl", "args"].forEach(function (k) { r[k] = r[k] == null ? "" : String(r[k]); });
    r.ok = !!r.ok; r.pp = Number(r.pp) || 0; r.tg = Number(r.tg) || 0; r.rssMb = Math.round(Number(r.rssMb) || 0); r.fitNeedMb = Math.round(Number(r.fitNeedMb) || 0);
    var bad = problem(r); if (bad) return Promise.resolve({ ok: false, why: bad });
    return id(r).then(function (cid) {
      var data = { port: r.port, role: r.role, model: r.model, modelBytes: Number(r.modelBytes) || 0, build: r.build, device: r.device, ctx: r.ctx, threads: r.threads, cores: r.cores,
        ngl: r.ngl, args: r.args, method: r.method, ok: r.ok, why: r.why, pp: r.pp, tg: r.tg, rssMb: r.rssMb, fitNeedMb: r.fitNeedMb };
      if (r.tempC != null && isFinite(r.tempC)) data.tempC = Number(r.tempC);
      var b = ["Port: " + r.port + " (" + r.role + ")", "Model: " + r.model + " (" + data.modelBytes + " bytes)", "Build: " + r.build, "Device: " + r.device,
        "Settings: CTX " + r.ctx + ", THREADS " + r.threads + ", CORES " + r.cores + ", NGL " + r.ngl + ", ARGS " + r.args,
        "Method: " + (r.method === "server" ? "llama-server's own timings (the serving path)" : "llama-bench (the kernels at fixed sizes)")];
      b.push(r.ok ? "Measured: reading " + f1(r.pp) + " t/s, writing " + f1(r.tg) + " t/s, " + (r.rssMb > 0 ? "real RAM " + r.rssMb + " MB" : "real RAM not measured") + " (the Fit said " + r.fitNeedMb + " MB)" + (data.tempC != null ? ", " + Math.round(data.tempC) + " °C" : "")
        : "Did not run: " + r.why);
      b.push("Data: " + JSON.stringify(data));
      var a = M.put({ kind: "card", id: cid, trust: "SOURCE", title: "Port " + r.port + ", " + r.role + ": " + r.model + " (" + r.build + " build)", body: b.join("\n") });
      if (a && a.ok === false) return { ok: false, why: a.why || "Core did not keep the card" };
      if (typeof M.outcome === "function") M.outcome({ learner: "proven-settings", action: "bench:" + r.port, ctx: cid, card: cid, reward: r.ok ? 1 : 0, scope: "measured",
        evidence: r.ok ? "measured on the phone: pp " + f1(r.pp) + ", tg " + f1(r.tg) + " t/s, " + r.rssMb + " MB" : "measured on the phone: " + r.why });
      return { ok: true, id: cid };
    }, function (e) { return { ok: false, why: String(e && e.message || e) }; });
  }
  /* the build cards of one port that Core keeps (route mind.cards), as { method, ok, pp, tg, rssMb, model, threads, cores, ngl, at, id }, newest
     first; o: { model (file name), method, ok } filter */
  function read(port, o) {
    o = o || {};
    var M = W.MeridianMind; if (!M || typeof M.cards !== "function") return [];
    var r = M.cards("build-" + String(port) + "-", 100), out = [];
    (r && r.ok && Array.isArray(r.cards) ? r.cards : []).forEach(function (c) {
      var i = String(c.body || "").lastIndexOf("\nData: "), d = null;
      try { d = i >= 0 ? JSON.parse(String(c.body).slice(i + 7)) : null; } catch (e) { d = null; }
      if (!d) return;
      var x = { id: c.id, method: d.method || "server", ok: !!d.ok, pp: Number(d.pp) || 0, tg: Number(d.tg) || 0, rssMb: Number(d.rssMb) || 0, model: String(d.model || ""), threads: String(d.threads || ""), cores: String(d.cores || ""), ngl: String(d.ngl == null ? "" : d.ngl), at: Number(c.at) || 0 };
      if (o.model && x.model !== o.model) return;
      if (o.method && x.method !== o.method) return;
      if (o.ok != null && x.ok !== !!o.ok) return;
      out.push(x);
    });
    return out;
  }
  /* a port's best measured settings, as Core ranks them (engine/proven-settings through proven.best: only server runs,
     observed or better, fastest writing first); [] when Core cannot be asked */
  function best(port, n) {
    try {
      var d = W.MeridianData; if (!d || typeof d.call !== "function") return [];
      var r = JSON.parse(d.call("proven.best", JSON.stringify({ port: String(port), n: n || 3 })) || "null");
      return r && r.ok === true && Array.isArray(r.best) ? r.best : [];
    } catch (e) { return []; }
  }
  W.MeridianBenchCard = { put: put, read: read, best: best, device: device, fromPreset: fromPreset };
})(typeof window === "undefined" ? globalThis : window);
