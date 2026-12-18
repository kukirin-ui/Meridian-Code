/* kernel/clock: the one clock of every Meridian page (the Swiss watch).

   One beat each second, on the wall clock's second. Every repeating job of a page rides it instead of keeping a
   timer of its own: the header's clock, live readings, state watches, polls. So the whole page wakes once a second at
   most, all its jobs see the same second, and the clock knows every job: how often it runs, when it last ran, how long
   it took, and its last error.

     MeridianClock.every(seconds, fn, { name, hidden, now })   run fn(now) every whole number of seconds (at least 1).
         name:   who it is, as the roster shows it ("core.health"); required
         hidden: keep running while the page is hidden (default false: a hidden page does no work)
         now:    run once at once as well
       returns a job: job.stop() ends it; job.setEvery(seconds) changes how often it runs
     MeridianClock.after(seconds, fn, { name })                run fn once, on the beat that many seconds from now
     MeridianClock.roster()                                    every job: name, every, runs, lastAt, tookMs, errors, lastError
     MeridianClock.second()                                    the beat's second (wall-clock seconds), for jobs that compare

   Jobs with the same period are spread over the seconds by their name, so ten jobs of every 10 s do not all run in
   the same beat. When the page shows again, each job whose turn passed while it was hidden runs once at once.
   With no job that wants to run, no timer is set at all.

   Not for: a short one-off delay (a debounce, a fade, a retry backoff under a second) and frame-by-frame motion
   (requestAnimationFrame). Those are not clocks. */
(function (W) {
  "use strict";
  if (W.MeridianClock) return;
  var D = W.document, jobs = [], timer = 0, second = 0;

  function hidden() { return !!(D && D.hidden); }
  function nowMs() { return Date.now(); }
  function spread(name, every) {
    if (every <= 1) return 0;
    var h = 0; for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
    return Math.abs(h) % every;
  }
  function wanted() {
    var hid = hidden();
    for (var i = 0; i < jobs.length; i++) if (!hid || jobs[i].hidden) return true;
    return false;
  }
  function arm() {
    if (timer || !wanted()) return;
    var ms = 1000 - (nowMs() % 1000);
    timer = W.setTimeout(beat, ms < 5 ? ms + 1000 : ms);
  }
  function run(j, now) {
    var t0 = nowMs();
    j.runs++; j.lastAt = now;
    try { j.fn(now); } catch (e) { j.errors++; j.lastError = String(e && e.message || e); }
    j.tookMs = nowMs() - t0;
    if (j.once) j.stop();
  }
  function beat() {
    timer = 0;
    var now = nowMs(), hid = hidden();
    second = Math.floor(now / 1000);
    jobs.slice().forEach(function (j) {
      if (j.gone || (hid && !j.hidden)) return;
      if (j.once ? second >= j.due : (second + j.phase) % j.every === 0) run(j, now);
    });
    arm();
  }
  function shown() {
    if (hidden()) { if (timer && !wanted()) { W.clearTimeout(timer); timer = 0; } return; }
    /* back on screen: a job whose turn passed while the page was hidden runs once now, then keeps its beat */
    var now = nowMs(), sec = Math.floor(now / 1000);
    jobs.slice().forEach(function (j) {
      if (j.gone || j.hidden || j.once) return;
      if (!j.lastAt || sec - Math.floor(j.lastAt / 1000) >= j.every) run(j, now);
    });
    arm();
  }
  function whole(s) {
    var n = Math.ceil(Number(s));
    if (!isFinite(n) || n < 1) throw new Error("MeridianClock: a job runs every whole number of seconds, at least 1 (got " + s + ")");
    return n;
  }
  function add(seconds, fn, o, once) {
    o = o || {};
    if (typeof fn !== "function") throw new Error("MeridianClock: a job needs a function");
    if (!o.name) throw new Error("MeridianClock: a job needs a name");
    var j = { name: String(o.name), fn: fn, hidden: !!o.hidden, once: !!once, every: whole(seconds), runs: 0, lastAt: 0, tookMs: 0, errors: 0, lastError: "", gone: false };
    j.phase = once ? 0 : spread(j.name, j.every);
    j.due = once ? Math.floor(nowMs() / 1000) + j.every : 0;
    j.stop = function () { j.gone = true; var i = jobs.indexOf(j); if (i >= 0) jobs.splice(i, 1); if (!jobs.length && timer) { W.clearTimeout(timer); timer = 0; } };
    j.setEvery = function (s) { j.every = whole(s); j.phase = spread(j.name, j.every); return j; };
    jobs.push(j);
    if (o.now && !once) run(j, nowMs());
    arm();
    return j;
  }

  W.MeridianClock = {
    every: function (seconds, fn, o) { return add(seconds, fn, o, false); },
    after: function (seconds, fn, o) { return add(seconds, fn, o, true); },
    second: function () { return second || Math.floor(nowMs() / 1000); },
    roster: function () {
      return jobs.map(function (j) { return { name: j.name, every: j.every, once: j.once, hidden: j.hidden, runs: j.runs, lastAt: j.lastAt, tookMs: j.tookMs, errors: j.errors, lastError: j.lastError }; });
    }
  };
  if (D && D.addEventListener) D.addEventListener("visibilitychange", shown);
})(typeof window !== "undefined" ? window : this);
