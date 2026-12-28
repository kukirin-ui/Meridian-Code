/* meridian-stop-apps.js: the one way a Meridian page stops other apps (the task-killer station). Core runs its apps.stop operation
   (phone/elevation Scripts.java: the lists below live there, and the page sends only the four choices); memory before and after
   is Core's reading (MeridianTelemetry), not read here.
     MeridianStopApps.run(opts) -> Promise<{ ok, n, before, after, msg }>   before/after: MemAvailable in kB (null if unknown)
       opts.how      "force-stop" (am force-stop: Focus, before a model loads) or "kill" (am kill: Release RAM; the app
                     restarts on its own later, nothing it saved is lost)
       opts.running  true: only apps that have a process now; false: every installed third-party app
       opts.gms      true: keep Google Play services, the Play Store and GSF; false: they may be stopped too
       opts.extras   true: also the preinstalled extras (Bixby, Samsung Health, YouTube, ...)
       opts.what     the word for the message ("Focus", "Release RAM")
     MeridianStopApps.move(mb) -> Promise<{ ok, n, before, after, moved, msg }>   nothing is closed: what other apps hold in RAM
                     moves into the phone's virtual RAM (Core's ram.move) until mb MB are free; the numbers are MB, measured
     MeridianStopApps.holders() -> Promise<[{ name, app, mb }]>   who holds the memory now, the largest first; [] when it cannot be read
     MeridianStopApps.op(opts) -> ["apps.stop", [how, running, gms, extras]]   the operation run() sends
   Never stopped: Meridian's apps, Termux, the keyboard in use, the home screen, and the system parts Core keeps. */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("taskkiller.stopApps", function () { return window.MeridianStopApps; });
(function (W) {
  "use strict";
  if (W.MeridianStopApps) return;
  function op(o) {
    return ["apps.stop", [o.how === "kill" ? "kill" : "force-stop", o.running ? "1" : "0", o.gms !== false ? "1" : "0", o.extras ? "1" : "0"]];
  }

  function gb(kb) { return (kb / 1048576).toFixed(kb >= 1048576 * 10 ? 1 : 2) + " GB"; }
  function run(o) {
    o = o || {};
    var what = o.what || "Stopping apps";
    return new Promise(function (resolve) {
      var cap = false; try { cap = W.MeridianCap && MeridianCap.has("shell"); } catch (e) { }
      if (!cap || !W.MeridianExec) { resolve({ ok: false, n: 0, msg: what + " needs Meridian Core running (open Core, start the helper)." }); return; }
      var T = W.MeridianTelemetry, d0 = T ? T.now() : null, before = d0 && d0.memAvail != null ? d0.memAvail : null;
      var x = op(o);
      MeridianExec.op(x[0], x[1], function (r) {
        var m = String((r && r.out) || "").match(/STOPPED (\d+)/);
        if (!m) { resolve({ ok: false, n: 0, msg: "Core did not run " + what + (r && r.why ? ": " + r.why : ".") }); return; }
        var n = Number(m[1]), done = function (d) {
          var after = d && d.memAvail != null ? d.memAvail : null;
          var msg = (o.how === "kill" ? "Released " : "Stopped ") + n + " app" + (n === 1 ? "" : "s")
            + (before != null && after != null ? " · " + gb(Math.max(0, after - before)) + " back" : "") + (after != null ? " · " + gb(after) + " free" : "");
          resolve({ ok: true, n: n, before: before, after: after, msg: msg });
        };
        /* Android frees the memory over a second or two; Core's next reading after that is the "after" */
        if (T) setTimeout(function () { T.next(done); }, 1500); else done(null);
      });
    });
  }
  function move(mb) {
    return new Promise(function (resolve) {
      var cap = false; try { cap = W.MeridianCap && MeridianCap.has("shell"); } catch (e) { }
      if (!cap || !W.MeridianExec) { resolve({ ok: false, n: 0, moved: 0, msg: "Moving apps to virtual RAM needs Meridian Core running (open Core, start the helper)." }); return; }
      MeridianExec.op("ram.move", [String(Math.max(100, Math.min(999999, Math.round(Number(mb) || 0))))], function (r) {
        var out = String((r && r.out) || ""), m = out.match(/^MOVED (\d+) (\d+) (\d+) (\d+)$/m);
        if (!m) { resolve({ ok: false, n: 0, moved: 0, msg: "Core did not move anything" + (r && r.why ? ": " + r.why : ".") }); return; }
        if (/^NOSWAP$/m.test(out)) { resolve({ ok: false, n: 0, before: Number(m[2]), after: Number(m[3]), moved: 0, msg: "This phone has no virtual RAM free (Android settings › RAM Plus)." }); return; }
        var n = Number(m[1]);
        resolve({ ok: true, n: n, before: Number(m[2]), after: Number(m[3]), moved: Number(m[4]),
          msg: n ? "Moved " + n + " app" + (n === 1 ? "" : "s") + " to virtual RAM · " + gb(Number(m[3]) * 1024) + " free" : gb(Number(m[3]) * 1024) + " free" });
      });
    });
  }
  /* a process name in words a person knows; Android's own parts are said as what they do */
  var SYSTEM = { system: "Android itself", "com.android.systemui": "the status bar and lock screen", "surfaceflinger": "the screen", "com.google.android.gms": "Google Play services", "com.google.android.gms.persistent": "Google Play services", "com.sec.android.app.launcher": "the home screen",
    "com.samsung.android.honeyboard": "the keyboard", "com.termux": "Termux", "llama-server": "a model", "com.meridian.core": "Meridian Core", "com.meridian.chat": "Meridian Chat", "com.meridian.shell.gaming": "Meridian Gaming", "com.meridian.parallel": "Meridian Parallel", "com.meridian.nullcloud": "Meridian NullCloud" };
  function appName(n) {
    if (SYSTEM[n]) return SYSTEM[n];
    if (/webview.*sandboxed|sandboxed_process/i.test(n)) return "web pages inside apps";
    var part = n.split("/").pop().split(".").filter(function (x) { return !/^(com|org|net|android|app|google|samsung|sec|apps|mobile|client|katana|orca)$/i.test(x); });
    var w = /katana/.test(n) ? "Facebook" : /orca/.test(n) ? "Messenger" : part.length ? part[part.length - 1] : n;
    return w.charAt(0).toUpperCase() + w.slice(1);
  }
  function holders() {
    return new Promise(function (resolve) {
      var cap = false; try { cap = W.MeridianCap && MeridianCap.has("shell"); } catch (e) { }
      if (!cap || !W.MeridianExec) { resolve([]); return; }
      MeridianExec.op("mem.top", [], function (r) {
        var l = [], by = {};
        String((r && r.out) || "").replace(/^HELD (\d+) (\S+)$/gm, function (x, mb, n) {
          var a = appName(n); if (by[a]) by[a].mb += Number(mb); else l.push(by[a] = { name: n, app: a, mb: Number(mb) }); return x;
        });
        resolve(l.sort(function (a, b) { return b.mb - a.mb; }));
      });
    });
  }
  /* the first few in one sentence: "Most of it: Chrome 0.9 GB, Facebook 0.7 GB, Android itself 0.6 GB" */
  function held(l, n) { return l && l.length ? l.slice(0, n || 3).map(function (x) { return x.app + " " + (x.mb / 1024).toFixed(1) + " GB"; }).join(", ") : ""; }
  W.MeridianStopApps = { run: run, op: op, move: move, holders: holders, held: held };
})(window);
