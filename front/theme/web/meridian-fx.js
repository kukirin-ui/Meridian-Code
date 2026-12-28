/* Meridian FX 4: the shared look of Chat, Gaming, Parallel and NullCloud, each with its own space scene.
   - One family settings store (m-prefs). Every app reads and writes it; a change in one app shows in all of them,
     live, without a restart. Accent and theme always come from the user's settings, never forced.
   - Background: an 11-dimensional cross-polytope (22 vertices, 220 edges) turning through 8 planes at once,
     projected 11D -> 3D -> 2D, with "quantum" particles that travel the edges and tunnel between vertices.
     Canvas 2D, at most 60 frames a second, nothing drawn while the app is hidden, one still frame with Motion off.
   - Blur zoom: a screen you open zooms in out of a blur, a screen you leave zooms out. Sheets open the same way.
   - Background polling of the apps is held while the app is not on screen (saves CPU and battery).
   - Shared heartbeat (localStorage "mfx-state"): what one app is doing (thinking, loading, hot) shows in all. */
(function () {
  'use strict';
  if (window.__mfx) return; window.__mfx = 3;
  var W = window, D = document, R = D.documentElement;
  var path = (location.href || '').toLowerCase();
  var NAME = window.MERIDIAN_APP || (/www_gaming/.test(path) ? 'gaming' : /www_parallel/.test(path) ? 'parallel' : /www_nullcloud/.test(path) ? 'nullcloud' : 'chat');
  var HOME_ACC = 'meridian';   /* every app starts in the Meridian colour */

  /* ================= 1. family settings ================= */
  var PAL = {   /* dark, dark2, light; the family's colours in the order the settings show them */
    meridian: ['#48d8ff', '#b45cff', '#6d28d9'], mint: ['#34d399', '#a7f3d0', '#0f766e'], amber: ['#c4a46a', '#e4d2ae', '#8a6a3e'],
    violet: ['#a78bfa', '#ddd6fe', '#6d28d9'], rose: ['#fb7185', '#fecdd3', '#be123c'], copper: ['#E07A3D', '#F6C7A1', '#C2410C'],
    bronze: ['#8C5B2E', '#B9864F', '#5c3d1e']
  };
  var LEGACY = { 'm-theme': 'theme', 'm-accent': 'accent', 'm-motion': 'motion', 'm-haptics': 'haptics', 'm-lang': 'lang', 'm-refresh': 'refresh', 'm-notices': 'notices' };
  var KEYS = ['theme', 'accent', 'motion', 'haptics', 'lang', 'refresh', 'notices'];
  var SP = W.Storage && Storage.prototype, rawSet = SP && SP.setItem, rawGet = SP && SP.getItem;
  function lsGet(k) { try { return rawGet.call(localStorage, k); } catch (e) { return null; } }
  function lsSet(k, v) { try { rawSet.call(localStorage, k, v); } catch (e) { } }
  function normMotion(v) { v = String(v == null ? '' : v); return v === 'on' ? 'full' : v === 'off' ? 'reduce' : (v === 'full' || v === 'reduce' || v === 'system') ? v : 'system'; }
  function readPrefs() { var o = null; try { o = JSON.parse(lsGet('m-prefs') || 'null'); } catch (e) { o = null; } return o && typeof o === 'object' ? o : {}; }
  function legacyOut(o) {
    if (o.theme) lsSet('m-theme', String(o.theme));
    if (o.accent && PAL[o.accent]) lsSet('m-accent', String(o.accent));
    if (o.motion) lsSet('m-motion', normMotion(o.motion));
    if (o.haptics !== undefined) lsSet('m-haptics', o.haptics === true || o.haptics === 'true' || o.haptics === '1' ? '1' : '0');
    if (o.lang) lsSet('m-lang', String(o.lang));
    if (o.refresh) lsSet('m-refresh', String(o.refresh));
    if (o.notices !== undefined) lsSet('m-notices', o.notices === true || o.notices === 'true' || o.notices === '1' ? '1' : '0');
  }
  /* first run of 2.2: build m-prefs from what the apps stored before, then keep both forms identical */
  (function reconcile() {
    var o = readPrefs(), ch = false;
    for (var lk in LEGACY) { var v = lsGet(lk), k = LEGACY[lk]; if (v != null && o[k] === undefined) { o[k] = (k === 'haptics' || k === 'notices') ? v === '1' : v; ch = true; } }
    if (o.motion !== undefined && o.motion !== normMotion(o.motion)) { o.motion = normMotion(o.motion); ch = true; }
    if (o.accent !== undefined && !PAL[o.accent]) { delete o.accent; ch = true; }
    if (ch) { o._t = Date.now(); lsSet('m-prefs', JSON.stringify(o)); }
    legacyOut(o);
  })();
  /* 2.4.4: one start size for the whole family, the smaller one (0.8). Saved pinch sizes are reset once;
     a pinch in any app then sets the size for all of them. */
  (function sizeOnce() {
    if (lsGet('mfx-size-v244')) return;
    try {
      var kill = [];
      for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (/^m-fs-zoom-|^m-zoom-/.test(k)) kill.push(k); }
      kill.forEach(function (k) { localStorage.removeItem(k); });
      var o = readPrefs(); o.uiScale = 0.8; lsSet('m-prefs', JSON.stringify(o));
    } catch (e) { }
    lsSet('mfx-size-v244', '1');
  })();
  var FS_APPS = ['chat', 'gaming', 'parallel', 'nullcloud', 'app'];
  /* every write to either form updates the other */
  if (SP) SP.setItem = function (k, v) {
    rawSet.call(this, k, v);
    if (this !== W.localStorage) return;
    if (/^m-fs-zoom-/.test(k)) { for (var z = 0; z < FS_APPS.length; z++) rawSet.call(this, 'm-fs-zoom-' + FS_APPS[z], v); return; }
    if (k === 'm-prefs') {
      var o = null; try { o = JSON.parse(v); } catch (e) { }
      if (o && typeof o === 'object') {
        var fix = false;
        if (o.motion !== undefined && o.motion !== normMotion(o.motion)) { o.motion = normMotion(o.motion); fix = true; }
        if (o.accent !== undefined && !PAL[o.accent]) { var keep = readPrefsStable.accent; if (keep) o.accent = keep; else delete o.accent; fix = true; }
        o._t = Date.now(); rawSet.call(this, 'm-prefs', JSON.stringify(o)); legacyOut(o); readPrefsStable = o;
      }
      prefsChanged();
    } else if (LEGACY[k]) {
      var p = readPrefs(), key = LEGACY[k], val = (key === 'haptics' || key === 'notices') ? v === '1' : key === 'motion' ? normMotion(v) : v;
      if (key === 'accent' && !PAL[val]) return;
      if (String(p[key]) !== String(val)) { p[key] = val; p._t = Date.now(); rawSet.call(this, 'm-prefs', JSON.stringify(p)); readPrefsStable = p; prefsChanged(); }
    }
  };
  var readPrefsStable = readPrefs();
  /* One look and feel in all five apps: what the owner changes in one goes to Core's copy (only what he changed), and every app
     takes the newest when it is opened, comes back, or another app says something changed (FamilyPrefs Link: pull). This is
     the only place that reads or writes it. It had been switched off since the five apps were one: each kept its own, so
     Gaming stood still with Motion Off while the others moved (S26, 28 December). The accent stays each app's own. */
  var FAM = ['theme', 'lang', 'motion', 'haptics', 'notices', 'refresh', 'lights', 'level', 'showcase'];
  function famNorm(k, v) { return k === 'motion' ? (v === false || v === 'false' ? 'system' : normMotion(v)) : k === 'haptics' || k === 'notices' ? v === true || v === 'true' || v === '1' : String(v); }
  function famShared(p) { var o = {}; FAM.forEach(function (k) { if (p[k] !== undefined) o[k] = famNorm(k, p[k]); }); return o; }
  function famPut(o) { var L = W.MeridianFamily; if (!L || typeof L.put !== 'function' || !Object.keys(o).length) return; try { L.put(JSON.stringify(o)); } catch (e) { } }
  function famPull() {
    var L = W.MeridianFamily, s = null; if (!L || typeof L.get !== 'function') return;
    try { s = JSON.parse(L.get() || 'null'); } catch (e) { s = null; } if (!s) return;
    var p = readPrefs(), ch = false;
    FAM.forEach(function (k) { if (s[k] === undefined) return; var v = famNorm(k, s[k]); if (p[k] !== undefined && String(famNorm(k, p[k])) === String(v)) return; p[k] = v; ch = true; });
    if (ch) { p._t = Date.now(); lsSet('m-prefs', JSON.stringify(p)); legacyOut(p); readPrefsStable = p; famSeen = famShared(p); adoptExternal(); lightsNow(p); }
    try { W.dispatchEvent(new CustomEvent('meridian-family', { detail: s })); } catch (e) { }   /* what is not look and feel (vpnOnly) */
  }
  var famSeen = famShared(readPrefs());
  function famPush() { var now = famShared(readPrefs()), o = {}; Object.keys(now).forEach(function (k) { if (String(now[k]) !== String(famSeen[k])) o[k] = now[k]; }); famSeen = now; famPut(o); }
  W.mfxFamilyPut = famPut;
  W.mFamilyPrefsPull = famPull;
  /* the one light: its own switch. Motion is about tilt and moving backgrounds; it no longer puts the light out */
  function lightsNow(p) { if (R && R.setAttribute) R.setAttribute('data-mlights', (p || readPrefs()).lights === 'off' ? 'off' : 'on'); }
  lightsNow();
  W.mfxPrefs = function () { return readPrefs(); };
  W.mfxSetPref = function (k, v) { var p = readPrefs(); p[k] = v; localStorage.setItem('m-prefs', JSON.stringify(p)); };

  function themeNow(p) {
    var th = (p || readPrefs()).theme || 'oled';
    if (th === 'system') th = (W.matchMedia && matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : 'dark';
    return th === 'light' || th === 'dark' ? th : 'oled';
  }
  function motionNow(p) {
    /* 2.5.0: On = full, System = light (the scene drifts slowly, no tilt; still when Android's "Remove animations" is on),
       Off = still and centred */
    var m = normMotion((p || readPrefs()).motion);
    if (m === 'system') m = W.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduce' : 'light';
    return m;
  }
  function accentNow(p) { var a = (p || readPrefs()).accent; return PAL[a] ? a : HOME_ACC; }

  /* apply a change made in another app to this one, live */
  var lastSeen = JSON.stringify(pick(readPrefs()));
  function pick(o) { var r = {}; KEYS.forEach(function (k) { if (o[k] !== undefined) r[k] = o[k]; }); return r; }
  function adoptExternal() {
    var p = readPrefs(), snap = JSON.stringify(pick(p));
    try { if (typeof MeridianPage.need("app.prefs") !== 'undefined' && MeridianPage.need("app.prefs") && p.level) MeridianPage.need("app.prefs").level = p.level; } catch (e) { }   /* the motion level: an app that saves its whole prefs keeps the newest */
    if (snap === lastSeen) return; lastSeen = snap;
    try {
      if (typeof MeridianPage.need("app.prefs") === 'undefined' || !MeridianPage.need("app.prefs")) { look(); return; }
      var changed = [];
      KEYS.forEach(function (k) {
        if (p[k] === undefined) return;
        var v = p[k];
        if (k === 'motion' && NAME === 'chat') v = v === 'full' ? 'on' : v === 'reduce' ? 'off' : v;
        if (String(MeridianPage.need("app.prefs")[k]) !== String(v)) changed.push([k, v]);
      });
      if (!changed.length) { look(); return; }
      if (typeof MeridianPage.need("app.applyPref") === 'function') {                                                  /* Gaming, Parallel: applied, not sent back */
        changed.forEach(function (c) { MeridianPage.need("app.applyPref")(c[0], (c[0] === 'haptics' || c[0] === 'notices') ? String(c[1]) : c[1], true); });
      } else {
        changed.forEach(function (c) { MeridianPage.need("app.prefs")[c[0]] = c[1]; });
        if (typeof MeridianPage.need("app.applySkin") === 'function') MeridianPage.need("app.applySkin")();                                     /* NullCloud */
        if (typeof MeridianPage.need("app.applyChrome") === 'function') MeridianPage.need("app.applyChrome")();                                 /* Chat */
        if (typeof MeridianPage.need("app.render") === 'function') MeridianPage.need("app.render")(); else if (typeof paint === 'function') paint();
      }
    } catch (e) { }
    look();
  }
  function prefsChanged() { lastSeen = JSON.stringify(pick(readPrefs())); famPush(); lightsNow(); setTimeout(look, 0); }
  W.addEventListener('storage', function (e) { if (e.key === 'm-prefs' || LEGACY[e.key]) adoptExternal(); if (e.key === 'mfx-state') beat(true); });

  /* ================= 2. look (no forced accent, no forced text colours) ================= */
  var css = [
    'html,html[data-family="chat"],html[data-family="chat"][data-theme]{background:var(--mfx-base,#000)!important}',
    'body,html[data-family="chat"] body,html[data-family="chat"][data-theme] body{background:transparent!important}',
    ':root{--bg:transparent!important}',
    'html[data-family="chat"]{--x-bg:transparent!important}',
    /* dark themes: surfaces become dark glass so the field shows between them; light theme keeps its own surfaces */
    'html.mfx-dark{--win:rgba(6,7,10,.40)!important;--plate:rgba(9,10,14,.62)!important;--card:rgba(10,11,15,.70)!important;--paper:rgba(10,11,15,.70)!important;',
    ' --chip:rgba(18,19,24,.72)!important;--top:rgba(5,6,9,.78)!important;--header:rgba(4,5,8,.72)!important;--navbg:rgba(4,5,8,.82)!important;',
    ' --field:rgba(0,0,0,.55)!important;--termbg:rgba(0,0,0,.70)!important}',
    'html.mfx-dark[data-family="chat"]{--x-glass:rgba(12,13,18,.72)!important;--x-glass2:rgba(9,10,14,.94)!important}',
    'html.mfx-dark .plate,html.mfx-dark .card,html.mfx-dark .x-card,html.mfx-dark .x-stat{box-shadow:inset 0 1px 0 rgba(255,255,255,.06),0 8px 30px rgba(0,0,0,.35)}',
    /* Chat: its own orb glare is off, the field is the background */
    '.x-bg .x-orb{display:none!important}',
    /* Chat: the aurora is the background now, the old orb would sit on top of it */
    '.x-orbbig{visibility:hidden!important}',
    '#mfx-field{position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:-1;pointer-events:none;contain:strict}',
    '#mfx-veil{position:fixed;inset:0;z-index:-1;pointer-events:none;background:radial-gradient(120% 80% at 50% 38%,transparent 40%,rgba(0,0,0,.55))}',
    'html.mfx-light #mfx-veil{background:radial-gradient(120% 80% at 50% 38%,transparent 50%,rgba(255,255,255,.5))}',
    'html.mfx-calm.mfx-dark #mfx-veil{background:radial-gradient(75% 50% at 50% 44%,rgba(0,0,0,.45),rgba(0,0,0,.15) 65%,rgba(0,0,0,.5))}',
    'html.mfx-calm.mfx-light #mfx-veil{background:radial-gradient(75% 50% at 50% 44%,rgba(238,240,247,.6),rgba(238,240,247,.2) 65%,transparent)}',
    /* 2.5.1: over a living picture the motif is the focus: an even, lighter veil, darker only at the edges */
    'html.mfx-photo.mfx-dark #mfx-veil{background:radial-gradient(90% 62% at 50% 40%,rgba(0,0,0,.1),rgba(0,0,0,.2) 70%,rgba(0,0,0,.45))}',
    '.mfx-lvl{display:flex;gap:6px;margin-top:8px}.mfx-lvl button{flex:1;min-height:40px;border-radius:10px;border:1px solid rgba(127,127,127,.35);background:transparent;color:inherit;font:inherit;font-size:13px}',
    '.mfx-lvl button.on{border-color:var(--mfx-a,#a78bfa);background:color-mix(in srgb,var(--mfx-a,#a78bfa) 22%,transparent)}',
    'button:active,[role=button]:active{transform:scale(.97);transition:transform .08s}',
    'html[data-mfx-motion="reduce"] button:active{transform:none}',
    /* 2.3.2: every app starts at Gaming's text size (14 px base); NullCloud and Chat used 16 px */
    'html[data-family="nullcloud"],html[data-family="nullcloud"] body{font-size:15px!important}',
    'html[data-family="chat"]{font-size:calc(14px * var(--ui, 1))!important}html[data-family="chat"] body{font-size:1rem!important}',
    /* Parallel: the old scanning line is gone (the station is the background now) */
    '.ambient-scan{display:none!important}'
  ].join('\n');
  var st = D.createElement('style'); st.id = 'mfx-style'; st.textContent = css;
  (D.head || R).appendChild(st);

  var col = { a: '#a78bfa', b: '#ddd6fe', light: false, motion: 'full' };
  function look() {
    var p = readPrefs(), th = themeNow(p), ac = accentNow(p), pal = PAL[ac];
    col.light = th === 'light'; col.motion = motionNow(p);
    col.a = col.light ? pal[2] : pal[0]; col.b = col.light ? pal[2] : pal[1];
    R.style.setProperty('--mfx-base', NAME === 'chat' ? (th === 'light' ? '#eef0f7' : th === 'dark' ? '#0d0f16' : '#05060a') : th === 'light' ? '#f4f1ea' : th === 'dark' ? '#0b0d12' : '#000');
    R.classList.toggle('mfx-dark', !col.light); R.classList.toggle('mfx-light', col.light);
    R.style.setProperty('--mfx-a', col.a); R.style.setProperty('--mfx-b', col.b);
    R.classList.toggle('mfx-calm', NAME === 'chat');
    R.setAttribute('data-mfx-motion', col.motion);
    if (W.MfxMotion) W.MfxMotion.refresh();
    if (NAME === 'chat') {
      /* Chat has no accent picker: it follows the family accent */
      R.style.setProperty('--x-a', col.a); R.style.setProperty('--x-b', col.b);
      R.style.setProperty('--x-me1', hexA(col.a, .26)); R.style.setProperty('--x-me2', hexA(col.b, .10));
    }
    field.restyle();
  }
  function hexA(h, a) { var n = parseInt(String(h).slice(1), 16); return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')'; }

  /* ================= 3. the scenes: one living space per app, moved by the phone ================= */
  /* Chat: an aurora (soft curtains of light that breathe). Gaming: hyperspace warp (speed = load).
     NullCloud: a dark nebula that condenses data. Parallel: a ring station whose modules are its tools.
     Canvas 2D, at most 60 frames a second, nothing drawn while hidden, one still centred frame with Motion Off. */
  var field = (function () {
    var cv = null, cx = null, w = 0, h = 0, run = false, raf = 0, last = 0, t = 0, speed = 1, bright = 1, tint = null, boost = 0;
    var TX = 0, TY = 0, tx = 0, ty = 0, g0 = null, b0 = null;
    function rnd(a, b) { return a + Math.random() * (b - a); }
    function A(c, a) { return hexA(c, Math.max(0, Math.min(1, a))); }
    var spriteCache = {};
    function sprite(c) {
      if (spriteCache[c]) return spriteCache[c];
      var s = D.createElement('canvas'); s.width = s.height = 32; var g = s.getContext('2d');
      var gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.2, A(c, .9)); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 32, 32); spriteCache[c] = s; return s;
    }
    function dot(c, x, y, r, a) { if (a <= 0.004) return; cx.globalAlpha = Math.min(1, a); cx.drawImage(sprite(c), x - r, y - r, r * 2, r * 2); }

    /* ---------- gyroscope: neutral follows how you hold the phone, big even movement in every direction ---------- */
    /* phone movement: the shared motion engine (relative to how you hold the phone, see motion.js) */

    /* ---------- shared star field ---------- */
    var STARS = [];
    for (var i = 0; i < 140; i++) STARS.push({ x: Math.random(), y: Math.random(), z: rnd(.2, 1), s: Math.random() < .88 ? 1 : 1.7, p: Math.random() * 6.3 });
    function stars(px, py, lens) {
      var L = col.light;
      cx.fillStyle = L ? A(col.a, .5) : '#fff';
      for (var i = 0; i < STARS.length; i++) {
        var s = STARS[i], x = (s.x + px * s.z * .05 + 1) % 1 * w, y = (s.y + py * s.z * .05 + 1) % 1 * h;
        if (lens) { var dx = x - lens.x, dy = y - lens.y, r = Math.sqrt(dx * dx + dy * dy) + .01; if (r < lens.R * .98) continue; var k = 1 + lens.R * lens.R / (r * r) * 1.4; x = lens.x + dx * k; y = lens.y + dy * k; }
        cx.globalAlpha = (L ? .35 : .65) * s.z * (.45 + .55 * Math.abs(Math.sin(t * .8 + s.p)));
        cx.fillRect(x, y, s.s, s.s);
      }
      cx.globalAlpha = 1;
    }

    /* ---------- Chat: aurora (2026-12-13, replaces the black hole) ----------
       Three soft curtains of light in the accent colours drift across the upper screen and breathe slowly; no bright line,
       no hard centre, so nothing stabs the eye. The phone's tilt moves them gently; a touch (Showcase) lets sparks rise. */
    var FALL = [], AUR = 0;
    var CURT = [{ y: .22, f: 2.1, p: 0, sp: .21, c: 'a' }, { y: .31, f: 1.5, p: 2.1, sp: -.15, c: 'b' }, { y: .40, f: 2.7, p: 4.2, sp: .11, c: 'a' }];
    function aurora(dt) {
      var L = col.light;
      stars(tx, ty);
      if (dt) AUR += dt * speed * (1 + boost);
      var breath = .62 + .38 * Math.sin(AUR * .55);
      cx.globalCompositeOperation = L ? 'source-over' : 'lighter';
      for (var k = 0; k < CURT.length; k++) {
        var c = CURT[k], colr = c.c === 'a' ? col.a : col.b, step = Math.max(7, w / 64);
        for (var x = -step * 4; x < w + step * 4; x += step) {
          var u = x / w, wave = Math.sin(u * 6.283 * c.f / 2 + AUR * c.sp * 6 + c.p) * (.6 + .4 * Math.sin(AUR * .23 + k));
          var y = h * (c.y + ty * .04) + wave * h * .05 + tx * h * .02 * (u - .5);
          var ht = h * (.09 + .06 * (.5 + .5 * Math.sin(u * 7 + AUR * .6 + c.p))), fade = Math.sin(Math.max(0, Math.min(1, u)) * 3.1416);
          var a0 = (L ? .035 : .05) * bright * breath * (.3 + .7 * fade) * (.6 + .4 * Math.sin(u * 13 + AUR * 1.3 + c.p * 2));
          /* a curtain: brightest at its lower edge, rays fading upward */
          for (var j = 0; j < 5; j++) dot(colr, x, y - ht * j * .25, step * (5.5 - j * .6), a0 * (1 - j * .17));
        }
      }
      /* what you touch sends sparks up into the light */
      for (var i = FALL.length - 1; i >= 0; i--) {
        var f = FALL[i];
        if (dt) { f.vy -= .05 * dt * 60; f.x += f.vx * dt * 60; f.y += f.vy * dt * 60; f.vx *= .98; f.life -= dt; }
        if (f.life < 0 || f.y < 0) { FALL.splice(i, 1); continue; }
        dot(f.c, f.x, f.y, 2.6, Math.min(.8, f.life / 3));
      }
      cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over';
    }

    /* ---------- Gaming: hyperspace warp ---------- */
    var WARP = [];
    for (i = 0; i < 360; i++) WARP.push({ x: rnd(-1, 1), y: rnd(-1, 1), z: Math.random(), pz: 0 });
    var load = .3;
    function warp(dt) {
      var L = col.light, S = Math.max(w, h), VX = w * .5 - tx * w * .3, VY = h * .45 - ty * h * .22;
      var hotC = tint === '#ff4a1f' || R.getAttribute('data-mfx') === 'hot';
      var v = (.18 + load * .9) * speed * (1 + boost * 8);
      cx.globalCompositeOperation = L ? 'source-over' : 'lighter';
      /* hyperspace rings */
      for (var r = 0; r < 6; r++) {
        var z = (((r / 6) - t * v * .35) % 1 + 1) % 1, sc = .08 / Math.max(.03, z);
        cx.beginPath(); cx.ellipse(VX, VY, S * sc * .3, S * sc * .3 * (h > w ? 1.15 : .8), 0, 0, 6.2832);
        cx.strokeStyle = A(hotC ? '#ff6a3d' : col.a, (L ? .08 : .06) * (1 - z) * bright); cx.lineWidth = 1 + (1 - z) * 2; cx.stroke();
      }
      cx.lineCap = 'round';
      for (var i = 0; i < WARP.length; i++) {
        var s = WARP[i]; var oz = s.z;
        if (dt) s.z -= dt * v; if (s.z <= .02) { s.x = rnd(-1, 1); s.y = rnd(-1, 1); s.z = 1; oz = 1; }
        var k = .5 / s.z, k0 = .5 / Math.min(1, oz + dt * v * (3 + boost * 6));
        var x = VX + s.x * S * k * .5, y = VY + s.y * S * k * .5, x0 = VX + s.x * S * k0 * .5, y0 = VY + s.y * S * k0 * .5;
        if (x < -20 || x > w + 20 || y < -20 || y > h + 20) continue;
        var a = Math.min(1, (1 - s.z) * 1.3) * bright * (L ? .45 : .6);
        cx.strokeStyle = A(hotC ? (i % 3 ? '#ff6a3d' : '#ffd0a0') : (i % 4 ? col.a : '#ffffff'), a);
        cx.lineWidth = .6 + (1 - s.z) * 1.8; cx.beginPath(); cx.moveTo(x0, y0); cx.lineTo(x, y); cx.stroke();
      }
      /* the core of the jump */
      var cg = cx.createRadialGradient(VX, VY, 0, VX, VY, S * .18);
      cg.addColorStop(0, A(hotC ? '#ff8a5a' : col.b, (L ? .12 : .16) * bright * (1 + boost))); cg.addColorStop(1, 'rgba(0,0,0,0)');
      cx.fillStyle = cg; cx.fillRect(VX - S * .2, VY - S * .2, S * .4, S * .4);
      cx.globalCompositeOperation = 'source-over';
    }
    function readLoad() {   /* CPU speed share: Core's clock reading (MeridianTelemetry), whatever Core reads already; nothing is read here */
      try {
        var T = W.MeridianTelemetry; if (!T || !T.fresh()) return;
        var cur = 0, max = 0;
        T.clocks().cpu.forEach(function (c) { var n = (c.ids || []).length || 1; cur += (c.now || 0) * n; max += (c.hw || 0) * n; });
        if (max > 0) load += (Math.min(1, cur / max) - load) * .5;
      } catch (e) { }
    }

    /* ---------- NullCloud: a cloud of particles (offline, private: a small universe of its own) ----------
       about 420 soft points in a 3D cloud, centred, turning slowly and breathing; data streams in while it reads.
       Drawn live, no pictures, so it stays sharp at any size. */
    var CLOUD = [], STREAM = [];
    (function () {
      for (var i = 0; i < 420; i++) {
        var u = Math.random() * 2 - 1, a = Math.random() * 6.283, r = Math.pow(Math.random(), .55) * (.55 + .45 * Math.random());
        var sq = Math.sqrt(1 - u * u);
        CLOUD.push({ x: sq * Math.cos(a) * r, y: u * r * .82, z: sq * Math.sin(a) * r, p: Math.random() * 6.3, s: Math.random() < .12 ? 1.8 : 1 });
      }
    })();
    function nebula(dt) {
      var L = col.light, S = Math.min(w, h), CX = w * .5 + tx * w * .12, CY = h * .5 + ty * h * .1, R0 = S * .44 * (1 + .03 * Math.sin(t * .9));
      stars(tx * .6, ty * .6);
      var busyNC = false; try { busyNC = typeof MeridianPage.need("app.state") !== 'undefined' && MeridianPage.need("app.state") && (MeridianPage.need("app.state").running || MeridianPage.need("app.state").fetching || MeridianPage.need("app.state").busy); } catch (e) { }
      var yaw = t * .12 + tx * .9, pitch = .35 + ty * .6, cyw = Math.cos(yaw), syw = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      cx.globalCompositeOperation = L ? 'source-over' : 'lighter';
      /* soft core glow */
      var cg = cx.createRadialGradient(CX, CY, 0, CX, CY, R0 * 1.2);
      cg.addColorStop(0, A(col.b, (L ? .08 : .14) * bright * (busyNC ? 1.6 : 1))); cg.addColorStop(.5, A(col.a, (L ? .04 : .06) * bright)); cg.addColorStop(1, 'rgba(0,0,0,0)');
      cx.fillStyle = cg; cx.fillRect(CX - R0 * 1.2, CY - R0 * 1.2, R0 * 2.4, R0 * 2.4);
      for (var i = 0; i < CLOUD.length; i++) {
        var c = CLOUD[i], wob = 1 + .06 * Math.sin(t * 1.3 + c.p);
        var x = c.x * wob, y = c.y * wob, z = c.z * wob;
        var x1 = x * cyw + z * syw, z1 = -x * syw + z * cyw, y1 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
        var k = 1 / (1.6 - z2 * .6), px = CX + x1 * R0 * k * 1.5, py = CY + y1 * R0 * k * 1.5;
        var near = (z2 + 1) * .5;
        dot(i % 4 ? col.a : (i % 3 ? col.b : '#ffffff'), px, py, (1.6 + near * 2.8) * c.s * k, (L ? .3 : .42) * bright * (.25 + .75 * near) * (.5 + .5 * Math.abs(Math.sin(t * .8 + c.p))));
      }
      /* reading: a stream of data falls into the cloud from the top */
      if (dt && (busyNC || boost > 0) && STREAM.length < 60) for (var n = 0; n < (busyNC ? 3 : 1); n++) STREAM.push({ x: Math.random() * w, y: -10, v: rnd(120, 260) });
      for (var k2 = STREAM.length - 1; k2 >= 0; k2--) {
        var d = STREAM[k2];
        if (dt) { var dx = CX - d.x, dy = CY - d.y, dd = Math.sqrt(dx * dx + dy * dy) || 1; d.x += dx / dd * d.v * dt; d.y += dy / dd * d.v * dt; if (dd < R0 * .3) { STREAM.splice(k2, 1); continue; } }
        dot('#ffffff', d.x, d.y, 2.2, .6 * bright);
      }
      cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over';
    }

    /* ---------- Parallel: ring station, modules = its tools ---------- */
    var MODS = ['BUILD', 'PLAN', 'CONSOLE', 'FILES', 'SCHEDULER', 'FIX'], SHIPS = [];
    for (i = 0; i < 7; i++) SHIPS.push({ a: i % 6, b: (i * 2 + 1) % 6, f: Math.random(), v: rnd(.12, .3) });
    var beam = 0;
    function station(dt) {
      var L = col.light, S = Math.min(w, h), CX = w * .5 + tx * w * .14, CY = h * .5 + ty * h * .1;
      stars(tx * .8, ty * .8);
      var pitch = 1.0 + ty * .35, yaw = t * .09 * speed + tx * .6, R1 = S * .44;
      var cp = Math.cos(pitch), sp = Math.sin(pitch);
      function P(a, r, z) {   /* point on the ring plane -> screen */
        var x = Math.cos(a + yaw) * r, y0 = Math.sin(a + yaw) * r, zz = z || 0;
        var y = y0 * cp - zz * sp, d = y0 * sp + zz * cp, k = 1 / (1 + d / (S * 1.6));
        return { x: CX + x * k, y: CY + y * k, k: k, d: d };
      }
      cx.globalCompositeOperation = L ? 'source-over' : 'lighter';
      /* blueprint floor */
      cx.lineWidth = .7;
      for (var gi = -6; gi <= 6; gi++) {
        var p1 = P(Math.atan2(gi, -8), Math.sqrt(gi * gi + 64) * S * .09, -S * .25), p2 = P(Math.atan2(gi, 8), Math.sqrt(gi * gi + 64) * S * .09, -S * .25);
        cx.strokeStyle = A(col.a, (L ? .06 : .05) * bright); cx.beginPath(); cx.moveTo(p1.x, p1.y); cx.lineTo(p2.x, p2.y); cx.stroke();
        var q1 = P(Math.atan2(-8, gi), Math.sqrt(gi * gi + 64) * S * .09, -S * .25), q2 = P(Math.atan2(8, gi), Math.sqrt(gi * gi + 64) * S * .09, -S * .25);
        cx.beginPath(); cx.moveTo(q1.x, q1.y); cx.lineTo(q2.x, q2.y); cx.stroke();
      }
      /* the ring (two rails) and spokes */
      for (var rail = 0; rail < 2; rail++) {
        cx.beginPath();
        for (var k = 0; k <= 72; k++) { var q = P(k / 72 * 6.2832, R1 * (rail ? 1 : .92)); if (k) cx.lineTo(q.x, q.y); else cx.moveTo(q.x, q.y); }
        cx.strokeStyle = A(col.a, (L ? .35 : .3) * bright); cx.lineWidth = 1.1; cx.stroke();
      }
      var hub = P(0, 0);
      var mods = MODS.map(function (n, i) { return P(i / MODS.length * 6.2832, R1 * .96); });
      mods.forEach(function (m) { cx.strokeStyle = A(col.b, (L ? .18 : .14) * bright); cx.lineWidth = .8; cx.beginPath(); cx.moveTo(hub.x, hub.y); cx.lineTo(m.x, m.y); cx.stroke(); });
      dot('#ffffff', hub.x, hub.y, S * .05, (L ? .25 : .35) * bright);
      /* modules: small lit boxes with their names */
      cx.font = '600 ' + Math.round(S * .022) + 'px system-ui,sans-serif'; cx.textAlign = 'center';
      mods.forEach(function (m, i) {
        var s2 = S * .04 * m.k, front = m.d < 0;
        cx.strokeStyle = A(i === 2 && beam > 0 ? '#ffffff' : col.a, (front ? .55 : .25) * bright); cx.lineWidth = 1.2;
        cx.strokeRect(m.x - s2, m.y - s2 * .6, s2 * 2, s2 * 1.2);
        dot(col.a, m.x, m.y, s2 * 1.6, (front ? .35 : .15) * bright);
        cx.globalAlpha = (L ? .35 : .28) * (front ? 1 : .5); cx.fillStyle = L ? '#222' : '#e8eefc';
        cx.fillText(MODS[i], m.x, m.y + s2 * 2.4); cx.globalAlpha = 1;
      });
      /* shuttles carrying jobs between modules */
      for (var j = 0; j < SHIPS.length; j++) {
        var sh = SHIPS[j]; if (dt) { sh.f += dt * sh.v * speed; if (sh.f >= 1) { sh.a = sh.b; sh.b = (sh.b + 1 + (Math.random() * 4 | 0)) % 6; sh.f = 0; } }
        var a2 = mods[sh.a], b2 = mods[sh.b], e = sh.f * sh.f * (3 - 2 * sh.f);
        var mx = (a2.x + b2.x) / 2 + (hub.x - (a2.x + b2.x) / 2) * .5, my = (a2.y + b2.y) / 2 + (hub.y - (a2.y + b2.y) / 2) * .5;
        var x = (1 - e) * (1 - e) * a2.x + 2 * (1 - e) * e * mx + e * e * b2.x, y = (1 - e) * (1 - e) * a2.y + 2 * (1 - e) * e * my + e * e * b2.y;
        dot('#ffffff', x, y, 3, .7 * bright);
      }
      /* a command runs: the console module fires a beam to the core */
      var runningCmd = false; try { runningCmd = typeof MeridianPage.need("app.busy") !== 'undefined' && !!MeridianPage.need("app.busy"); } catch (e2) { }
      if (runningCmd) beam = 1; else if (dt) beam = Math.max(0, beam - dt * .8);
      if (beam > 0) { cx.strokeStyle = A('#ffffff', beam * .6 * (.6 + .4 * Math.sin(t * 20))); cx.lineWidth = 2; cx.beginPath(); cx.moveTo(mods[2].x, mods[2].y); cx.lineTo(hub.x, hub.y); cx.stroke(); }
      cx.globalCompositeOperation = 'source-over';
    }

    var SCENE = { chat: aurora, gaming: warp, nullcloud: nebula, parallel: station }[NAME];
    function draw(dt) {
      if (!cx) return;
      t += dt * speed * (col.motion === 'light' ? .4 : 1);
      if (dt && boost > 0) boost = Math.max(0, boost - dt * 1.4);
      var tilt = col.motion === 'full', k = tilt ? .12 : 0;
      var mv = W.MfxMotion ? W.MfxMotion.get() : { x: 0, y: 0 }; TX = mv.x; TY = mv.y;
      tx += ((tilt ? TX : 0) - tx) * (k || 1); ty += ((tilt ? TY : 0) - ty) * (k || 1);
      cx.globalCompositeOperation = 'destination-out';
      cx.fillStyle = !dt || col.motion === 'reduce' ? 'rgba(0,0,0,1)' : NAME === 'gaming' ? 'rgba(0,0,0,.5)' : 'rgba(0,0,0,.38)';
      cx.fillRect(0, 0, w, h);
      cx.globalCompositeOperation = 'source-over';
      SCENE(dt);
    }
    function loop(now) {
      raf = 0; if (!run) return;
      var dt = last ? Math.min(.1, (now - last) / 1000) : 0;
      var fps = levelNow() === 'low' ? 30 : 60;   /* 3.0.16: High and Mid 60, Low 30, also on 90 and 120 Hz screens */
      if (!last) loop.due = 0;
      if (loop.due && now < loop.due - 4) { raf = requestAnimationFrame(loop); return; }
      loop.due = loop.due && now - loop.due < 50 ? loop.due + 1000 / fps : now + 1000 / fps;
      last = now; draw(dt || 1 / fps);
      raf = requestAnimationFrame(loop);
    }
    function schedule() {
      var want = !!cx && !D.hidden && col.motion !== 'reduce';
      if (want && !run) { run = true; last = 0; if (!raf) raf = requestAnimationFrame(loop); }
      else if (!want && run) { run = false; if (raf) cancelAnimationFrame(raf); raf = 0; }
      if (cx && col.motion === 'reduce') { tx = ty = 0; draw(0); }
    }
    function size() {
      /* the keyboard shrinks the window: the background keeps the full height, so it never jumps */
      var nw = Math.max(1, innerWidth), nh = innerHeight; if (nw !== w) h = 0; w = nw; h = Math.max(h || 0, nh, 1);
      var dpr = Math.min(W.devicePixelRatio || 1, 1080 / Math.max(1, Math.min(w, h)));
      cv.style.height = h + 'px';
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (col.motion === 'reduce') draw(0);
    }
    function mount() {
      /* the ground is Core's still one (meridian-frame.css); the moving field comes only with Showcase */
      if (cv || !D.body || MeridianPage.need("app.still") === true || NAME !== 'core' && readPrefs().showcase !== 'on') return;   /* an app with a still background: no field, no veil ("entrance": only the entrance is still) */
      cv = D.createElement('canvas'); cv.id = 'mfx-field'; cv.setAttribute('aria-hidden', 'true');
      var veil = D.createElement('div'); veil.id = 'mfx-veil'; veil.setAttribute('aria-hidden', 'true');
      D.body.insertBefore(veil, D.body.firstChild);
      if (W.MfxGL && W.MfxGL.active) { cv = null; return; }   /* 2.4.0: the WebGL scene draws the background */
      D.body.insertBefore(cv, D.body.firstChild);
      cx = cv.getContext('2d', { alpha: true, desynchronized: true });
      size(); schedule();
      W.addEventListener('resize', function () { if (cv) size(); });
      D.addEventListener('pointerdown', function (e) {
        if (col.motion === 'reduce' || readPrefs().showcase !== 'on') return;   /* tap effects only in Showcase */
        if (NAME === 'chat') for (var i = 0; i < 26; i++) { var a = Math.random() * 6.283, v = rnd(.6, 2.2); FALL.push({ x: e.clientX, y: e.clientY, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1, life: 3, c: i % 3 ? col.a : '#ffffff' }); }
        else boost = Math.max(boost, .35);
      }, { passive: true });
      if (NAME === 'gaming') { readLoad(); W.MeridianClock.every(2, readLoad, { name: "theme.load" }); }
    }
    return {
      mount: mount, schedule: schedule,
      restyle: function () { spriteCache = {}; if (cx && col.motion === 'reduce') draw(0); schedule(); },
      mood: function (sp, br, ti) { speed = sp; bright = br; tint = ti; if (W.MfxGL && W.MfxGL.active) W.MfxGL.mood(sp, br, ti); if (cx && col.motion === 'reduce') draw(0); },
      kick: function (v) { boost = v; if (W.MfxGL && W.MfxGL.active) W.MfxGL.kick(v); }
    };
  })();

  /* ================= 4. shared heartbeat ================= */
  var MOOD = { idle: [1, 1, null], thinking: [2.3, 1.35, null], loading: [1.6, 1.2, '#4b8dff'], hot: [1.4, 1.25, '#ff4a1f'] };
  var RANK = { idle: 0, thinking: 1, loading: 2, hot: 3 }, forced = null, shown = '';
  /* the battery's temperature: Core's reading (MeridianTelemetry), 0 without one */
  function temp() { try { var d = W.MeridianTelemetry && W.MeridianTelemetry.fresh(); return d && d.battery != null ? d.battery : 0; } catch (e) { return 0; } }
  function mine() {
    if (forced) return forced;
    try {
      if (temp() >= 42) return 'hot';
      if (NAME === 'chat') {
        var lv = (typeof MeridianPage.need("app.live") !== 'undefined') ? MeridianPage.need("app.live") : null;
        if (lv && /load|freeing|starting/i.test(String(lv.status || ''))) return 'loading';
        if (typeof MeridianPage.need("app.busy") !== 'undefined' && MeridianPage.need("app.busy")) return 'thinking';
      } else if (NAME === 'nullcloud') {
        var s2 = (typeof MeridianPage.need("app.state") !== 'undefined') ? MeridianPage.need("app.state") : null;
        if (s2 && (s2.engine === 'starting' || s2.engine === 'loading')) return 'loading';
        if (s2 && s2.running) return 'thinking';
      }
    } catch (e) { }
    return 'idle';
  }
  function beat(fromOther) {
    if (D.hidden) return;
    var m = {}; try { m = JSON.parse(lsGet('mfx-state') || '{}') || {}; } catch (e) { m = {}; }
    var me = mine(), now = Date.now(), prev = m[NAME];
    if (!fromOther && (!prev || prev.s !== me || now - prev.t > 4000)) { m[NAME] = { s: me, t: now }; lsSet('mfx-state', JSON.stringify(m)); }
    var best = 'idle';
    for (var k in m) if (m[k] && now - m[k].t < 9000 && RANK[m[k].s] > RANK[best]) best = m[k].s;
    if (best !== shown) { shown = best; R.setAttribute('data-mfx', best); field.mood(MOOD[best][0], MOOD[best][1], MOOD[best][2]); }
  }
  W.mfxState = function (s) { forced = RANK[s] != null && s !== 'idle' ? s : null; beat(); };
  W.MeridianClock.every(2, beat, { name: "theme.beat" });

  /* ================= 5. blur zoom: screens zoom in when you open them, out when you leave ================= */
  function sig() {
    var a = [];
    try { a.push(typeof MeridianPage.need("app.view") === 'undefined' ? '' : (MeridianPage.need("app.view") && typeof MeridianPage.need("app.view") === 'object' ? MeridianPage.need("app.view").name + ':' + (MeridianPage.need("app.view").id || '') : MeridianPage.need("app.view"))); } catch (e) { a.push(''); }
    try { a.push(typeof MeridianPage.need("app.more") === 'undefined' ? '' : MeridianPage.need("app.more")); } catch (e) { a.push(''); }
    try { a.push(typeof page === 'undefined' ? '' : page); } catch (e) { a.push(''); }
    try { a.push(typeof MeridianPage.need("app.state") !== 'undefined' && MeridianPage.need("app.state") && MeridianPage.need("app.state").view ? MeridianPage.need("app.state").view : ''); } catch (e) { a.push(''); }
    try { a.push(typeof libTab === 'undefined' ? '' : libTab); } catch (e) { a.push(''); }
    return a.join('|');
  }
  var OVER = '#sheet:not([hidden]),.x-sheet,.x-shade,#settingsheet,.sheet:not([hidden]):not(#sheet),.modal:not([hidden]),.x-drawer.on,.x-drawer.open';
  function overlay() { var o = D.querySelector(OVER); return o && o.offsetParent !== null || (o && getComputedStyle(o).position === 'fixed') ? o : null; }
  var trail = [];
  function animate(el, leaving, sheet) {
    if (!el || !el.animate || col.motion === 'reduce') return;
    /* A page change moves only what is inside the window, and only a little: the window itself stays, so the
       background never flashes through. No blur and no scale: on a phone they cost frames and showed as tearing. */
    var from = sheet ? { transform: 'translateY(14px)', opacity: 0 } : { transform: 'translateY(' + (leaving ? -8 : 8) + 'px)', opacity: 0 };
    try { el.animate([from, { transform: 'none', opacity: 1 }], { duration: sheet ? 220 : 180, easing: 'cubic-bezier(.2,.8,.2,1)' }); } catch (e) { }
  }
  function backish(t) {
    if (!t) return false;
    var s = ((t.id || '') + ' ' + (t.getAttribute('aria-label') || '') + ' ' + (t.textContent || '')).slice(0, 80);
    return /\b(back|natrag|close|zatvori|done|zurück|cancel)\b|^\s*[‹←×✕]/i.test(s) || /back|close/i.test(t.id || '');
  }
  D.addEventListener('click', function (e) {
    if (col.motion === 'reduce') return;
    var t = e.target && e.target.closest ? e.target.closest('button,a,[role=button],[data-go],[data-view],[data-more],[data-xgo],.tile,.x-it') : null;
    if (!t) return;
    var s0 = sig(), o0 = overlay(), back = backish(t);
    /* checked in the frame of the tap itself, before the new page is first drawn (a frame later it had already
       been shown once and then vanished for the effect); once more a frame later for pages that draw late */
    var tries = 0;
    requestAnimationFrame(function check() {
      var s1 = sig(), o1 = overlay();
      if (s1 === s0 && (o1 === o0 || !o1) && ++tries < 2) { requestAnimationFrame(check); return; }
      if (o1 && o1 !== o0 && !(o0 && (!o0.isConnected || (o1.id && o1.id === o0.id))) && !o1.classList.contains('x-still')) {   /* a sheet opened, not the same sheet repainted */
        animate(o1.querySelector('.panel,.x-sheetin,.x-panel,article') || o1, false, true); return;
      }
      if (s1 === s0) return;
      var leaving = back || (trail.length > 1 && trail[trail.length - 2] === s1);
      if (leaving) { trail.pop(); } else { trail.push(s1); if (trail.length > 30) trail.shift(); }
      animate(D.querySelector('.winbody') || D.getElementById('main') || D.querySelector('.x-main,main'), leaving);
    });
  }, true);

  /* ================= Motion level (2.5.1): High / Mid / Low, one family setting (m-prefs.level) ================= */
  /* An app's settings show it with MfxLevel.html() under its Motion choice; a tap saves it for all five apps. */
  function levelNow() { var l = readPrefs().level; return l === 'low' || l === 'mid' ? l : 'high'; }
  W.MfxLevel = {
    get: levelNow,
    html: function () { var l = levelNow(); return '<div class="mfx-lvl" role="group" aria-label="Motion level">' + [['high', 'High'], ['mid', 'Mid'], ['low', 'Low']].map(function (o) { return '<button type="button" data-mfx-level="' + o[0] + '"' + (l === o[0] ? ' class="on"' : '') + '>' + o[1] + '</button>'; }).join('') + '</div>'; }
  };
  D.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-mfx-level]') : null; if (!b) return;
    var v = b.getAttribute('data-mfx-level');
    try { var o = JSON.parse(lsGet('m-prefs') || '{}') || {}; o.level = v; o._t = Date.now(); lsSet('m-prefs', JSON.stringify(o)); famPush(); } catch (er) { }
    try { if (typeof MeridianPage.need("app.prefs") !== 'undefined' && MeridianPage.need("app.prefs")) MeridianPage.need("app.prefs").level = v; } catch (er) { }
    Array.prototype.forEach.call(D.querySelectorAll('[data-mfx-level]'), function (x) { x.classList.toggle('on', x.getAttribute('data-mfx-level') === v); });
    if (W.MfxGL && W.MfxGL.refresh) W.MfxGL.refresh();
  });

  /* ================= Family settings (2.5.2): the same rows, the same order and the same look in every app ================= */
  /* An app's Settings shows MfxFamily.html() for the family part (Look: theme, colour, language; Feel: motion, motion level,
     sound, haptics, notices) and adds only its own rows after it. Each app keeps its settings in its own storage (m-prefs). */
  var FAM_CSS = '.mfam{display:grid;gap:14px}.mfam-g{display:grid;gap:12px}.mfam-g>b{font-size:13px;letter-spacing:.2em;text-transform:uppercase;opacity:.8}' +
    '.mfam-r{display:grid;gap:8px}.mfam-r>span{font-size:13px;opacity:.85}.mfam-seg{display:flex;flex-wrap:wrap;gap:6px}.mfam-seg>button{flex:1 1 0;min-width:64px;min-height:40px;padding:0 12px;font:inherit;font-size:13px;cursor:pointer}' +
    '.mfam-sw{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px 4px}.mfam-sw>button{width:40px;height:40px;padding:0;border-radius:50%;border:2px solid transparent;background:var(--sw);box-shadow:inset 0 0 0 2px rgba(0,0,0,.35);cursor:pointer}' +
    '.mfam-sw>button.on{border-color:#fff;box-shadow:inset 0 0 0 2px rgba(0,0,0,.35),0 0 16px var(--sw-glow)}.mfam-note{margin:0;font-size:12px;opacity:.7}' +
    '.mfam-range{display:flex;align-items:center;gap:10px;font-size:12px}.mfam-range>span{opacity:.75}.mfam-about{display:grid;gap:10px}.mfam-about p{margin:0;line-height:1.5}#mfam-lic{position:fixed;inset:0;z-index:2147483000;overflow:auto;padding:18px 18px 40px;background:rgb(8 9 20 / .98);color:#eef1f8;font-size:14px;line-height:1.5}html.mfx-light #mfam-lic{background:rgb(246 247 252 / .98);color:#141826}#mfam-lic p{margin:8px 0}.mfam-lich{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:8px}.mfam-lich>b{font-size:18px}.mfam-lich>button{min-height:40px;padding:0 16px;border-radius:999px;font:inherit;cursor:pointer}#mfam-lic summary{cursor:pointer;padding:10px 0;font-weight:600}#mfam-lic pre{white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.45 ui-monospace,monospace;margin:0 0 10px;opacity:.9}.mfam-range>input{flex:1 1 auto;min-width:0;height:40px;margin:0;accent-color:var(--mfx-a,var(--accent,#48d8ff))}';
  var FAM_SW = { meridian: 'conic-gradient(from 210deg,#48d8ff,#b45cff,#48d8ff)' };
  var FAM_TXT = {
    en: { look: 'Look', feel: 'Feel', theme: 'Theme', colour: 'Colour', language: 'Language', motion: 'Motion', lights: 'Moving lights', level: 'Motion level', showcase: 'Showcase', windowRow: 'Window', clear: 'Clear', solid: 'Solid', haptics: 'Haptics', notices: 'Notices',
      system: 'System', dark: 'Dark', light: 'Light', oled: 'OLED', on: 'On', off: 'Off', high: 'High', mid: 'Mid', low: 'Low',
      noticesNote: 'Messages on this phone only. Meridian sends no push notifications.',
      showcaseNote: 'On shows the full picture with every effect. Off keeps a calm window behind the text.',
      meridian: 'Meridian', mint: 'Mint', amber: 'Amber', violet: 'Violet', rose: 'Rose', copper: 'Copper', bronze: 'Bronze' }
  };
  function famTxt() { return FAM_TXT['en']; }
  function famVal(k, p) {
    if (k === 'theme') { var th = p.theme || 'oled'; return th === 'system' || th === 'dark' || th === 'light' ? th : 'oled'; }
    if (k === 'motion') return normMotion(p.motion);
    if (k === 'lang') return 'en';
    if (k === 'showcase') return p.showcase === 'on' ? 'on' : 'off';
    if (k === 'lights') return p.lights === 'off' ? 'off' : 'on';
    if (k === 'haptics' || k === 'notices') return p[k] === false || p[k] === 'false' || p[k] === '0' ? 'false' : 'true';
    return '';
  }
  function famInject() {
    if (!D.getElementById('mfam-css')) { var st = D.createElement('style'); st.id = 'mfam-css'; st.textContent = FAM_CSS; (D.head || D.documentElement).appendChild(st); }
  }
  function famSeg(k, opts, p, label) {
    var v = famVal(k, p), TW = W.MeridianTW;
    if (TW) return TW.seg(opts, v, 'data-mfam-v', 'data-mfam-k="' + k + '"');
    return '<div class="mfam-seg seg" role="group" aria-label="' + label + '">' + opts.map(function (o) {
      return '<button type="button" class="ghost' + (v === o[0] ? ' on' : '') + '" aria-pressed="' + (v === o[0]) + '" data-mfam-k="' + k + '" data-mfam-v="' + o[0] + '">' + o[1] + '</button>';
    }).join('') + '</div>';
  }
  function famRow(label, body) { return '<div class="mfam-r setrow"><span class="k">' + label + '</span>' + body + '</div>'; }
  /* one setting: the scheme's row, then its control (a seg is too wide to sit in the row) */
  function famLine(label, sentence, control) {
    var TW = W.MeridianTW;
    if (!TW) return famRow(label, (control || '') + (sentence ? '<p class="mfam-note">' + sentence + '</p>' : ''));
    return TW.row(label, sentence || '', '') + (control || '');
  }
  function famSwatches(T, acc) {
    return '<div class="mfam-sw accentrow" role="group" aria-label="' + T.colour + '">' + Object.keys(PAL).map(function (c) {
      return '<button type="button" class="' + (acc === c ? 'on' : '') + '" aria-pressed="' + (acc === c) + '" aria-label="' + T[c] + '" data-mfam-k="accent" data-mfam-v="' + c + '" style="--sw:' + (FAM_SW[c] || PAL[c][0]) + ';--sw-glow:' + PAL[c][0] + '"></button>';
    }).join('') + '</div>';
  }
  function famRange(T) {
    return '<div class="mfam-range"><span>' + T.clear + '</span><input type="range" min="0" max="100" step="1" value="' + windowNow() + '" data-mfam-range="window" aria-label="' + T.windowRow + '"><span>' + T.solid + '</span></div>';
  }
  W.MfxFamily = {
    colours: Object.keys(PAL),
    /* Look, Feel, Internet, More. Callers that section a page use these; html() shows them all. */
    parts: function () {
      var TW = W.MeridianTW; if (!TW) return null;
      famInject();
      var p = readPrefs(), T = famTxt(), acc = accentNow(p);
      var look = TW.title(T.look)
        + famLine(T.theme, '', famSeg('theme', [['system', T.system], ['dark', T.dark], ['light', T.light], ['oled', T.oled]], p, T.theme))
        + famLine(T.colour, '', famSwatches(T, acc))
        + famLine(T.windowRow, '', famRange(T));
      var feel = TW.title(T.feel)
        + famLine(T.motion, '', famSeg('motion', [['system', T.system], ['full', T.on], ['reduce', T.off]], p, T.motion))
        + famLine(T.lights, '', famSeg('lights', [['on', T.on], ['off', T.off]], p, T.lights))
        + famLine(T.level, '', W.MfxLevel.html())
        + famLine(T.showcase, T.showcaseNote, famSeg('showcase', [['off', T.off], ['on', T.on]], p, T.showcase))
        + famLine(T.haptics, '', famSeg('haptics', [['true', T.on], ['false', T.off]], p, T.haptics))
        + famLine(T.notices, T.noticesNote, famSeg('notices', [['true', T.on], ['false', T.off]], p, T.notices));
      var more = '<div class="tw-acts"><button type="button" class="tw-b" data-mfam-lic>' + ABOUT_TXT['en'].lic + '</button>'
        + (W.MeridianReport ? W.MeridianReport.button('tw-b') : '') + '</div>';
      return { look: look, feel: feel, net: netHtml(), more: more };
    },
    html: function () {
      famInject();
      var built = this.parts();
      if (built) return '<div class="tw3">' + built.look + built.feel + built.net + built.more + '</div>';
      var p = readPrefs(), T = famTxt(), acc = accentNow(p);
      return '<div class="mfam">' +
        '<section class="mfam-g"><b>' + T.look + '</b>' +
          famRow(T.theme, famSeg('theme', [['system', T.system], ['dark', T.dark], ['light', T.light], ['oled', T.oled]], p, T.theme)) +
          famRow(T.colour, famSwatches(T, acc)) +
          famRow(T.windowRow, famRange(T)) +
        '</section><section class="mfam-g"><b>' + T.feel + '</b>' +
          famRow(T.motion, famSeg('motion', [['system', T.system], ['full', T.on], ['reduce', T.off]], p, T.motion)) +
          famRow(T.lights, famSeg('lights', [['on', T.on], ['off', T.off]], p, T.lights)) +
          famRow(T.level, W.MfxLevel.html()) +
          famRow(T.showcase, famSeg('showcase', [['off', T.off], ['on', T.on]], p, T.showcase) + '<p class="mfam-note">' + T.showcaseNote + '</p>') +
          famRow(T.haptics, famSeg('haptics', [['true', T.on], ['false', T.off]], p, T.haptics)) +
          famRow(T.notices, famSeg('notices', [['true', T.on], ['false', T.off]], p, T.notices) + '<p class="mfam-note">' + T.noticesNote + '</p>') +
        '</section>' + netHtml() + '<div class="mfam-seg"><button type="button" class="ghost" data-mfam-lic>' + ABOUT_TXT['en'].lic + '</button>' +
        (W.MeridianReport ? W.MeridianReport.button('ghost') : '') + '</div></div>';
    }
  };
  /* 3.0.00 Internet: this app's own switch (meridian-net.js), the family's master switch in Core, and Check: one real
     connection attempt, so the owner sees for himself whether the phone reaches the internet */
  function netHtml() {
    if (!W.MeridianNetState) return '';
    var st = W.MeridianNetState(), on = st.app;
    var note = !st.master ? 'Off for the whole family in Meridian Core: this app stays offline whatever this switch says.'
      : on ? 'On: this app may reach the internet (web search, online models, downloads, updates). The local models always work.'
      : 'Off: nothing this app asks for leaves the phone. The local models always work.';
    if (st.hard) note += ' Hard offline is on in Core: Android drops all internet traffic of the Meridian apps and Termux.';
    var TW = W.MeridianTW;
    if (TW) return '<section class="mfam-g">' + TW.title('Internet')
      + famLine('This app', note, TW.seg([['1', 'On'], ['0', 'Off']], on ? '1' : '0', 'data-mfam-net'))
      + famLine('Check', '', '<div class="tw-acts"><button type="button" class="tw-b" data-mfam-netcheck>Check the connection</button></div>')
      + '<p class="tw-note" data-mfam-netres></p></section>';
    return '<section class="mfam-g"><b>Internet</b>' +
      famRow('This app', '<div class="mfam-seg seg" role="group" aria-label="Internet for this app"><button type="button" class="ghost' + (on ? ' on' : '') + '" aria-pressed="' + on + '" data-mfam-net="1">On</button><button type="button" class="ghost' + (!on ? ' on' : '') + '" aria-pressed="' + !on + '" data-mfam-net="0">Off</button></div>' +
        '<p class="mfam-note" data-mfam-netnote>' + note + '</p>') +
      famRow('Check', '<div class="mfam-seg"><button type="button" class="ghost" data-mfam-netcheck>Check the connection</button></div><p class="mfam-note" data-mfam-netres></p>') +
      '</section>';
  }
  D.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target : null; if (!t) return;
    var b = t.closest('[data-mfam-net]'), c = t.closest('[data-mfam-netcheck]');
    if (b && W.MeridianNetSet) {
      var on = b.getAttribute('data-mfam-net') === '1'; W.MeridianNetSet(on);
      Array.prototype.forEach.call(D.querySelectorAll('[data-mfam-net]'), function (x) { var me = x.getAttribute('data-mfam-net') === (on ? '1' : '0'); x.classList.toggle('on', me); x.setAttribute('aria-pressed', String(me)); });
      var host = b.closest('.mfam-g'); if (host) host.outerHTML = netHtml();
    }
    if (c && W.MeridianNetProbe) {
      var scope = c.closest('.mfam-g') || D; var out = scope.querySelector('[data-mfam-netres]'); if (out) out.textContent = 'Checking…';
      setTimeout(function () {
        var r = W.MeridianNetProbe(), st = W.MeridianNetState();
        if (!out) return;
        out.textContent = r.reached === true ? 'The phone reaches the internet (' + r.ms + ' ms). ' + (st.online ? 'This app may use it.' : 'This app does not: its own requests are stopped. For nothing at all to leave, turn on hard offline in Core.')
          : r.reached === false ? 'Offline: no connection to the internet (' + (r.why || 'blocked') + ').' : r.why;
      }, 30);
    }
  });
  /* Showcase: off (the start) = a calm window behind the text and no tap effects; on = the full picture with every effect */
  function showcaseOn() { return readPrefs().showcase === 'on'; }
  function showcase() { R.classList.toggle('mfx-show', showcaseOn()); }
  showcase();
  /* Window: how solid the windows are, 0 (clear, the picture shows through) to 100 (solid); it changes no blur, so it costs nothing to draw */
  function windowNow() { var v = Number(readPrefs().window); return v >= 0 && v <= 100 ? Math.round(v) : 85; }
  function windowApply() {   /* 85 (the start) is the Glass look; the same value drives the page window and every glass window */
    var v = windowNow() / 100, set = function (k, n) { R.style.setProperty(k, String(Math.round(Math.min(1, n) * 1000) / 1000)); };
    set('--win-a', v); set('--win-g1', v * .46 / .85); set('--win-g2', v * .58 / .85); set('--win-l1', v * .62 / .85); set('--win-l2', v * .72 / .85);
  }
  windowApply();
  D.addEventListener('input', function (e) {
    var el = e.target; if (!el || !el.getAttribute || el.getAttribute('data-mfam-range') !== 'window') return;
    W.mfxSetPref('window', Math.max(0, Math.min(100, Number(el.value) || 0))); windowApply();
  });
  /* About: the same text, links, thanks and licences in every app (the words match the website) */
  var SITE = 'https://kukirin-ui.github.io/meridian-site/';
  var ABOUT_TXT = {
    en: { about: 'About Meridian', what: 'Meridian Family is five apps for your phone: Core, Chat, Gaming, Parallel and NullCloud. Each one works alone, and they work together when more are installed. Designed, built and tested on a phone, in Termux, with no PC.',
      site: 'Website', docs: 'Documentation', thanks: 'Acknowledgements',
      thanksText: 'With sincere gratitude to the AI assistants that helped build this: ChatGPT, Claude, Gemini and Grok, and to the open-source community whose work is listed below.',
      recipes: 'Recipes: written by Alen Požun from his own forum answers, some drafted with AI assistance.',
      lic: 'Licenses', oss: 'Open-source licences', close: 'Close', used: 'Used in' }
  };
  W.MfxFamily.about = function (cls) {   /* cls: the app's own card class (Chat has its own). No cls: the rows only, for a section. */
    var T = ABOUT_TXT['en'], TW = W.MeridianTW;
    if (!D.getElementById('mfam-css')) W.MfxFamily.html();
    if (!TW) return '<article class="' + (cls || 'plate stack') + ' mfam-about"><b>' + T.about + '</b><p>' + T.what + '</p>' +
      '<div class="mfam-seg"><button type="button" class="ghost" data-mfam-url="' + SITE + '">' + T.site + '</button><button type="button" class="ghost" data-mfam-url="' + SITE + 'docs.html">' + T.docs + '</button></div>' +
      '</article>';
    var inner = TW.title(T.about) + TW.row(T.about, T.what, '')
      + '<div class="tw-acts"><button type="button" class="tw-b" data-mfam-url="' + SITE + '">' + T.site + '</button><button type="button" class="tw-b" data-mfam-url="' + SITE + 'docs.html">' + T.docs + '</button></div>';
    if (!cls) return inner;
    return '<article class="' + cls + ' tw3">' + inner + '</article>';
  };
  /* Licenses: its own page, opened from Settings. The texts are in meridian-licenses.js, read only when the page is opened. */
  function licOpen() {
    var T = ABOUT_TXT['en'], E = function (x) { return String(x).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    var show = function () {
      var box = D.getElementById('mfam-lic'); if (!box) { box = D.createElement('div'); box.id = 'mfam-lic'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', T.lic); D.body.appendChild(box); }
      box.innerHTML = '<div class="mfam-lich"><b>' + T.lic + '</b><button type="button" class="ghost" data-mfam-licclose>' + T.close + '</button></div>' +
        '<p><b>' + T.thanks + '</b></p><p>' + T.thanksText + '</p><p>' + T.recipes + '</p><p>Meridian Family © 2026 Alen Požun</p>' +
        '<p><b>' + T.oss + '</b></p>' + (W.MERIDIAN_LICENSES || []).map(function (l) {
          return '<details><summary>' + E(l.name) + ' · ' + E(l.licence) + '</summary><p class="mfam-note">' + T.used + ': ' + E(l.where) + '</p><pre>' + E(l.text) + '</pre></details>';
        }).join('');
    };
    if (W.MERIDIAN_LICENSES) { show(); return; }
    var sc = D.createElement('script'); sc.src = 'meridian-licenses.js'; sc.onload = show; sc.onerror = show; (D.head || D.documentElement).appendChild(sc);
  }
  D.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target : null; if (!t) return;
    if (t.closest('[data-mfam-lic]')) { licOpen(); return; }
    if (t.closest('[data-mfam-licclose]')) { var box = D.getElementById('mfam-lic'); if (box) box.remove(); }
  });
  D.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-mfam-url]') : null; if (!b) return;
    var u = b.getAttribute('data-mfam-url');
    /* each app opens the link with its own bridge (it answers the mfam-open event); a plain browser opens it itself */
    var ev = new CustomEvent('mfam-open', { detail: { url: u }, cancelable: true });
    if (D.dispatchEvent(ev)) { try { W.open(u, '_blank'); } catch (er) { } }
  });
  D.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-mfam-k]') : null; if (!b) return;
    var k = b.getAttribute('data-mfam-k'), v = b.getAttribute('data-mfam-v');
    W.mfxSetPref(k, k === 'haptics' || k === 'notices' ? v === 'true' : v);
    lastSeen = ''; adoptExternal();   /* the app takes the new value the same way it takes one from its own controls */
    if (k === 'showcase') { showcase(); if (v === 'on') field.mount(); }
    if (W.MfxGL && W.MfxGL.refresh) W.MfxGL.refresh();
    Array.prototype.forEach.call(D.querySelectorAll('[data-mfam-k="' + k + '"]'), function (x) { var on = x.getAttribute('data-mfam-v') === v; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
  });

  /* ================= start ================= */
  function start() {
    field.mount(); look(); beat();
    /* each app arrives its own way */
    if (col.motion !== 'reduce' && D.body.animate && !MeridianPage.need("app.still")) {
      var IN = {
        chat: [[{ opacity: 0, transform: 'scale(.35) rotate(-14deg)', filter: 'blur(18px)' }, { opacity: 1, transform: 'scale(1.02) rotate(1deg)', filter: 'blur(0)', offset: .75 }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], 760],
        gaming: [[{ opacity: 0, transform: 'scale(1.6)', filter: 'blur(22px) brightness(2)' }, { opacity: 1, transform: 'none', filter: 'blur(0) brightness(1)' }], 620],
        parallel: [[{ opacity: 0, transform: 'perspective(900px) rotateX(18deg) translateY(60px) scale(.94)', filter: 'blur(10px)', clipPath: 'inset(48% 0 48% 0)' }, { opacity: 1, transform: 'none', filter: 'blur(0)', clipPath: 'inset(0 0 0 0)' }], 680],
        nullcloud: [[{ opacity: 0, transform: 'scale(1.08)', filter: 'blur(26px) saturate(0)' }, { opacity: 1, transform: 'none', filter: 'blur(0) saturate(1)' }], 820]
      }[NAME];
      try { D.body.animate(IN[0], { duration: IN[1], easing: 'cubic-bezier(.2,.8,.2,1)' }); } catch (e) { }
      field.kick(NAME === 'gaming' ? 2.5 : 1.2);
    }
    trail = [sig()];
  }
  D.addEventListener('visibilitychange', function () { field.schedule(); if (!D.hidden) { adoptExternal(); shown = ''; beat(); } });
  if (W.matchMedia) try { matchMedia('(prefers-color-scheme: light)').addEventListener('change', look); } catch (e) { }
  look();
  if (D.body) start(); else D.addEventListener('DOMContentLoaded', start);
})();
