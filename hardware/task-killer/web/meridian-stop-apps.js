/* meridian-stop-apps.js: the one way a Meridian page stops other apps (the task-killer station). Core's helper runs it
   (MeridianExec "shell"); memory before and after is Core's reading (MeridianTelemetry), not read here.
     MeridianStopApps.run(opts) -> Promise<{ ok, n, before, after, msg }>   before/after: MemAvailable in kB (null if unknown)
       opts.how      "force-stop" (am force-stop: Focus, before a model loads) or "kill" (am kill: Release RAM; the app
                     restarts on its own later, nothing it saved is lost)
       opts.running  true: only apps that have a process now; false: every installed third-party app
       opts.gms      true: keep Google Play services, the Play Store and GSF; false: they may be stopped too
       opts.extras   true: also the preinstalled extras below (Bixby, Samsung Health, YouTube, ...)
       opts.what     the word for the message ("Focus", "Release RAM")
   Never stopped: Meridian's apps, Termux, the keyboard in use, the home screen, and the system parts in KEEP. */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("taskkiller.stopApps", function () { return window.MeridianStopApps; });
(function (W) {
  "use strict";
  if (W.MeridianStopApps) return;
  var KEEP = ["com.termux", "com.termux.api", "com.termux.x11", "com.termux.boot", "com.android.systemui", "com.android.phone", "com.android.server.telecom",
    "com.android.webview", "com.google.android.webview", "com.google.android.trichromelibrary", "com.samsung.android.honeyboard", "com.sec.android.app.launcher",
    "com.android.providers.media", "com.android.bluetooth", "com.samsung.android.networkstack", "com.android.networkstack"];
  var GMS = ["com.google.android.gms", "com.google.android.gsf", "com.android.vending"];
  var EXTRAS = ["com.samsung.android.bixby.agent", "com.samsung.android.app.spage", "com.samsung.android.app.tips", "com.sec.android.app.shealth", "com.samsung.android.voc",
    "com.sec.android.app.samsungapps", "com.sec.android.app.sbrowser", "com.google.android.youtube", "com.google.android.gm", "com.google.android.googlequicksearchbox",
    "com.android.chrome", "com.google.android.apps.photos", "com.samsung.android.app.sharelive", "com.samsung.android.visionintelligence", "com.facebook.services", "com.facebook.appmanager"];

  function script(o) {
    var gms = o.gms !== false, keep = KEEP.concat(gms ? GMS : []).join(" ");
    var extra = (o.extras ? EXTRAS.join(" ") : "") + (gms ? "" : " " + GMS.join(" "));
    var list = o.running
      ? 'ps -A -o NAME 2>/dev/null | grep -E "^[a-zA-Z][a-zA-Z0-9_]*(\\.[a-zA-Z0-9_]+)+" | sed "s/:.*//" | sort -u'
      : 'pm list packages -3 2>/dev/null | cut -d: -f2';
    var act = o.how === "kill" ? "am kill" : "am force-stop";
    return [
      "KEEP=' " + keep + " '",
      'IME=$(settings get secure default_input_method 2>/dev/null | cut -d/ -f1); HP=$(cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME 2>/dev/null | tail -n1 | cut -d/ -f1)',
      'KEEP="$KEEP $IME $HP "',
      'STOPOK=" $(pm list packages -3 2>/dev/null | cut -d: -f2 | tr "\\n" " ") ' + extra + ' "',
      "N=0",
      "for p in $(" + list + "); do",
      '  case "$p" in com.meridian.*|com.termux*) continue;; esac',
      '  case "$KEEP" in *" $p "*) continue;; esac',
      '  case "$STOPOK" in *" $p "*) ' + act + ' "$p" 2>/dev/null && N=$((N+1));; esac',
      "done",
      'echo "STOPPED $N"'
    ].join("\n");
  }

  function gb(kb) { return (kb / 1048576).toFixed(kb >= 1048576 * 10 ? 1 : 2) + " GB"; }
  function run(o) {
    o = o || {};
    var what = o.what || "Stopping apps";
    return new Promise(function (resolve) {
      var cap = false; try { cap = W.MeridianCap && MeridianCap.has("shell"); } catch (e) { }
      if (!cap || !W.MeridianExec) { resolve({ ok: false, n: 0, msg: what + " needs Meridian Core running (open Core, start the helper)." }); return; }
      var T = W.MeridianTelemetry, d0 = T ? T.now() : null, before = d0 && d0.memAvail != null ? d0.memAvail : null;
      MeridianExec.run(script(o), "shell", function (r) {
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
  W.MeridianStopApps = { run: run, script: script, KEEP: KEEP, GMS: GMS, EXTRAS: EXTRAS };
})(window);
