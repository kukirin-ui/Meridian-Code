/* How fast a model will write on this phone. The rule is Core's (engine.speed). This file only sends what the phone
   measured (the models, their sizes, the speed tests, Auto-tweak, the fit tests, the GPU layers) and shows the answer.
   MeridianSpeed.predict(m[, backend]) -> null or { tg, measured, basis, backend }. */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("speed.predictor", function () { return window.MeridianSpeed; });
(function (W) {
  "use strict";
  function core(body) {
    try {
      var d = W.MeridianData;
      if (!d || typeof d.call !== "function") return null;
      var s = d.call("engine.speed", JSON.stringify(body || {}));
      if (!s) return null;
      var o = JSON.parse(s);
      return o && o.ok === false ? null : o;
    } catch (e) { return null; }
  }
  function nglOf(m) { try { return typeof meshNgl === "function" ? Number(meshNgl(m, meshTuneFor(m))) : 99; } catch (e) { return 99; } }
  function stamp(list) {
    return (list || []).map(function (m) {
      var o = {};
      for (var k in m) if (Object.prototype.hasOwnProperty.call(m, k)) o[k] = m[k];
      try { o.paramsB = typeof paramsOf === "function" ? Number(paramsOf(m)) || 0 : 0; } catch (e) { o.paramsB = 0; }
      return o;
    });
  }
  function phone(m) {
    var models = typeof meshModels === "function" ? meshModels() : [];
    if (m && models.indexOf(m) < 0) models = models.concat([m]);
    var fits = []; try { fits = typeof MeridianPage.need("fit.store") === "function" ? MeridianPage.need("fit.store")() : []; } catch (e) { fits = []; }
    return { models: stamp(models), fits: fits, autotune: (W.X && X.autotune && X.autotune.last) || {}, dir: (W.X && X.mesh && X.mesh.dir) || "" };
  }
  function predict(m, backend) {
    if (!m) return null;
    var body = phone(m);
    body.model = stamp([m])[0];
    if (backend) body.backend = backend;
    body.ngl = nglOf(m);
    var r = core(body);
    if (!r || typeof r.tg !== "number") return null;
    return { tg: r.tg, measured: !!r.measured, basis: r.basis || "", backend: r.backend || "" };
  }
  function bytesPerToken(m) {
    if (!m) return 0;
    var body = phone(m);
    body.op = "bytes";
    body.model = stamp([m])[0];
    var r = core(body);
    return r && typeof r.bytes === "number" ? r.bytes : 0;
  }
  W.MeridianSpeed = { predict: predict, bytesPerToken: bytesPerToken };
})(window);
