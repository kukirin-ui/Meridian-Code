/* Direct MeridianCore adapter for shared Aurora / Voice / Deck scripts inside Core.
   Keeps Core's narrow 4-bridge security boundary (NativeConfirm.coreBridge): Aurora, Voice Studio,
   Door and Deck talk to Core directly via window.MeridianCore without cross-app bus roundtrips. */
(function (W) {
  "use strict";
  if (W.MeridianData) return;
  var PFX = "meridian-core-data:";
  function hasCore() { return !!(W.MeridianCore && typeof W.MeridianCore.call === "function"); }
  function parse(s) { try { return JSON.parse(String(s || "null")); } catch (e) { return null; } }
  function storeKey(ns, key) { return PFX + String(ns || "") + "/" + String(key || ""); }
  function callCore(method, args) {
    if (!hasCore()) return "";
    try { return String(W.MeridianCore.call(method, JSON.stringify(args || {})) || ""); } catch (e) { return ""; }
  }
  function auralis(op, argsJson) {
    var a = parse(argsJson);
    if (!a || typeof a !== "object" || Array.isArray(a)) a = {};
    return callCore("aurora", { op: String(op || ""), args: a });
  }
  function get(ns, key) {
    if (ns === "setup" && key === "state") return callCore("setup.state", {});
    if (ns === "health" && key === "maint") return callCore("health.state", {});
    if (ns === "auralis" && key === "state") return auralis("state", "{}");
    if (ns === "auralis" && key === "enabled") {
      var st = parse(auralis("state", "{}"));
      return st && st.enabled === false ? "0" : "1";
    }
    if (ns === "auralis" && key === "heard") {
      var st2 = parse(auralis("state", "{}"));
      return st2 && st2.heard ? JSON.stringify(st2.heard) : "";
    }
    try { var v = localStorage.getItem(storeKey(ns, key)); return v == null ? "" : v; } catch (e) { return ""; }
  }
  function put(ns, key, val) {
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
  W.MeridianData = {
    available: function () { return hasCore() ? "1" : "0"; },
    auralis: auralis,
    get: get,
    put: put,
    list: list,
    send: send
  };
})(typeof window === "undefined" ? globalThis : window);
