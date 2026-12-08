// found: clean-meridian@5cc46d7 apps/chat/web/tweaks-pro.js lines 239-240 (RUN_KEYS)
  /* ---------------------------------------------------------------- presets */
  var RUN_KEYS = ["backend", "threads", "ngl", "ctx", "b", "ub", "fa", "ctk", "n", "think", "extra", "cores", "sme"].concat(typeof ADV_KEYS !== "undefined" ? ADV_KEYS : []);

// found: clean-meridian@5cc46d7 apps/chat/web/tweaks-pro.js lines 253-253 (saved)
  function saved() { if (!Array.isArray(X.tweakPresets)) X.tweakPresets = []; return X.tweakPresets; }

// found: clean-meridian@5cc46d7 apps/chat/web/tweaks-pro.js lines 254-262 (capture)
  function capture(m, parts) {
    var p = { name: "", at: Date.now() };
    if (parts.run && m) { p.run = {}; RUN_KEYS.forEach(function (k) { var v = (m.tune || {})[k]; if (v !== undefined && v !== "") p.run[k] = v; }); }
    if (parts.build) { var b = cfg(); p.build = JSON.parse(JSON.stringify(b)); delete p.build.env; delete p.build.driver; }
    if (parts.drivers) { p.env = JSON.parse(JSON.stringify(cfg().env)); p.driver = cfg().driver; }
    if (parts.guard && X.guard) p.guard = JSON.parse(JSON.stringify(X.guard));
    if (parts.focus && X.focus) p.focus = JSON.parse(JSON.stringify(X.focus));
    return p;
  }

// found: clean-meridian@5cc46d7 apps/chat/web/tweaks-pro.js lines 263-273 (apply)
  /* -> what was applied, in words */
  function apply(p, m) {
    var did = [];
    if (p.run && m) { var r = {}; RUN_KEYS.forEach(function (k) { if (p.run[k] !== undefined) r[k] = p.run[k]; }); m.tune = Object.assign({}, m.tune || {}, r);   /* 3.0.37 only the options that still exist */ if (X.mesh.loaded === m.id) m.dirty = true; did.push("the settings of " + m.name); }
    if (p.build) { Object.assign(cfg(), p.build); did.push("the build"); }
    if (p.env || p.driver) { var b = cfg(); if (p.env) b.env = Object.assign({}, b.env, p.env); if (p.driver) b.driver = p.driver; b.envDirty = true; did.push("the drivers"); }
    if (p.guard) { X.guard = JSON.parse(JSON.stringify(p.guard)); did.push("Heat Guard"); }
    if (p.focus) { X.focus = JSON.parse(JSON.stringify(p.focus)); did.push("Focus"); }
    saveX();
    return did;
  }

// found: clean-meridian@5cc46d7 apps/chat/web/tweaks-pro.js lines 274-286 (clean)
  function clean(o) {
    if (!o || typeof o !== "object") return null;
    var p = { name: String(o.name || "Imported").slice(0, 40), at: Date.now() };
    if (o.run && typeof o.run === "object") { p.run = {}; RUN_KEYS.forEach(function (k) { if (o.run[k] !== undefined) p.run[k] = typeof o.run[k] === "boolean" ? o.run[k] : String(o.run[k]).slice(0, 120); }); }
    if (o.build && typeof o.build === "object") { p.build = {}; all().forEach(function (it) { var v = o.build[it.k]; if (v === undefined) return;
      if (it.type === "bool") p.build[it.k] = !!v; else if (it.type === "multi") p.build[it.k] = (Array.isArray(v) ? v : []).filter(function (x) { return it.o.indexOf(x) >= 0; });
      else if (it.type === "sel") { if (it.o.some(function (x) { return x[0] === v; })) p.build[it.k] = v; } else p.build[it.k] = String(v).slice(0, 200); }); }
    if (o.env && typeof o.env === "object") { p.env = {}; RUNENV.forEach(function (e) { if (o.env[e.k] != null && e.rx.test(String(o.env[e.k]))) p.env[e.k] = String(o.env[e.k]); }); }
    if (DRIVERS.some(function (d) { return d[0] === o.driver; })) p.driver = o.driver;
    if (o.guard && o.guard.heat && o.guard.safe) p.guard = o.guard;
    if (o.focus && typeof o.focus === "object") p.focus = { gms: !!o.focus.gms, extras: !!o.focus.extras, auto: !!o.focus.auto };
    return p;
  }
