// found: clean-meridian@26d29d4 apps/chat/web/speed-predict.js, whole file (lines 1-76)
/* Meridian Chat 3.0.00: how fast a model will write on THIS phone, before it is loaded or downloaded.
   The method of Magnitude's generation-performance estimate (magnitudedev/magnitude, design/icn/performance-estimation.md,
   Apache 2.0): writing one token is bound by the bytes it reads, so a step's time is those bytes over the speed the machine
   streams them at. That speed is measured, never taken from a spec sheet: every speed this phone has really shown (a speed
   test, an Auto-tweak result, a fit test) times the bytes that model reads per token gives the phone's effective streaming
   speed, per backend (CPU, GPU, CPU+GPU); the median of those is the phone's figure. Any model's prediction is that figure
   over its own bytes per token.
   Bytes per token: a dense model reads all its weights; a mixture-of-experts model reads everything but its experts plus
   only the k of E experts the router picks (expert_count / expert_used_count from the file; a name like 35B-A3B as a
   fallback), which is why a big MoE can write as fast as a small dense model.
   Plain decode at a short context: prompt reading, long-context attention and speculative decoding are not in it.
   MeridianSpeed.predict(m[, backend]) -> null or { tg, measured, basis, backend }. */
(function (W) {
  "use strict";
  function ngl(m) { try { return typeof meshNgl === "function" ? Number(meshNgl(m, meshTuneFor(m))) : 99; } catch (e) { return 99; } }
  function layers(m) { return (m && m.meta && m.meta.layers) || 32; }
  /* the backend a model runs on now, from its settings */
  function current(m) { var n = ngl(m); return n === 0 ? "cpu" : n >= layers(m) ? "gpu" : "hybrid"; }
  /* a measurement's backend from the words each source uses */
  function cls(s) {
    s = String(s || "").toLowerCase();
    if (/cpu\s*\+\s*gpu|hybrid/.test(s)) return "hybrid";
    if (/vulkan|opencl|gpu|metal|cuda/.test(s)) return "gpu";
    if (/cpu/.test(s)) return "cpu";
    return "";
  }
  /* the bytes one written token reads */
  function bytesPerToken(m) {
    var b = Number(m && m.bytes) || 0; if (!b) return 0;
    var mt = (m && m.meta) || {};
    if (mt.experts > 1 && mt.expertsUsed > 0 && mt.expertsUsed < mt.experts) {
      var P = (typeof paramsOf === "function" ? Number(paramsOf(m)) : 0) * 1e9, d = mt.nEmb, ef = mt.expFfn || mt.ffn, L = mt.layers;
      var share = P && d && ef && L ? Math.min(0.97, Math.max(0.3, 3 * d * ef * mt.experts * L / P)) : 0.9;
      return b * (1 - share) + b * share * (mt.expertsUsed / mt.experts);
    }
    var a = String((m.name || "") + " " + (m.file || "")).match(/(\d+(?:\.\d+)?)B[-_ .]?A(\d+(?:\.\d+)?)B/i);
    if (a && Number(a[2]) < Number(a[1])) return b * Number(a[2]) / Number(a[1]);
    return b;
  }
  function fits() { try { return typeof fitStore === "function" ? fitStore() : []; } catch (e) { return []; } }
  function at() { return (W.X && X.autotune && X.autotune.last) || {}; }
  /* every speed this phone has shown: { m, tg, backend, at, src } */
  function points() {
    var L = typeof meshModels === "function" ? meshModels() : [], P = [], last = at(), F = fits();
    L.forEach(function (m) {
      if (!bytesPerToken(m)) return;
      (m.benchRuns || []).forEach(function (r) { if (r && r.tg > 0 && r.role !== "reader") P.push({ m: m, tg: r.tg, backend: cls(r.mode === "cpu" ? "cpu" : r.mode === "hybrid" ? "hybrid" : r.backend || "gpu"), at: r.at || 0, src: "speed test" }); });
      var a = last[m.id]; if (a && a.tg > 0) P.push({ m: m, tg: a.tg, backend: cls(a.label), at: a.at || 0, src: "Auto-tweak" });
      F.forEach(function (r) { if (r && r.ok && r.tg > 0 && typeof meshPath === "function" && r.file === meshPath(m.file)) P.push({ m: m, tg: r.tg, backend: cls(r.backend), at: Date.parse(r.date || "") || 0, src: "fit test" }); });
    });
    return P.filter(function (p) { return p.backend; });
  }
  function median(a) { a = a.slice().sort(function (x, y) { return x - y; }); var n = a.length; return n ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : 0; }
  /* the phone's effective streaming speed per backend (bytes/s): the newest point of each model, then the median */
  function figure(backend, P) {
    var best = {};
    (P || points()).forEach(function (p) { if (p.backend !== backend) return; var k = p.m.id; if (!best[k] || p.at > best[k].at) best[k] = p; });
    var B = Object.keys(best).map(function (k) { return best[k]; });
    if (!B.length) return null;
    return { bps: median(B.map(function (p) { return p.tg * bytesPerToken(p.m); })), from: B };
  }
  var NAME = { cpu: "CPU", gpu: "GPU", hybrid: "CPU+GPU" };
  function predict(m, backend) {
    if (!m || !bytesPerToken(m)) return null;
    backend = backend || current(m);
    var P = points();
    var own = P.filter(function (p) { return p.m.id === m.id && p.backend === backend; }).sort(function (a, b) { return b.at - a.at; })[0];
    if (own) return { tg: own.tg, measured: true, basis: "measured (" + own.src + ")", backend: NAME[backend] };
    var f = figure(backend, P); if (!f || !f.bps) return null;
    var others = f.from.map(function (p) { return p.m.name; });
    return { tg: f.bps / bytesPerToken(m), measured: false, backend: NAME[backend],
      basis: "predicted from " + others.slice(0, 2).join(" and ") + (others.length > 2 ? " and " + (others.length - 2) + " more" : "") + " measured on " + NAME[backend] };
  }
  W.MeridianSpeed = { predict: predict, bytesPerToken: bytesPerToken, points: points, figure: figure, current: current, cls: cls };
})(window);
