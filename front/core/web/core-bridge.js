/* Direct MeridianCore adapter for shared Aurora / Voice / Deck scripts inside Core.
   Keeps Core's narrow 4-bridge security boundary (NativeConfirm.coreBridge): Aurora, Voice Studio,
   Door and Deck talk to Core directly via window.MeridianCore without cross-app bus roundtrips. */
(function (W) {
  "use strict";
  if (W.MeridianData) return;
  var PFX = "meridian-core-data:";
  var healthCache = "", healthPending = false, healthAt = 0, healthSeq = 0;
  function hasCore() { return !!(W.MeridianCore && typeof W.MeridianCore.call === "function"); }
  function parse(s) { try { return JSON.parse(String(s || "null")); } catch (e) { return null; } }
  function storeKey(ns, key) { return PFX + String(ns || "") + "/" + String(key || ""); }
  function callCore(method, args) {
    if (!hasCore()) return "";
    try { return String(W.MeridianCore.call(method, JSON.stringify(args || {})) || ""); } catch (e) { return ""; }
  }
  function refreshHealth() {
    if (healthPending || !W.MeridianCore || typeof W.MeridianCore.start !== "function") return;
    healthPending = true;
    var cb = "__mcHealth_" + (++healthSeq);
    W[cb] = function (out) {
      healthPending = false;
      healthAt = Date.now();
      try { delete W[cb]; } catch (e) { W[cb] = undefined; }
      if (out) healthCache = String(out);
    };
    try {
      W.MeridianCore.start("health.state", "{}", cb);
    } catch (e) {
      healthPending = false;
      try { delete W[cb]; } catch (e2) { W[cb] = undefined; }
    }
  }
  function auralis(op, argsJson) {
    var a = parse(argsJson);
    if (!a || typeof a !== "object" || Array.isArray(a)) a = {};
    return callCore("aurora", { op: String(op || ""), args: a });
  }
  function get(ns, key) {
    if (ns === "setup" && key === "state") return callCore("setup.state", {});
    if (ns === "health" && key === "maint") {
      if (!healthCache || Date.now() - healthAt > 15000) refreshHealth();
      return healthCache;
    }
    if (ns === "auralis" && key === "state") return auralis("state", "{}");
    if (ns === "auralis" && key === "enabled") {
      var st = parse(auralis("state", "{}"));
      return st && st.enabled === false ? "0" : "1";
    }
    if (ns === "auralis" && key === "heard") {
      var st2 = parse(auralis("state", "{}"));
      return st2 && st2.heard ? JSON.stringify(st2.heard) : "";
    }
    /* the family's own values: the owner's name told to Aurora in any app, her talk, Chat's last turns, Core's work records.
       Core's page kept its own copy of these up to 4.2.4, so in Core she did not know his name (S26, 28 December) */
    if (shared(ns, key)) { var w = callCore("kv.get", { ns: ns, k: key }); if (/^\{"ok":false\b/.test(w)) w = "";   /* a refusal is no value */
      if (w || ns !== "auralis" && ns !== "aurora") return w; }
    try { var v = localStorage.getItem(storeKey(ns, key)); return v == null ? "" : v; } catch (e) { return ""; }
  }
  function shared(ns, key) { return ns === "port.tlm.work.core" || ns === "auralis" && key === "name" || (ns === "aurora" || ns === "chat") && key === "talk" || ns === "aurora" && key === "asked"; }
  function put(ns, key, val) {
    if (shared(ns, key) && ns !== "chat") callCore("kv.put", { ns: ns, k: key, v: String(val == null ? "" : val) });
    try { localStorage.setItem(storeKey(ns, key), String(val == null ? "" : val)); return "1"; } catch (e) { return "0"; }
  }
  function list(ns) {
    var out = {}, pre = PFX + String(ns || "") + "/";
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(pre) === 0) out[k.slice(pre.length)] = localStorage.getItem(k);
      }
    } catch (e) { }
    return JSON.stringify(out);
  }
  function send(port, msgJson) {
    var m = parse(msgJson);
    var go = W.MeridianPage && MeridianPage.need("app.go");
    if (port === "cmd.core" && m && m.kind === "deck-go" && m.page && typeof go === "function") {
      return JSON.stringify({ ok: !!go(m.page) });
    }
    return JSON.stringify({ ok: false, why: "Core handles Core actions directly" });
  }
  /* Core's work service for Core's own page, as the apps have it (bus/link Work.java), and only what Aurora needs here: a
     model's answer, or which model would give it, by the name of a job */
  if (hasCore() && !W.MeridianWork) W.MeridianWork = {
    app: function () { return "core"; },
    available: function () { return hasCore() ? "1" : "0"; },
    start: function (kind, id, json) {
      var q = parse(json) || {};
      if (kind === "http" && q.job && !q.url) return callCore("model.start", { id: String(id), job: String(q.job), path: String(q.path || ""), body: String(q.body || ""), pick: String(q.pick || "") }) === "ok" ? "ok" : "no";
      if (kind === "route" && q.job) return callCore("model.start", { id: String(id), job: String(q.job), pick: String(q.pick || ""), route: true, text: String(q.text || "").slice(0, 8000) }) === "ok" ? "ok" : "no";
      return "Core does this itself.";
    },
    cancel: function (id) { return callCore("model.stop", { id: String(id) }); }
  };
  W.MeridianData = {
    available: function () { return hasCore() ? "1" : "0"; },
    auralis: auralis,
    get: get,
    put: put,
    list: list,
    send: send
  };
})(typeof window === "undefined" ? globalThis : window);
