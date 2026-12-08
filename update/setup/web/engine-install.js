/* update/setup: puts the engine's scripts into Termux, where the page's jobs run them (~/.meridian/engine/<station>/script/).
   They ship inside the app (assets "engine/..."); before a start the page makes sure Termux has the same ones: a script
   whose text differs is written again, so an app update always brings its scripts along. One job, all files. */
(function (W) {
  "use strict";
  var FILES = ["port-preset/script/check.sh", "port-preset/script/set.sh", "start-port/script/start.sh", "stop-port/script/stop.sh",
    "port-health/script/health.sh", "bench-runner/script/bench.sh", "fit/script/decide.sh"];
  var done = null;
  function b64(s) { return btoa(unescape(encodeURIComponent(s))); }
  function install() {
    if (done) return done;
    done = Promise.all(FILES.map(function (f) { return fetch("engine/" + f).then(function (r) { if (!r.ok) throw new Error(f + " is not in the app"); return r.text(); }).then(function (t) { return [f, t]; }); }))
      .then(function (all) {
        var sc = 'E="$HOME/.meridian/engine"\n' + all.map(function (x) {
          return 'mkdir -p "$E/' + x[0].replace(/\/[^/]+$/, "") + '" && printf %s ' + "'" + b64(x[1]) + "'" + ' | base64 -d > "$E/' + x[0] + '"';
        }).join("\n") + '\necho INSTALLED';
        /* through Core when it is there (it runs the family's Termux work), else the page's own Termux link */
        var J = W.MeridianJobs, go = J && J.available() ? J.run("termux", { script: sc }, { timeoutMs: 60000 }).then(function (r) { return { out: r.text || r.err }; }) : W.termuxRun(sc, 60);
        return go.then(function (r) { if (!/INSTALLED/.test(String(r.out || ""))) { done = null; throw new Error("Termux did not take the engine scripts: " + String(r.out || "no answer").slice(-300)); } return true; });
      }).catch(function (e) { done = null; throw e; });
    return done;
  }
  W.MeridianEngineSetup = { install: install, files: FILES.slice() };
  /* a few seconds after the page opens, once Termux answers: every stop and bench line the page sends needs them there */
  setTimeout(function () { try { if (typeof termuxFree === "function" && termuxFree() && (typeof tcLinked !== "function" || tcLinked())) install().catch(function () { }); } catch (e) { } }, 4000);
})(window);
