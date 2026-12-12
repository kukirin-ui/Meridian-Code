/* MERIDIAN_PLATFORM  meridian-platform.js: the phone's Hardware Capability Profile, as Core built it (hardware/platform,
   port prm.platform). An app reads what the phone is and can do here and probes nothing itself; live readings (temperatures,
   clocks, memory in use) are MeridianTelemetry's (tlm.phone).
     MeridianPlatform.profile()   { v, at, key, level: "app"|"shell", sections:[{id, title, rows:[{k, v, src, need?}]}], caps, props, features } or null
     MeridianPlatform.caps()      { model, name, soc, socMaker, abi, cores, clusters, cpuFlags, gpu, gpuVendor, gles, vulkan, vk:{fp16, int8,
                                    intDot, coopmat, bf16, subgroup, sharedMem}, ramMb, storage, npu:{present, vendor, usable, why, read} }; {} without Core
     MeridianPlatform.props()     the kept system properties (names and versions: ro.product.*, ro.soc.*, ro.board.platform ...); {} without Core
     MeridianPlatform.features()  the CPU's feature flags ("fp asimd ... i8mm"); "" without Core
     MeridianPlatform.section(id) one section of the profile, or null
     MeridianPlatform.on(fn)      fn(profile) when Core publishes a new one */
(function () {
  "use strict";
  if (window.MeridianPlatform) return;
  var W = window, last = null, subs = [], hooked = false;
  function hook() {
    if (hooked || !W.MeridianBus) return; hooked = true;
    MeridianBus.subscribe("prm.platform", function (d) { if (d && d.sections) { last = d; subs.slice().forEach(function (f) { try { f(d); } catch (e) { } }); } });
  }
  function profile() {
    hook();
    if (W.MeridianBus) { var e = MeridianBus.read("prm.platform"); if (e && e.data && e.data.sections && (!last || (e.data.at || 0) >= (last.at || 0))) last = e.data; }
    return last;
  }
  W.MeridianPlatform = {
    profile: profile,
    caps: function () { var p = profile(); return p && p.caps ? p.caps : {}; },
    props: function () { var p = profile(); return p && p.props ? p.props : {}; },
    features: function () { var p = profile(); return p && p.features ? String(p.features) : ""; },
    section: function (id) { var p = profile(); return p ? (p.sections || []).filter(function (s) { return s.id === id; })[0] || null : null; },
    on: function (fn) { hook(); subs.push(fn); }
  };
})();
