/* MERIDIAN_PHONE_READ  meridian-phone-read.js (hardware/system): the ask phone.read, in all five apps.

   What the phone is doing now, in plain words and as numbers: battery, temperature, memory, processor, graphics, network,
   storage, apps. Core is the one reader (tlm.phone, PhoneTlm.java); in an app MeridianTelemetry asks Core for a reading made
   after the question, in Core's own page the page's bridge gives it. Nothing is measured here and nothing is made up: a value
   nobody gave is named in "missing" and said to be unreadable, with the reason when one is known.

     MeridianEngines.ask("phone", "read", { what }) -> output { verdict, text, values, missing, at, evidence }
       what     all (default) | battery | temperature | memory | cpu | gpu | network | storage | apps
       verdict  read: every value asked for came; partly: some did; unreadable: none did */
(function (W) {
  "use strict";
  if (!W.MeridianEngines) return;
  var WHAT = ["battery", "temperature", "memory", "cpu", "gpu", "network", "storage", "apps"], OLD_MS = 60000;
  function J(s) { try { return JSON.parse(String(s == null ? "null" : s)); } catch (e) { return null; } }
  function num(v) { return v == null || v === "" || !isFinite(Number(v)) ? null : Number(v); }
  function gb(kb) { return (kb / 1048576).toFixed(1) + " GB"; }
  function bridge(name) { var P = W.MeridianPhone; if (!P || typeof P[name] !== "function") return null; try { return P[name](); } catch (e) { return null; } }

  /* Core's reading: { d, why }. In Core's page the reader may have just been asked for the first time, so it is asked again
     for a few seconds. */
  function reading(ctx) {
    var T = W.MeridianTelemetry, C = W.MeridianCore;
    if (T && T.next) {
      var now = T.fresh && T.fresh();
      if (now) return Promise.resolve({ d: now, why: "" });
      return new Promise(function (done) {
        T.next(function (d) {
          if (!d) { var l = T.latest(); if (l && l.at && Date.now() - l.at < OLD_MS) d = l; }
          done({ d: d || null, why: d ? "" : "Meridian Core gave no reading (open Core and start its helper)" });
        });
      });
    }
    if (C && typeof C.call === "function") {
      return new Promise(function (done) {
        (function look() {
          var d = null; try { d = J(C.call("tlm.phone", "{}")); } catch (e) { }
          if (d && d.at) return done({ d: d, why: "" });
          if (ctx.signal && ctx.signal.aborted || ctx.left() < 2) return done({ d: null, why: String(d && d.why || "Core's helper is not running, so nothing reads the sensors") });
          setTimeout(look, 1000);
        })();
      });
    }
    return Promise.resolve({ d: null, why: "Meridian Core is not here (install or open Core)" });
  }

  /* one part: its sentence, its numbers, and what could not be read. BatteryManager's and PowerManager's own numbers:
     https://developer.android.com/reference/android/os/BatteryManager
     https://developer.android.com/reference/android/os/PowerManager#getCurrentThermalStatus() */
  var CHARGE = { 2: "charging", 3: "discharging", 4: "not charging", 5: "full" };
  var HEALTH = { 3: "Android says the battery is overheating", 4: "Android says the battery is dead", 5: "Android reports over-voltage", 6: "Android reports a battery failure", 7: "Android says the battery is too cold" };
  var THERMAL = ["", "Android is holding it back a little because of heat", "Android is holding it back because of heat", "Android is holding it back hard because of heat", "it is critically hot", "it is at emergency heat", "Android is about to shut it down because of heat"];
  var PART = {
    battery: function (d, v, miss) {
      var b = d.batt || {}, s = [], l = num(b.level), t = num(d.battery);
      if (l != null) { v.batteryPct = l; s.push("the battery is at " + l + " %" + (CHARGE[b.status] ? ", " + CHARGE[b.status] : "")); } else miss.push("the battery level");
      if (CHARGE[b.status]) v.charging = b.status === 2 || b.status === 5;
      if (t != null) { v.batteryC = t; s.push((l == null ? "the battery is at " : "") + t.toFixed(1) + " °C"); } else miss.push("the battery's temperature");
      if (HEALTH[b.health]) s.push(HEALTH[b.health]);
      return s.join(", ");
    },
    temperature: function (d, v, miss) {
      var s = [], h = num(d.heat);
      if (h != null) { v.phoneC = h; s.push("the phone is at " + h.toFixed(1) + " °C" + (h >= 45 ? ", which is hot" : h >= 40 ? ", which is warm" : "")); } else miss.push("the phone's temperature");
      if (num(d.cpu) != null) { v.cpuC = Number(d.cpu); s.push("processor " + v.cpuC.toFixed(1) + " °C"); }
      if (num(d.gpu) != null) { v.gpuC = Number(d.gpu); s.push("graphics " + v.gpuC.toFixed(1) + " °C"); }
      if (num(d.status) != null) { v.thermal = Number(d.status); if (THERMAL[v.thermal]) s.push(THERMAL[v.thermal]); }
      return s.join(", ");
    },
    memory: function (d, v, miss) {
      var t = num(d.memTotal), a = num(d.memAvail);
      if (t == null || a == null || t <= 0) { miss.push("the memory"); return ""; }
      v.memTotalKb = t; v.memAvailKb = a; v.memUsedPct = Math.round((1 - a / t) * 100);
      return gb(a) + " of " + gb(t) + " memory is free (" + v.memUsedPct + " % used)";
    },
    cpu: function (d, v, miss) {
      var s = [], p = num(d.cpuPct), l = num(d.load1), k = clocks(d).cpu.filter(function (c) { return c.now > 0; });
      if (p != null) { v.cpuPct = p; s.push("the processor is " + p + " % busy"); }
      if (l != null) { v.load1 = l; s.push("its load is " + l); }
      if (k.length) { v.cpuMhz = k.map(function (c) { return { name: c.name, now: c.now, limit: c.limit }; }); s.push("its groups run at " + k.map(function (c) { return c.now; }).join(", ") + " MHz"); }
      if (!s.length) miss.push("the processor's load and clocks");
      return s.join(", ");
    },
    gpu: function (d, v, miss) {
      var s = [], b = num(d.gpuBusy), g = clocks(d).gpu;
      if (b != null) { v.gpuPct = b; s.push("the graphics chip is " + Math.round(b) + " % busy"); }
      if (g && g.now > 0) { v.gpuMhz = g.now; s.push((s.length ? "" : "the graphics chip runs at ") + g.now + " MHz"); }
      if (!s.length) miss.push("the graphics chip's load and clock (this phone or Core's helper does not give them)");
      return s.join(", ");
    },
    network: function (d, v, miss) {
      var n = J(bridge("networkName")), b = J(bridge("signalBars")), s = [], sw = null;
      if (n && n.name && n.name !== "—") { v.network = n.name; s.push("connected through " + n.name); }
      if (b && num(b.level) != null && b.kind && b.kind !== "none") { v.signal = Number(b.level); s.push("signal " + v.signal + " of 4"); }
      if (num(d.rx) != null && num(d.tx) != null) { v.downBps = Math.round(d.rx); v.upBps = Math.round(d.tx); s.push(rate(d.rx) + " down, " + rate(d.tx) + " up"); }
      try { sw = typeof W.MeridianNetState === "function" ? W.MeridianNetState() : null; } catch (e) { sw = null; }
      if (sw && sw.online === false) { v.switchedOff = true; s.push("the internet is switched off in Meridian"); }
      if (!s.length && d.net) { v.rxBytes = d.net.rxBytes; v.txBytes = d.net.txBytes; s.push("since it was switched on the phone took in " + rate(d.net.rxBytes).replace("/s", "") + " and sent " + rate(d.net.txBytes).replace("/s", "")); }
      if (!s.length) miss.push("the network");
      return s.join(", ");
    },
    storage: function (d, v, miss) {
      var k = d.disk || {}, f = num(k.sharedFree) != null ? num(k.sharedFree) : num(k.dataFree), t = num(k.sharedTotal) != null ? num(k.sharedTotal) : num(k.dataTotal);
      if (f == null || t == null || t <= 0) { miss.push("the storage"); return ""; }
      v.storageFreeKb = f; v.storageTotalKb = t;
      return gb(f) + " of " + gb(t) + " storage is free" + (f < 2 * 1048576 ? ", which is little" : "");
    },
    apps: function (d, v, miss) {
      var P = W.MeridianPhone, l = J(bridge("installedApps")), s = [], here = [], not = [];
      if (Array.isArray(l) && l.length) { v.apps = l.length; s.push(l.length + " apps are installed"); }
      if (P && typeof P.appInstalled === "function") {
        [["Core", "com.meridian.core"], ["Chat", "com.meridian.chat"], ["Gaming", "com.meridian.shell.gaming"], ["Parallel", "com.meridian.parallel"], ["NullCloud", "com.meridian.nullcloud"]].forEach(function (a) {
          try { (P.appInstalled(a[1]) ? here : not).push(a[0]); } catch (e) { }
        });
        if (here.length || not.length) { v.family = here; v.familyMissing = not; s.push("of Meridian's own: " + (here.join(", ") || "none") + (not.length ? "; not installed: " + not.join(", ") : "")); }
      } else {
        var r = J(W.MeridianCore && typeof W.MeridianCore.call === "function" ? W.MeridianCore.call("roster", "{}") : null), as = r && r.apps;
        /* the hidden page the engines run in has no Core page's calls; the updater is in every page and asks Android itself */
        if (!as) { try { r = J(W.MeridianUpdate && typeof W.MeridianUpdate.versions === "function" ? W.MeridianUpdate.versions() : null); as = r && r.apps; } catch (e) { as = null; } }
        if (as) { Object.keys(as).forEach(function (k) { (as[k].version ? here : not).push(k.charAt(0).toUpperCase() + k.slice(1)); }); v.family = here; v.familyMissing = not; s.push("of Meridian's own: " + (here.join(", ") || "none") + (not.length ? "; not installed: " + not.join(", ") : "")); }
      }
      if (!s.length) miss.push("the installed apps");
      return s.join(", ");
    }
  };
  function rate(b) { b = Number(b) || 0; return b >= 1073741824 ? (b / 1073741824).toFixed(1) + " GB/s" : b >= 1048576 ? (b / 1048576).toFixed(1) + " MB/s" : Math.round(b / 1024) + " kB/s"; }
  function clocks(d) { try { return d.clk && W.MClock ? W.MClock.parse(d.clk) : { gpu: null, cpu: [] }; } catch (e) { return { gpu: null, cpu: [] }; } }

  function read(input, ctx) {
    var what = String(input.what || "all").toLowerCase(), want = what === "all" ? WHAT : [what];
    if (what !== "all" && WHAT.indexOf(what) < 0) throw new Error("the phone has no reading called " + what.slice(0, 40) + "; it has " + WHAT.join(", "));
    /* the installed apps are Android's list, not a sensor: no reading is waited for */
    /* memory asked for alone: also who holds it (the task-killer station's reading; it takes a second or two, so not with "all") */
    var S = what === "memory" && W.MeridianStopApps && W.MeridianStopApps.holders ? W.MeridianStopApps : null;
    var held = S ? Promise.race([S.holders(), new Promise(function (d) { setTimeout(function () { d([]); }, 15000); })]) : Promise.resolve([]);
    return Promise.all([what === "apps" ? { d: null, why: "" } : reading(ctx), held]).then(function (a) {
      var r = a[0], v = {}, miss = [], s = [];
      want.forEach(function (p) { var t = PART[p](r.d || {}, v, miss); if (t) s.push(t); });
      if (a[1].length) { v.held = a[1].map(function (x) { return { app: x.app, mb: x.mb }; }); s.push("most of it is held by " + S.held(a[1], 6)); }
      var text = s.map(function (t) { return t.charAt(0).toUpperCase() + t.slice(1) + "."; }).join(" ");
      if (miss.length) text += (text ? " " : "") + "I could not read " + (miss.length > 1 ? miss.slice(0, -1).join(", ") + " and " + miss[miss.length - 1] : miss[0]) + (r.why ? ": " + r.why : "") + ".";
      return { verdict: !s.length ? "unreadable" : miss.length ? "partly" : "read", text: text, values: v, missing: miss, at: r.d && r.d.at || 0,
        evidence: r.d && r.d.at ? "Core's reading of " + new Date(r.d.at).toTimeString().slice(0, 8) : s.length ? "Android's own answer to this app" : r.why };
    });
  }
  W.MeridianEngines.answer("phone", "read", read);
})(typeof window !== "undefined" ? window : globalThis);
