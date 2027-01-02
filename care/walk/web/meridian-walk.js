/* MERIDIAN_WALK  meridian-walk.js (care/walk): taps every control of an app once and says what broke. Loaded before every other
   script file.

   Self-Test's Full run asks for it (the page checks walk.start and walk.result, through MeridianQA). The page is loaded again in
   practice: what the page would do outside itself is refused and counted, never done. In practice
     - the bridges into Android answer only what reads (READS, by name); everything else is refused, so nothing is run, sent,
       installed, deleted, opened or bought, and no setting outside the page changes;
     - what the page stores goes into memory: afterwards everything is as it was;
     - no request leaves the page, no other page or app is opened.
   Then every visible control is tapped, every box is typed in, every list is changed, and so on into each screen, drawer and
   dialog that opens. Three things are faults: an error while a control works, a control that does nothing at all, and one that
   something else covers. At the end the page is loaded again as it was, with the result kept for walk.result.
   A finger on the screen ends the walk at once. Without its mark (sessionStorage) this file only offers its checks. */
(function (W) {
  "use strict";
  var D = W.document, MARK = "m-walk", RESULT = "m-walk-result", SS = null, LS = null;
  try { SS = W.sessionStorage; LS = W.localStorage; } catch (e) { return; }
  var P = W.Storage && W.Storage.prototype; if (!P || !SS) return;
  var real = { get: P.getItem, set: P.setItem, del: P.removeItem };
  function mark(v) { try { if (v == null) real.del.call(SS, MARK); else real.set.call(SS, MARK, JSON.stringify(v)); } catch (e) { } }
  function marked() { try { return JSON.parse(real.get.call(SS, MARK) || "null"); } catch (e) { return null; } }
  function result() { try { return JSON.parse(real.get.call(LS, RESULT) || "null"); } catch (e) { return null; } }

  /* ---------------------------------------------------------------- Self-Test's two checks */
  function words(r) {
    var f = r.faults || [], s = r.tapped + " controls on " + r.screens + " screens were tapped in " + Math.round(r.ms / 1000) + " s" + (r.left ? "; time ran out with " + r.left + " left" : "") + ". ";
    if (!f.length) return s + "Each one did something and none broke.";
    return s + f.length + (f.length === 1 ? " fault: " : " faults: ") + f.slice(0, 12).map(function (x) { return x.what + " (" + x.where + "): " + x.why; }).join("; ") + (f.length > 12 ? "; and " + (f.length - 12) + " more in the report" : "") + ".";
  }
  function start(arg) {
    if (marked()) return { ok: true, said: "already walking" };
    try { real.del.call(LS, RESULT); } catch (e) { }
    mark({ v: 1, at: Date.now(), max: Math.min(20, Math.max(1, Number(arg) || 6)) * 60000 });
    setTimeout(function () { W.location.reload(); }, 600);
    return { ok: true, said: "the page is loaded again in practice and every control is tapped" };
  }
  function told() {
    var r = result(); if (!r) return { ok: false, said: marked() ? "still walking" : "no walk has ended on this page" };
    return { ok: !(r.faults || []).length && !r.left, said: words(r) };
  }
  function offer() { var Q = W.MeridianQA; if (Q && Q.add) { Q.add("walk.start", start); Q.add("walk.result", told); } }
  /* Core's page has no bus: Core holds Self-Test's question for it and takes the answer, both by selftest.page */
  function core() {
    var C = W.MeridianCore, K = W.MeridianClock, done = ""; if (!C || typeof C.call !== "function" || !K) return;
    K.every(3, function () {
      var a = null; try { a = JSON.parse(C.call("selftest.page", "{}") || "null"); } catch (e) { }
      if (!a || !a.id || a.id === done) return;
      var out = a.check === "walk.start" ? start(a.arg) : a.check === "walk.result" ? told() : { ok: false, said: "Core's page has no check named " + a.check };
      done = a.id; try { C.call("selftest.page", JSON.stringify({ id: a.id, ok: out.ok, said: out.said })); } catch (e) { }
    }, { name: "care.walk" });
  }
  var S = marked();
  if (!S) { W.addEventListener("load", function () { offer(); core(); }); W.MeridianWalk = { start: start, result: result, words: words }; return; }

  /* ---------------------------------------------------------------- practice */
  var did = 0, log = [];
  function refused(what) { did++; if (log.length < 4000) log.push(what); }
  var READS = {
    MeridianData: /^(available|get|getString|list|length|log|lang|mirrorIndex|mirrorSection|since|auralis|portAnswer|matches)$/,
    MeridianCoreLink: /^(core|state)$/, MeridianNet: /^(state|appOn|masterOn)$/, MeridianWork: /^(available|app)$/, MeridianVm: /^(probe|report|status|phase|max)$/,
    MeridianUpdate: /^versions$/, MeridianGames: /^games$/, MeridianCloud: /^seat$/, MeridianBrain: /^installed$/, MeridianOpen: /^allowed$/, MeridianApps: /^(installed|allowed)$/, MeridianStudio: /^(radar|cache)$/,
    MeridianBackState: /^(can|set)$/, MeridianShare: /^ready$/, MeridianBars: /^$/, MeridianShareOut: /^$/, MeridianAsync: /^$/, MeridianFamily: /^(get|row)$/,
    NC: /^(health|device|installed|getPref|dlStatus)$/,
    MeridianPhone: /^(appId|version|installed|appInstalled|installedApps|networkName|signalBars|batteryTemp|termuxLinked|sysRead|deviceFacts|networkPosture|hasApiKey|hasProviderKey|hasProviderKeyFor|now|ready|profilesLoad|profilesStatus|hostListed|getPref|qrMatrix|speedStatus|benchNativeStatus|jobStatus|jobStatusOwned|meshVoiceList|netEvidence|loadPlatforms|meshConfig|ownPath|loadDownloads|killerList|termuxBattery|active|vpnActive)$/
  };
  var CORE_READS = /^(aurora|board|core|elev|gov|health|knowledge|learn|mirror|mode|net\.hard|platform|playbooks|ports|search|selftest|setup|theme|tlm|termux\.install)\.(state|last|info|list|catalog|browse|get|files|models|shipped|progress|result|profile|current|phone|index|learned|tools)$/;
  function later(cb, v) { if (typeof cb === "string" && typeof W[cb] !== "undefined") setTimeout(function () { try { W[cb](v); } catch (e) { } }, 30); }
  var NO = "Practice: this was not done.";
  function guard(name, o) {
    var core = name === "MeridianCore", rx = READS[name], made = {};
    return new W.Proxy({}, {
      has: function (t, k) { return k in o; },
      get: function (t, k) {
        if (typeof k !== "string") return undefined;
        var f; try { f = o[k]; } catch (e) { return undefined; }
        if (typeof f !== "function") return f;
        if (made[k]) return made[k];
        return (made[k] = function () {
          var a = arguments, ok = core ? (k === "call" && CORE_READS.test(String(a[0]))) : !!(rx && rx.test(k));
          if (ok) return o[k].apply(o, a);
          refused(name + "." + k + (core ? " " + a[0] : ""));
          if (core && k === "start") { later(a[2], JSON.stringify({ ok: false, why: NO })); return "ok"; }
          if (core && k === "call") return JSON.stringify({ ok: false, why: NO });
          if (/^(start|startJob|startOwnedJob|run)$/.test(k)) return NO;
          return "";
        });
      }
    });
  }
  /* the names Java gives a page (addJavascriptInterface); a new one is refused whole until it is named in READS. The page's own
     modules carry Meridian names too and are left as they are (walktest.js compares this list with the Java) */
  var BRIDGES = Object.keys(READS).concat(["MeridianCore", "MeridianImport", "MeridianWeb", "MeridianRunNotice", "MeridianEngineHost", "MeridianRestHost", "GleGooHost"]);
  var open = [];
  BRIDGES.forEach(function (n) {
    var o; try { o = W[n]; } catch (e) { return; }
    if (!o || typeof o !== "object") return;
    var g = guard(n, o); try { W[n] = g; } catch (e) { } if (W[n] !== g) try { Object.defineProperty(W, n, { value: g, writable: true, configurable: true }); } catch (e2) { }
    if (W[n] !== g) open.push(n);
  });
  /* storage: over the real one, in memory */
  function over(store) { var m = {}, gone = {}; return { store: store, m: m, gone: gone,
    keys: function () { var k = [], i, n = lenOf.call(store); for (i = 0; i < n; i++) k.push(keyOf.call(store, i)); k = k.filter(function (x) { return !gone[x] && x !== MARK && !Object.prototype.hasOwnProperty.call(m, x); }); return k.concat(Object.keys(m)); } }; }
  var keyOf = P.key, lenOf = Object.getOwnPropertyDescriptor(P, "length").get, OL = over(LS), OS = over(SS);
  function ov(s) { return s === LS ? OL : OS; }
  P.getItem = function (k) { var o = ov(this); k = String(k); return Object.prototype.hasOwnProperty.call(o.m, k) ? o.m[k] : o.gone[k] ? null : real.get.call(this, k); };
  P.setItem = function (k, v) { var o = ov(this); did++; o.m[String(k)] = String(v); delete o.gone[String(k)]; };
  P.removeItem = function (k) { var o = ov(this); did++; delete o.m[String(k)]; o.gone[String(k)] = 1; };
  P.clear = function () { var o = ov(this), self = this; o.keys().forEach(function (k) { self.removeItem(k); }); };
  P.key = function (i) { var k = ov(this).keys()[i]; return k === undefined ? null : k; };
  try { Object.defineProperty(P, "length", { configurable: true, get: function () { return ov(this).keys().length; } }); } catch (e) { }
  /* the living background rests: the walk is about the controls, and it has the processor to itself */
  try { var pf = JSON.parse(real.get.call(LS, "m-prefs") || "{}") || {}; pf.motion = "reduce"; OL.m["m-prefs"] = JSON.stringify(pf); } catch (e) { }
  if (W.HTMLCanvasElement) { var gc = W.HTMLCanvasElement.prototype.getContext; W.HTMLCanvasElement.prototype.getContext = function (t) { return /webgl/.test(String(t)) && /^mfx/.test(this.id || "") ? null : gc.apply(this, arguments); }; }
  var raf = W.requestAnimationFrame; if (raf) W.requestAnimationFrame = function (f) { return raf.call(W, function (t) { setTimeout(function () { f(t); }, 60); }); };
  /* the network, other pages, the phone's own dialogs */
  var no = function (what) { return function () { refused(what); return Promise.reject(new TypeError(NO)); }; };
  W.fetch = no("fetch");
  try { Object.defineProperty(W.navigator, "clipboard", { configurable: true, value: { writeText: function () { refused("clipboard"); return Promise.resolve(); }, readText: function () { refused("clipboard"); return Promise.resolve(""); } } }); } catch (e) { }
  if (W.XMLHttpRequest) W.XMLHttpRequest.prototype.send = function () { refused("request"); var x = this; setTimeout(function () { try { x.dispatchEvent(new Event("error")); x.dispatchEvent(new Event("loadend")); } catch (e) { } }, 20); };
  ["WebSocket", "EventSource"].forEach(function (n) { if (W[n]) W[n] = function () { refused(n); throw new Error(NO); }; });
  W.open = function (u) { refused("open " + String(u).slice(0, 60)); return null; };
  W.alert = function () { did++; }; W.confirm = function () { did++; return false; }; W.prompt = function () { did++; return null; };
  try { W.navigator.vibrate = function () { return true; }; } catch (e) { }
  if (W.indexedDB) { var io = W.IDBFactory.prototype.open; W.IDBFactory.prototype.open = function (n, v) { return v === undefined ? io.call(this, n + "~practice") : io.call(this, n + "~practice", v); }; W.IDBFactory.prototype.deleteDatabase = function (n) { refused("deleteDatabase"); return io.call(this, n + "~practice"); }; }
  D.addEventListener("click", function (e) { var a = e.target && e.target.closest && e.target.closest("a[href]"), h = a && a.getAttribute("href") || ""; if (a && h && h.charAt(0) !== "#" && !/^javascript:/i.test(h)) { e.preventDefault(); refused("link " + h.slice(0, 60)); } }, true);
  D.addEventListener("submit", function (e) { e.preventDefault(); did++; }, true);
  if (W.HTMLElement) { var fc = W.HTMLInputElement.prototype.click; W.HTMLInputElement.prototype.click = function () { if (this.type === "file") { refused("file picker"); return; } return fc.call(this); }; }

  /* ---------------------------------------------------------------- the walk */
  S.seen = S.seen || {}; S.todo = S.todo || []; S.faults = S.faults || []; S.tapped = S.tapped || 0; S.screens = S.screens || {}; S.kinds = S.kinds || {}; S.trail = S.trail || [];
  var now = "", errs = [], DEPTH = 7, MANY = 5;
  function err(m, src) { m = String(m && m.message || m || "error"); if (/ResizeObserver loop|Script error\.?$/.test(m) || m.indexOf(NO) >= 0) return; errs.push((m + (src ? " [" + src + "]" : "")).slice(0, 220)); }
  function place(e) { var s = String(e && e.stack || "").split("\n").filter(function (l) { return /\.js|\.html/.test(l) && !/meridian-walk/.test(l); })[0] || ""; var m = /([\w.-]+\.(?:js|html))[^:]*:(\d+)/.exec(s); return m ? m[1] + ":" + m[2] : ""; }
  W.addEventListener("error", function (e) { if (e.target && e.target !== W && e.target.tagName) return; err(e.message, place(e.error) || (String(e.filename || "").split("/").pop() + ":" + e.lineno)); });
  W.addEventListener("unhandledrejection", function (e) { err(e.reason, place(e.reason)); });
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function clean(t) { return String(t || "").replace(/\s+/g, " ").trim(); }
  function shown(el) {
    if (!el.isConnected || el.closest("#m-dock.shut .mdock-well")) return false;
    if (typeof el.checkVisibility === "function" && !el.checkVisibility()) return false;   /* inside a folded <details> it still has a place and a size */
    var r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false;
    var c = W.getComputedStyle(el); if (c.visibility === "hidden" || c.display === "none" || c.pointerEvents === "none") return false;
    for (var p = el; p && p !== D.documentElement; p = p.parentElement) { if (p.hidden || p.inert || p.getAttribute("aria-hidden") === "true") return false; if (Number(W.getComputedStyle(p).opacity) < 0.05) return false; }
    return true;
  }
  function off(el) { return el.disabled || el.getAttribute("aria-disabled") === "true"; }
  function name(el) { return clean(el.getAttribute("aria-label") || el.textContent || el.getAttribute("placeholder") || el.title || el.id || el.value || el.name).slice(0, 48) || "<" + el.tagName.toLowerCase() + (el.className && el.className.split ? "." + String(el.className).split(" ")[0] : "") + ">"; }
  function screen() {
    var on = [].filter.call(D.querySelectorAll('nav [aria-current="page"],nav .on,[role="tab"][aria-selected="true"]'), shown).map(function (x) { return clean(x.textContent).slice(0, 24); });
    var top = [].filter.call(D.querySelectorAll('[role="dialog"],dialog[open],[aria-modal="true"]'), shown).map(function (x) { return clean(x.getAttribute("aria-label") || (x.querySelector("h1,h2,h3,b") || x).textContent).slice(0, 30); });
    var h = [].filter.call(D.querySelectorAll("h1,h2,.wintop b"), shown).slice(0, 2).map(function (x) { return clean(x.textContent).slice(0, 30); });
    return on.concat(h, top.map(function (t) { return "dialog " + t; })).filter(function (x, i, a) { return x && a.indexOf(x) === i; }).join(" > ").replace(/\d+/g, "#") || "start";
  }
  function attrs(el) { return [].map.call(el.attributes, function (a) { return /^data-(?!live|mfx|q-|graph)/.test(a.name) ? a.name + "=" + a.value.slice(0, 40) : ""; }).filter(Boolean).join(","); }
  function sig(el, scr) { var at = attrs(el), id = el.id || ""; return [el.tagName, id, at, clean(name(el)).replace(/\d+/g, "#"), id || at ? "" : scr].join("|"); }
  function kind(el, scr) { return [scr, el.tagName, String(el.className && el.className.split ? el.className : "").replace(/\b(on|open|sel|active|lit)\b/g, "").trim(), [].map.call(el.attributes, function (a) { return /^data-/.test(a.name) ? a.name : ""; }).join("")].join("|"); }
  var SEL = 'button,a[href],[role="button"],[role="tab"],[role="switch"],[role="menuitem"],[role="option"],summary,select,input,textarea,[onclick],[contenteditable="true"]';
  function controls() { return [].filter.call(D.querySelectorAll(SEL), function (el) { return shown(el) && !off(el) && el.type !== "hidden" && !(el.closest && el.closest("[data-walk-skip]")); }); }
  function find(s) { var scr = screen(), l = controls(), i; for (i = 0; i < l.length; i++) if (sig(l[i], scr) === s) return l[i]; return null; }
  function look(path) {
    var over = top(), scr = screen(); S.screens[scr] = (S.screens[scr] || 0) + 1; if (path.length > DEPTH) return;
    controls().slice().reverse().forEach(function (el) {
      if (over && !over.contains(el)) return;
      var s = sig(el, scr); if (S.seen[s]) return;
      var k = kind(el, scr); S.kinds[k] = (S.kinds[k] || 0) + 1; S.seen[s] = 1;
      if (S.kinds[k] > MANY && !el.closest("nav")) return;   /* a long list of the same: a few of them say how it works */
      S.todo.push({ s: s, path: path, n: name(el), at: scr });
    });
  }
  function fault(what, where, why, how) { var k = what + "|" + why.replace(/\d+/g, "#"); if (S.faults.some(function (f) { return f.k === k; })) return; if (W.__walkFault) try { W.__walkFault(what + ' - ' + why); } catch (e) { } S.faults.push({ k: k, what: what, where: where, why: why, how: how || [] }); }
  function covered(el) {
    var r = el.getBoundingClientRect(), x = Math.min(W.innerWidth - 2, Math.max(1, r.left + r.width / 2)), y = r.top + r.height / 2;
    if (y < 0 || y > W.innerHeight || r.left > W.innerWidth || r.right < 0) return "it is outside the screen and cannot be scrolled to";
    /* a finger needs one free place on it: the middle, or a quarter in from a side */
    var t = null, spots = [[x, y], [r.left + r.width / 4, y], [r.right - r.width / 4, y], [x, r.top + r.height / 4], [x, r.bottom - r.height / 4]];
    for (var i = spots.length - 1; i >= 0; i--) { t = D.elementFromPoint(spots[i][0], spots[i][1]); if (!t || t === el || el.contains(t) || t.contains(el)) return ""; }
    var l = t.closest && t.closest("label"); if (l && l.contains(el)) return "";
    if (el.labels && [].some.call(el.labels, function (b) { return b.contains(t); })) return "";
    var sh = t.closest && t.closest(SHEET + ",.pw-win"); if (sh && !sh.contains(el)) return "~";   /* a window is open over it: come back when it is shut */
    var tw = top(); if (tw && !tw.contains(el)) return "~";   /* the dim behind an open window */
    return "covered by " + (t.id ? "#" + t.id : t.tagName.toLowerCase() + (t.className && t.className.split ? "." + String(t.className).split(" ")[0] : ""));
  }
  /* waits until the page is quiet; true when anything at all happened since `from` */
  function settle(from, seen, max) {
    var t0 = Date.now(), last = -1, quiet = 0;
    return (function again() { return wait(40).then(function () { var n = seen(); if (n === last) quiet++; else quiet = 0; last = n; if (quiet >= 2 && (n > 0 || Date.now() - t0 > 450) || Date.now() - t0 > max) return n > 0; return again(); }); })();
  }
  function state(el) { return [el.value, el.checked, el.className, el.getAttribute("aria-expanded"), el.getAttribute("aria-pressed"), el.getAttribute("aria-selected"), el.open, D.activeElement === el].join("|"); }
  function chosen(el) { return el.matches('[aria-selected="true"],[aria-current],[aria-pressed="true"],.on,.sel,.active,[aria-checked="true"]') || !!el.closest('[aria-selected="true"],[aria-current]'); }
  function tap(el, first) {
    var muts = 0, d0 = did, st = state(el), sc = 0, was = chosen(el), tag = el.tagName, type = String(el.type || "").toLowerCase();
    var ob = new W.MutationObserver(function (l) { l.forEach(function (m) { var t = m.target.nodeType === 1 ? m.target : m.target.parentElement; var lv = t && t.closest && t.closest('[data-live],.u-clock,#clock,.clock,canvas,#mfx-field,[data-mfx]'); if (lv && lv !== D.documentElement && lv !== D.body) return; if (m.type === "attributes" && m.attributeName === "style" && t === D.documentElement) return; muts++; }); });
    function scr() { sc++; }
    el.scrollIntoView({ block: "center", inline: "center" });
    return wait(first ? 60 : 15).then(function () {
      if (!el.isConnected) return true;
      ob.observe(D.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
      D.addEventListener("scroll", scr, true);
      var act;
      try {
        if (tag === "SELECT") { var o = el.options.length; if (o > 1) { el.selectedIndex = (el.selectedIndex + 1) % o; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); } did++; }
        else if (tag === "TEXTAREA" || el.isContentEditable || tag === "INPUT" && !/^(checkbox|radio|button|submit|reset|range|color|file)$/.test(type)) {
          el.focus(); var t = type === "number" ? "7" : /url/.test(type) ? "https://example.com" : "practice 1";
          if (el.isContentEditable) el.textContent = t; else { var set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value"); if (set && set.set) set.set.call(el, t); else el.value = t; }
          el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); did++;
        } else if (type === "range") { var mx = Number(el.max || 100), mn = Number(el.min || 0); el.value = Number(el.value) >= mx ? mn : mx; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); did++; }
        else {
          var r = el.getBoundingClientRect(), o2 = { bubbles: true, cancelable: true, composed: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pointerId: 1, isPrimary: true, pointerType: "touch", button: 0 };
          if (W.PointerEvent) el.dispatchEvent(new W.PointerEvent("pointerdown", Object.assign({ buttons: 1 }, o2)));
          if (W.PointerEvent) el.dispatchEvent(new W.PointerEvent("pointerup", o2));
          if (el.isConnected) { if (typeof el.click === "function") el.click(); else el.dispatchEvent(new MouseEvent("click", o2)); }
        }
      } catch (e) { err(e, place(e)); }
      return settle(0, function () { return muts + (did - d0) + sc + (el.isConnected && state(el) !== st ? 1 : 0) + errs.length; }, 1200);
    }).then(function (any) { ob.disconnect(); D.removeEventListener("scroll", scr, true); return any || was || tag === "INPUT" && /radio/.test(type) && el.checked; });
  }
  function back() {
    var was = screen(), n = D.documentElement.innerHTML.length;
    try { if (typeof W.meridianBack === "function") W.meridianBack(); } catch (e) { err(e, place(e)); }
    try { D.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); } catch (e) { }
    return wait(90).then(function () { return screen() !== was || Math.abs(D.documentElement.innerHTML.length - n) > 40; });
  }
  /* back to the app's first screen: close what is open, then the first tab */
  var SHEET = '[role="dialog"]:not(.pw-win),dialog[open],[aria-modal="true"]:not(.pw-win)';
  function top() { return [].filter.call(D.querySelectorAll(SHEET), shown).filter(function (x) { var r = x.getBoundingClientRect(), t = D.elementFromPoint(Math.min(W.innerWidth - 2, Math.max(1, r.left + r.width / 2)), Math.min(W.innerHeight - 2, Math.max(1, r.top + Math.min(r.height / 2, 60)))); return !!t && (x === t || x.contains(t)); })[0] || null; }
  /* what the phone's back button leaves open is a fault of its own, told once; then its own Close is tapped */
  function shut(n) {
    var t = top(); if (!t || n > 5) return Promise.resolve();
    var label = clean(t.getAttribute("aria-label") || (t.querySelector("h1,h2,h3,b") || t).textContent).slice(0, 40);
    if (label) fault("Back", label, "the phone's back button does not close it");
    var b = [].filter.call(t.querySelectorAll("button,[role=button]"), shown).filter(function (x) { return /^(close|done|cancel|back|zatvori|×|✕|x|skip|later|not now|–|—)$/i.test(name(x)) || /close/i.test(attrs(x) + x.id + x.className); })[0];
    if (b) b.click(); else { t.remove(); fault(label || "a window", screen(), "it has no way to close it"); }
    return wait(160).then(function () { return shut(n + 1); });
  }
  function home() {
    var i = 0; return (function again() { return back().then(function (m) { if (m && ++i < 6) return again(); return shut(0).then(function () { [].forEach.call(D.querySelectorAll(".pw-win [data-pwx],#lgx"), function (x) { x.click(); });   /* Chat's port windows and its live test float over the page until they are closed */
      var dk = D.querySelector("#m-dock:not(.shut) .mdock-tab"); if (dk) dk.click();   /* the drawer at the edge is shut again: open, it lies over the page */
      var t = D.querySelector('nav[aria-label="Main"] button') || D.querySelector("nav button"); if (t && shown(t)) { t.click(); return wait(140); } }); }); })();
  }
  function goTo(path) {
    return home().then(function () { return path.reduce(function (p, s) { return p.then(function (ok) { if (!ok) return false; var el = find(s); if (!el) return false; return tap(el).then(function () { return true; }); }); }, Promise.resolve(true)); });
  }
  function save() { mark(S); }
  /* before a control is named, it gets its last try on a page loaded anew: an answer that practice never let end, or a message
     still on the screen, is this walk's doing and not the control's */
  function anew(t) {
    if (t.anew || (S.anew || 0) >= 25) return false;
    t.anew = 1; S.anew = (S.anew || 0) + 1; S.now = null; S.todo.push(t); save(); W.location.reload(); return true;
  }
  function step() {
    if (Date.now() - S.at > S.max) return finish(S.todo.length);
    var t = S.todo.pop(); if (!t) return finish(0);
    var el = find(t.s);
    return (el ? Promise.resolve(el) : goTo(t.path).then(function () { errs = []; return find(t.s); })).then(function (el) {
      if (!el) { S.lost = (S.lost || 0) + 1; return; }
      el.scrollIntoView({ block: "center", inline: "center" });
      var how = t.path.map(function (p) { return p.split("|")[3]; }).concat(t.n);
      return wait(20).then(function () {
        var cv = covered(el); if (!cv) return;
        if (!t.again) { t.again = 1; S.todo.push(t); return goTo(t.path).then(function () { return "later"; }); }
        return wait(/toast|mst|snack|pill/i.test(cv) ? 4500 : 320).then(function () {   /* a message goes by itself */ if (el.isConnected && shown(el)) { cv = covered(el);
          ["start", "end"].forEach(function (b) { if (cv && cv !== "~") { el.scrollIntoView({ block: b, inline: "center" }); if (!covered(el)) cv = ""; } });   /* what floats at one height lets go of it when the page is scrolled */
          if (cv && cv !== "~") { if (anew(t)) return new Promise(function () { }); fault(t.n, t.at, cv, how); t.named = 1; } } });
      }).then(function (when) {
        if (when === "later" || !el.isConnected) return;
        S.now = { n: t.n, at: t.at }; S.tapped++; save(); errs = []; var tt = Date.now();
        return tap(el, true).then(function (any) {
          S.now = null; S.slow = Math.max(S.slow || 0, Date.now() - tt);
          if (errs.length) errs.slice(0, 2).forEach(function (m) { fault(t.n, t.at, m, how); });
          else if (!any && !t.named && el.isConnected && !off(el) && el.type !== "color" && !/^(reset|clear|undo)\b/i.test(t.n)) { if (!t.twice) { t.twice = 1; S.todo.push(t); S.tapped--; return goTo(t.path); } S.tapped--; if (anew(t)) return new Promise(function () { }); S.tapped++; fault(t.n, t.at, "nothing happens", how); }   /* once more from a fresh screen: it may only have said again what it already said */
          look(t.path.concat(t.s)); save();
        });
      });
    }).then(function () { return step(); });
  }
  function finish(left) {
    if (ended) return; ended = true;
    if (S.touched) fault("the walk", screen(), "you touched the screen, so it stopped");
    var r = { at: Date.now(), ms: Date.now() - S.at, tapped: S.tapped, screens: Object.keys(S.screens).length, left: left, lost: S.lost || 0, reloads: S.reloads || [], faults: S.faults.map(function (f) { return { what: f.what, where: f.where, why: f.why, how: f.how }; }), names: Object.keys(S.screens).slice(0, 200) };
    try { real.set.call(LS, RESULT, JSON.stringify(r)); } catch (e) { }
    mark(null); W.MeridianWalkDone = r;
    if (!W.__walkStay) setTimeout(function () { W.location.reload(); }, 200);
  }
  /* a finger ends it: the page belongs to the person who touches it */
  var ended = false;
  W.addEventListener("pointerdown", function (e) { if (!e.isTrusted || ended) return; e.stopImmediatePropagation(); e.preventDefault(); S.touched = true; S.max = 0; }, true);
  function banner() {
    var b = D.createElement("div"); b.setAttribute("data-walk-skip", "1"); b.setAttribute("aria-hidden", "true");
    b.style.cssText = "position:fixed;left:50%;top:4px;transform:translateX(-50%);z-index:2147483647;pointer-events:none;padding:3px 12px;border-radius:99px;background:rgba(0,0,0,.82);color:#fff;font:600 11px system-ui;white-space:nowrap";
    b.textContent = "Self-Test practice: nothing here is real. Touch to stop."; D.documentElement.appendChild(b);
  }
  W.addEventListener("load", function () {
    banner();
    if (open.length) { fault("the walk", "start", "it did not begin: " + open.join(", ") + " could not be fenced, so a tap could have acted on the phone"); finish(1); return; }
    if (S.now) { (S.reloads = S.reloads || []).push(S.now); S.now = null; }   /* this control loaded the page again: the walk goes on after it */
    wait(1500).then(function () { if (!S.begun) { S.begun = true; if (errs.length) errs.forEach(function (m) { fault("start", "the page opens", m); }); } errs = []; look([]); return step(); })
      .catch(function (e) { fault("the walk", screen(), "it stopped: " + String(e && e.stack || e).slice(0, 200)); finish(S.todo.length); });
  });
})(window);
