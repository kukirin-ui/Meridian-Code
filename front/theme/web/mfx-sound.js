/* Meridian sound (2.5.1): one sound engine for all five apps, made live with Web Audio (no sound files).
   The same copy is in Chat, Gaming, Parallel, NullCloud (www, www_gaming, www_parallel, www_nullcloud: mfx-sound.js) and Core's menu (hub/mfx-sound.js);
   tests/soundtest.js keeps them equal to kit/fx/mfx-sound.js.
   Each app has its own world chord: Core warm and low (G), Chat airy (A), Gaming deep (E), Parallel rhythmic (B),
   NullCloud high and glassy (C).
   Three layers:
     Ambient  a very quiet bed that lives with the living background (Sound Full only; none when Motion is Off or Level is
              Low; it fades out while the app is hidden). Chat's brightens while the model answers; Gaming's hum follows
              the CPU load, so it drops when the clocks are held low.
     Taps     an optional short soft click on a tap (a separate switch, off by default).
     Events   Chat: a rising tone when the model starts, a resolve when it ends.
              Gaming: a shockwave on a tap on the scene. Parallel: an Approve tick, a chime when Doctor says Fixed, a low
              tone when a fix or a command fails. NullCloud: a glassy rise when the result is ready.
   Settings (the family store m-prefs, so one change sets all five apps): sound = off | events | full (default events;
   events = the app's moments only, full = events and the ambient bed), taps = off | on (default off),
   vol = low | mid | high (default mid). Android plays it at the media volume. Nothing starts before the first tap
   (Android's rule), nothing plays while the app is hidden, no sound but the ambient bed lasts longer than about a second. */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("theme.sound", function () { return window.MfxSound; });
(function () {
  'use strict';
  if (window.MfxSound) return;
  var W = window, D = document;
  var path = (location.href || '').toLowerCase();
  var NAME = window.MERIDIAN_APP || (/www_gaming/.test(path) ? 'gaming' : /www_parallel/.test(path) ? 'parallel' : /www_nullcloud/.test(path) ? 'nullcloud' : /\/hub\//.test(path) ? 'core' : 'chat');
  var ROOT = { core: 98, chat: 110, gaming: 82.41, parallel: 123.47, nullcloud: 130.81 }[NAME];
  var VOL = { low: .35, mid: .65, high: 1 };
  var api = { name: NAME, ctx: null, played: [], ambient: 0 };
  W.MfxSound = api;

  function prefs() { var o = {}; try { o = JSON.parse(localStorage.getItem('m-prefs') || '{}') || {}; } catch (e) { o = {}; } return o; }
  function mode() { return 'off'; }   /* the apps are silent: the Sound and Tap options were removed */
  function taps() { return prefs().taps === 'on' && mode() !== 'off'; }
  function vol() { return VOL[prefs().vol] || VOL.mid; }
  function motionOff() {
    var m = prefs().motion; if (m === 'off' || m === 'reduce') return true;
    if (m === 'on' || m === 'full') return false;
    try { return W.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  }
  function levelLow() { return prefs().level === 'low'; }

  /* ---------------- the audio graph: dry + a short generated room, a soft limiter, the master volume ---------------- */
  var ctx = null, master = null, wet = null, noiseBuf = null, armed = false;
  function graph() {
    if (ctx) return ctx;
    var AC = W.AudioContext || W.webkitAudioContext; if (!AC) return null;
    try { ctx = new AC(); } catch (e) { ctx = null; return null; }
    api.ctx = ctx;
    var comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 4; comp.attack.value = .004; comp.release.value = .2;
    master = ctx.createGain(); master.gain.value = vol(); master.connect(comp); comp.connect(ctx.destination);
    var len = Math.floor(ctx.sampleRate * 1.6), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (var ch = 0; ch < 2; ch++) { var d = ir.getChannelData(ch); for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    var conv = ctx.createConvolver(); conv.buffer = ir; wet = ctx.createGain(); wet.gain.value = .5; wet.connect(conv); conv.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); var nd = noiseBuf.getChannelData(0); for (var j = 0; j < nd.length; j++) nd[j] = Math.random() * 2 - 1;
    return ctx;
  }
  function bus(send) { var g = ctx.createGain(); g.connect(master); if (send) { var s = ctx.createGain(); s.gain.value = send; g.connect(s); s.connect(wet); } return g; }
  function env(g, t, a, peak, d) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(peak, .0002), t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); }
  function tone(f, type, t, a, d, peak, send, to) {
    var o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + a + d * .7);
    env(g, t, a, peak, d); o.connect(g); g.connect(bus(send)); o.start(t); o.stop(t + a + d + .05);
  }
  function bell(f, t, d, peak, send) { tone(f, 'sine', t, .006, d, peak, send); tone(f * 2.76, 'sine', t, .004, d * .45, peak * .28, send); }
  function noise(t, a, d, peak, type, f0, f1, q, send) {
    var n = ctx.createBufferSource(); n.buffer = noiseBuf; var fl = ctx.createBiquadFilter(); fl.type = type; fl.Q.value = q || 1;
    fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + a + d * .8);
    var g = ctx.createGain(); env(g, t, a, peak, d); n.connect(fl); fl.connect(g); g.connect(bus(send)); n.start(t); n.stop(t + a + d + .05);
  }

  /* ---------------- the sounds ---------------- */
  var R = ROOT, SOUNDS = {
    tap: function (t) { tone(R * 16, 'sine', t, .002, .04, .03, 0); },
    think: function (t) { tone(R * 4 / 1.122, 'sine', t, .15, .55, .045, .4, R * 4); tone(R * 6 / 1.122, 'sine', t + .05, .15, .5, .03, .4, R * 6); },
    done: function (t) { [1, 1.26, 1.5].forEach(function (k, i) { bell(R * 4 * k, t + i * .08, .8, .06, .45); }); },
    ready: function (t) { [8, 12, 16].forEach(function (k, i) { tone(R * k, 'sine', t + i * .05, .03, .9, .03, .7); tone(R * k * 1.004, 'sine', t + i * .05, .03, .9, .02, .7); }); },
    shock: function (t) { tone(72, 'sine', t, .006, .5, .22, .2, 36); noise(t, .004, .32, .12, 'lowpass', 900, 110, .7, .3); tone(R * 12, 'triangle', t, .002, .08, .02, .2); },
    approve: function (t) { tone(1400, 'square', t, .002, .025, .012, 0); tone(R * 16, 'sine', t + .01, .003, .07, .035, .1); },
    fixed: function (t) { [1, 1.26, 1.5, 2].forEach(function (k, i) { bell(R * 4 * k, t + i * .07, .7, .065, .5); }); },
    fail: function (t) { tone(R * 3, 'triangle', t, .01, .3, .06, .2); tone(R * 3 * .944, 'triangle', t + .14, .01, .36, .055, .25); }
  };
  var lastAt = {};
  function play(name, force) {
    var m = mode();
    if (m === 'off' || D.hidden || !SOUNDS[name]) return false;
    if (!graph() || !armed) return false;
    var now = (typeof performance !== 'undefined' ? performance.now() / 1000 : Date.now() / 1000);
    if (lastAt[name] && now - lastAt[name] < (name === 'tap' ? .04 : .12) && !force) return false;
    lastAt[name] = now;
    if (ctx.state === 'suspended') try { ctx.resume(); } catch (e) { }
    try { SOUNDS[name](ctx.currentTime + .005); } catch (e) { return false; }
    api.played.push(name); if (api.played.length > 50) api.played.shift();
    return true;
  }
  api.play = play;

  /* ---------------- the ambient bed ---------------- */
  var amb = null;
  function ambientWanted() { return mode() === 'full' && !motionOff() && !levelLow() && !D.hidden && armed; }
  function ambientBuild() {
    if (amb || !graph()) return;
    var out = ctx.createGain(); out.gain.value = .0001;
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600; lp.Q.value = .7; lp.connect(out);
    var send = ctx.createGain(); send.gain.value = .6; out.connect(master); out.connect(send); send.connect(wet);
    var oscs = [[1, 'triangle', .5], [1.5, 'sine', .35], [2, 'sine', .3], [2.25, 'sine', .12]].map(function (v, i) {
      var o = ctx.createOscillator(), g = ctx.createGain(); o.type = v[1]; o.frequency.value = R * v[0]; o.detune.value = (i - 1.5) * 4; g.gain.value = v[2]; o.connect(g); g.connect(lp); o.start(); return o;
    });
    var lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = .07; lg.gain.value = 240; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
    var air = ctx.createBufferSource(); air.buffer = noiseBuf; air.loop = true; var bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = NAME === 'nullcloud' ? 5200 : 3200; bp.Q.value = .8;
    var ag = ctx.createGain(); ag.gain.value = .05; air.connect(bp); bp.connect(ag); ag.connect(out); air.start();
    amb = { out: out, lp: lp, oscs: oscs };
  }
  /* the one answer to "is this app working right now" (0 or 1); the scene (mfx-gl.js) reads it as window.MfxBusy */
  function busyNow() {
    try {
      if (NAME === 'chat') return W.__turnLocal !== undefined && D.querySelector('.x-live,.x-thinking,.x-typing') ? 1 : 0;
      if (NAME === 'parallel') return typeof MeridianPage.need("app.busy") !== 'undefined' && MeridianPage.need("app.busy") ? 1 : 0;
      if (NAME === 'nullcloud') return typeof MeridianPage.need("app.state") !== 'undefined' && MeridianPage.need("app.state") && (MeridianPage.need("app.state").running || MeridianPage.need("app.state").fetching || MeridianPage.need("app.state").busy) ? 1 : 0;
    } catch (e) { }
    return 0;
  }
  W.MfxBusy = busyNow;
  function load() { try { return W.MfxGL && W.MfxGL.load != null ? Math.max(0, Math.min(1, W.MfxGL.load)) : .3; } catch (e) { return .3; } }
  var wasBusy = 0;
  function tick() {
    var b = busyNow();
    if (b && !wasBusy) { if (NAME === 'chat') play('think'); }
    if (!b && wasBusy) { if (NAME === 'chat') play('done'); else if (NAME === 'nullcloud') { var out = ''; try { out = typeof MeridianPage.need("app.state") !== 'undefined' && MeridianPage.need("app.state") ? MeridianPage.need("app.state").output || '' : ''; } catch (e) { } if (out) play('ready'); } }
    wasBusy = b;
    var want = ambientWanted();
    if (want) ambientBuild();
    if (amb) {
      var t = ctx.currentTime, l = NAME === 'gaming' ? load() : 0;
      var g = want ? .055 * (NAME === 'gaming' ? .55 + l * .9 : 1) : .0001;
      amb.out.gain.setTargetAtTime(g, t, want ? 1.2 : .35);
      amb.lp.frequency.setTargetAtTime((NAME === 'gaming' ? 320 + l * 1500 : 520) + b * 900, t, .6);
      if (NAME === 'gaming') amb.oscs.forEach(function (o, i) { o.detune.setTargetAtTime((i - 1.5) * 4 + l * 70, t, .8); });
      api.ambient = want ? 1 : 0;
    }
    if (master) master.gain.setTargetAtTime(vol(), ctx.currentTime, .1);
  }
  setInterval(function () { if (!D.hidden) tick(); }, 250);

  /* ---------------- first tap, touch sounds, lifecycle ---------------- */
  function arm() {
    if (mode() === 'off') return;
    if (!graph()) return;
    armed = true;
    if (ctx.state === 'suspended') try { ctx.resume(); } catch (e) { }
  }
  D.addEventListener('pointerdown', function () { arm(); }, true);
  D.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('button, a, [role="button"], summary, [data-go], [data-view], [data-more]') : null;
    if (!el) {   /* Gaming: a tap on the scene (a click, so scrolling never fires it) */
      if (NAME === 'gaming' && e.target && !(e.target.closest && e.target.closest('input, select, textarea, label, .sheet, dialog, [role="dialog"]'))) play('shock');
      return;
    }
    if (el.closest('[data-mfx-sound], [data-mdocgo]')) return;   /* the settings themselves and Doctor's Approve have their own */
    if (taps()) play('tap');
  }, true);
  D.addEventListener('keydown', arm, true);
  D.addEventListener('visibilitychange', function () {
    if (!ctx) return;
    try { if (D.hidden) ctx.suspend(); else if (mode() !== 'off' && armed) ctx.resume(); } catch (e) { }
    tick();
  });

  /* ---------------- the setting: Sound Off / Touch / Full and the volume, one family setting ---------------- */
  function setPref(k, v) {
    try { var o = JSON.parse(localStorage.getItem('m-prefs') || '{}') || {}; o[k] = v; o._t = Date.now(); localStorage.setItem('m-prefs', JSON.stringify(o)); } catch (e) { }
    Array.prototype.forEach.call(D.querySelectorAll('[data-mfx-sound="' + k + '"] button'), function (b) { b.classList.toggle('on', b.getAttribute('data-v') === v); b.setAttribute('aria-pressed', b.getAttribute('data-v') === v ? 'true' : 'false'); });
    if (k === 'sound' && v !== 'off') { arm(); play('approve', true); }
    if (k === 'taps' && v === 'on') { arm(); play('tap', true); }
    if (k === 'vol') { tick(); play('approve', true); }
    if (k === 'sound' && v === 'off' && ctx) try { ctx.suspend(); } catch (e) { }
    tick();
  }
  function seg(k, opts, cur, label) {
    return '<div class="mfx-lvl" role="group" aria-label="' + label + '" data-mfx-sound="' + k + '">' + opts.map(function (o) {
      return '<button type="button" data-v="' + o[0] + '" aria-pressed="' + (o[0] === cur ? 'true' : 'false') + '"' + (o[0] === cur ? ' class="on"' : '') + '>' + o[1] + '</button>';
    }).join('') + '</div>';
  }
  api.html = function () {
    var p = prefs();
    return seg('sound', [['off', 'Off'], ['events', 'Events'], ['full', 'Full']], mode(), 'Sound')
      + seg('taps', [['off', 'Taps off'], ['on', 'Taps on']], p.taps === 'on' ? 'on' : 'off', 'Tap clicks')
      + seg('vol', [['low', 'Low'], ['mid', 'Mid'], ['high', 'High']], VOL[p.vol] ? p.vol : 'mid', 'Volume');
  };
  api.mode = mode; api.taps = taps; api.set = setPref; api.tick = tick; api.arm = arm;
  D.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-mfx-sound] button[data-v]') : null; if (!b) return;
    setPref(b.parentNode.getAttribute('data-mfx-sound'), b.getAttribute('data-v'));
  });
  W.addEventListener('storage', function (e) { if (e.key === 'm-prefs') tick(); });
})();
