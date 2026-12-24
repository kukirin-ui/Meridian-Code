/* GAMING_HELPER  gaming-helper.js: Smart gaming (3.0.00, Gaming's own file).

   The idea: not the most power, the least power that still holds the game. Vendor boost clocks need extra voltage (power grows
   with voltage squared times frequency), extra cores mostly wait and heat, and a game drawing 120 frames it cannot hold burns
   power for nothing. The helper finds, per game and on this one chip, the cheapest setup that keeps the game's frame rate.

   Pieces
     Flight recorder   Core records every session while the game is in front (Gaming is in the background then): frame times
                       from SurfaceFlinger, load and clock per core, GPU, temperatures, battery power, the CPU time of the game
                       and of Chat's models, and apps that came back after being stopped (GamePosture.java, Core's watch).
     Sessions          read here when Gaming opens again: recorded frame rate and 1% low, energy where power data exists, battery
                       heat trend, Android thermal status, and CPU-time share. Derived forecasts are labelled as estimates.
     Sweet Spot Finder one change at a time from the setup that works: models off the game's cores, an FPS cap at what the game
                       holds, Android's battery game mode, a lower refresh, a lower resolution. A change stays when the 1% low
                       holds and energy per frame or heat rise drops; otherwise it is undone. Each verdict reaches Core.
     Silicon Fingerprint  each core group measured on this phone: throughput, watts and throughput per watt with 1..n threads.
                       It shows where more threads stop paying, and which cores are the efficient ones for the models.
     Thermal Trend    the battery-temperature point at which Android first reported a non-Normal thermal status is learned
                       from sessions. The live card estimates time to that point or the owner's Heat Guard limit; it is not a
                       direct CPU/GPU throttling measurement or a guaranteed remaining-time prediction.
     Postures          Keep, Efficient, Pause, Full offload. Full offload closes everything else, stops all three models and
                       runs Game Mode performance with no cap: its cost is heat, so the battery guard watches it.
   Autonomy: L2. Nothing changes before the owner taps Play on the plan, and everything comes back when the game closes. */
(function () {
  "use strict";
  if (window.GHelper) return;
  var W = window, D = document, KEY = "gh-state";
  var LEVELS = [30, 40, 45, 60, 90, 120, 144];
  var KNOBS = ["models", "fps", "gameMode", "refresh", "downscale"];
  var KNOB_TEXT = { models: "Chat's models off the game's cores", fps: "FPS cap at what the game holds", gameMode: "Android battery game mode", refresh: "Screen refresh at the target", downscale: "Render resolution 85 %" };

  function lsGet() { try { return JSON.parse(localStorage.getItem(KEY) || "null") || {}; } catch (e) { return {}; } }
  var S = lsGet();
  S.games = S.games || {}; S.done = S.done || {}; S.never = S.never || []; S.ask = S.ask || []; S.fp = S.fp || null; S.guard = S.guard == null ? 43 : S.guard;
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } }
  function E(s) { return typeof W.esc === "function" ? W.esc(s) : String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  /* one of Core's typed operations (Ops.java, Scripts.java): its text, or null without Core or when Core refused it.
     A numeric code is kept on the last line, the same shape the tuning screen uses, so a non-zero exit is not a success. */
  function op(name, args) {
    return new Promise(function (res) {
      if (!W.MeridianExec || !W.coreUp || !W.coreUp()) { res(null); return; }
      MeridianExec.op(name, args, function (r) {
        if (!r || r.via === "none") { res(null); return; }
        var code = (r.code != null && r.code !== "" && isFinite(Number(r.code)) && Number(r.code) >= 0) ? Number(r.code) : 1;
        res(String(r.out || "") + (r.err ? "\n" + r.err : "") + "\nexit " + code);
      });
    });
  }
  function body(o) { return String(o || "").replace(/\n?exit -?\d+\s*$/, ""); }
  function Mind() { try { return W.MeridianMind && MeridianMind.available() ? MeridianMind : null; } catch (e) { return null; } }
  function game(pkg) { var g = S.games[pkg] || (S.games[pkg] = { sessions: [], tried: {}, accepted: {}, target: 0 }); return g; }
  function label(pkg) { try { var a = (W.gpApps() || []).filter(function (x) { return x.pkg === pkg; })[0]; if (a) return a.label; } catch (e) { } return pkg; }
  function pct(a, b) { return b ? Math.round((a / b - 1) * 100) : 0; }
  function num(x) { var n = Number(x); return isFinite(n) ? n : 0; }

  /* ---------------------------------------------------------------- a session from its recording */
  function quantile(arr, q) { if (!arr.length) return 0; var a = arr.slice().sort(function (x, y) { return x - y; }); return a[Math.min(a.length - 1, Math.floor(q * (a.length - 1) + 0.5))]; }
  function watts(ua, uv) { if (!ua || !uv) return null; var ma = Math.abs(ua) > 20000 ? ua / 1000 : ua; return Math.abs(ma) / 1000 * (uv > 1e5 ? uv / 1e6 : uv / 1000); }   /* the same units rule as Gaming's live panel */
  function slope(pts) {   /* least squares, per minute */
    if (pts.length < 3) return 0;
    var n = pts.length, sx = 0, sy = 0, sxx = 0, sxy = 0;
    pts.forEach(function (p) { sx += p[0]; sy += p[1]; sxx += p[0] * p[0]; sxy += p[0] * p[1]; });
    var d = n * sxx - sx * sx; return d ? (n * sxy - sx * sy) / d * 60 : 0;
  }
  function analyze(text) {
    var r = { frames: [], cores: {}, prevStat: null, statT: 0, w: [], tb: [], tz: {}, pg: [], pm: {}, ts: [], restarts: {}, guard: null, refresh: 0, perSec: [] };
    var h = { start: 0, pkg: "", key: "", model: "" }, t = 0, prevStat = {}, coreLoad = {}, coreMhz = {}, gameTicks = 0, modelTicks = 0, totalTicks = 0, lastPg = null, lastPm = {}, statTot = 0;
    String(text || "").split("\n").forEach(function (l) {
      var p = l.trim().split(/\s+/);
      switch (p[0]) {
        case "H": h.start = num(p[1]); h.pkg = p[2] || ""; h.key = p[3] || ""; h.model = (p[4] || "").replace(/_/g, " "); break;
        case "S": {
          t = num(p[1]); r.refresh = r.refresh || (num(p[2]) ? 1e9 / num(p[2]) : 0);
          var iv = p.slice(3).map(num).filter(function (x) { return x > 0 && x < 2000; });
          r.frames = r.frames.concat(iv);
          r.perSec.push({ t: t, n: iv.length, ms: iv.reduce(function (a, b) { return a + b; }, 0), max: iv.reduce(function (a, b) { return Math.max(a, b); }, 0) });
          break;
        }
        case "T": t = num(p[1]); statTot = 0; break;
        default:
          if (/^cpu\d+$/.test(p[0])) {
            var v = p.slice(1, 9).map(num), tot = v.reduce(function (a, b) { return a + b; }, 0), idle = v[3] + v[4], o = prevStat[p[0]];
            if (o) { var dt = tot - o[0]; if (dt > 0) { (coreLoad[p[0]] = coreLoad[p[0]] || []).push((1 - (idle - o[1]) / dt) * 100); totalTicks += dt; } }
            prevStat[p[0]] = [tot, idle];
          } else if (p[0] === "F") (coreMhz["cpu" + p[1]] = coreMhz["cpu" + p[1]] || []).push(num(p[2]) / 1000);
          else if (p[0] === "BAT") {
            var state = p[4] || "", charging = /^Charging|^Full/i.test(state);
            if (state) r.charging = charging;
            var wv = watts(num(p[1]), num(p[2]));
            if (wv != null && state && !charging) r.w.push(wv);
            if (num(p[3])) r.tb.push([t, num(p[3]) / 10]);
          }
          else if (p[0] === "PG") { var g2 = num(p[1]) + num(p[2]); if (lastPg != null && g2 >= lastPg) gameTicks += g2 - lastPg; lastPg = g2; }
          else if (p[0] === "PM") { var m2 = num(p[2]) + num(p[3]); if (lastPm[p[1]] != null && m2 >= lastPm[p[1]]) modelTicks += m2 - lastPm[p[1]]; lastPm[p[1]] = m2; }
          else if (p[0] === "Z" && p.length >= 3) { var tv = num(p[p.length - 1]); if (tv > 1000) tv /= 1000; var nm = p.slice(1, -1).join(" "); if (tv > -30 && tv < 150) (r.tz[nm] = r.tz[nm] || []).push([t, tv]); }
          else if (p[0] === "TS") r.ts.push([t, num(p[1])]);
          else if (p[0] === "R") r.restarts[p[1]] = (r.restarts[p[1]] || 0) + 1;
          else if (p[0] === "G") r.guard = { t: num(p[1]), temp: num(p[2]) };
      }
    });
    var fr = r.frames, total = fr.reduce(function (a, b) { return a + b; }, 0);
    var dur = r.perSec.length ? r.perSec[r.perSec.length - 1].t - h.start : 0;
    var p99 = quantile(fr, 0.99), wAvg = r.w.length ? r.w.reduce(function (a, b) { return a + b; }, 0) / r.w.length : null;
    var fps = total > 0 ? fr.length / (total / 1000) : null;
    var skinName = Object.keys(r.tz).filter(function (k) { return /skin|quiet|shell/i.test(k); })[0];
    var thr = r.ts.filter(function (x) { return x[1] >= 1; })[0], tbAt = function (tt) { var b = r.tb.filter(function (x) { return x[0] <= tt; }).pop(); return b ? b[1] : null; };
    var cores = Object.keys(coreLoad).sort(function (a, b) { return num(a.slice(3)) - num(b.slice(3)); }).map(function (k) {
      var L = coreLoad[k], M = coreMhz[k] || [];
      return { id: num(k.slice(3)), load: L.reduce(function (a, b) { return a + b; }, 0) / L.length, mhz: M.length ? M.reduce(function (a, b) { return a + b; }, 0) / M.length : 0 };
    });
    /* per 5 s, for the graphs: FPS and the slowest frame in that window */
    var series = [];
    for (var i = 0; i < r.perSec.length; i += 5) {
      var win = r.perSec.slice(i, i + 5), n = 0, ms = 0, mx = 0; win.forEach(function (x) { n += x.n; ms += x.ms; mx = Math.max(mx, x.max); });
      series.push({ t: win[0].t - h.start, fps: ms > 0 ? n / (ms / 1000) : null, max: mx, tb: tbAt(win[0].t) });
    }
    return {
      file: "", pkg: h.pkg, key: h.key, model: h.model, start: h.start, dur: dur, frames: fr.length,
      fps: fps, low1: p99 > 0 ? 1000 / p99 : null, p99: p99 > 0 ? p99 : null, refresh: r.refresh,
      jank: fr.length && r.refresh ? fr.filter(function (x) { return x > 1.5 * 1000 / r.refresh; }).length / fr.length * 100 : null,
      w: wAvg, charging: r.charging == null ? null : r.charging, thermalSamples: r.ts.length,
      jpf: wAvg != null && fps > 0 ? wAvg / fps : null,
      bat: r.tb.length ? { start: r.tb[0][1], max: Math.max.apply(null, r.tb.map(function (x) { return x[1]; })), slope: slope(r.tb) } : null,
      skin: skinName ? { name: skinName, max: Math.max.apply(null, r.tz[skinName].map(function (x) { return x[1]; })), slope: slope(r.tz[skinName]) } : null,
      throttle: thr ? { at: thr[0] - h.start, status: thr[1], bat: tbAt(thr[0]) } : null,
      gameCpu: totalTicks ? gameTicks / totalTicks * 100 : null, modelCpu: totalTicks ? modelTicks / totalTicks * 100 : null, modelsRan: Object.keys(lastPm).length > 0,
      cores: cores, restarts: r.restarts, guard: r.guard ? { at: r.guard.t - h.start, temp: r.guard.temp } : null, series: series
    };
  }

  /* ---------------------------------------------------------------- recordings from Core, read in parts */
  /* Core's recorder writes /data/local/tmp/meridian-rec/<package>.<time>.rec */
  function readFile(path) {
    return op("rec.size", [path]).then(function (o) {
      if (o == null || tuneFail(o)) return null;
      var size = num(body(o).split("\n")[0]); if (!size) return "";
      var parts = [], CH = 400000;   /* the size of one rec.part (Core's head -c 400000) */
      function next(off) {
        if (off >= size) return Promise.resolve(parts.join(""));
        return op("rec.part", [path, String(off + 1)]).then(function (t) { if (t == null || tuneFail(t)) return null; parts.push(body(t)); return next(off + CH); });
      }
      return next(0);
    });
  }
  var importing = false;
  function importNew() {
    if (importing || !W.coreUp || !W.coreUp()) return Promise.resolve(0);
    importing = true;
    return op("rec.list", []).then(function (o) {
      if (o == null || tuneFail(o)) { importing = false; return 0; }
      var files = String(o || "").split("\n").map(function (s) { return s.trim(); }).filter(function (s) { return /^\/data\/local\/tmp\/meridian-rec\/[A-Za-z0-9_.]+\.\d+\.rec$/.test(s) && !S.done[s]; });
      /* the newest file may still be written (the game is in front): only files the recorder has finished */
      return op("rec.pid", []).then(function (pid) {
        if (pid == null || tuneFail(pid)) { importing = false; return 0; }
        var live = body(pid).trim() ? files.sort().pop() : null, n = 0;
        if (live) files = files.filter(function (f) { return f !== live; });
        return files.reduce(function (p, f) { return p.then(function () { return readFile(f).then(function (t) { if (t == null) return; var s = analyze(t); s.file = f; S.done[f] = 1; if (s.pkg && s.frames) { addSession(s); n++; } save(); }); }); }, Promise.resolve()).then(function () { importing = false; return n; });
      });
    }).catch(function () { importing = false; return 0; });
  }

  /* ---------------------------------------------------------------- the Sweet Spot Finder */
  function keyOf(p) { return ["m=" + (p.models || "keep"), "fps=" + (p.fps || 0), "gm=" + (p.gameMode || 0), "hz=" + (p.refresh || 0), "ds=" + (p.downscale || 0)].join(","); }
  function postureOf(key) { var o = {}; String(key || "").split(",").forEach(function (kv) { var a = kv.split("="); o[a[0]] = a[1]; }); return { models: o.m || "keep", fps: num(o.fps), gameMode: num(o.gm), refresh: num(o.hz), downscale: num(o.ds) }; }
  function autoTarget(s) {   /* the highest standard rate the game held: its average reached it and the 1% low stayed near */
    if (!s || s.fps == null || s.low1 == null) return null;
    var t = 0, a = 0; LEVELS.forEach(function (L) { if (s.fps >= L * 0.97) { a = L; if (s.low1 >= L * 0.8) t = L; } });
    return t || a || LEVELS[0];   /* with heavy stutter: the highest standard rate its average reached */
  }
  function bestOf(g, key) { return g.sessions.filter(function (s) { return s.key === key && s.dur >= 180 && s.fps != null && s.low1 != null; }).sort(function (a, b) { return (a.jpf == null ? 9 : a.jpf) - (b.jpf == null ? 9 : b.jpf); })[0] || null; }
  /* the change a session tried, against the setup that works */
  function changed(base, now) { var a = postureOf(base), b = postureOf(now), out = []; KNOBS.forEach(function (k) { if (String(a[k]) !== String(b[k])) out.push(k); }); return out; }
  /* ---------------------------------------------------------------- 3.0.00: the Tuner's switch and anomalies
     Switched off in Core's Helpers: sessions are still recorded and shown, but nothing is judged, suggested or reported.
     An anomaly: the frame rate shifts down and stays down (EWMA baseline + CUSUM over the 5 s windows; one slow window is
     not one). Core's Reasoner names the likeliest cause among what was there at that moment (heat, Chat's models, apps that
     came back, the game itself) and the check that tells them apart; the next session that changes one thing teaches it. */
  function tunerOn() { try { return !W.MeridianMind || !MeridianMind.helperOn || MeridianMind.helperOn("gaming"); } catch (e) { return true; } }
  function dropAt(series) {
    var mean = 0, v = 0, down = 0, n = 0, A = 0.1, K = 0.5, H = 4, WARM = 6;
    for (var i = 0; i < series.length; i++) {
      var x = series[i].fps; if (!(x > 0)) continue;
      n++; if (n === 1) { mean = x; continue; }
      var sd = Math.sqrt(v), z = sd > 1e-6 ? (x - mean) / sd : 0;
      if (n > WARM) { down = Math.max(0, down - z - K); if (down > H) return series[i]; }
      var d = x - mean; mean += A * d; v = (1 - A) * (v + A * d * d);
    }
    return null;
  }
  var CAUSE = { thermal: "rising battery temperature or an above-normal Android thermal status", models: "Chat's models were running beside the game", background: "apps that were stopped came back", game: "the game itself (a heavier scene)" };
  var CHECK = { thermal: "play the same part again with an FPS cap or after the phone cools", models: "play again with the models off the game's cores", background: "play again with those apps closed" };
  function anomaly(s) {
    var at = dropAt(s.series || []); if (!at) return null;
    var here = ["game"];
    if ((s.throttle && s.throttle.at <= at.t + 30) || (s.bat && s.bat.slope > 0.3)) here.push("thermal");
    if (s.modelsRan) here.push("models");
    if (s.restarts && Object.keys(s.restarts).length) here.push("background");
    var a = { t: at.t, fps: Math.round(at.fps), causes: here };
    var MM = W.MeridianMind;
    if (MM && typeof MM.reason === "function") try {
      var r = MM.reason({ family: "gaming:fps-drop", conflicts: [here], checks: here.filter(function (c) { return CHECK[c]; }).map(function (c) { return { id: CHECK[c], component: c, cost: 1 }; }) });
      if (r && r.ok && !r.off) a.top = (r.top || []).map(function (h) { return { what: h.what, p: h.p }; });
    } catch (e) { }
    return a;
  }
  /* what a one-change session taught about the last anomaly: which cause it removed (or did not) */
  var KNOB_CAUSE = { models: "models", fps: "thermal", gameMode: "thermal", refresh: "thermal", downscale: "thermal" };
  function learnAnomaly(base, s, k) {
    var MM = W.MeridianMind, c = KNOB_CAUSE[k];
    if (!MM || typeof MM.reasonLearn !== "function" || !base || !base.anomaly || !c || base.anomaly.causes.indexOf(c) < 0) return;
    var gone = !s.anomaly;
    try { MM.reasonLearn({ family: "gaming:fps-drop", strategy: "diagnose", ok: gone, fault: gone ? [c] : [], normal: gone ? [] : [c], evidence: (gone ? "the drop was gone after: " : "the drop stayed after: ") + KNOB_TEXT[k] }); } catch (e) { }
  }
  function anomalyLine(a) {
    if (!a) return "";
    var t = Math.floor(a.t / 60) + ":" + ("0" + Math.round(a.t % 60)).slice(-2);
    var why = a.top && a.top.length ? a.top.map(function (h) { return Math.round(h.p * 100) + "% " + h.what.map(function (c) { return CAUSE[c] || c; }).join(" + "); }).join("; ") : a.causes.map(function (c) { return CAUSE[c] || c; }).join(", ");
    return "The frame rate dropped and stayed down from " + t + " (" + a.fps + " FPS). Likely: " + why + ".";
  }

  function addSession(s) {
    var g = game(s.pkg);
    g.sessions.push(s);
    if (!g.base) { g.base = s.key || keyOf({}); if (!g.target) g.target = autoTarget(s); }
    var M = Mind();
    if (M) try { M.put({ kind: "card", title: "Gaming session: " + label(s.pkg), body: verdictLine(s) + "\nSetup " + s.key + (s.model ? "\nPhone " + s.model : ""), trust: "SOURCE", tags: ["gaming", "pkg:" + s.pkg] }); } catch (e) { }
    if (!tunerOn()) { s.verdict = "recorded; not judged (Gaming's helper is off in Core's Helpers)"; return; }
    s.anomaly = anomaly(s);
    if (s.dur < 180) { s.verdict = "too short to judge (under 3 minutes)"; return; }
    var base = bestOf(g, g.base);
    if (s.key === g.base || !base || base === s) { s.verdict = "baseline"; return; }
    var ks = changed(g.base, s.key); if (ks.length !== 1) { s.verdict = "more than one change: kept as a reference"; return; }
    /* holds: no worse than the setup that works, and never under the target once the game had reached it */
    var k = ks[0], holds = s.low1 >= base.low1 * 0.95 && (base.low1 < g.target * 0.9 || s.low1 >= g.target * 0.9);
    var cooler = (s.jpf != null && base.jpf != null && s.jpf <= base.jpf * 0.95) || (s.bat && base.bat && base.bat.slope > 0 && s.bat.slope <= base.bat.slope * 0.85);
    var ok = holds && cooler;
    g.tried[k] = { ok: ok, key: s.key, at: s.start };
    learnAnomaly(base, s, k);
    if (ok) g.base = s.key;
    s.verdict = (ok ? "kept: " : "undone: ") + KNOB_TEXT[k] + (holds ? "" : " (the 1% low dropped)") + (holds && !cooler ? " (no measurable saving)" : "");
    if (M) try { M.outcome({ learner: "gaming", action: "posture:" + k, ctx: s.pkg.slice(0, 64), reward: ok ? 1 : 0, evidence: (s.verdict + " " + (s.jpf != null ? s.jpf.toFixed(3) + " J/frame" : "")).slice(0, 200) }); } catch (e) { }
  }
  function verdictLine(s) {
    return (s.fps != null ? Math.round(s.fps) + " recorded FPS avg" : "FPS unavailable") + ", " + (s.low1 != null ? Math.round(s.low1) + " recorded 1% low" : "1% low unavailable") + (s.w != null ? ", " + s.w.toFixed(2) + " W" : "") + (s.jpf != null ? ", " + (s.jpf * 1000).toFixed(0) + " mJ/frame" : "")
      + (s.bat ? ", battery +" + s.bat.slope.toFixed(2) + " °C/min" : "") + ", " + Math.round(s.dur / 60) + " min";
  }
  /* the next setup to try: the one that works, plus the next change not tried yet */
  function suggest(pkg) {
    var g = game(pkg), p = postureOf(g.base || keyOf({}));
    var plan = { models: p.models, fps: p.fps, gameMode: p.gameMode, refresh: p.refresh, downscale: p.downscale, next: "" };
    if (!tunerOn()) return plan;   /* the helper is off: the setup that works, no next change */
    var last = g.sessions[g.sessions.length - 1], modelsRan = !last || last.modelsRan;
    for (var i = 0; i < KNOBS.length; i++) {
      var k = KNOBS[i]; if (g.tried[k]) continue;
      if (k === "models" && (!modelsRan || p.models !== "keep")) continue;
      if (k === "models") plan.models = "efficient";
      else if (k === "fps" && g.target && !p.fps) plan.fps = g.target;
      else if (k === "gameMode" && !p.gameMode) plan.gameMode = 3;
      else if (k === "refresh" && g.target && g.target <= 90 && !p.refresh) plan.refresh = g.target <= 60 ? 60 : 90;
      else if (k === "downscale" && !p.downscale) plan.downscale = 0.85;
      else continue;
      plan.next = k; break;
    }
    return plan;
  }

  /* ---------------------------------------------------------------- Silicon Fingerprint */
  var FP = { busy: false, log: [] };
  function fpPolicies() {
    return op("fp.policies", []).then(function (o) {
      if (o == null || tuneFail(o)) return { pols: [], charging: false };
      var pols = [], st = "";
      body(o).split("\n").forEach(function (l) { var p = l.trim().split(/\s+/); if (p[0] === "POL") pols.push({ id: num(p[1]), cpus: p.slice(2, -1).map(num), max: num(p[p.length - 1]) / 1000 }); else if (p[0] === "BST") st = p[1] || ""; });
      return { pols: pols, charging: /^Charging|^Full/i.test(st) };
    });
  }
  function maskOf(cpus) { return cpus.reduce(function (m, c) { return m + Math.pow(2, c); }, 0).toString(16); }
  /* one run (Core's fp.run): k workers, each pinned to its own core of the group, hashing mb of zeros; power sampled while
     they run */
  function fpRun(cpus, k, mb) {
    return op("fp.run", [String(Math.round(mb * 1048576))].concat(cpus.slice(0, k).map(String))).then(function (o) {
      if (o == null || tuneFail(o)) return { stop: tuneFail(o) || "Core did not run it." };
      var L = {}; body(o).split("\n").forEach(function (l) { var p = l.trim().split(/\s+/); L[p[0]] = p.slice(1).map(num); });
      if (!L.RUN) return null;
      var secs = L.RUN[0] - L.RUN[1], uv = L.RUN[4], idleI = (L.IDLE || []).slice(0, -1), avg = function (a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : 0; };
      var wRun = watts(avg(L.CUR || []), uv), wIdle = watts(avg(idleI), uv);
      return { k: k, secs: secs, mbps: secs > 0 ? k * mb / secs : 0, w: wRun != null && wIdle != null ? Math.max(0, wRun - wIdle) : null, mhz: avg(L.FRQ || []) / 1000, dT: (L.RUN[3] - L.RUN[2]) / 10 };
    });
  }
  function fingerprint() {
    if (FP.busy) return Promise.resolve(null);
    FP.busy = true; FP.log = []; paint();
    return fpPolicies().then(function (info) {
      if (!info.pols.length) { FP.busy = false; FP.log.push("Core could not read the CPU groups."); paint(); return null; }
      if (info.charging) FP.log.push("The phone is charging: throughput is measured, watts are not (the charger feeds the battery current). Unplug for watts.");
      var res = { at: Date.now(), charging: info.charging, groups: [] }, stopped = "";
      return info.pols.reduce(function (p, pol) {
        return p.then(function () {
          if (stopped) return;
          var grp = { id: pol.id, cpus: pol.cpus, max: pol.max, runs: [] }; res.groups.push(grp);
          FP.log.push("Group " + pol.id + " (cores " + pol.cpus.join(",") + ", up to " + Math.round(pol.max) + " MHz): calibrating…"); paint();
          /* calibrate so one run takes about 4 s on this group, then 1..n threads */
          return fpRun(pol.cpus, 1, 128).then(function (c) {
            if (!c || c.stop) { stopped = (c && c.stop) || "Core did not measure this group."; FP.log.push(stopped); paint(); return; }
            var mb = c.secs > 0 ? Math.max(64, 128 * 4 / c.secs) : 512;
            return pol.cpus.reduce(function (q, _, i) {
              return q.then(function () { if (stopped) return; return fpRun(pol.cpus, i + 1, mb).then(function (r) { if (!r || r.stop) { stopped = (r && r.stop) || "Core did not measure this group."; FP.log.push(stopped); paint(); return; } grp.runs.push(r); FP.log.push("  " + (i + 1) + " thread" + (i ? "s" : "") + ": " + r.mbps.toFixed(0) + " MB/s" + (r.w != null ? " · " + r.w.toFixed(2) + " W · " + (r.mbps / Math.max(0.01, r.w)).toFixed(0) + " MB/s per W" : "") + " · " + Math.round(r.mhz) + " MHz"); paint(); }); });
            }, Promise.resolve());
          });
        });
      }, Promise.resolve()).then(function () {
        if (stopped) { FP.busy = false; paint(); return null; }
        res.groups.forEach(function (g) {
          var pw = g.runs.filter(function (r) { return r.w; });
          g.single = g.runs[0] ? g.runs[0].mbps : 0;
          g.eff = pw.length ? pw[0].mbps / Math.max(0.01, pw[0].w) : null;
          var best = pw.slice().sort(function (a, b) { return b.mbps / b.w - a.mbps / a.w; })[0];
          g.knee = best ? best.k : null;   /* the thread count with the most work per watt in this group */
        });
        var withEff = res.groups.filter(function (g) { return g.eff != null; });
        var effG = (withEff.length ? withEff.sort(function (a, b) { return b.eff - a.eff; }) : res.groups.slice().sort(function (a, b) { return a.max - b.max; }))[0];
        res.effMask = effG ? maskOf(effG.cpus) : ""; res.effGroup = effG ? effG.id : null;
        S.fp = res; save(); FP.busy = false;
        var M = Mind(); if (M) try { M.put({ kind: "card", title: "Silicon fingerprint", body: res.groups.map(function (g) { return "Group " + g.id + " cores " + g.cpus.join(",") + ": " + g.runs.map(function (r) { return r.k + "t " + r.mbps.toFixed(0) + " MB/s" + (r.w != null ? " " + r.w.toFixed(2) + " W" : ""); }).join("; "); }).join("\n") + "\nEfficient cores: " + res.effMask, trust: "SOURCE", tags: ["gaming", "fingerprint"] }); } catch (e) { }
        paint(); return res;
      });
    }).catch(function () { FP.busy = false; paint(); return null; });
  }

  /* ---------------------------------------------------------------- Throttle Forecast */
  function learnedThrottle() {   /* lowest battery temperature at which Android first reported a non-Normal thermal status */
    var t = null; Object.keys(S.games).forEach(function (k) { S.games[k].sessions.forEach(function (s) { if (s.throttle && s.throttle.bat != null && (t == null || s.throttle.bat < t)) t = s.throttle.bat; }); });
    return t;
  }
  var batHist = [];   /* battery °C per live reading: the limit is learned in battery degrees, so the trend is too */
  /* 3.0.00: the owner's Heat Guard limits (Core > Helpers & heat limits, or Chat > Phone): one norm for the whole family */
  function ownerLimits() { try { var x = W.MeridianMind && MeridianMind.suite ? MeridianMind.suite() : null; return x && x.heat ? x : null; } catch (e) { return null; } }
  function forecast() {
    var T = W.G4 && G4.tele, th = learnedThrottle(), L = ownerLimits(), mine = L && L.heat.on ? Number(L.heat.batt) : null;
    if (!T || !T.last || !T.last.bat || !T.last.bat.t) return { text: "Waiting for a battery reading through Core." };
    /* Compare the owner's battery Heat Guard limit with this phone's previously observed thermal-status point. */
    if (mine != null && (th == null || mine < th)) {
      var nowM = T.last.bat.t, every0 = (T.every || 2000) / 1000, slM = slope(batHist.slice(-60).map(function (v, i) { return [i * every0, v]; }));
      if (nowM >= mine) return { text: "At " + nowM.toFixed(1) + " °C: at your Heat Guard limit (" + mine + " °C). Local models pause until Safeguard.", hot: true };
      if (slM <= 0.02) return { text: nowM.toFixed(1) + " °C and steady. Your Heat Guard limit: " + mine + " °C" + (th != null ? " (this phone first recorded a non-Normal thermal status at " + th.toFixed(1) + " °C)." : ".") };
      var mM = (mine - nowM) / slM; return { text: "About " + (mM < 1 ? "<1" : Math.round(mM)) + " min to your Heat Guard limit (" + mine + " °C) at +" + slM.toFixed(2) + " °C/min.", min: mM };
    }
    if (th == null) return { text: "Not learned yet: no non-Normal Android thermal status was recorded. A longer session may provide a reference point." };
    var every = (T.every || 2000) / 1000, pts = batHist.slice(-60).map(function (v, i) { return [i * every, v]; });
    var now = T.last.bat.t, sl = slope(pts);
    if (now >= th) return { text: "At " + now.toFixed(1) + " °C: past the temperature this phone first recorded a non-Normal thermal status at (" + th.toFixed(1) + " °C).", hot: true };
    if (sl <= 0.02) return { text: now.toFixed(1) + " °C and steady. This phone first recorded a non-Normal Android thermal status at " + th.toFixed(1) + " °C." };
    var min = (th - now) / sl; return { text: "About " + (min < 1 ? "<1" : Math.round(min)) + " min to the previously observed thermal-status point at the current battery-temperature rise (+" + sl.toFixed(2) + " °C/min, reference " + th.toFixed(1) + " °C).", min: min };
  }

  /* ---------------------------------------------------------------- Play: the plan, the owner's yes, then Core takes over */
  var GH = { sub: "home", pkg: "", plan: null, msg: "", report: null };
  W.__gamingAppLaunchResult = function (launched, reason) {
    if (launched) return;
    GH.msg = "The profile is saved and watching, but Android could not open the game" + (reason ? ": " + reason : ".");
    paint();
  };
  function play(pkg, plan) {
    var list = W.gpLoad(), prof = list.filter(function (x) { return x.pkg === pkg; })[0];
    var kill = (plan.close || []).slice();
    var go = function (stopped) {
      if (!prof) { prof = { pkg: pkg, label: label(pkg), kill: [], auto: true }; list.push(prof); }
      prof.kill = kill.concat(stopped || []).filter(function (x, i, a) { return a.indexOf(x) === i; });
      prof.helper = { models: plan.models, effMask: S.fp && S.fp.effMask || plan.effMask || "", fps: plan.fps || 0, gameMode: plan.gameMode || 0, downscale: plan.downscale || 0, refresh: plan.refresh || 0,
        dnd: plan.dnd || "", guard: S.guardOn ? S.guard : 0,   /* 3.0.00: only when the owner switched it on (the app never lowers quality by itself) */ record: true, key: keyOf(plan) };
      if (W.gpSave(list) === false) {
        GH.msg = "The game profile could not be saved or synchronized. The game was not launched.";
        paint(); return false;
      }
      try {
        if (!W.gpStatus().watch && !W.gpWatchSet(true)) {
          GH.msg = "The profile watcher could not start. Check Core and Android permissions; the game was not launched.";
          paint(); return false;
        }
      } catch (e) {
        GH.msg = "The profile watcher could not be verified. The game was not launched.";
        paint(); return false;
      }
      game(pkg).planned = prof.helper.key; save();
      try {
        if (MeridianPhone.openApp(pkg) !== true) {
          GH.msg = "The profile is saved, but Android could not queue the game launch. The game was not opened.";
          paint(); return false;
        }
      } catch (e) {
        GH.msg = "The profile is saved, but the game launch bridge failed. The game was not opened.";
        paint(); return false;
      }
      return true;
    };
    if (plan.models === "full" && W.G4 && G4.isoArgs) {
      /* Full offload: everything else stops now (the owner's never-list and what Android needs stay), and Core tracks what comes back */
      var opt = G4.isoOpt ? G4.isoOpt() : { gms: true }; GH.msg = "Closing other apps…"; paint();
      return op("iso.run", G4.isoArgs([pkg].concat(S.never), opt)).then(function (o) {
        if (o == null || !G4.isoRan(o)) { GH.msg = (o && G4.isoFail(o)) || "Isolate did not finish."; paint(); return; }
        var st = []; body(o).split("\n").forEach(function (l) { var p = l.trim().split(/\s+/); if (p[0] === "STOP" && p[1]) st.push(p[1]); }); GH.msg = st.length + " apps closed."; go(st);
      });
    }
    go([]); return Promise.resolve();
  }
  function restrict(pkg, on) { return op("app.background", [pkg, on ? "ignore" : "allow"]); }

  /* ---------------------------------------------------------------- drawing */
  function coreMap() {
    var r = W.G4 && G4.tele && G4.tele.last, fp = S.fp;
    if (!r || !r.cores || !r.cores.length) return '<div class="ghmapw"><div class="ghmap ghwait">Waiting for the first reading through Core…</div></div>';
    var eff = fp && fp.effGroup != null ? (fp.groups.filter(function (g) { return g.id === fp.effGroup; })[0] || {}).cpus || [] : [];
    var groups = fp ? fp.groups.map(function (g) { return g.cpus; }) : [r.cores.map(function (c) { return c.i; })];
    var last = null; Object.keys(S.games).forEach(function (k) { S.games[k].sessions.forEach(function (s) { if (!last || s.start > last.start) last = s; }); });
    var hot = last ? last.cores.filter(function (c) { return c.load >= 35; }).map(function (c) { return c.id; }) : [];
    return '<div class="ghmapw"><div class="ghmap">' + groups.map(function (ids) {
      return '<div class="ghgrp">' + ids.map(function (id) {
        var c = r.cores.filter(function (x) { return x.i === id; })[0] || {}, ld = c.load == null ? 0 : c.load, f = c.max ? c.cur / c.max : 0;
        return '<div class="ghcore' + (eff.indexOf(id) >= 0 ? " eff" : "") + (hot.indexOf(id) >= 0 ? " game" : "") + (c.on === false ? " off" : "") + '" style="--ld:' + (ld / 100).toFixed(2) + ';--fq:' + f.toFixed(2) + '"><i></i><b>' + id + '</b><small>' + Math.round(ld) + '%<br>' + (c.cur ? (c.cur / 1000).toFixed(2) + 'G' : '—') + '</small></div>';
      }).join("") + '</div>';
    }).join("") + '</div><p class="ghleg"><span class="k eff"></span>efficient cores (models go here)<span class="k game"></span>cores the game used last time</p></div>';
  }
  /* the sweet-spot curve: every judged session as a point, watts against 1% low; the front is the best each wattage reached */
  function curve(g) {
    var pts = g.sessions.filter(function (s) { return s.w != null && s.low1 != null && s.dur >= 60; }); if (pts.length < 1) return "";
    var W0 = 320, H0 = 170, mx = Math.max.apply(null, pts.map(function (s) { return s.w; })) * 1.15, my = Math.max(g.target || 0, Math.max.apply(null, pts.map(function (s) { return s.low1; }))) * 1.15;
    var X = function (v) { return 30 + v / mx * (W0 - 40); }, Y = function (v) { return H0 - 20 - v / my * (H0 - 30); };
    var front = pts.slice().sort(function (a, b) { return a.w - b.w; }).reduce(function (f, s) { if (!f.length || s.low1 > f[f.length - 1].low1) f.push(s); return f; }, []);
    var base = bestOf(g, g.base);
    var s = '<svg class="ghcurve" viewBox="0 0 ' + W0 + ' ' + H0 + '"><line x1="30" y1="' + (H0 - 20) + '" x2="' + W0 + '" y2="' + (H0 - 20) + '"/><line x1="30" y1="0" x2="30" y2="' + (H0 - 20) + '"/>';
    if (g.target) s += '<line class="tg" x1="30" x2="' + W0 + '" y1="' + Y(g.target) + '" y2="' + Y(g.target) + '"/><text x="34" y="' + (Y(g.target) - 4) + '">target ' + g.target + '</text>';
    s += '<polyline class="fr" points="' + front.map(function (p) { return X(p.w).toFixed(1) + "," + Y(p.low1).toFixed(1); }).join(" ") + '"/>';
    pts.forEach(function (p) { s += '<circle class="' + (p === base ? "now" : p.verdict && /^kept/.test(p.verdict) ? "ok" : p.verdict && /^undone/.test(p.verdict) ? "no" : "") + '" cx="' + X(p.w).toFixed(1) + '" cy="' + Y(p.low1).toFixed(1) + '" r="' + (p === base ? 6 : 4) + '"/>'; });
    return s + '<text x="' + (W0 - 4) + '" y="' + (H0 - 6) + '" text-anchor="end">watts →</text><text x="4" y="12">1% low</text></svg>';
  }
  /* Ghost Run: this session's FPS against the previous one of the same game, per 5 s */
  function ghost(a, b) {
    if (!a || !a.series.length) return "";
    var current = a.series.filter(function (x) { return x.fps != null && Number.isFinite(x.fps) && x.fps > 0; });
    var previous = b ? b.series.filter(function (x) { return x.fps != null && Number.isFinite(x.fps) && x.fps > 0; }) : [];
    if (!current.length) return "";
    var W0 = 320, H0 = 110, all = current.concat(previous), mt = Math.max.apply(null, all.map(function (x) { return x.t; })) || 1, mf = Math.max.apply(null, all.map(function (x) { return x.fps; })) * 1.1 || 1;
    var line = function (ser, cls) { return ser.length ? '<polyline class="' + cls + '" points="' + ser.map(function (x) { return (x.t / mt * W0).toFixed(1) + "," + (H0 - x.fps / mf * (H0 - 10)).toFixed(1); }).join(" ") + '"/>' : ""; };
    return '<svg class="ghghost" viewBox="0 0 ' + W0 + ' ' + H0 + '">' + line(previous, "old") + line(current, "new") + '</svg><p class="ghleg"><span class="k new"></span>this session' + (previous.length ? '<span class="k old"></span>the one before' : "") + '</p>';
  }
  function heatBudget(s) {
    if (s.gameCpu == null) return "";
    var rest = Math.max(0, 100 - s.gameCpu - (s.modelCpu || 0));
    return '<div class="ghbudget"><i class="g" style="flex:' + s.gameCpu.toFixed(1) + '"></i><i class="m" style="flex:' + (s.modelCpu || 0).toFixed(1) + '"></i><i class="r" style="flex:' + rest.toFixed(1) + '"></i></div>'
      + '<p class="ghleg"><span class="k game"></span>game ' + s.gameCpu.toFixed(0) + '%<span class="k eff"></span>models ' + (s.modelCpu || 0).toFixed(0) + '%<span class="k"></span>idle and the rest ' + rest.toFixed(0) + '% · share of all CPU time' + (s.w != null ? ' · ' + s.w.toFixed(2) + ' W in total' : '') + '</p>';
  }
  function stat(k, v, sub) { return '<div class="ghstat"><small>' + E(k) + '</small><b>' + v + '</b>' + (sub ? '<em>' + sub + '</em>' : '') + '</div>'; }
  function sessionCard(s, prev) {
    var h = '<article class="ghcard"><div class="ghhead"><b>' + E(label(s.pkg)) + '</b><small>' + new Date(s.start * 1000).toLocaleString() + ' · ' + Math.round(s.dur / 60) + ' min</small></div>';
    if (s.verdict) h += '<p class="ghverdict ' + (/^kept/.test(s.verdict) ? "ok" : /^undone/.test(s.verdict) ? "no" : "") + '">' + E(s.verdict) + '</p>';
    h += '<div class="ghstats">' + stat("Average", s.fps != null ? Math.round(s.fps) + " recorded FPS" : "—") + stat("1% low", s.low1 != null ? Math.round(s.low1) + " recorded FPS" : "—", s.p99 != null ? s.p99.toFixed(1) + " ms" : "frame timing unavailable") + stat("Energy per frame", s.jpf != null ? (s.jpf * 1000).toFixed(0) + " mJ" : "—", s.w != null ? s.w.toFixed(2) + " W" : s.charging === true ? "charging" : "power unavailable")
      + stat("Battery heat", s.bat ? "+" + s.bat.slope.toFixed(2) + " °C/min" : "—", s.bat ? "max " + s.bat.max.toFixed(1) + " °C" : "") + '</div>';
    h += '<p class="ghnote">Frame rate is derived from Core-recorded SurfaceFlinger layer intervals. It is not the in-game FPS counter; unsupported or missing frame intervals are left unavailable.</p>';
    h += s.throttle ? '<p class="ghwarn">Android thermal status rose above Normal at ' + Math.floor(s.throttle.at / 60) + ':' + ('0' + Math.round(s.throttle.at % 60)).slice(-2) + ' (status ' + s.throttle.status + (s.throttle.bat != null ? ', battery ' + s.throttle.bat.toFixed(1) + ' °C' : '') + '). This is not a direct CPU/GPU throttling measurement.</p>' : (s.thermalSamples ? '<p class="ghnote">No above-normal Android thermal status was recorded in this session.</p>' : '<p class="ghnote">Android thermal status was unavailable in this session.</p>');
    if (s.guard) h += '<p class="ghwarn">The battery guard capped the screen at 60 Hz after ' + Math.round(s.guard.at / 60) + ' min (' + s.guard.temp.toFixed(1) + ' °C).</p>';
    if (s.anomaly) h += '<p class="ghwarn">' + E(anomalyLine(s.anomaly)) + '</p>';
    h += heatBudget(s) + ghost(s, prev);
    var back = Object.keys(s.restarts || {}).filter(function (k) { return s.restarts[k] >= 2; });
    if (back.length) h += '<p class="ghnote">These came back after being closed. Closing them again only costs battery; restricting their background work keeps them closed.</p>' + back.map(function (p) { return '<div class="ghrow"><span>' + E(label(p)) + ' <small>came back ' + s.restarts[p] + '×</small></span><button class="ghbtn" type="button" data-gh-restrict="' + E(p) + '">Restrict</button></div>'; }).join("");
    return h + '</article>';
  }
  var MODELS = [["keep", "Keep", "models as they are"], ["efficient", "Efficient", "on the efficient cores"], ["pause", "Pause", "helper and judge stopped"], ["full", "Full offload", "everything else closed, all models stopped"]];
  function planHtml(pkg) {
    var g = game(pkg), p = GH.plan;
    var sel = function (id, opts, v) { return '<select id="' + id + '">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (String(v) === String(o[0]) ? " selected" : "") + '>' + o[1] + '</option>'; }).join("") + '</select>'; };
    var h = '<article class="ghcard ghplan"><div class="ghhead"><b>The plan</b><small>' + (p.next ? 'tries: ' + E(KNOB_TEXT[p.next]) : g.sessions.length ? 'the setup that works' : 'first session: measured as it is') + '</small></div>';
    h += '<div class="ghseg">' + MODELS.map(function (m) { return '<button type="button" class="' + (p.models === m[0] ? "on" : "") + '" data-gh-models="' + m[0] + '"><b>' + m[1] + '</b><small>' + m[2] + '</small></button>'; }).join("") + '</div>';
    if (p.models === "full") h += '<p class="ghwarn">Full offload: no frame cap and performance mode mean the most heat, and heat is what wears a battery out. ' + (S.guardOn ? 'Your battery guard caps the screen at 60 Hz at ' + S.guard + ' °C.' : 'The battery guard is off (Task lists: it can cap the screen at 60 Hz at a temperature you set).') + '</p>';
    h += '<div class="ghgrid">'
      + '<label>Target FPS<input id="gh-target" type="number" min="15" max="240" value="' + (g.target || "") + '" placeholder="learned"></label>'
      + '<label>FPS cap' + sel("gh-fps", [[0, "No cap"]].concat(LEVELS.map(function (l) { return [l, l]; })), p.fps) + '</label>'
      + '<label>Game mode' + sel("gh-gm", [[0, "Untouched"], [1, "Standard"], [2, "Performance"], [3, "Battery"]], p.gameMode) + '</label>'
      + '<label>Resolution' + sel("gh-ds", [[0, "Untouched"], [1, "100 %"], [0.9, "90 %"], [0.85, "85 %"], [0.75, "75 %"], [0.67, "67 %"]], p.downscale) + '</label>'
      + '<label>Screen refresh' + sel("gh-hz", [[0, "Untouched"], [60, "60 Hz"], [90, "90 Hz"], [120, "120 Hz"]], p.refresh) + '</label>'
      + '<label>Do Not Disturb' + sel("gh-dnd", [["", "Off"], ["priority", "Priority only"], ["alarms", "Alarms only"], ["none", "Total silence"]], p.dnd || "") + '</label>'
      + '</div>';
    if (p.fps || p.downscale) h += '<p class="ghnote">FPS cap and resolution are Android Game Mode settings: they work in Performance or Battery mode (Performance is used when the mode is left untouched), apply when the game starts (Android 13 or newer), so start it from here.</p>';
    if (S.ask.length) h += '<p class="ghsub">Close before playing?</p>' + S.ask.map(function (a) { return '<label class="ghchk"><input type="checkbox" data-gh-close="' + E(a) + '"' + ((p.close || []).indexOf(a) >= 0 ? " checked" : "") + '> ' + E(label(a)) + '</label>'; }).join("");
    h += '<p class="ghnote">Everything here comes back exactly when the game closes. Core records the session; Gaming reads it when you come back.</p>';
    return h + '<button class="ghgo" type="button" data-gh="play">Play ' + E(label(pkg)) + '</button>' + (GH.msg ? '<p class="ghnote">' + E(GH.msg) + '</p>' : "") + '</article>';
  }
  function beforeAfter(g) {
    var base = bestOf(g, g.base), first = g.sessions.filter(function (s) { return s.verdict === "baseline"; })[0];
    if (!base || !first || base === first || base.jpf == null || first.jpf == null) return "";
    var e = pct(base.jpf, first.jpf), hb = base.bat && first.bat && first.bat.slope > 0 ? pct(base.bat.slope, first.bat.slope) : null;
    return '<article class="ghcard ghba"><div class="ghbig"><b>' + (e <= 0 ? e : "+" + e) + '%</b><small>energy per frame</small></div>' + (hb != null ? '<div class="ghbig"><b>' + (hb <= 0 ? hb : "+" + hb) + '%</b><small>heat rise</small></div>' : "")
      + '<div class="ghbig"><b>' + Math.round(base.low1) + '</b><small>1% low (was ' + Math.round(first.low1) + ')</small></div><p class="ghnote">From the first session as it was to the setup that works now. Measured, session against session; rooms and scenes differ, so a verdict needs a session of 3 minutes or more.</p></article>';
  }
  function gamePage(pkg) {
    var g = game(pkg); GH.plan = GH.plan && GH.plan.pkg === pkg ? GH.plan : Object.assign({ pkg: pkg, close: [], dnd: "" }, suggest(pkg));
    var h = '<div class="ghtop"><button class="ghback" type="button" data-gh-sub="home">‹ Smart gaming</button><b>' + E(label(pkg)) + '</b></div>';
    h += beforeAfter(g) + planHtml(pkg);
    var c = curve(g); if (c) h += '<article class="ghcard"><div class="ghhead"><b>Sweet spot</b><small>every session: watts against 1% low</small></div>' + c + '<p class="ghleg"><span class="k now"></span>the setup that works<span class="k ok"></span>kept<span class="k no"></span>undone</p></article>';
    var tried = Object.keys(g.tried);
    if (tried.length) h += '<article class="ghcard"><div class="ghhead"><b>What was tried</b></div>' + tried.map(function (k) { return '<div class="ghrow"><span>' + E(KNOB_TEXT[k]) + '</span><em class="' + (g.tried[k].ok ? "ok" : "no") + '">' + (g.tried[k].ok ? "kept" : "undone") + '</em></div>'; }).join("") + '<button class="ghbtn" type="button" data-gh="retry">Try again from the start</button></article>';
    g.sessions.slice().reverse().forEach(function (s, i, arr) { h += sessionCard(s, arr[i + 1]); });
    return h;
  }
  function fpPage() {
    var fp = S.fp, h = '<div class="ghtop"><button class="ghback" type="button" data-gh-sub="home">‹ Smart gaming</button><b>Silicon Fingerprint</b></div>';
    h += '<article class="ghcard"><p class="ghnote">Each core group of this phone, measured: work per second, watts and work per watt with 1, 2… threads. Where work per watt falls, more threads only add heat. About a minute; keep the phone still and unplugged for watts.</p><button class="ghgo" type="button" data-gh="fp"' + (FP.busy ? " disabled" : "") + '>' + (FP.busy ? "Measuring…" : fp ? "Measure again" : "Measure this chip") + '</button>'
      + (FP.log.length ? '<pre class="ghlog">' + E(FP.log.join("\n")) + '</pre>' : "") + '</article>';
    if (fp) fp.groups.forEach(function (g) {
      var mx = Math.max.apply(null, g.runs.map(function (r) { return r.w ? r.mbps / r.w : 0; }).concat([1]));
      h += '<article class="ghcard"><div class="ghhead"><b>Group ' + g.id + (fp.effGroup === g.id ? ' · efficient' : '') + '</b><small>cores ' + g.cpus.join(", ") + ' · up to ' + Math.round(g.max) + ' MHz</small></div>'
        + g.runs.map(function (r) { var e = r.w ? r.mbps / r.w : 0; return '<div class="ghbar' + (g.knee === r.k ? " knee" : "") + '"><span>' + r.k + 'T</span><i style="--v:' + (e / mx).toFixed(2) + '"></i><em>' + r.mbps.toFixed(0) + ' MB/s' + (r.w != null ? ' · ' + r.w.toFixed(2) + ' W' : '') + '</em></div>'; }).join("")
        + (g.knee ? '<p class="ghnote">Most work per watt at ' + g.knee + ' thread' + (g.knee > 1 ? "s" : "") + '. Chat\'s models on this group: ' + g.knee + ' thread' + (g.knee > 1 ? "s" : "") + ', cores ' + g.cpus.slice(0, g.knee).join(",") + '.</p>' : '') + '</article>';
    });
    return h;
  }
  function listsPage() {
    var all = []; try { all = W.gpApps() || []; } catch (e) { }
    var h = '<div class="ghtop"><button class="ghback" type="button" data-gh-sub="home">‹ Smart gaming</button><b>Task lists</b></div>';
    h += '<article class="ghcard"><p class="ghnote"><b>Never touch</b>: never closed, not even by Full offload (music, navigation, messengers). <b>Ask me</b>: offered on each plan. A game\'s own always-close list is in its game profile. A force-stopped app also stops its alarms and notifications until you open it again.</p>'
      + '<label class="ghchk"><input type="checkbox" id="gh-guardon"' + (S.guardOn ? " checked" : "") + '> Battery guard: cap the screen at 60 Hz when the battery is hot (off unless you turn it on)</label>'
      + '<label>Battery guard (°C)<input id="gh-guard" type="number" min="35" max="50" step="0.5" value="' + S.guard + '"></label>'
      + '<input type="search" id="gh-q" placeholder="Search apps"></article><div class="ghapps">';
    all.forEach(function (a) { var n = S.never.indexOf(a.pkg) >= 0, k = S.ask.indexOf(a.pkg) >= 0; h += '<div class="ghrow ghapp"><span>' + E(a.label) + '<small>' + E(a.pkg) + '</small></span><span><button type="button" class="ghpill' + (n ? " on" : "") + '" data-gh-never="' + E(a.pkg) + '">Never touch</button><button type="button" class="ghpill' + (k ? " on" : "") + '" data-gh-ask="' + E(a.pkg) + '">Ask me</button></span></div>'; });
    return h + '</div>';
  }
  function homePage() {
    var games = []; try { games = (W.gpApps() || []).filter(function (a) { return a.game; }); } catch (e) { }
    var f = forecast(), h = '<div class="ghhero"><small>Smart gaming</small><h2>The least power that still holds the game.</h2><p>Measured per game, on this chip. Nothing changes until you tap Play.</p></div>';
    if (!W.coreUp || !W.coreUp()) h += '<p class="ghwarn">Needs Meridian Core (paired once). Core records the sessions and restores everything when a game closes.</p>';
    if (!tunerOn()) h += '<p class="ghwarn">Gaming\'s helper is off (tell Aurora: turn on the gaming helper): sessions are recorded and shown, nothing is judged, suggested or reported. Your heat limits still apply.</p>';
    h += '<article class="ghcard"><div class="ghhead"><b>Cores, live</b><small>load and clock, every 2 s</small></div>' + coreMap() + '</article>';
    h += '<article class="ghcard' + (f.hot ? " hot" : "") + '"><div class="ghhead"><b>Thermal trend estimate</b></div><p class="ghfc" id="ghfc">' + E(f.text) + '</p></article>';
    h += '<div class="ghtiles"><button type="button" data-gh-sub="fp"><b>Silicon Fingerprint</b><small>' + (S.fp ? "measured " + new Date(S.fp.at).toLocaleDateString() : "not measured yet") + '</small></button><button type="button" data-gh-sub="lists"><b>Task lists</b><small>' + S.never.length + ' never · ' + S.ask.length + ' ask</small></button></div>';
    if (GH.report) h += GH.report;
    h += '<p class="ghsub">Games</p><div class="ghgames">' + (games.length ? games.map(function (a) { var g = S.games[a.pkg], s = g && (bestOf(g, g.base) || g.sessions[g.sessions.length - 1]);   /* the setup that works, not the last try */ return '<button type="button" class="ghgame" data-gh-game="' + E(a.pkg) + '"><b>' + E(a.label) + '</b><small>' + (s ? (s.low1 != null ? Math.round(s.low1) + ' 1% low' : 'frame data unavailable') + ' · ' + (s.jpf != null ? (s.jpf * 1000).toFixed(0) + ' mJ/frame' : '—') : 'not played with the helper yet') + '</small></button>'; }).join("") : '<p class="ghnote">No games found on this phone.</p>') + '</div>';
    return h;
  }
  function html() {
    var b = GH.sub === "game" ? gamePage(GH.pkg) : GH.sub === "fp" ? fpPage() : GH.sub === "lists" ? listsPage() : homePage();
    return '<div class="gh" id="gh">' + b + '</div>';
  }
  var painting = null;
  function releaseTelemetry() {
    if (painting && W.G4 && G4.tele) G4.tele.unsub(painting);
    painting = null;
  }
  function syncTelemetry() {
    var active = !D.hidden && !!D.getElementById("gh") && GH.sub === "home";
    if (!active || !(W.G4 && G4.tele)) { releaseTelemetry(); return; }
    if (!painting) {
      painting = function (r) {
        if (!D.getElementById("gh")) { releaseTelemetry(); return; }
        if (r && r.bat && r.bat.t) { batHist.push(r.bat.t); if (batHist.length > 600) batHist.shift(); }
        var m = D.querySelector("#gh .ghmapw"); if (m) m.outerHTML = coreMap();
        var fc = D.getElementById("ghfc"); if (fc) fc.textContent = forecast().text;
      };
      G4.tele.sub(painting);
    }
    if (!G4.tele.on) G4.tele.start(2000);
  }
  function paint() { var el = D.getElementById("gh"); if (el) { el.outerHTML = html(); syncTelemetry(); } }
  function bind() {
    importNew().then(function (n) {
      if (!n) return;
      var last = null; Object.keys(S.games).forEach(function (k) { S.games[k].sessions.forEach(function (s) { if (!last || s.start > last.start) last = s; }); });
      if (last) GH.report = sessionCard(last, null);
      paint();
    });
    syncTelemetry();
  }
  D.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("#gh [data-gh],#gh [data-gh-sub],#gh [data-gh-game],#gh [data-gh-models],#gh [data-gh-restrict],#gh [data-gh-never],#gh [data-gh-ask]"); if (!b) return;
    var a = function (n) { return b.getAttribute(n); };
    var read = function () {
      var p = GH.plan; if (!p) return;
      var v = function (id) { var el = D.getElementById(id); return el ? el.value : null; };
      if (v("gh-fps") != null) { p.fps = num(v("gh-fps")); p.gameMode = num(v("gh-gm")); p.downscale = num(v("gh-ds")); p.refresh = num(v("gh-hz")); p.dnd = v("gh-dnd") || ""; }
      var tg = num(v("gh-target")); if (tg) { game(GH.pkg).target = tg; save(); }
      p.close = []; D.querySelectorAll("[data-gh-close]").forEach(function (c) { if (c.checked) p.close.push(c.getAttribute("data-gh-close")); });
    };
    if (a("data-gh-sub") != null) { GH.sub = a("data-gh-sub"); GH.msg = ""; paint(); return; }
    if (a("data-gh-game") != null) { GH.sub = "game"; GH.pkg = a("data-gh-game"); GH.plan = null; GH.msg = ""; paint(); return; }
    if (a("data-gh-models") != null) { read(); GH.plan.models = a("data-gh-models"); if (GH.plan.models === "full") { GH.plan.fps = 0; GH.plan.gameMode = 2; } paint(); return; }
    if (a("data-gh-restrict") != null) { var pk = a("data-gh-restrict"); restrict(pk, true).then(function (o) { b.textContent = (o && !tuneFail(o) && /\bignore\b/.test(body(o))) ? "Restricted" : "Not changed"; b.disabled = true; }); return; }
    if (a("data-gh-never") != null || a("data-gh-ask") != null) {
      var lst = a("data-gh-never") != null ? "never" : "ask", pk2 = a("data-gh-" + lst), arr = S[lst], i = arr.indexOf(pk2);
      if (i >= 0) arr.splice(i, 1); else arr.push(pk2);
      save(); b.classList.toggle("on", i < 0); return;
    }
    switch (a("data-gh")) {
      case "play": read(); play(GH.pkg, GH.plan).then(paint); break;
      case "fp": fingerprint(); break;
      case "retry": { var g = game(GH.pkg); g.tried = {}; g.base = keyOf({}); GH.plan = null; save(); paint(); break; }
    }
  });
  D.addEventListener("change", function (ev) {
    if (ev.target && ev.target.id === "gh-guardon") { S.guardOn = !!ev.target.checked; save(); }
    if (ev.target && ev.target.id === "gh-guard") { var v = num(ev.target.value); if (v >= 35 && v <= 50) { S.guard = v; save(); } }
  });
  D.addEventListener("input", function (ev) {
    if (ev.target && ev.target.id === "gh-q") { var q = ev.target.value.toLowerCase(); D.querySelectorAll("#gh .ghapp").forEach(function (r) { r.style.display = !q || r.textContent.toLowerCase().indexOf(q) >= 0 ? "" : "none"; }); }
  });
  document.addEventListener("visibilitychange", function () {
    if (D.hidden) releaseTelemetry();
    else if (D.getElementById("gh")) bind();
  });

  /* the look: the suite's accent and surfaces (CSS variables), so a theme changes it with the rest */
  (function () {
    if (D.getElementById("gh-css")) return;
    var st = D.createElement("style"); st.id = "gh-css";
    st.textContent = [
      ".gh{--a:var(--accent,var(--mfx-a,#7CF7D4));--a2:#FF5A7A;--ok:#5BE38F;--no:#FF6B6B;--ln:color-mix(in srgb,var(--a) 28%,transparent);display:flex;flex-direction:column;gap:14px}",
      ".ghhero{padding:18px 16px;border-radius:22px;background:radial-gradient(120% 140% at 0% 0%,color-mix(in srgb,var(--a) 30%,transparent),transparent 60%),linear-gradient(135deg,rgba(255,255,255,.06),rgba(255,255,255,.01));border:1px solid var(--ln);clip-path:polygon(0 0,calc(100% - 18px) 0,100% 18px,100% 100%,18px 100%,0 calc(100% - 18px))}",
      ".ghhero small{letter-spacing:.18em;text-transform:uppercase;color:var(--a);font-weight:700}.ghhero h2{margin:6px 0;font-size:22px;line-height:1.15}.ghhero p{margin:0;opacity:.75}",
      ".ghcard{position:relative;padding:14px;border-radius:18px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);overflow:hidden}",
      ".ghcard::before{content:'';position:absolute;inset:0 auto 0 0;width:3px;background:linear-gradient(var(--a),transparent)}.ghcard.hot::before{background:linear-gradient(var(--a2),transparent)}",
      ".ghhead{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:10px}.ghhead small{opacity:.6;font-size:12px}",
      ".ghmap{display:flex;gap:10px;flex-wrap:wrap}.ghgrp{display:flex;gap:6px;padding:6px;border-radius:14px;border:1px dashed rgba(255,255,255,.14)}.ghwait{opacity:.6}",
      ".ghcore{position:relative;width:52px;height:64px;border-radius:12px;background:rgba(255,255,255,.04);overflow:hidden;display:flex;flex-direction:column;justify-content:flex-end;padding:4px;box-sizing:border-box;font-variant-numeric:tabular-nums}",
      ".ghcore i{position:absolute;left:0;right:0;bottom:0;height:calc(var(--ld)*100%);background:linear-gradient(to top,color-mix(in srgb,var(--a) 85%,transparent),color-mix(in srgb,var(--a) 20%,transparent));transition:height .6s}",
      ".ghcore::after{content:'';position:absolute;inset:0;border-radius:12px;box-shadow:inset 0 0 0 2px color-mix(in srgb,var(--a2) calc(var(--fq)*100%),transparent)}",
      ".ghcore b,.ghcore small{position:relative;font-size:11px;line-height:1.1}.ghcore b{font-size:13px}.ghcore.eff{outline:2px solid var(--ok);outline-offset:1px}.ghcore.game{outline:2px solid var(--a2);outline-offset:1px}.ghcore.off{opacity:.3}",
      ".ghleg{font-size:12px;opacity:.75;display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center;margin:8px 0 0}.ghleg .k{display:inline-block;width:10px;height:10px;border-radius:3px;background:rgba(255,255,255,.3);margin-right:4px}",
      ".ghleg .k.eff{background:var(--ok)}.ghleg .k.game{background:var(--a2)}.ghleg .k.now,.ghleg .k.new{background:var(--a)}.ghleg .k.ok{background:var(--ok)}.ghleg .k.no{background:var(--no)}.ghleg .k.old{background:rgba(255,255,255,.35)}",
      ".ghtiles{display:grid;grid-template-columns:1fr 1fr;gap:10px}.ghtiles button,.ghgame{text-align:left;padding:14px;border-radius:16px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.03);color:inherit;display:flex;flex-direction:column;gap:4px}",
      ".ghtiles small,.ghgame small{opacity:.65;font-size:12px}.ghgames{display:flex;flex-direction:column;gap:8px}.ghsub{margin:6px 0 0;font-size:12px;letter-spacing:.14em;text-transform:uppercase;opacity:.7}",
      ".ghtop{display:flex;align-items:center;gap:10px}.ghback,.ghbtn,.ghpill{border-radius:999px;border:1px solid rgba(255,255,255,.16);background:transparent;color:inherit;padding:7px 12px}.ghpill.on{background:var(--a);color:#04120E;border-color:var(--a)}",
      ".ghgo{width:100%;margin-top:10px;padding:14px;border:0;border-radius:14px;font-weight:800;letter-spacing:.04em;color:#04120E;background:linear-gradient(90deg,var(--a),color-mix(in srgb,var(--a) 55%,var(--a2)));clip-path:polygon(10px 0,100% 0,calc(100% - 10px) 100%,0 100%)}.ghgo:disabled{opacity:.5}",
      ".ghseg{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}.ghseg button{text-align:left;padding:10px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:transparent;color:inherit;display:flex;flex-direction:column;gap:2px}.ghseg button small{opacity:.6;font-size:11px}",
      ".ghseg button.on{border-color:var(--a);background:color-mix(in srgb,var(--a) 14%,transparent);box-shadow:0 0 18px color-mix(in srgb,var(--a) 25%,transparent)}",
      ".ghgrid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}.ghgrid label,.ghcard label{display:flex;flex-direction:column;gap:4px;font-size:12px;opacity:.9}.ghgrid select,.ghgrid input,.ghcard input{width:100%;box-sizing:border-box}",
      ".ghstats{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}.ghstat{padding:10px;border-radius:12px;background:rgba(0,0,0,.18)}.ghstat small{display:block;opacity:.6;font-size:11px}.ghstat b{font-size:18px;font-variant-numeric:tabular-nums}.ghstat em{display:block;font-style:normal;opacity:.6;font-size:11px}",
      ".ghverdict{margin:0 0 10px;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.05)}.ghverdict.ok{color:var(--ok)}.ghverdict.no{color:var(--no)}",
      ".ghnote{font-size:12px;opacity:.7;margin:8px 0}.ghwarn{font-size:13px;color:var(--a2);margin:8px 0}.ghrow{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid rgba(255,255,255,.06)}.ghrow small{display:block;opacity:.55;font-size:11px}.ghrow em.ok{color:var(--ok);font-style:normal}.ghrow em.no{color:var(--no);font-style:normal}",
      ".ghcurve,.ghghost{width:100%;height:auto;display:block}.ghcurve line,.ghghost line{stroke:rgba(255,255,255,.2)}.ghcurve line.tg{stroke:var(--a2);stroke-dasharray:4 4}.ghcurve text{fill:currentColor;opacity:.6;font-size:10px}",
      ".ghcurve polyline.fr{fill:none;stroke:var(--a);stroke-width:2;opacity:.6}.ghcurve circle{fill:rgba(255,255,255,.4)}.ghcurve circle.now{fill:var(--a);filter:drop-shadow(0 0 6px var(--a))}.ghcurve circle.ok{fill:var(--ok)}.ghcurve circle.no{fill:var(--no)}",
      ".ghghost polyline{fill:none;stroke-width:2}.ghghost .new{stroke:var(--a)}.ghghost .old{stroke:rgba(255,255,255,.35);stroke-dasharray:3 3}",
      ".ghbudget{display:flex;height:12px;border-radius:6px;overflow:hidden;margin-top:10px}.ghbudget i.g{background:var(--a2)}.ghbudget i.m{background:var(--ok)}.ghbudget i.r{background:rgba(255,255,255,.12)}",
      ".ghba{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.ghba .ghnote{grid-column:1/-1}.ghbig b{display:block;font-size:26px;color:var(--a);font-variant-numeric:tabular-nums}.ghbig small{opacity:.65;font-size:11px}",
      ".ghbar{display:grid;grid-template-columns:28px 1fr auto;gap:8px;align-items:center;margin:4px 0;font-size:12px}.ghbar i{height:10px;border-radius:5px;background:linear-gradient(90deg,var(--a) calc(var(--v)*100%),rgba(255,255,255,.08) 0)}.ghbar.knee span{color:var(--a);font-weight:800}",
      ".ghlog{font-size:11px;white-space:pre-wrap;opacity:.8;max-height:30vh;overflow:auto}.ghchk{display:flex;flex-direction:row!important;gap:8px;align-items:center}.ghfc{margin:0;font-size:14px}",
      "@media (prefers-reduced-motion:reduce){.ghcore i{transition:none}}"
    ].join("\n");
    D.head.appendChild(st);
  })();

  W.GHelper = { html: html, bind: bind, unbind: releaseTelemetry, analyze: analyze, suggest: suggest, addSession: addSession, importNew: importNew, fingerprint: fingerprint, forecast: forecast, play: play, state: function () { return S; }, keyOf: keyOf };
})();
