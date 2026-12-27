/* MERIDIAN_EYE  meridian-eye.js (care/eye): an app looks at its own page the way its owner sees it, and repairs what it may.

   When a page has come to rest it measures what is really drawn (boxes, text, what lies on top at a point), never what the code
   meant. A fault counts only when two looks, more than a second apart, both find it:
     raw       a word of the machine on the page: undefined, NaN, [object Object], <think>, a written \n
     cut       words that do not fit their box and are cut without a sign
     wide      something that reaches over the edge of the screen, where nothing can be scrolled
     covered   a control whose middle belongs to something else, at the end of the scroll, so that no finger reaches it
     small     a control that a finger 24 px wide misses (WCAG 2.2, 2.5.8): asked at the points, since many reach further than they look
     waiting   "Checking…", "Loading…" that stands for half a minute
     long      a page of more than two and a half screens to scroll: what it can do is not seen
     false     a number that is not the one measured now (a page names its numbers with MeridianEye.truth)
   cut, wide, covered and small have one repair each, a rule of style and nothing else. It is a trial: the page is measured again,
   and the rule stays only when that fault is gone and no other has come; else the page is as it was. What stayed is kept for
   this version of the app and set again when the app opens. A new version starts from nothing, since it may have done it itself.
   What was found, what was tried and what was measured before and after goes to the family's shared data (eye), for Core's
   Health, Eye. No text of the owner is written there: a fault in a box he writes in, or in an answer, is not looked at.

   MeridianEye.look() -> [fault]            one look, now
   MeridianEye.truth(name, shown, real, tolerance, fix)   shown() and real() give numbers or null
   MeridianEye.seen() -> [record]           this app's records       MeridianEye.forget()   its rules and records go */
(function (W) {
  "use strict";
  var D = W.document; if (W.MeridianEye || !D || !D.addEventListener) return;
  var REST = 1500, AGAIN = 1300, EVERY = 12000, MOST = 1400, WAITS = 30000, FINGER = 24;
  var OWN = "pre,code,textarea,input,select,[contenteditable],svg,canvas,video,iframe,[data-eye-skip],.md,.x-msg,.msg,#mau,.mw-win,.tw-pre";
  var ACT = "button,a[href],[role=button],[role=tab],input[type=checkbox],input[type=radio],select,summary";
  var RAW = [/\[object \w+\]/, /<\/?think>/i, /(^|[\s:(])(undefined|NaN)($|[\s.,;:)%])/, /\\n/];
  var app = "", ver = "", rules = {}, records = {}, truths = [], waits = [], timer = 0, last = 0, moved = 0, busy = false, sheet = null, cost = 0;

  function name() { return String(W.MERIDIAN_APP || (D.documentElement && D.documentElement.getAttribute("data-family")) || "app"); }
  function version() {
    try { if (W.MeridianPhone && W.MeridianPhone.version) return String(W.MeridianPhone.version()); } catch (e) { }
    try { if (W.MeridianCore && W.MeridianCore.call) return String(JSON.parse(W.MeridianCore.call("core.info", "{}")).version || ""); } catch (e) { }
    return "";
  }
  function keep(k, v) { try { if (v === undefined) return JSON.parse(W.localStorage.getItem(k) || "null"); W.localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } return null; }
  function share() { try { if (W.MeridianData) W.MeridianData.put("eye", app, JSON.stringify({ v: ver, at: Date.now(), cost: cost, list: list().slice(0, 40) })); } catch (e) { } }
  function list() { return Object.keys(records).map(function (k) { return records[k]; }).sort(function (a, b) { return b.at - a.at; }); }

  /* a selector that finds the element again after the page was drawn anew, or "" when there is none that means it */
  function path(el) {
    var out = [], n = 0;
    for (var e = el; e && e.nodeType === 1 && e !== D.body && n < 4; e = e.parentNode, n++) {
      if (e.id && /^[A-Za-z][\w-]*$/.test(e.id)) { out.unshift("#" + e.id); break; }
      var c = String(e.getAttribute("class") || "").split(/\s+/).filter(function (x) { return /^[A-Za-z][\w-]*$/.test(x) && !/^(on|up|open|active|sel|pri|busy|ok|no|bad|warn|wait)$/.test(x); }).slice(0, 2);
      out.unshift(e.tagName.toLowerCase() + c.map(function (x) { return "." + x; }).join(""));
    }
    var s = out.join(" > "); if (!/[.#]/.test(s)) return "";
    try { return D.querySelector(s) ? s : ""; } catch (x) { return ""; }
  }
  function words(el) { return String(el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 60); }
  function box(el) { return el.getBoundingClientRect(); }
  function own(el) { for (var c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 3 && /\S/.test(c.nodeValue)) return true; return false; }
  function scrolls(el, x) { for (var e = el.parentElement; e; e = e.parentElement) { var o = W.getComputedStyle(e)[x ? "overflowX" : "overflowY"]; if ((o === "auto" || o === "scroll") && (x ? e.scrollWidth > e.clientWidth + 1 : e.scrollHeight > e.clientHeight + 1)) return e; } return null; }
  function round(r) { return Math.round(r.width) + "×" + Math.round(r.height); }

  /* how far a control is met around its middle, up to FINGER; a control at the screen's edge is met there by any finger */
  function met(el, r) {
    var x = r.left + r.width / 2, y = r.top + r.height / 2, d = FINGER / 2 - 0.5, W1 = D.documentElement.clientWidth, H1 = W.innerHeight;
    function hit(a, b) { if (a < 0 || b < 0 || a >= W1 || b >= H1) return true; var t = D.elementFromPoint(a, b); return !!t && (t === el || el.contains(t)); }
    return { w: hit(x - d, y) && hit(x + d, y), h: hit(x, y - d) && hit(x, y + d), mid: hit(x, y) };
  }
  function look() {
    var out = [], t0 = W.performance && W.performance.now ? W.performance.now() : Date.now(), w = D.documentElement.clientWidth, h = W.innerHeight, all = D.body ? D.body.querySelectorAll("*") : [], still = [], now = Date.now();
    function add(kind, el, why, was, more) { var p = path(el); out.push(Object.assign({ kind: kind, el: el, path: p, words: words(el), why: why, was: was, id: kind + "|" + (p || el.tagName) + "|" + words(el).replace(/\d+/g, "#") }, more || {})); }
    for (var i = 0, n = 0; i < all.length && n < MOST; i++) {
      var el = all[i]; if (!el.getClientRects || /^(SCRIPT|STYLE|BR|I|TEMPLATE)$/.test(el.tagName) || el.closest(OWN)) continue;
      var act = el.matches(ACT), txt = own(el); if (!act && !txt) continue;
      var r = box(el); if (r.width < 1 || r.height < 1 || r.bottom < 0 || r.top > h) continue; n++;
      var s = W.getComputedStyle(el); if (s.visibility !== "visible" || Number(s.opacity) === 0) continue;
      if (txt) {
        var t = ""; for (var c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 3) t += c.nodeValue;
        t = t.replace(/\s+/g, " ").trim();
        if (RAW.some(function (x) { return x.test(t); })) add("raw", el, "A word of the machine stands on the page.", t.slice(0, 40));
        if (/^(Checking|Loading|Reading|Waiting|Asking|Opening)\b.{0,60}(…|\.\.\.)$/.test(t)) still.push({ el: el, t: t });
        if ((s.overflowX === "hidden" || s.overflowX === "clip") && el.scrollWidth > el.clientWidth + 2 && s.textOverflow !== "ellipsis" && !el.title) add("cut", el, "Words are cut without a sign.", el.clientWidth + " of " + el.scrollWidth + " px");
        if (r.right > w + 2 && r.left < w && !scrolls(el, true) && s.position !== "fixed") add("wide", el, "It reaches over the edge of the screen.", Math.round(r.right - w) + " px over");
      }
      if (act && !el.disabled) {
        var m = (r.width < FINGER || r.height < FINGER) && r.left >= 0 && r.right <= w ? met(el, r) : null;
        if (m && m.mid && (!m.w || !m.h) && s.display !== "inline") add("small", el, "Too small for a finger.", round(r) + " px");
        var x = r.left + r.width / 2, y = r.top + r.height / 2;
        if (x > 0 && x < w && y > 0 && y < h) {
          var top = D.elementFromPoint(x, y), over = top && top !== el && !el.contains(top) && !top.contains(el) ? top : null, sc = over && scrolls(el, false);
          if (over && !over.closest(OWN + ",[role=dialog],[aria-modal=true]") && over.closest("body > *") && (!sc || sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 2)) {
            var lid = over; while (lid && lid !== D.body && !/fixed|sticky|absolute/.test(W.getComputedStyle(lid).position)) lid = lid.parentElement;
            for (var up = lid && lid !== D.body ? lid : over, tall = 0; up && up !== D.body && !up.contains(el); up = up.parentElement) if (/fixed|absolute/.test(W.getComputedStyle(up).position)) tall = Math.max(tall, box(up).height);
            if (Math.max(tall, box(lid && lid !== D.body ? lid : over).height) > h * 0.35) continue;   /* a sheet or a window the owner opened, not a bar */
            add("covered", el, "Something else lies on it.", "under " + words(over).slice(0, 24), { room: sc, lid: lid && lid !== D.body ? lid : over });
          }
        }
      }
    }
    /* the page's own scroll, the largest one that fills the width; a list of the owner's things may be as long as it is */
    var pages = D.querySelectorAll("main,[role=main],.u-main,[data-page-scroll]"); Array.prototype.forEach.call(pages, function (m) {
      var r = box(m); if (r.height < h * 0.4 || m.scrollHeight < m.clientHeight * 2.5) return;
      add("long", m, "Too long to see what it can do.", (m.scrollHeight / m.clientHeight).toFixed(1) + " screens");
    });
    waits = still.map(function (q) { var old = waits.filter(function (a) { return a.el === q.el && a.t === q.t; })[0]; return old || { el: q.el, t: q.t, at: now }; });
    waits.forEach(function (q) { if (now - q.at >= WAITS) add("waiting", q.el, "It has been waiting for " + Math.round((now - q.at) / 1000) + " s.", q.t.slice(0, 40)); });
    truths.forEach(function (q) {
      var a = null, b = null; try { a = q.shown(); b = q.real(); } catch (e) { return; }
      if (a == null || b == null || !isFinite(a) || !isFinite(b) || Math.abs(a - b) <= q.tol) return;
      out.push({ kind: "false", id: "false|" + q.name, path: "", words: q.name, why: "The page says one number, the phone another.", was: "shows " + a + ", measured " + Math.round(b * 10) / 10, truth: q });
    });
    cost = Math.round(((W.performance && W.performance.now ? W.performance.now() : Date.now()) - t0) * 10) / 10;
    return out;
  }

  /* one rule for one fault; "" when it is not the Eye's to repair */
  function rule(f) {
    if (!f.path) return "";
    if (f.kind === "cut") return f.path + "{white-space:normal!important;overflow-wrap:anywhere!important;height:auto!important}";
    if (f.kind === "wide") return f.path + "{max-width:100%!important;min-width:0!important;overflow-wrap:anywhere!important;white-space:normal!important}";
    if (f.kind === "small") {   /* it reaches further, and looks as it did */
      var free = ["::after", "::before"].filter(function (p) { var c = W.getComputedStyle(f.el, p).content; return !c || c === "none" || c === "normal"; })[0], z = Math.max(0.3, box(f.el).height / (f.el.offsetHeight || 1)), px = Math.ceil(32 / z);
      return !free ? "" : (W.getComputedStyle(f.el).position === "static" ? f.path + "{position:relative!important}" : "") + f.path + free + "{content:\"\"!important;position:absolute!important;left:50%!important;top:50%!important;width:max(100%," + px + "px)!important;height:max(100%," + px + "px)!important;transform:translate(-50%,-50%)!important}";
    }
    if (f.kind === "covered" && f.room) { var p = path(f.room), lid = box(f.lid), rm = box(f.room), need = Math.ceil(rm.bottom - lid.top) + 12; return p && need > 0 && need < W.innerHeight * 0.6 ? p + "{box-sizing:border-box!important;padding-bottom:" + need + "px!important}" : ""; }
    return "";
  }
  function lay() {
    var css = Object.keys(rules).map(function (k) { return rules[k]; }).join("\n");
    if (!sheet || !sheet.parentNode) { sheet = D.createElement("style"); sheet.setAttribute("data-eye", ""); (D.head || D.documentElement).appendChild(sheet); }
    if (sheet.textContent !== css) sheet.textContent = css;
  }
  function count(l) { var o = {}; l.forEach(function (f) { o[f.kind] = (o[f.kind] || 0) + 1; }); return o; }
  /* the repaired kind has to be fewer, every other kind at most as many */
  function worse(a, b, kind) { return Object.keys(b).some(function (k) { return k !== "waiting" && k !== "false" && k !== "long" && b[k] > (a[k] || 0) - (k === kind ? 1 : 0); }); }
  function record(f, how, after) {
    var old = records[f.id]; records[f.id] = { id: f.id, kind: f.kind, words: f.words, why: f.why, was: String(f.was || ""), how: how, after: after || "", at: Date.now(), times: (old ? old.times : 0) + 1 };
    var k = list(); if (k.length > 60) k.slice(60).forEach(function (r) { delete records[r.id]; });
  }
  function repair(f, before) {
    if (f.kind === "false" && f.truth.fix) { try { f.truth.fix(); } catch (e) { } var a = null, b = null; try { a = f.truth.shown(); b = f.truth.real(); } catch (e) { } var good = a != null && b != null && Math.abs(a - b) <= f.truth.tol; record(f, good ? "repaired" : "open", good ? "shows " + a : ""); return; }
    var css = rule(f); if (!css || rules[f.id]) { record(f, "open"); return; }
    var room = f.room, at = room ? room.scrollTop : 0;
    rules[f.id] = css; lay(); if (room) room.scrollTop = room.scrollHeight;   /* the end of the scroll is where it was covered */
    var after = look(), same = after.some(function (g) { return g.id === f.id; }) || worse(count(before), count(after), f.kind);
    if (room) room.scrollTop = at;
    if (same) { delete rules[f.id]; lay(); record(f, "tried", "The repair did not help, so the page is as it was."); return; }
    var el = f.path ? D.querySelector(f.path) : null; record(f, "repaired", el ? round(box(el)) + " px, no fault left there" : "no fault left there");
  }
  function hidden() { return !!D.hidden; }
  function rest() { return Date.now() - moved > REST; }
  function round2() {
    if (busy || hidden() || !rest()) return wait(REST);
    busy = true; last = Date.now(); var one = look(), ids = {}; one.forEach(function (f) { ids[f.id] = 1; });
    if (!one.length) { busy = false; return; }
    W.setTimeout(function () {
      busy = false; if (hidden() || !rest()) return wait(REST);
      var two = look(), sure = two.filter(function (f) { return ids[f.id]; }), did = 0, seen = {};
      sure.forEach(function (f) {
        if (seen[f.id] || did >= 4) return; seen[f.id] = 1; var r = records[f.id];
        if (r && r.how !== "repaired" && Date.now() - r.at < 6 * 3600e3) return;   /* known and still open: not tried again and again */
        did++; repair(f, two);
      });
      if (did) { keep("eye-rules", { v: ver, rules: rules, records: records }); share(); }
    }, AGAIN);
  }
  function wait(ms) { if (timer) W.clearTimeout(timer); timer = W.setTimeout(function () { timer = 0; round2(); }, Math.max(ms, last + EVERY - Date.now())); }
  function touch() { moved = Date.now(); }

  function truth(n, shown, real, tol, fix) { truths = truths.filter(function (q) { return q.name !== n; }).concat([{ name: n, shown: shown, real: real, tol: tol == null ? 1 : tol, fix: fix }]); }
  function forget() { rules = {}; records = {}; lay(); keep("eye-rules", { v: ver, rules: rules, records: records }); share(); }
  function begin() {
    app = name(); ver = version(); var k = keep("eye-rules");
    if (k && k.v === ver && ver) { rules = k.rules || {}; records = k.records || {}; } else keep("eye-rules", { v: ver, rules: {}, records: {} });
    lay(); touch(); wait(REST * 2);
    ["touchstart", "touchmove", "scroll", "keydown", "resize"].forEach(function (e) { W.addEventListener(e, touch, { passive: true, capture: true }); });
    D.addEventListener("click", function () { touch(); last = Math.min(last, Date.now() - EVERY + REST); wait(REST); }, true);   /* another page was opened, most likely */
    D.addEventListener("visibilitychange", function () { if (!D.hidden) { touch(); wait(REST); } });
    if (W.MeridianClock && W.MeridianClock.every) W.MeridianClock.every(30, function () { if (!hidden() && waits.length) wait(0); }, { name: "care.eye" });   /* only what waits has to be looked at again by itself */
  }
  W.MeridianEye = { look: look, truth: truth, seen: list, forget: forget, _round: round2, _begin: begin };
  if (D.readyState === "complete") begin(); else W.addEventListener("load", begin);
})(window);
