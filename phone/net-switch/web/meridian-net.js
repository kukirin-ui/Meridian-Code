/* MERIDIAN_NET  meridian-net.js: this app's internet switch, for the page (3.0.00, every app, loaded before anything else).

   The app goes online only while its own switch (MeridianNet, kept in the app, works without Core) AND the family's master
   switch in Meridian Core are on. Loopback (127.0.0.1: the local model servers) and the app's own files are never the
   internet and are always allowed. In Core's own page the same two switches come from Core's settings (master and Core's).
   Every request the page makes goes through here: fetch, XMLHttpRequest, WebSocket, EventSource and window.open; the native
   calls that go online (web search, model downloads, online models) ask MeridianOffline(url) first.
   Nothing here can stop a program run in Termux: that is Core's hard offline (Android's VPN).

   MeridianOffline(url)      "" when url may load now, else the reason (one sentence for the owner)
   MeridianNetState()        {app, master, online, hard}
   MeridianNetSet(on)        this app's own switch
   MeridianNetProbe()        one real connection attempt to the internet, not through this gate: {reached, ms, why} */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("net.offline", function () { return window.MeridianOffline; });
(function () {
  "use strict";
  var W = window;
  if (W.MeridianOffline) return;
  var cache = null, at = 0;

  function suite() {
    try { var D = W.MeridianData; var env = D && D.get ? JSON.parse(D.get("port.prm.suite", "v") || "null") : null; return env && env.data ? env.data : null; } catch (e) { return null; }
  }
  function state() {
    var now = Date.now(); if (cache && now - at < 1000) return cache;
    var s = { app: true, master: true, online: true, hard: false };
    try {
      var n = null;
      if (W.MeridianNet && MeridianNet.state) {
        n = JSON.parse(MeridianNet.state());
        s.app = n.app !== false; s.master = n.master !== false;
        if (typeof n.hard === "boolean") s.hard = n.hard;
      } else if (W.HubNative) {
        var c = W.MeridianData && MeridianData.mind ? JSON.parse(MeridianData.mind("suite", "{}") || "{}") : {};
        if (c.net) { s.app = c.net.core !== false; s.master = c.net.master !== false; }
      }
      var su = suite();
      if (su && su.net) {
        if (!n || typeof n.hard !== "boolean") s.hard = !!su.net.hard;
        if (!W.MeridianNet && !W.HubNative) s.master = su.net.master !== false;
      }
    } catch (e) { }
    /* The service-level VPN is the final internet gate for family apps and Termux. Keep the shared state honest. */
    s.online = s.app && s.master && !s.hard;
    cache = s; at = now; return s;
  }
  function localIpv4(h) {
    if (h === "255.255.255.255") return true;
    var p = h.split(".");
    if (p.length !== 4 || !p.every(function (v) { return /^\d{1,3}$/.test(v) && Number(v) <= 255; })) return false;
    var a = Number(p[0]), b = Number(p[1]);
    return a === 10 || a === 127 || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a >= 224 && a <= 239);
  }
  function localHost(host) {
    var h = String(host || "").replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
    if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h === "appassets.androidplatform.net") return true;
    if (localIpv4(h)) return true;
    var mapped = h.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
    if (mapped && localIpv4(mapped[1])) return true;
    return h === "::1" || /^f[cd][0-9a-f]{2}:/i.test(h) || /^fe[89ab][0-9a-f]:/i.test(h) || /^ff[0-9a-f]{2}:/i.test(h);
  }
  function local(url) {
    var u; try { u = new URL(String(url), W.location.href); } catch (e) { return true; }
    if (/^(file|data|blob|about|content|javascript):$/.test(u.protocol)) return true;
    if (u.origin === W.location.origin) return true;
    return localHost(u.hostname);
  }
  function offline(url) {
    if (local(url)) return "";
    var s = state();
    if (s.hard) return "Offline: Meridian Core hard offline is active; family apps and Termux internet traffic are blocked.";
    if (s.online) return "";
    return s.app ? "Offline: the internet is switched off for the whole family in Meridian Core." : "Offline: the internet is switched off for this app (Settings › Internet).";
  }
  W.MeridianOffline = offline;
  W.MeridianNetState = function () { at = 0; return state(); };
  W.MeridianNetSet = function (on) {
    if (W.MeridianNet && MeridianNet.set) MeridianNet.set(!!on);
    else if (W.HubNative && W.MeridianData && MeridianData.mind) MeridianData.mind("suite", JSON.stringify({ set: { net: { core: !!on } } }));
    at = 0; return state();
  };
  W.MeridianNetProbe = function () {
    try { if (W.MeridianNet && MeridianNet.probe) return JSON.parse(MeridianNet.probe()); if (W.HubNative && HubNative.netProbe) return JSON.parse(HubNative.netProbe()); } catch (e) { }
    return { reached: null, why: "this build cannot test the connection" };
  };

  /* the page's own requests */
  var F = W.fetch;
  if (F) W.fetch = function (input, init) {
    var url = input && typeof input === "object" && input.url ? input.url : input, why = offline(url);
    return why ? Promise.reject(new TypeError(why)) : F.apply(this, arguments);
  };
  var X = W.XMLHttpRequest;
  if (X && X.prototype) {
    var open = X.prototype.open, send = X.prototype.send;
    X.prototype.open = function (m, url) { this.__mnWhy = offline(url); return open.apply(this, arguments); };
    X.prototype.send = function () {
      if (!this.__mnWhy) return send.apply(this, arguments);
      var x = this, why = x.__mnWhy;
      setTimeout(function () { try { x.dispatchEvent(new Event("error")); if (typeof x.onerror === "function") x.onerror(new Error(why)); } catch (e) { } }, 0);
    };
  }
  ["WebSocket", "EventSource"].forEach(function (k) {
    var C = W[k]; if (!C) return;
    var G = function (url, p) { var why = offline(url); if (why) throw new Error(why); return p === undefined ? new C(url) : new C(url, p); };
    G.prototype = C.prototype; ["CONNECTING", "OPEN", "CLOSING", "CLOSED"].forEach(function (n) { if (n in C) G[n] = C[n]; });
    W[k] = G;
  });
  var O = W.open;
  if (O) W.open = function (url) { return offline(url) ? null : O.apply(this, arguments); };
})();
