/* MERIDIAN_TELEMETRY  core-telemetry.js: the phone's live readings from Meridian Core (port tlm.phone, docs/ports.json).
   Core is the one reader for the suite: an app that shows readings asks Core (WorkService kind "phone", a 30 s lease renewed
   every 10 s while the page is visible) and reads what Core publishes. No app reads the sensors itself while this works.
     MeridianTelemetry.want(true|false, who)  ask Core to read while a page with readings is open; who (default "page") lets
                                          the Deck and a page ask apart: Core keeps reading while anyone still wants it
     MeridianTelemetry.latest()           { at, zones:[{n,t,type}], cpu, gpu, battery, memTotal, memAvail } or null
     MeridianTelemetry.fresh()            latest() when it is under 10 s old, else null (old Core, helper off)
     MeridianTelemetry.on(fn)             fn(data) on every new reading
     MeridianTelemetry.clocks()           MClock.parse of the newest reading's clock rows: { gpu, cpu:[clusters] } (empty without Core)
     MeridianTelemetry.props()            the device's names and chip (getprop, Core reads them once), {} until Core has sent them
     MeridianTelemetry.now()              a reading for a one-off use: fresh(), else one under a minute old; asks Core to read for
                                          30 s so the next call is fresh (null without Core)
     MeridianTelemetry.next(fn)           fn(reading) with the first reading Core makes after this call (fn(null) after 8 s without one)
     MeridianTelemetry.features()         the CPU's feature flags ("fp asimd ... i8mm"), "" until Core has sent them
   The fields: { at, zones:[{n,t,type}], cpu, gpu, battery, status, memTotal, memAvail, swapTotal, swapFree, batt:{level,status,
   health}, net, clk, gpuBusy, disk:{dataTotal,dataFree,sharedTotal,sharedFree}, props, features } (hardware/system PhoneTlm.java writes them; memory in kB, temperatures in °C). */
(function () {
  "use strict";
  if (window.MeridianTelemetry) return;
  var W = window, wanted = false, timer = 0, subs = [], last = null, hooked = false, owners = {};
  function ask(on) { try { if (W.MeridianWork && String(MeridianWork.available()) === "1") MeridianWork.start("phone", "tlm", JSON.stringify({ on: on })); } catch (e) { } }
  function hook() {
    if (hooked || !W.MeridianBus) return; hooked = true;
    MeridianBus.subscribe("tlm.phone", function (d) { last = keep(d); subs.slice().forEach(function (f) { try { f(d); } catch (e) { } }); });
  }
  var facts = { props: {}, features: "" };
  function keep(d) { if (d && d.props) facts.props = d.props; if (d && d.features) facts.features = d.features; return d; }
  function latest() { if (W.MeridianBus) { var e = MeridianBus.read("tlm.phone"); if (e && e.data && (!last || (e.data.at || 0) >= (last.at || 0))) last = keep(e.data); } return last; }
  var nudgeT = 0;
  function nudge() { W.MeridianTelemetry.want(true, "once"); clearTimeout(nudgeT); nudgeT = setTimeout(function () { W.MeridianTelemetry.want(false, "once"); }, 30000); }
  W.MeridianTelemetry = {
    want: function (on, who) {
      who = String(who || "page"); if (on) owners[who] = 1; else delete owners[who];
      on = Object.keys(owners).length > 0; hook();
      if (on === wanted) return; wanted = on; clearInterval(timer);
      ask(on);
      if (on) timer = setInterval(function () { if (!document.hidden) ask(true); }, 10000);
    },
    latest: latest,
    fresh: function () { var d = latest(); return d && d.at && Date.now() - d.at < 10000 ? d : null; },
    on: function (fn) { hook(); subs.push(fn); },
    now: function () {
      nudge(); var d = latest();
      return d && d.at && Date.now() - d.at < 60000 ? d : null;
    },
    next: function (fn) {
      var t0 = Date.now(), done = false; nudge();
      var end = function (d) { if (done) return; done = true; clearInterval(iv); fn(d); };
      var iv = setInterval(function () { var d = latest(); if (d && d.at > t0) end(d); else if (Date.now() - t0 > 8000) end(null); }, 400);
    },
    clocks: function () { var d = latest(); return d && d.clk && MeridianPage.need("system.clock") ? MeridianPage.need("system.clock").parse(d.clk) : { gpu: null, cpu: [] }; },
    props: function () { latest(); return facts.props; },
    features: function () { latest(); return facts.features; }
  };
  document.addEventListener("visibilitychange", function () { if (wanted && !document.hidden) ask(true); });
})();
