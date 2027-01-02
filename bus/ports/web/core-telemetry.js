/* MERIDIAN_TELEMETRY  core-telemetry.js: the phone's live readings from Meridian Core (port tlm.phone, bus/ports/conf/ports.json).
   Core is the one reader for the suite: an app that shows readings asks Core (WorkService kind "phone", a 30 s lease renewed
   every 10 s while the page is visible) and reads what Core publishes. No app reads the sensors itself while this works.
     MeridianTelemetry.want(true|false, who)  ask Core to read while a page with readings is open; who (default "page") lets
                                          the Deck and a page ask apart: Core keeps reading while anyone still wants it
     MeridianTelemetry.latest()           { at, zones:[{n,t,type}], cpu, gpu, battery, memTotal, memAvail } or null
     MeridianTelemetry.fresh()            latest() when it is under 10 s old, else null (old Core, helper off)
     MeridianTelemetry.on(fn)             fn(data) on every new reading
     MeridianTelemetry.clocks()           MClock.parse of the newest reading's clock rows: { gpu, cpu:[clusters] } (empty without Core)
     MeridianTelemetry.now()              a reading for a one-off use: fresh(), else one under a minute old; asks Core to read for
                                          30 s so the next call is fresh (null without Core)
     MeridianTelemetry.next(fn)           fn(reading) with the first reading Core makes after this call (fn(null) after 8 s without one)
   The fields: { at, zones:[{n,t,type}], cpu, gpu, battery, status, memTotal, memAvail, swapTotal, swapFree, batt:{level,status,
   health}, net, load1, stat:{total,idle}, clk, gpuBusy, psi:{some,full} (percent of the last ten seconds in which some, or all, programs waited for memory), disk:{dataTotal,dataFree,sharedTotal,sharedFree}, ramPlusMB, physicalAvailPct, availPct, physicalUsedPct, memUsedPct, ramPlusEnabled } (hardware/system PhoneTlm.java writes them; memory in kB, temperatures in °C, cpu is a temperature).
   cpuPct (0–100, from stat) and rx/tx (bytes per second, from net) are added here once two readings exist. They are not sensors.
   What does not change (the device's names, the chip, the CPU's features) is not a reading: it is MeridianPlatform's (prm.platform). */
(function () {
  "use strict";
  if (window.MeridianTelemetry) return;
  var W = window, wanted = false, timer = 0, subs = [], last = null, hooked = false, owners = {}, base = null;
  function ask(on) { try { if (W.MeridianWork && String(MeridianWork.available()) === "1") MeridianWork.start("phone", "tlm", JSON.stringify({ on: on })); } catch (e) { } }
  function rates(prev, d) {
    var o = {};
    if (!prev || !d || !prev.at || !d.at || d.at <= prev.at) return o;
    var dt = (d.at - prev.at) / 1000;
    if (dt >= 0.04 && dt < 30 && prev.net && d.net && d.net.rxBytes >= prev.net.rxBytes && d.net.txBytes >= prev.net.txBytes) {
      var rxB = (d.net.rxBytes - prev.net.rxBytes) / dt, txB = (d.net.txBytes - prev.net.txBytes) / dt;
      if (rxB < 5e8 && txB < 5e8) { o.rx = rxB; o.tx = txB; }
    }
    if (prev.stat && d.stat && d.stat.total > prev.stat.total) {
      var dtot = d.stat.total - prev.stat.total, didle = (d.stat.idle - prev.stat.idle);
      if (dtot > 0) {
        var pct = Math.round((dtot - didle) * 100 / dtot);
        if (pct < 0) pct = 0; if (pct > 100) pct = 100;
        o.cpuPct = pct;
      }
    }
    return o;
  }
  function snap(d) {
    return { at: d.at, net: d.net ? { rxBytes: +d.net.rxBytes, txBytes: +d.net.txBytes } : null, stat: d.stat ? { total: +d.stat.total, idle: +d.stat.idle } : null };
  }
  function stamp(d) {
    if (!d || !d.at) return d;
    if (base && d.at > base.at) {
      var r = rates(base, d);
      if (r.cpuPct != null) d.cpuPct = r.cpuPct;
      if (r.rx != null) { d.rx = r.rx; d.tx = r.tx; }
    }
    if (!base || d.at >= base.at) base = snap(d);
    return d;
  }
  function hook() {
    if (hooked || !W.MeridianBus) return; hooked = true;
    MeridianBus.subscribe("tlm.phone", function (d) { last = stamp(d); subs.slice().forEach(function (f) { try { f(d); } catch (e) { } }); });
  }
  function latest() { if (W.MeridianBus) { var e = MeridianBus.read("tlm.phone"); if (e && e.data && (!last || (e.data.at || 0) >= (last.at || 0))) last = stamp(e.data); } return last; }
  var nudgeT = 0;
  function nudge() { W.MeridianTelemetry.want(true, "once"); clearTimeout(nudgeT); nudgeT = setTimeout(function () { W.MeridianTelemetry.want(false, "once"); }, 30000); }
  W.MeridianTelemetry = {
    want: function (on, who) {
      who = String(who || "page"); if (on) owners[who] = 1; else delete owners[who];
      on = Object.keys(owners).length > 0; hook();
      if (on === wanted) return; wanted = on; if (timer && timer.stop) timer.stop(); timer = 0;
      ask(on);
      if (on) timer = W.MeridianClock.every(10, function () { ask(true); }, { name: "bus.phone" });
    },
    latest: latest,
    fresh: function () { var d = latest(); return d && d.at && Date.now() - d.at < 10000 ? d : null; },
    rates: rates,
    on: function (fn) { hook(); subs.push(fn); },
    now: function () {
      nudge(); var d = latest();
      return d && d.at && Date.now() - d.at < 60000 ? d : null;
    },
    next: function (fn) {
      var t0 = Date.now(), done = false, iv = 0; nudge();
      var end = function (d) { if (done) return; done = true; if (iv && iv.stop) iv.stop(); fn(d); };
      iv = W.MeridianClock.every(1, function () { var d = latest(); if (d && d.at > t0) end(d); else if (Date.now() - t0 > 8000) end(null); }, { name: "bus.phone-next" });
    },
    clocks: function () { var d = latest(); return d && d.clk && MeridianPage.need("system.clock") ? MeridianPage.need("system.clock").parse(d.clk) : { gpu: null, cpu: [] }; }
  };
  document.addEventListener("visibilitychange", function () { if (wanted && !document.hidden) ask(true); });
})();
