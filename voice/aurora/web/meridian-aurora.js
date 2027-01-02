/* MERIDIAN_AURORA  meridian-aurora.js 3.0.10: Aurora, the assistant, in all five apps (the Deck loads this file).

   She is not a script that reads out steps. She works from what is true on this phone, now:
     memory      Core data "aurora/state": met, your name (auralis/name, shared with her voice), what she has shown and
                 what was done, what she already told you (so nothing is said twice). Kept in Core, so all five apps share it.
     the screen  which app and page you are on, the page's own title and words, the controls on it (the Deck's discover)
     the state   setup, Health, look-alike cards, running work, the phone: read from Core each time, never assumed
   What she does:
     first meeting   she introduces herself, asks your name, offers to show you around or to let you explore alone
     the tour        goals with a real check each: what is done is said and skipped; a goal shows its control on the
                     screen (a ring that follows it) and is done when you did it, not when she finished talking
     conversation    what she understands by herself (guide me, next, repeat, what is this, where am I, what now, I will
                     go on alone, small talk, the Deck's commands, cards that answer a question); anything else goes to
                     Chat's model when it runs on this phone, with the screen and the cards as its context. No model
                     running: she says so plainly and says what she can do.
     she speaks up   rarely, once per thing: look-alike cards to merge, something in Health that needs you, work you
                     are benchmarking; never while you type, never twice in three minutes
   Her words are shown on a short card beside the orb (her button above it); she also speaks them when her voice is on the phone.
   3.0.12: she runs only when you tap her button or say "Aurora" (and once at start: the first meeting, a tour going on);
   a conversation that ended closes 3 s after her last word. The first meeting can be turned off in the Voice studio.
   You move her card by holding it anywhere (its buttons, words and field too) and moving past a few px; a tap stays a tap.
   Where you put it is yours: kept for all five apps, never moved for you; a double tap on her header puts her back. Her own
   place (nothing put) is left of the orb, off the deck; while her card shows she lifts the orb above it.
   MeridianAurora: open, close, hear(text) -> handled, say(text, chips), tour(), state() */
(function (W) {
  "use strict";
  if (W.MeridianAurora) return;
  var D = document, APP = String(W.MERIDIAN_APP || "core");
  var NAMES = { core: "Core", chat: "Chat", gaming: "Gaming", parallel: "Parallel", nullcloud: "NullCloud", glegoo: "GleGoo" };
  var PKG = { core: "com.meridian.core", chat: "com.meridian.chat", gaming: "com.meridian.shell.gaming", parallel: "com.meridian.parallel", nullcloud: "com.meridian.nullcloud", glegoo: "com.meridian.glegoo" };
  /* what each app is for, in one line (the apps' own documentation) */
  var ABOUT = {
    core: "Core is the hub: the family's shared knowledge, its health, my voice, and the helper that changes settings without root.",
    chat: "Chat is AI on the phone: local models in Termux, or a provider you choose, with the family's cards behind every answer.",
    gaming: "Gaming shows the CPU clusters and the GPU live, with clock profiles, the heat guard and memory release. Every value is read back from the phone.",
    parallel: "Parallel is Termux with a co-pilot: one-tap plans, a console that fixes known errors, file tools and Meridian Doctor.",
    nullcloud: "NullCloud reads a link or text you give it: a summary, the steps, or the answer to your question, kept for the whole family.",
    glegoo: "GleGoo is for everything of Google: Gemini, your mail, calendar and files there, pictures, films and programs. Say it to me and I lay it there for you; you send it."
  };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function J(s) { try { return JSON.parse(String(s || "null")); } catch (e) { return null; } }
  /* 3.0.12: whether Core answers is asked once in 30 s, not on every read (each ask was a call into Core) */
  var dataAt = 0, dataOk = false;
  function data() {
    var d = W.MeridianData, now = Date.now();
    if (!d || typeof d.get !== "function") return null;
    if (now - dataAt >= 30000) { dataAt = now; try { dataOk = String(d.available ? d.available() : "1") === "1"; } catch (e) { dataOk = false; } }
    return dataOk ? d : null;
  }
  function still() { try { var m = String((J(localStorage.getItem("m-prefs")) || {}).motion || ""); return /^(off|reduce)$/.test(m) || (W.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; } }

  /* ---------------------------------------------------------------- memory (Core data, local when there is no Core) */
  var KEY = "meridian-aurora";
  function load() {
    var d = data(), s = null;
    try { s = d ? J(d.get("aurora", "state")) : null; } catch (e) { }
    if (!s) s = J(localStorage.getItem(KEY));
    s = s || {}; touring = !!s.tour; s.done = s.done || {}; s.shown = s.shown || {}; s.told = s.told || {};
    return s;
  }
  var touring = false;
  function save(s) {
    s.at = Date.now(); touring = !!s.tour;
    var v = JSON.stringify(s), d = data();
    try { localStorage.setItem(KEY, v); } catch (e) { }
    try { if (d && d.put) d.put("aurora", "state", v); } catch (e) { }
  }
  function name() { var d = data(); try { return String((d && d.get("auralis", "name")) || "").trim().slice(0, 40); } catch (e) { return ""; } }
  function setName(n) {
    n = String(n || "").trim().replace(/[.!?]+$/, "").slice(0, 40); n = n.charAt(0).toUpperCase() + n.slice(1);
    var d = data(); try { if (d && d.put) d.put("auralis", "name", n); } catch (e) { }
    return n;
  }
  function you(pre) { var n = name(); return n ? (pre || ", ") + n : ""; }

  /* ---------------------------------------------------------------- the screen */
  function shown(e) { if (!e || !e.getBoundingClientRect) return false; var r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && getComputedStyle(e).visibility !== "hidden"; }
  function mine(e) { return e.closest && e.closest("#mau,#mau-btn,#mdk-orb,#m-dock,.mdk-veil,.mdk-gv,#mau-ring"); }
  function screen() {
    var page = "", title = "", words = "";
    /* the page: the nav or tab that is on now */
    D.querySelectorAll('nav [aria-current],nav .on,[role=tab][aria-selected=true],[role=tablist] .on,[data-tab].on,[data-nav].on').forEach(function (e) { if (!page && !mine(e) && shown(e)) page = (e.getAttribute("aria-label") || e.textContent || "").replace(/\s+/g, " ").trim().slice(0, 40); });
    /* its own words: the first visible heading and the first visible sentence under it */
    var hs = D.querySelectorAll("h1,h2,h3,.sec,.title,[class*=title]");
    for (var i = 0; i < hs.length && !title; i++) if (!mine(hs[i]) && shown(hs[i])) { var t = hs[i].textContent.replace(/\s+/g, " ").trim(); if (t.length > 2 && t.length < 60) title = t; }
    var ps = D.querySelectorAll("p,.muted,small");
    for (var j = 0; j < ps.length && !words; j++) if (!mine(ps[j]) && shown(ps[j])) { var w = ps[j].textContent.replace(/\s+/g, " ").trim(); if (w.length > 40) words = w.split(/(?<=[.!?])\s/)[0].slice(0, 220); }
    var controls = []; try { controls = (MeridianPage.need("shell.deck") && MeridianPage.need("shell.deck").discover ? MeridianPage.need("shell.deck").discover() : []).map(function (a) { return a.label; }).slice(0, 30); } catch (e) { }
    return { app: APP, page: page, title: title, words: words, controls: controls };
  }
  /* a control on the screen by its words (a button, a tab, a field) */
  function control(re) {
    var hit = null;
    D.querySelectorAll('button,[role=button],[role=tab],a[href],[data-tab],[data-xopen],[data-nav],input,textarea').forEach(function (e) {
      if (hit || mine(e) || !shown(e)) return;
      var l = (e.getAttribute("aria-label") || e.getAttribute("placeholder") || e.textContent || "").replace(/\s+/g, " ").trim();
      if (re.test(l)) hit = e;
    });
    return hit;
  }

  /* ---------------------------------------------------------------- what is true now (read each time) */
  function setup() { try { var s = W.MeridianCore && MeridianCore.call ? J(MeridianCore.call("setup.state", "{}")) : null; if (s) return s; } catch (e) { } var d = data(); return d ? J(d.get("setup", "state")) : null; }
  function health() { var d = data(); try { return d ? J(d.get("health", "maint")) : null; } catch (e) { return null; } }
  /* look-alike pairs only (the Deck's "waiting" count also has new crashes) */
  function waitingCards() { try { return MeridianPage.need("shell.deck") && MeridianPage.need("shell.deck").waiting ? (MeridianPage.need("shell.deck").waiting().pairs || 0) : 0; } catch (e) { return 0; } }
  /* a benchmark running: Gaming's own (its Abort button shows while it runs), or a family job that says so */
  function benching() {
    var ab = D.getElementById("benchabort"); if (ab && !ab.hidden && shown(ab)) return true;
    return false;   /* 3.0.11: not five job lists from Core; Gaming's own Abort button says it */
  }
  function jobs() { try { return MeridianPage.need("shell.deck") && MeridianPage.need("shell.deck").jobs ? MeridianPage.need("shell.deck").jobs() : []; } catch (e) { return []; } }
  function missingSetup(s) {
    return ((s && s.steps) || []).filter(function (x) { return x.state !== "done" && x.state !== "optional"; });
  }

  /* ---------------------------------------------------------------- her button, her card and the ring */
  /* 3.0.12: a round button above the orb, a short card and a slim strip (write, speak, send). Shown and hidden by class only
     (opacity, visibility, transform), styles written only when they change; nothing runs until you tap her or say "Aurora",
     and a conversation that ended closes by itself 3 s after her last word */
  var box = null, btn = null, ring = null, ringOn = null, ringRaf = 0, chips = [], wait = null, history = [], endT = 0, orbSeen = null;
  var utter = null, held = "";   /* what she is saying now, and the tail not yet spoken when the voice was cut */
  var pos = null, tx = 0, ty = 0, drag = null, tapAt = 0, dragEnd = 0;   /* where you put her card (see place) */
  var sheetSeen = null, sheetObs = null;   /* the deck's open sheet, watched while it is open (it grows, the keyboard moves it) */
  /* her look is the system's (Core's UEFI screen and the family frame): a dark panel, thin accent lines, square corners
     with a bracket, mono labels. Every colour comes from the screen she is on: Core's --u-* (all its styles, light and
     amber too), else the family frame's --mf-*, else the suite theme's --th-*, so she changes with the theme. */
  var CSS = "html.mau-open *:not(#mau):not(#mau *){-webkit-backdrop-filter:none!important;backdrop-filter:none!important}"
    + ":root{--au-a:var(--u-a,var(--mf-a,var(--th-accent,#4fd1ff)));--au-b:var(--u-b,var(--mf-b,var(--th-accent2,#a78bfa)));"
    + "--au-bg:var(--u-bg,var(--mf-bg,var(--th-bg,#04060b)));--au-fg:var(--u-fg,var(--th-text,var(--mf-fg,#d6e2f2)));--au-mut:var(--u-mut,var(--mf-mut,var(--th-muted,#7b88a1)));"
    + "--au-line:var(--u-line,var(--mf-line,rgba(110,170,255,.17)));--au-line2:var(--u-line2,var(--mf-line2,rgba(110,170,255,.32)));"
    + "--au-mono:ui-monospace,'JetBrains Mono','Roboto Mono','SFMono-Regular',Menlo,monospace;--au-r:var(--mf-r,2px)}"
    + "#mau-btn{position:fixed;right:18px;bottom:158px;z-index:2147482000;width:44px;height:44px;border-radius:var(--au-r);padding:0;border:1px solid var(--au-line2);"
    + "background:color-mix(in srgb,var(--au-bg) 88%,var(--au-a));box-shadow:0 0 0 1px var(--au-line) inset,0 0 14px color-mix(in srgb,var(--au-a) 30%,transparent),0 10px 24px -8px rgba(0,0,0,.6);color:var(--au-a);font:600 17px/1 var(--au-mono);"
    + "display:grid;place-items:center;touch-action:manipulation;translate:0 var(--mau-lift,0px);transition:transform .2s ease,box-shadow .2s ease,translate .32s cubic-bezier(.2,.8,.2,1)}"
    + "#mau-btn:active{transform:scale(.92)}#mau-btn.on,#mau-btn.wait{border-color:var(--au-a);box-shadow:0 0 0 1px var(--au-a) inset,0 0 22px color-mix(in srgb,var(--au-a) 60%,transparent),0 10px 24px -8px rgba(0,0,0,.6)}"
    + "#mau{position:fixed;left:12px;right:12px;bottom:calc(84px + env(safe-area-inset-bottom));z-index:2147482600;max-width:440px;margin:0 auto;display:flex;flex-direction:column;box-sizing:border-box;overflow:hidden;border-radius:var(--au-r);"
    + "background:linear-gradient(color-mix(in srgb,var(--au-bg) 94%,var(--au-a)),var(--au-bg));border:1px solid var(--au-line2);"
    + "box-shadow:0 0 0 1px var(--au-line) inset,0 0 28px color-mix(in srgb,var(--au-a) 16%,transparent),0 16px 36px rgba(0,0,0,.55);"
    + "color:var(--au-fg);font:14px/1.45 var(--u-sans,system-ui,sans-serif);opacity:0;visibility:hidden;transform:translate3d(var(--mau-x,0px),calc(var(--mau-y,0px) + 8px),0);contain:layout paint;isolation:isolate;backface-visibility:hidden;pointer-events:none;transition:opacity .18s ease-out,transform .18s ease-out,visibility 0s linear .18s}"
    /* the system's bracket corners and the light along the top line */
    + "#mau::before{content:'';position:absolute;inset:0;pointer-events:none;background:linear-gradient(var(--au-a),var(--au-a)) top left/10px 1px,linear-gradient(var(--au-a),var(--au-a)) top left/1px 10px,linear-gradient(var(--au-a),var(--au-a)) bottom right/10px 1px,linear-gradient(var(--au-a),var(--au-a)) bottom right/1px 10px;background-repeat:no-repeat}"
    + "#mau::after{content:'';position:absolute;left:0;width:28%;top:0;height:1px;pointer-events:none;opacity:0;background:linear-gradient(90deg,transparent,var(--au-a),transparent);animation:ml-run var(--ml-p,9s) linear infinite}"
    + "#mau.on{opacity:1;visibility:visible;transform:translate3d(var(--mau-x,0px),var(--mau-y,0px),0);pointer-events:auto;transition:opacity .18s ease-out,transform .18s ease-out,visibility 0s}#mau.on.away{opacity:0;visibility:hidden;pointer-events:none}"
    + "#mau.still,#mau.still.on,#mau-btn.still,#mau.on.drag{transition:none}#mau.still::after{animation:none;display:none}"
    /* held by a finger: a layer of its own, opaque, with a plain shadow and no moving light, so the WebView only moves it */
    + "#mau.drag{will-change:transform;background:var(--au-bg);box-shadow:0 10px 24px rgba(0,0,0,.5)}#mau.drag::after{display:none}"
    + "#mau,#mau *{touch-action:none}#mau{cursor:grab}#mau .mau-card{user-select:none;-webkit-user-select:none}#mau button,#mau input{cursor:auto}"
    + "#mau .mau-card{box-sizing:border-box;padding:10px 12px 8px;max-height:54vh;display:flex;flex-direction:column;overflow:hidden}#mau .mau-s{overflow:auto;min-height:44px;flex:0 1 auto;overscroll-behavior:contain}"
    /* her buttons stand under the words that scroll and are always whole; with the keyboard open they are one row to push aside */
    + "#mau .mau-c{flex:0 0 auto;max-height:32vh;overflow:auto}#mau.kb .mau-c{flex-wrap:nowrap;overflow:auto hidden;scrollbar-width:none}#mau.kb .mau-c button{flex:none}#mau.kb .mau-verbs{display:contents!important}#mau.mini .mau-c{display:none}"
    + "#mau .mau-h{display:flex;align-items:center;gap:8px;margin:0 -12px 8px;padding:0 12px 8px;border-bottom:1px solid var(--au-line)}"
    + "#mau .mau-h b{flex:1;display:flex;flex-direction:column;line-height:1.1;font:600 13px/1.1 var(--au-mono);letter-spacing:.22em;text-transform:uppercase;color:var(--au-a)}"
    + "#mau .mau-h b small{white-space:nowrap;font:500 9px/1.5 var(--au-mono);letter-spacing:.04em;color:var(--au-mut)}"
    + "#mau .mau-h .mau-w,#mau .mau-x{width:36px;height:36px;border-radius:var(--au-r);padding:0;border:1px solid var(--au-line2);background:transparent;color:var(--au-fg);font:500 15px/1 var(--au-mono);display:grid;place-items:center;box-shadow:none;position:relative}"
    /* J6: 36 px buttons 12 px apart, each answering within 48 x 48; the touch areas meet and do not overlap */
    + "#mau .mau-h{gap:12px}#mau .mau-h .mau-w:after,#mau .mau-x:after{content:'';position:absolute;left:50%;top:50%;width:48px;height:48px;transform:translate(-50%,-50%)}"
    + "#mau .mau-h .mau-w:active,#mau .mau-x:active{border-color:var(--au-a);color:var(--au-a)}"
    + "#mau .mau-av{width:24px;height:24px;flex:none;display:grid;place-items:center}#mau .mau-av svg,#mau .mau-orb svg{width:100%;height:100%;overflow:visible}"
    + "#mau .mau-row{display:flex;gap:10px;align-items:flex-start}"
    + "#mau .mau-orb{flex:none;position:relative;width:40px;height:40px;border-radius:var(--au-r);border:1px solid var(--au-line2);background:color-mix(in srgb,var(--au-a) 8%,transparent)}"
    + "#mau .mau-orb svg{position:absolute;inset:7px;width:24px;height:24px}"
    + "#mau.talk .mau-orb{animation:mauav 1.1s ease-in-out infinite}@keyframes mauav{50%{border-color:var(--au-a);box-shadow:0 0 14px color-mix(in srgb,var(--au-a) 55%,transparent)}}"
    + "#mau .mau-t{flex:1;white-space:pre-wrap;margin:0 0 10px;padding:8px 10px;border-radius:var(--au-r);background:color-mix(in srgb,var(--au-fg) 4%,transparent);border:1px solid var(--au-line);border-left:2px solid var(--au-a);color:var(--au-fg)}"
    + "#mau .mau-t small{display:block;color:var(--au-mut);font-size:12px;margin-top:6px}"
    + "#mau .mau-c{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:4px}#mau .mau-c:empty{margin:0}#mau .mau-c button{min-height:32px;padding:0 10px 0 8px;border-radius:var(--au-r);border:1px solid var(--au-line2);display:inline-flex;align-items:center;gap:7px;"
    + "background:transparent;color:var(--au-fg);font:inherit;font-size:13px;box-shadow:none}#mau .mau-c button svg{width:16px;height:16px;stroke:var(--au-a);fill:none;stroke-width:1.6;flex:none}"
    + "#mau .mau-c button.go{background:var(--au-a);border-color:var(--au-a);color:var(--au-bg);font-weight:600}#mau .mau-c button.go svg{stroke:var(--au-bg)}"
    + "#mau .mau-in{display:flex;gap:6px;align-items:center;margin:0;padding:6px 8px 8px;border-top:1px solid var(--au-line);background:transparent}"
    + "#mau .mau-in input{flex:1;min-width:0;min-height:38px;border:1px solid var(--au-line2);border-radius:var(--au-r);background:color-mix(in srgb,var(--au-bg) 70%,transparent);color:var(--au-fg);font:14px var(--au-mono);padding:0 10px}"
    + "#mau .mau-in input:focus{outline:none;border-color:var(--au-a)}#mau .mau-in input::placeholder{color:var(--au-mut)}"
    + "#mau .mau-in button{min-width:38px;min-height:38px;border-radius:var(--au-r);border:1px solid var(--au-line2);background:transparent;color:var(--au-fg);font:inherit;display:grid;place-items:center;padding:0}"
    + "#mau .mau-in button svg{width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}"
    /* J6: the orb, Speak and Send: a touch area of 48 x 48 (Android's guideline), their look unchanged */
    + "#mau-btn:after,#mau .mau-in .mau-mic:after,#mau .mau-in .mau-go:after{content:'';position:absolute;left:50%;top:50%;width:max(100%,48px);height:max(100%,48px);transform:translate(-50%,-50%)}#mau .mau-in .mau-mic,#mau .mau-in .mau-go{position:relative}"
    + "#mau .mau-in .mau-go{min-width:46px;border-color:var(--au-a);background:var(--au-a);color:var(--au-bg)}#mau .mau-in .mau-go svg{fill:var(--au-bg);stroke:none}"
    + "#mau.big .mau-card{max-height:70vh}"
    + "#mau .mau-in .mau-mic.on{color:var(--u-bad,#ff6b7d);border-color:var(--u-bad,#ff6b7d);box-shadow:0 0 0 4px color-mix(in srgb,var(--u-bad,#ff6b7d) 18%,transparent)}#mau .mau-in .mau-mic.busy{opacity:.6}"
    + "#mau.small .mau-in{visibility:hidden;height:0;padding:0;border:0;overflow:hidden}#mau.small .mau-card{padding:9px 12px 7px}#mau.top{bottom:auto;top:calc(12px + env(safe-area-inset-top))}"
    /* at work beside her: only her buttons and the field, one line each; her words come back when she has something to say */
    + "#mau.mini .mau-s,#mau.mini .mau-h small{display:none}#mau.mini .mau-card{padding:5px 8px 0 12px}#mau.mini .mau-h{margin:0;padding:0 0 5px;border-bottom:0;gap:10px}"
    + "#mau.mini .mau-in{padding:0 8px 7px;border-top:0}#mau.mini .mau-h .mau-w,#mau.mini .mau-x{height:32px}#mau.mini .mau-h .mau-w:after,#mau.mini .mau-x:after{height:42px}"
    + "#mau.mini.think .mau-av{animation:mauav 1.1s ease-in-out infinite}"
    + "#mau-ring{position:fixed;z-index:2147482550;pointer-events:none;border-radius:var(--au-r);box-shadow:0 0 0 2px var(--au-a),0 0 0 9999px rgba(4,5,12,.42),0 0 22px 4px color-mix(in srgb,var(--au-a) 50%,transparent);transition:all .25s ease}"
    + "#mau-ring.pulse{animation:maur 1.6s ease-in-out infinite}@keyframes maur{50%{box-shadow:0 0 0 3px var(--au-a),0 0 0 9999px rgba(4,5,12,.42),0 0 30px 8px color-mix(in srgb,var(--au-a) 70%,transparent)}}"
    + "";
  var LOTUS = "<svg viewBox=\"0 0 40 40\"><g style=\"fill:none;stroke:var(--au-a);stroke-width:1.6;stroke-linejoin:round\"><path d=\"M20 6c4 6 4 14 0 20-4-6-4-14 0-20z\"/><path d=\"M20 26c-2-7-7-12-13-13 1 7 6 12 13 13z\"/><path d=\"M20 26c2-7 7-12 13-13-1 7-6 12-13 13z\"/><path d=\"M20 27c-5-2-11-2-16 1 5 3 11 3 16-1z\" style=\"stroke:var(--au-b)\"/><path d=\"M20 27c5-2 11-2 16 1-5 3-11 3-16-1z\" style=\"stroke:var(--au-b)\"/></g></svg>";
  var CHIPICON = { "What should I do?": '<svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z"/></svg>', "What is this screen?": '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>',
    "Show me around": '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m15 9-2 4-4 2 2-4z"/></svg>' };
  function style() { if (D.getElementById("mau-css")) return; var s = D.createElement("style"); s.id = "mau-css"; s.textContent = CSS; D.head.appendChild(s); }
  function put(e, k, v) { if (e && e.style[k] !== v) e.style[k] = v; }
  /* her button: a tap opens her, or brings her back as she was; with her card open it closes her */
  function button() {
    if (btn || !D.body) return; style();
    btn = D.createElement("button"); btn.type = "button"; btn.id = "mau-btn"; btn.textContent = "✦"; btn.setAttribute("aria-label", "Aurora");
    if (still()) btn.classList.add("still");
    btn.onclick = function () { if (box && box.classList.contains("on")) close(); else if (box) show(true); else W.MeridianAurora.open(); };
    D.documentElement.appendChild(btn);
    docked();
    W.addEventListener("resize", layout); layout();
  }
  function panel() {
    if (box) return box; style(); button();
    box = D.createElement("div"); box.id = "mau"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Aurora");
    if (still()) box.classList.add("still");
    box.innerHTML = '<div class="mau-card"><div class="mau-h"><i class="mau-av">' + LOTUS + '</i><b>Aurora<small>— MI ASSISTANT —</small></b>'
      + '<button type="button" class="mau-w mau-turbo" aria-label="Turbo">⚡</button><button type="button" class="mau-w mau-min" aria-label="Minimize">–</button><button type="button" class="mau-w mau-max" aria-label="Taller">□</button><button type="button" class="mau-x" aria-label="Close">×</button></div>'
      + '<div class="mau-s"><div class="mau-row"><i class="mau-orb">' + LOTUS + '</i><div class="mau-t" aria-live="polite"></div></div></div><div class="mau-c"></div></div>'
      + '<div class="mau-in"><button type="button" class="mau-mic" aria-label="Speak"><svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button>'
      + '<input type="text" placeholder="Talk to me…" aria-label="Talk to Aurora" enterkeyhint="send"><button type="button" class="mau-go" aria-label="Send"><svg viewBox="0 0 24 24"><path d="M3 4l18 8-18 8 4-8z"/></svg></button></div>';
    box.querySelector(".mau-min").onclick = function () { show(false); };   /* she waits, as she was; her button brings her back */
    box.querySelector(".mau-max").onclick = function () { if (box.classList.contains("mini")) mini(false); else { box.classList.toggle("big"); layout(); } };
    box.querySelector(".mau-h").addEventListener("click", function (e) { if (box && box.classList.contains("mini") && !(e.target.closest && e.target.closest("button"))) mini(false); });
    box.querySelector(".mau-turbo").onclick = function () { turbo(); };
    D.documentElement.appendChild(box);
    box.addEventListener("focusin", function (e) { if (written(e.target)) bars(true); });
    box.addEventListener("focusout", function () { bars(false); });
    box.querySelector(".mau-x").onclick = function () { W.MeridianAurora._x(); };
    /* moved from anywhere on it (one window: her words, the reply buttons, the field and its buttons, the frame): past 7 px
       the finger moves the whole window (transform only) and the click that would end it is swallowed, so nothing in it or
       under it is pressed; less is the tap it was (a button acts, the field takes the keyboard). A finger is followed with
       touch events, its every move cancelled from the first, so the WebView can never take the gesture over for a scroll
       (it then cancels the pointer and the window stopped where it was); a mouse or pen with pointer events, captured.
       Words long enough to scroll: an up or down swipe on them scrolls them (the swipe is done here). A double tap on the
       header (not its ×) puts her back in her own place. */
    var grab = function (id, x, y, el) {
      if (drag) return;
      var s = el.closest && el.closest(".mau-s");
      drag = { id: id, x: x, y: y, tx: tx, ty: ty, w: box.offsetWidth, h: box.offsetHeight, l: box.offsetLeft, t: box.offsetTop, moved: false,
        s: s && s.scrollHeight > s.clientHeight + 1 ? s : null, top: s ? s.scrollTop : 0, head: !!(el.closest && el.closest(".mau-h")) && !(el.closest && el.closest("button")) };
    };
    var go = function (x, y) {
      var dx = x - drag.x, dy = y - drag.y;
      if (!drag.moved) {
        if (Math.abs(dx) + Math.abs(dy) < 7) return false;   /* a tap, not a drag */
        drag.moved = true;
        if (!drag.s || Math.abs(dy) <= Math.abs(dx)) { drag.s = null; box.classList.add("drag"); }
      }
      if (drag.s) drag.s.scrollTop = drag.top - dy;
      else { var c = inside(drag.tx + dx, drag.ty + dy, drag.w, drag.h, drag.l, drag.t); move(c[0], c[1]); }
      return true;
    };
    var up = function (lifted) {
      var d = drag, now = Date.now(); drag = null; if (!box) return;
      box.classList.remove("drag");
      if (d.moved) { tapAt = 0; dragEnd = now; if (!d.s) { keep({ x: (d.l + tx + d.w / 2) / innerWidth, y: (d.t + ty + d.h / 2) / innerHeight }); layout(); } }
      else if (d.head && lifted && now - tapAt < 350) { tapAt = 0; keep(null); layout(); }
      else tapAt = d.head && lifted ? now : 0;
    };
    var finger = function (e) { for (var i = 0; drag && i < e.changedTouches.length; i++) if ("t" + e.changedTouches[i].identifier === drag.id) return e.changedTouches[i]; return null; };
    box.addEventListener("touchstart", function (e) { var f = e.changedTouches[0]; if (e.touches.length === 1 && f) grab("t" + f.identifier, f.clientX, f.clientY, e.target); }, { passive: true });
    box.addEventListener("touchmove", function (e) { var f = finger(e); if (!f) return; if (e.cancelable) e.preventDefault(); go(f.clientX, f.clientY); }, { passive: false });
    box.addEventListener("touchend", function (e) { if (finger(e)) up(true); });
    box.addEventListener("touchcancel", function (e) { if (finger(e)) up(false); });
    var pmove = function (e) { if (drag && e.pointerId === drag.id && go(e.clientX, e.clientY) && !drag.cap) { drag.cap = true; try { box.setPointerCapture(e.pointerId); } catch (er) { } } };
    var pend = function (e) { if (drag && e.pointerId !== drag.id) return; pfol("removeEventListener"); if (drag) up(e.type === "pointerup"); };
    var pfol = function (f) { D[f]("pointermove", pmove, true); D[f]("pointerup", pend, true); D[f]("pointercancel", pend, true); };
    box.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "touch" || e.button || drag) return;   /* a finger is followed by its touch events */
      grab(e.pointerId, e.clientX, e.clientY, e.target); pfol("addEventListener");
    });
    box.addEventListener("click", function (e) { if (Date.now() - dragEnd < 150) { e.stopPropagation(); e.preventDefault(); } }, true);
    pos = placed();
    box.querySelector(".mau-c").onclick = function (e) { var b = e.target.closest("button[data-i]"); if (b) { var c = chips[+b.getAttribute("data-i")]; if (c) { if (c.say !== false) { history.push({ r: "user", t: c.t }); publishTalk(); } c.run(); } } };
    var inp = box.querySelector("input");
    var send = function () { var v = inp.value.trim(); if (!v) return; inp.value = ""; back = 0; hear(v, true); };
    box.querySelector(".mau-go").onclick = send;
    var back = 0;
    inp.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); send(); }
      else if (e.key === "ArrowUp" || e.key === "ArrowDown") { var l = asked(); back = Math.max(0, Math.min(l.length, back + (e.key === "ArrowUp" ? 1 : -1))); inp.value = back ? l[back - 1] : ""; e.preventDefault(); }   /* as in a terminal */
    });
    inp.addEventListener("input", function () { clearTimeout(endT); });   /* you write back: she does not close on you */
    /* 3.0.15: the microphone shows that it listens (and that it is writing down what you said); you speak and pause, or
       tap it again; what went wrong is said in Core's own words (the microphone not allowed, Core's ears not started) */
    var mic = box.querySelector(".mau-mic");
    var micState = function (st) {
      mic.classList.toggle("on", st === "listening"); mic.classList.toggle("busy", st === "thinking");
      mic.setAttribute("aria-pressed", st === "listening" ? "true" : "false");
      inp.placeholder = st === "listening" ? "Listening… speak, then pause" : st === "thinking" ? "Writing down what you said…" : "Talk to me…";
    };
    mic.onclick = function () {
      try {
        arm();
        clearTimeout(endT);
        if (!W.MeridianVoice || !MeridianVoice.listen) return say("My ears are in Meridian Core: install it and I hear you in every app.");
        var st = MeridianVoice.listen(function (text, err) {
          micState("idle");
          if (text) hear(text, true);
          else say(err && !/nothing heard/i.test(err) ? "I can't hear you yet: " + err + "." : "I did not hear anything. Tap the microphone, speak, then pause. Or write to me.");
        });
        micState(st);
      } catch (e) { micState("idle"); }
    };
    return box;
  }
  /* Turbo (Core › Aurora too): Core restarts her model port on its fastest cores, every layer on the GPU and the largest context
     the memory allows (up to 65,536); off brings the port's own preset back. One job in Core (kind "turbo"); her own calls
     stay off the work-steps sheet. */
  function turbo() {
    coreTurbo({ job: "state" }, 30).then(function (r) {
      if (/Core is needed/.test(r.err)) { say("Turbo needs Meridian Core: Core restarts my model's port.", [{ t: "Close", bye: true, run: close }]); return; }
      var on = !!(r.ok && /^on /.test(r.text));
      say(on ? "Turbo is on: my model runs on the cores it is fastest on, every layer on the GPU, with the largest context that fits. Turn it off? Core restarts my port, 1 to 4 minutes."
        : "Turbo puts my model on the cores it is fastest on, every layer on the GPU, with the largest context the memory allows, up to 65,536. Core restarts my port, which takes 1 to 4 minutes. Turn it on?",
        [{ t: on ? "Turn Turbo off" : "Turn Turbo on", go: true, run: function () { turboSet(!on); } }, { t: "Not now", bye: true, run: close }]);
    });
  }
  function coreTurbo(req, seconds, onProgress) {
    return W.MeridianEngines.ask("run", "job", { kind: "turbo", req: req, onProgress: onProgress }, { from: "aurora", seconds: seconds }).then(function (r) { return r.output || { ok: false, text: "", err: r.why }; });
  }
  function turboSet(on) {
    say(on ? "Core is restarting my port with Turbo. This takes 1 to 4 minutes." : "Core is restarting my port with its own settings. This takes 1 to 4 minutes.", [], { stay: true });
    coreTurbo({ on: on }, 360, function (rec) { if (rec && rec.text && box) box.querySelector(".mau-t").textContent = String(rec.text); }).then(function (r) {
      say(r.ok ? r.text : "Turbo did not finish: " + (r.err || r.text || "no answer") , [{ t: "Close", bye: true, run: close }]);
    });
  }
  function close() { clearTimeout(endT); drag = null; kb = 0; bars(false); if (box) { box.remove(); box = null; } show(false); wait = null; }
  /* you tap or scroll the page while she waits: her window shrinks to its buttons and the field, the page is yours, and you can
     write to her at once; – folds her into her button, × ends it. Not on the tour: there your tap is the step she asked for.
     The page is watched only while her whole card shows. */
  function mini(on) {
    if (!box || box.classList.contains("mini") === !!on) return;
    clearTimeout(endT); box.classList.toggle("mini", !!on); if (on) { box.classList.remove("big"); spot(null); } else box.classList.remove("think");
    layout();
  }
  /* small, in her own place, she stands above the page's own field at its foot (Chat's message box), never over it */
  function clearOf() {
    var top = innerHeight;
    D.querySelectorAll("textarea,input:not([type]),input[type=text],input[type=search]").forEach(function (e) {
      if (mine(e) || !shown(e)) return;
      var r = (e.closest(".x-composer,form") || e).getBoundingClientRect();
      if (r.bottom > innerHeight - 170 && r.top > innerHeight * 0.4 && r.top < top) top = r.top;
    });
    return top < innerHeight ? Math.round(innerHeight - top + 10) : 0;
  }
  function show(on) {
    on = !!on && !!box;
    if (on && !box.classList.contains("on")) void box.offsetWidth;   /* a window made this very moment has no look to come from: it jumped in instead of fading */
    if (box) box.classList.toggle("on", on);
    /* 3.0.16 render bleed: while her window shows, the glass under it stops sampling the page (html.mau-open: no
       backdrop-filter). On the phone the WebView re-rastered the cards' blur around her new layer from a stale picture and
       dark rectangles stayed on them (Chat > Tweaks > Build, Auto-tweak card); the cards keep their own tint. */
    D.documentElement.classList.toggle("mau-open", on);
    if (btn) { btn.classList.toggle("on", on); btn.classList.toggle("wait", !on && !!box); }
    if (!on) spot(null);   /* the ring and its shade go with her */
    place();   /* the orb: lifted above her card while it shows, back in its place when she folds */
    var f = on ? "addEventListener" : "removeEventListener";
    D[f]("pointerdown", fold, true);
    ["touchmove", "wheel"].forEach(function (ev) { D[f](ev, fold, { passive: true, capture: true }); });   /* your scroll, not the page scrolling itself */
  }
  function fold(e) { if (box && !touring && !wait && !(e && e.target && e.target.closest && mine(e.target))) mini(true); }
  /* what she says: on her card, with the replies she understands as buttons, and out loud when her voice is on the phone */
  function say(text, cs, opt) {
    opt = opt || {}; panel(); show(true);
    if (box.classList.contains("mini")) { if (opt.think) box.classList.add("think"); else { box.classList.remove("mini"); box.classList.remove("think"); } }   /* small while she thinks, whole for what she says */
    var field = box.querySelector("input"); if (field && field.placeholder === "Your name") field.placeholder = "Talk to me…";   /* the name was given or skipped: the field is for talking again */
    chips = cs || [];
    if (reroute && !opt.think && !opt.aside) { var rr = reroute; reroute = null; if (Date.now() - rr.at < 120000) chips = chips.concat([C("Give it to another part…", function () { elsewhere(rr.text, "chat", false); })]); }
    box.querySelector(".mau-t").innerHTML = esc(text) + (opt.note ? "<small>" + esc(opt.note) + "</small>" : "");
    box.querySelector(".mau-c").innerHTML = chips.map(function (c, i) { return '<button type="button" data-i="' + i + '"' + (c.go ? ' class="go"' : "") + ">" + (CHIPICON[c.t] || "") + esc(c.t) + "</button>"; }).join("");
    /* "Let me think…" is a wait, not a turn of the conversation: it is not kept for her model */
    if (tells && !opt.think) { if (Date.now() > tells.until) tells = null; else try { tells.to(text); } catch (e) { tells = null; } }
    if (!opt.think) { history.push({ r: "aurora", t: text }); if (history.length > 12) history.splice(0, history.length - 12); }
    publishTalk();
    layout();
    var ms = opt.quiet === true ? 0 : speak(text, opt);
    /* the conversation ended (nothing asked of you, only a reply that closes her, no tour, nothing shown or waited for,
       nothing written): she closes 3 s after her last word */
    clearTimeout(endT);
    var ended = function () { return !touring && !wait && !ringOn && chips.every(function (c) { return c.bye; }); };
    if (!opt.stay && ended()) endT = setTimeout(function bye() { if (drag) { endT = setTimeout(bye, 3000); return; } if (box && ended() && !box.querySelector("input").value.trim()) close(); }, ms + 3000);
  }
  /* her card sits at the bottom, left of the orb (its button above the orb), so the orb and the deck stay free; over a
     Command deck sheet her words move to the top, small, so the sheet and her words are both seen; a sheet you opened
     yourself: she steps aside until it closes. Called when she speaks, when the Deck covers or uncovers the page
     (meridian-deck-cover) and when the orb moves. */
  /* 3.0.17: her button lives in the Deck's dock (one drawer on the right edge): it never moves, never dodges and never
     lifts the orb; her card keeps clear of the dock */
  function docked() { try { if (btn && MeridianPage.need("shell.deck") && MeridianPage.need("shell.deck").adopt) { if (!btn.closest("#m-dock")) MeridianPage.need("shell.deck").adopt(btn); return !!btn.closest("#m-dock"); } } catch (e) { } return false; }
  D.addEventListener("meridian-dock", function () { if (box) layout(); });
  /* you write to her: the page behind her stays as it is and only her window goes above the keyboard (front/shell SystemBars;
     before, Android made the whole page smaller). kb: how much of the page the keyboard covers, in the page's own pixels */
  var kb = 0;
  function written(e) { return !!e && /^(INPUT|TEXTAREA)$/.test(e.tagName || ""); }
  function bars(on) { try { if (W.MeridianBars) MeridianBars.hold(!!on); } catch (e) { } }
  D.addEventListener("focusin", function (e) { if (written(e.target) && box && !box.contains(e.target)) try { if (W.MeridianBars) MeridianBars.let(); } catch (x) { } });
  W.meridianKeyboardOver = function (px) {
    kb = Math.max(0, Number(px) || 0); if (!box) return; box.classList.toggle("kb", !!kb);
    var card = box.querySelector(".mau-card"), rest = box.offsetHeight - card.offsetHeight;
    if (kb) put(card, "maxHeight", Math.max(96, Math.min(Math.round(innerHeight * (box.classList.contains("big") ? 0.7 : 0.54)), innerHeight - kb - 16 - rest)) + "px"); else put(card, "maxHeight", "");
    if (kb) place(); else layout();
  };
  function layout() {
    if (kb) return place();
    if (docked()) {
      if (!box) return;
      var dk = D.getElementById("m-dock"), dr = dk ? dk.getBoundingClientRect() : null, top0 = !!D.querySelector(".mdk-veil");
      box.classList.toggle("top", top0); box.classList.toggle("small", top0); box.classList.toggle("away", top0 && !touring);
      /* the dock open: her card sits above it, so both stay in view on a narrow phone; closed: clear of its tab */
      var opn = !!dr && !dk.classList.contains("shut");
      put(box, "right", (opn ? 12 : 26) + "px");
      var low = box.classList.contains("mini") && !pos ? clearOf() : 0, foot = opn && !top0 ? Math.max(84, Math.round(innerHeight - dr.top + 10)) : 0;
      put(box, "bottom", Math.max(low, foot) ? Math.max(low, foot, 84) + "px" : "");
      /* 3.0.30 over the open deck her card sits under the sheet: it is only as tall as the room down to the open dock (with
         a wider font it was 22 px taller and covered the orb); her words scroll. Where you put her it keeps its height */
      var dsh = top0 && !pos ? D.querySelector(".mdk-veil .mdk-sheet") : null, dsr = dsh && dsh.getBoundingClientRect();
      var dlow = opn ? dr.top - 8 : innerHeight;
      put(box.querySelector(".mau-card"), "maxHeight", dsr ? Math.max(64, Math.min(Math.round(innerHeight * 0.4), Math.floor(Math.max(dsr.top, dlow - dsr.bottom) - 28))) + "px" : "");
      return place();
    }
    var o = D.getElementById("mdk-orb"), on = o && o.offsetHeight;
    if (o && o !== orbSeen && W.MutationObserver) { orbSeen = o; new MutationObserver(layout).observe(o, { attributes: true, attributeFilter: ["style"] }); }
    var up = on ? Math.round(innerHeight - o.offsetTop) : 96;   /* the orb's own place (offsetTop has no lift in it) */
    put(btn, "bottom", Math.max(12, Math.min(innerHeight - 58, up + 8)) + "px");
    dodge(up + 8);
    if (!box) return;
    var top = !!D.querySelector(".mdk-veil"), sh = D.querySelector(".mdk-veil .mdk-sheet");
    box.classList.toggle("top", top); box.classList.toggle("small", top); box.classList.toggle("away", top && !touring);
    put(box, "right", (on ? Math.max(12, Math.round(innerWidth - o.offsetLeft + 10)) : 12) + "px");
    if (sh !== sheetSeen) {
      if (sheetObs) sheetObs.disconnect();
      sheetSeen = sh; sheetObs = sh && W.ResizeObserver ? new ResizeObserver(function () { layout(); }) : null;
      if (sheetObs) sheetObs.observe(sh);
    }
    /* in her own place over the sheet her card is only as tall as the room above (or below) it, so it fits there; her words
       scroll. Where you put her it keeps its height */
    /* 3.0.30: below the sheet the room ends at the orb when the orb is there (a wider font made her card 22 px taller and
       it covered the orb); her words scroll in what is left */
    var sr = sh && !pos && sh.getBoundingClientRect(), low = innerHeight;
    if (sr && on) { var orr = o.getBoundingClientRect(); if (orr.top >= sr.bottom) low = Math.min(low, orr.top - 8); }
    var room = sr ? Math.max(sr.top, low - sr.bottom) - 28 : 0;
    put(box.querySelector(".mau-card"), "maxHeight", sr ? Math.max(64, Math.min(Math.round(innerHeight * 0.4), Math.floor(room))) + "px" : "");
    place();
  }
  /* 3.0.15: her button never sits on one of the page's own controls (it took their taps: Parallel's Stop, a microphone
     under it). Over one, it moves up in steps (to at most six places) to the first spot that covers none; the page's own
     controls are found with elementsFromPoint under its centre and corners. Looked at on layout, after a scroll and a
     resize (once the page is still), never on every frame. */
  var dodgeT = 0, dodgeBase = 0;
  function covers(b) {
    var r = btn.getBoundingClientRect(), pts = [[r.left + r.width / 2, r.top + r.height / 2 + b], [r.left + 4, r.top + 4 + b], [r.right - 4, r.top + 4 + b], [r.left + 4, r.bottom - 4 + b], [r.right - 4, r.bottom - 4 + b]];
    for (var i = 0; i < pts.length; i++) {
      var all = D.elementsFromPoint ? D.elementsFromPoint(pts[i][0], pts[i][1]) : [];
      for (var j = 0; j < all.length; j++) {
        var e = all[j]; if (e === btn || mine(e) || e === D.body || e === D.documentElement) continue;
        if (e.closest && e.closest("button,a[href],input,select,textarea,[role=button],[onclick],[data-tab]")) return true;
      }
    }
    return false;
  }
  function dodge(base) {
    if (!btn || !D.elementsFromPoint || btn.closest("#m-dock")) return;
    dodgeBase = base;
    var b = base, step = 54, n = 0;
    put(btn, "bottom", Math.max(12, Math.min(innerHeight - 58, b)) + "px");
    while (n < 6 && covers(0) && b + step < innerHeight - 58) { b += step; n++; put(btn, "bottom", b + "px"); }
    if (n === 6 && covers(0)) put(btn, "bottom", Math.max(12, Math.min(innerHeight - 58, base)) + "px");   /* nowhere free: her own place */
  }
  W.addEventListener("scroll", function () { clearTimeout(dodgeT); dodgeT = setTimeout(function () { if (btn) dodge(dodgeBase); }, 180); }, { passive: true, capture: true });
  /* where her card is: your place (Core data "aurora/pos", the card's centre as a share of the screen, one for all five
     apps; local when there is no Core) or her own, always inside the screen (also after a resize or rotation), moved with
     transform only. Your place is final: only the screen's edges hold it. Her own place steps off the deck's sheet and off
     what she rings to the nearest place where they stay free, and off the orb where it cannot go up. The orb: when it is
     level with her card, she lifts it above the card while the card shows (the Deck's lift, translate only). */
  var POS = "meridian-aurora-pos";
  function placed() {
    var d = data(), p = null;
    try { p = d ? J(d.get("aurora", "pos")) : null; } catch (e) { }
    if (!p) p = J(localStorage.getItem(POS));
    return p && isFinite(p.x) && isFinite(p.y) ? { x: +p.x, y: +p.y } : null;
  }
  function keep(p) {
    pos = p; var v = p ? JSON.stringify({ x: Math.round(p.x * 1000) / 1000, y: Math.round(p.y * 1000) / 1000 }) : "", d = data();
    try { if (v) localStorage.setItem(POS, v); else localStorage.removeItem(POS); } catch (e) { }
    try { if (d && d.put) d.put("aurora", "pos", v); } catch (e) { }
  }
  /* moved off her own place, she lands on whole device pixels (her place on the screen, not only the shift), so the WebView
     never resamples her frame; her own place is no shift at all */
  function move(x, y) {
    if (x || y) {
      var k = W.devicePixelRatio || 1, r = box.getBoundingClientRect(), m = new DOMMatrixReadOnly(getComputedStyle(box).transform), l = r.left - m.e, t = r.top - m.f;
      x = Math.round((l + x) * k) / k - l; y = Math.round((t + y) * k) / k - t;
    }
    if (x === tx && y === ty) return; tx = x; ty = y;
    box.style.setProperty("--mau-x", x + "px"); box.style.setProperty("--mau-y", y + "px");
  }
  function inside(x, y, w, h, l, t) { return [Math.max(8 - l, Math.min(innerWidth - 8 - w - l, x)), Math.max(8 - t, Math.min(innerHeight - kb - 8 - h - t, y))]; }
  function place() {
    if (!box) return raise(0);
    if (drag) return;
    var w = box.offsetWidth, h = box.offsetHeight, l = box.offsetLeft, t = box.offsetTop, g = 12, o = D.getElementById("mdk-orb");
    if (o && o.closest("#m-dock")) o = null;   /* 3.0.17: the docked orb is never lifted; the card keeps clear of the dock by its right edge */
    var r = o && o.offsetHeight && box.classList.contains("on") && !box.classList.contains("away") ? { left: o.offsetLeft, top: o.offsetTop, right: o.offsetLeft + o.offsetWidth, bottom: o.offsetTop + o.offsetHeight } : null;
    var level = function (c) { return r && r.top < t + c[1] + h + g && r.bottom > t + c[1] - g; }, room = function (c) { return t + c[1] - g - o.offsetHeight >= 8; };
    var c = inside(pos ? pos.x * innerWidth - w / 2 - l : 0, pos ? pos.y * innerHeight - h / 2 - t : 0, w, h, l, t);
    if (!pos) {
      var sh = D.querySelector(".mdk-veil .mdk-sheet"), free = [];
      if (sh) free.push(sh.getBoundingClientRect());
      if (ringOn && ringOn !== o) free.push(ringOn.getBoundingClientRect());
      c = aside(c, w, h, l, t, free);
      if (level(c) && !room(c)) c = aside(c, w, h, l, t, free.concat([r]));
    }
    raise(level(c) && room(c) ? r.bottom - (t + c[1] - g) : 0); move(c[0], c[1]);
  }
  /* the orb up by px above its own place (0: back), and her button with it */
  function raise(px) {
    try { if (MeridianPage.need("shell.deck") && MeridianPage.need("shell.deck").lift) MeridianPage.need("shell.deck").lift(px); } catch (e) { }
    var v = px ? -px + "px" : "";
    if (btn && btn.style.getPropertyValue("--mau-lift") !== v) { if (v) btn.style.setProperty("--mau-lift", v); else btn.style.removeProperty("--mau-lift"); }
  }
  /* the nearest place where her card covers none of rs (or the least of them) */
  function aside(c, w, h, l, t, rs) {
    var g = 12, as = rs.map(function (r) { return { l: r.left - g, t: r.top - g, r: r.right + g, b: r.bottom + g }; });
    var over = function (k) { return as.reduce(function (n, a) { return n + Math.max(0, Math.min(a.r, l + k[0] + w) - Math.max(a.l, l + k[0])) * Math.max(0, Math.min(a.b, t + k[1] + h) - Math.max(a.t, t + k[1])); }, 0); };
    var best = c, bo = over(c), bd = 0, xs = [c[0]], ys = [c[1]];
    if (!bo) return c;
    as.forEach(function (a) { xs.push(a.l - w - l, a.r - l); ys.push(a.t - h - t, a.b - t); });
    xs.forEach(function (x) {
      ys.forEach(function (y) {
        var k = inside(x, y, w, h, l, t), o = over(k), dd = Math.abs(k[0] - c[0]) + Math.abs(k[1] - c[1]);
        if (o < bo || (o === bo && dd < bd)) { best = k; bo = o; bd = dd; }
      });
    });
    return best;
  }
  D.addEventListener("meridian-deck-cover", layout);
  /* out loud. Core's voice keeps only the first 1500 characters, so a long script is spoken in pieces.
     Where a cut lands is a timing estimate (900 ms, then 60 ms a character). Core does not report the word. */
  function chunkSpeech(text) {
    var t = String(text || "").trim(), out = [], i = 0;
    if (!t) return out;
    while (i < t.length) {
      if (t.length - i <= 1400) { out.push({ s: i, t: t.slice(i) }); break; }
      var win = t.slice(i, i + 700), cut = win.lastIndexOf(". ");
      if (cut < 240) cut = win.lastIndexOf(" ");
      if (cut < 80) cut = 700; else cut = cut + 1;
      out.push({ s: i, t: t.slice(i, i + cut) });
      i += cut;
      while (t.charAt(i) === " ") i++;
    }
    return out;
  }
  function dropUtter() { if (!utter) return; clearTimeout(utter.timer); utter = null; if (box) box.classList.remove("talk"); }
  function cutSpeech() {
    if (!utter) return;
    var ch = utter.chunks[utter.i], elapsed = Date.now() - utter.chunkAt, n = elapsed <= 900 ? 0 : Math.floor((elapsed - 900) / 60);
    if (n < 0) n = 0;
    if (n > ch.t.length) n = ch.t.length;
    var rest = utter.text.slice(ch.s + n).replace(/^\s+/, "");
    clearTimeout(utter.timer);
    utter = null;
    if (box) box.classList.remove("talk");
    try { if (W.MeridianVoice && MeridianVoice.stop) MeridianVoice.stop(); } catch (e) { }
    if (rest) held = rest;
  }
  function voiceChunk() {
    if (!utter) return;
    var piece = utter.chunks[utter.i];
    if (!piece || !piece.t) { dropUtter(); return; }
    utter.chunkAt = Date.now();
    if (box) box.classList.add("talk");
    try { MeridianVoice.say(piece.t); } catch (e) { dropUtter(); return; }
    var ms = 900 + piece.t.length * 60, last = utter.i >= utter.chunks.length - 1, u = utter;
    clearTimeout(u.timer);
    u.timer = setTimeout(function () {
      if (utter !== u) return;
      if (last) { if (box) box.classList.remove("talk"); utter = null; }
      else { utter.i++; voiceChunk(); }
    }, ms);
  }
  function speak(text, opt) {
    try {
      dropUtter();
      if (!W.MeridianVoice || !MeridianVoice.ready || !MeridianVoice.ready()) return 0;
      var parts = chunkSpeech(text);
      if (!parts.length) return 0;
      if (opt && opt.aside) { MeridianVoice.say(parts[0].t); return Math.min(15000, 900 + parts[0].t.length * 60); }
      utter = { text: String(text), chunks: parts, i: 0, chunkAt: 0, timer: 0 };
      voiceChunk();
      return Math.min(600000, 900 + String(text).length * 60);
    } catch (e) { return 0; }
  }
  /* any microphone (hers, the Deck's) hushes her first: remember the unspoken tail before that */
  function arm() {
    var V = W.MeridianVoice;
    if (!V || typeof V.listen !== "function" || V.listen._au) return;
    var orig = V.listen;
    function wrapped(cb) { cutSpeech(); return orig(cb); }
    wrapped._au = 1;
    V.listen = wrapped;
  }
  /* the ring: follows a control on the screen (it scrolls, the sheet moves), without blocking the tap on it; it runs only
     while she shows you something, and writes only what moved */
  function spot(el) {
    ringOn = el || null; cancelAnimationFrame(ringRaf);
    if (!ringOn) { if (ring) { ring.remove(); ring = null; } place(); return; }
    if (!ring) { style(); ring = D.createElement("div"); ring.id = "mau-ring"; D.documentElement.appendChild(ring); }
    ring.className = still() ? "" : "pulse";
    try { el.scrollIntoView({ block: "center", behavior: still() ? "auto" : "smooth" }); } catch (e) { }
    var at = "";
    var follow = function () {
      if (!ringOn || !ring) return;
      if (!D.documentElement.contains(ringOn)) { spot(null); return; }
      var over = D.querySelector(".mdk-veil,.mdk-gv"), inside = ringOn.closest && ringOn.closest(".mdk-veil,.mdk-gv,#mdk-orb");
      put(ring, "visibility", over && !inside ? "hidden" : "");   /* never drawn over the deck around something behind it */
      var r = ringOn.getBoundingClientRect(), p = 6, now = r.left + "," + r.top + "," + r.width + "," + r.height;
      if (now !== at) { at = now; place(); }   /* what she rings moved (it scrolls in): her card stays off it */
      put(ring, "left", (r.left - p) + "px"); put(ring, "top", (r.top - p) + "px"); put(ring, "width", (r.width + 2 * p) + "px"); put(ring, "height", (r.height + 2 * p) + "px");
      ringRaf = requestAnimationFrame(follow);
    };
    follow();
  }
  /* a reply; one that only closes her (bye) leaves nothing asked of you */
  function C(t, run, go) { return { t: t, run: run, go: !!go, bye: run === close }; }

  /* ---------------------------------------------------------------- the tour: goals with a real check each */
  function core() { return APP === "core"; }
  /* 3.0.11: a place on the page is shown with the deck closed (it was shown behind it): Back, as you would, until nothing
     of the deck is open; her own panel and tour stay */
  function leaveDeck() {
    for (var i = 0; i < 6 && D.querySelector(".mdk-veil,.mdk-gv"); i++) {
      var done = false; try { done = MeridianPage.need("shell.deck") && MeridianPage.need("shell.deck").back ? MeridianPage.need("shell.deck").back() : false; } catch (e) { }
      if (!done) { try { MeridianPage.need("shell.deck").close(); } catch (e) { } if (D.querySelector(".mdk-veil,.mdk-gv")) break; }
    }
  }
  function openSettings(panel) { leaveDeck(); var go = W.MeridianPage && MeridianPage.need("app.go"); if (typeof go === "function") { go(panel || "setup"); return; } }
  var GOALS = [
    { id: "core.setup", app: "core",
      done: function () { var s = setup(); return !!s && !missingSetup(s).length; },
      run: function () {
        var m = missingSetup(setup()), w = m.map(function (x) { return x.title.replace(/:.*$/, "").replace(/ \(optional\)$/, ""); });
        openSettings("setup");
        say("First, what Meridian needs on this phone. Still to do: " + w.join(", ") + ". Core does most of it by itself; where it needs you, it says what to tap.",
          [C("Done, what's next?", function () { step(true); }, true), C("Why is it needed?", function () { say(m.map(function (x) { return x.title + ": " + x.why; }).join("\n"), [C("Okay", function () { step(); }, true)]); })]);
        setTimeout(function () { var sb = D.querySelector("#page .u-box, #page .tw-card") || D.getElementById("page"); if (sb) spot(sb); }, 400);
      } },
    { id: "core.orb", app: "*",
      done: function (st) { return !!st.done["core.orb"]; },
      run: function () {
        say("This orb is in all five apps. Tap it: search everything on the screen, your cards, the other apps, and what is running right now. Hold it for running tasks.", [C("Show me something else", function () { mark("core.orb"); step(true); })]);
        var o = D.getElementById("mdk-orb"); if (o) spot(o);
        wait = { ev: "meridian-deck-open", then: function () { mark("core.orb"); spot(null); say("That is the Command deck. Each tile opens one place: Find a card and the Knowledge tree hold what the family knows.", [C("Next", function () { step(true); }, true)]); } };
      } },
    { id: "core.find", app: "*",
      done: function (st) { return !!st.done["core.find"]; },
      run: function () {
        say("Everything Meridian knows is in cards. Open the orb and tap Find a card, then describe what you need in your own words, like you would ask a friend.", [C("Skip this", function () { mark("core.find"); step(true); })]);
        var o = D.getElementById("mdk-orb"); if (o) spot(o);
        wait = { ev: "meridian-deck-find", then: function () { mark("core.find"); spot(null); say("Write a few words, for example: phone gets hot when gaming. The best cards come first; tap one to read it, correct it or add a question.", [C("Next", function () { step(true); }, true)]); } };
      } },
    { id: "core.health", app: "core",
      done: function (st) { return !!st.done["core.health"]; },
      run: function () {
        openSettings("health"); var h = health() || {};
        say("Health is where everything that went wrong anywhere in Meridian shows up, in plain words, with Repair or Leave it. " + (h.summary ? "Right now: " + h.summary : ""),
          [C("Next", function () { mark("core.health"); step(true); }, true)]);
        setTimeout(function () { var l = D.querySelector("#page .tw-find, #page .u-box") || D.getElementById("page"); if (l) spot(l); }, 400);
      } },
    { id: "core.voice", app: "core",
      done: function (st) { return !!st.done["core.voice"]; },
      run: function () {
        openSettings("aurora");
        say("In the Voice studio you shape my voice, teach me how to say words, and set what I call you. Under Ears you see if I hear you.", [C("Next", function () { mark("core.voice"); step(true); }, true)]);
        setTimeout(function () { var v = D.getElementById("vsopen") || D.querySelector("#page .u-box"); if (v) spot(v); }, 400);
      } },
    { id: "apps", app: "*",
      done: function (st) { return !!st.done.apps; },
      run: function () {
        spot(null);
        var next = ["chat", "gaming", "parallel", "nullcloud"].filter(function (a) { return a !== APP && !load().shown["app." + a]; })[0];
        if (!next) { mark("apps"); return finish(); }
        say(ABOUT[next] + " Shall we open " + NAMES[next] + "? I continue there.", [C("Open " + NAMES[next], function () { var s = load(); s.tour = true; s.sent = next; s.sentAt = Date.now(); save(s); openApp(next); }, true), C("Later", function () { pause(); })]);
      } }
  ];
  /* in an app other than Core: the app in one line, then its pages, each explained by its own words once you are there */
  function appTour() {
    var s = load();
    if (!s.shown["app." + APP]) { s.shown["app." + APP] = Date.now(); save(s); return say(ABOUT[APP] + " Let me show you its pages.", [C("Show me", function () { appTour(); }, true), C("I'll look myself", function () { alone(); })]); }
    var pages = []; try { pages = (MeridianPage.need("shell.deck").discover() || []).filter(function (a) { return a.hint === "Go to"; }).map(function (a) { return a.label; }); } catch (e) { }
    var todo = pages.filter(function (p) { return !s.shown[APP + ":" + p]; }).slice(0, 6);
    if (!todo.length) { s.done["app." + APP] = Date.now(); save(s); return step(true); }
    var pg = todo[0], el = control(new RegExp("^" + pg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$", "i"));
    say("Tap " + pg + ".", [C("Skip", function () { var s2 = load(); s2.shown[APP + ":" + pg] = Date.now(); save(s2); appTour(); })]);
    if (el) { spot(el); el.addEventListener("click", function once() { el.removeEventListener("click", once); var s3 = load(); s3.shown[APP + ":" + pg] = Date.now(); save(s3); spot(null); setTimeout(function () { var sc = screen(); say((sc.title ? sc.title + ". " : "") + (sc.words || "Here is " + pg + "."), [C("Next", function () { appTour(); }, true), C("What can I do here?", function () { explain(); })]); }, 700); }); }
  }
  function mark(id) { var s = load(); s.done[id] = Date.now(); save(s); }
  function openApp(a) {
    try { if (W.MeridianPhone && MeridianPhone.openApp) { MeridianPhone.openApp(PKG[a]); return; } } catch (e) { }
    say(NAMES[a] + " is not installed yet. Install it from the release and open it once: it joins the family by itself.");
  }
  /* the next goal that is not done and belongs here; done ones are said in one line and skipped */
  function step(fromUser) {
    wait = null; spot(null);
    var s = load(); s.tour = true; save(s);
    if (!core() && !s.done["app." + APP]) return appTour();
    for (var i = 0; i < GOALS.length; i++) {
      var g = GOALS[i]; if (g.app !== "*" && g.app !== APP) continue;
      if (g.done(s)) continue;
      s.shown[g.id] = Date.now(); save(s); return g.run();
    }
    finish();
  }
  function finish() { var s = load(); s.tour = false; save(s); spot(null); say("That is the tour" + you() + ". I stay here: say my name or tap the orb's Talk to Aurora whenever you want something, and I'll speak up when something needs you.", [C("Thanks", close, true)]); }
  function pause() { var s = load(); s.tour = false; save(s); spot(null); say("Okay. Say \"Aurora, show me around\" whenever you like; I continue where we stopped.", [C("Close", close)]); }
  function alone() { var s = load(); s.tour = false; save(s); spot(null); say("No problem" + you() + ". If you need anything, I'm here.", [C("Close", close)]); }

  /* ---------------------------------------------------------------- conversation */
  function explain() {
    var sc = screen();
    var t = "You are in " + NAMES[APP] + (sc.page ? ", on " + sc.page : "") + ". " + (sc.title ? sc.title + ": " : "") + (sc.words || ABOUT[APP]);
    say(t, sc.controls.length ? [C("What should I do first?", function () { suggest(); }, true)] : []);
  }
  /* what to do next: what is not done yet, here first */
  /* front/shell meridian-guide.js: what he wants to get done, how the apps work, and what she understands */
  function guide(tab) { var G = null; try { G = MeridianPage.need("shell.guide"); } catch (e) { G = null; } if (!G || !G.open(tab)) return false; close(); return true; }
  function suggest() {
    var s = load(), m = core() ? missingSetup(setup()) : [], h = health() || {}, wc = waitingCards();
    if (m.length) return say("Finish the setup first: " + m[0].title + ". " + m[0].why, [C("Show me", function () { step(true); }, true)]);
    if (h.needYou) return say("Health has something that needs you: " + ((h.items || [])[0] || {}).title, [C("Show me", function () { showHealth(); }, true)]);
    if (wc) return say(wc + (wc === 1 ? " pair" : " pairs") + " of look-alike cards wait for a look. Merging them keeps the knowledge clean.", [C("Show me", function () { try { MeridianPage.need("shell.deck").review(); } catch (e) { } close(); }, true)]);
    var next = GOALS.filter(function (g) { return (g.app === "*" || g.app === APP) && !g.done(s); })[0];
    if (next) return say("Next I'd show you " + ({ "core.orb": "the orb", "core.find": "how to find a card", "core.health": "Health", "core.voice": "the Voice studio", apps: "the other apps", "core.setup": "the setup" }[next.id] || "the next part") + ".", [C("Go", function () { step(true); }, true)]);
    say("Everything is set up and you have seen the main parts. Ask me anything, or tell me what you want to do.");
  }
  /* what you asked her, newest first, in every app and after a restart (Core data aurora/asked) */
  function asked() { var d = data(), l = null; try { l = J(d && d.get("aurora", "asked")); } catch (e) { } return Array.isArray(l) ? l : []; }
  function keepAsked(t) {
    if (!t || load().asking) return; var l = [t.slice(0, 300)].concat(asked().filter(function (x) { return x !== t; })).slice(0, 30), d = data();
    try { if (d && d.put) d.put("aurora", "asked", JSON.stringify(l)); } catch (e) { }
  }
  function earlier() {
    var l = asked().slice(0, 8); if (!l.length) return say("You have not asked me anything yet.");
    say("Your last questions and commands. Tap one: it goes into the field, and you send it.", l.map(function (t) { return C(t.length > 44 ? t.slice(0, 43) + "…" : t, function () { fill(t); }); }), { aside: true, quiet: true, stay: true });
  }
  function fill(t) { var i = box && box.querySelector("input"); if (i) { i.value = t; i.focus(); } }
  /* the talk goes on where it was: closed, another app, a restart; for half a day */
  function goOn() {
    if (history.length) return; var s = null, d = data(); try { s = J(d && d.get("aurora", "talk")); } catch (e) { }
    if (s && s.turns && Date.now() - s.at < 12 * 3600000) history = s.turns.slice(-12).map(function (h) { return { r: h.r === "aurora" ? "aurora" : "user", t: String(h.t || "") }; });
  }
  /* one finding of Health, in her words and with its real buttons: what is wrong, what Core tried, Repair, the record itself */
  function foundIn(low) {
    var l = (health() || {}).items || [], n = (low.match(/\b80\d\d\b/) || [])[0], hit = null;
    l.forEach(function (it) {
      if (hit || !it || !it.id) return; var hay = (it.id + " " + it.title).toLowerCase();
      if (n && hay.indexOf(n) >= 0 || low.length > 11 && (hay.indexOf(low) >= 0 || low.indexOf(String(it.title || "").toLowerCase().replace(/\.$/, "")) >= 0) || /^[a-z]+\/[a-z-]+$/.test(low.replace(/^care supervisor$/, "care/supervisor")) && hay.indexOf(low.replace(" ", "/")) >= 0) hit = it;
    });
    return hit;
  }
  function askCore(method, args, then) {
    var M = W.MeridianCore; if (!M || typeof M.start !== "function") return then(null);
    var cb = "__mauCore" + (++coreN); W[cb] = function (o) { try { delete W[cb]; } catch (e) { W[cb] = undefined; } then(typeof o === "string" ? J(o) : o); };
    try { M.start(method, JSON.stringify(args), cb); } catch (e) { then(null); }
  }
  var coreN = 0;
  function finding(it) {
    var t = String(it.title || it.id).replace(/\.$/, "") + "." + (it.why ? " " + it.why : "") + (it.last && it.last.note ? " Last try: " + String(it.last.note).replace(/\.$/, "") + "." : ""), cs = [];
    history.push({ r: "user", t: "Health: " + String(it.title || it.id) });
    if (core() && it.fix) cs.push(C("Repair", function () { say("On it: " + it.fix + ".", [], { quiet: true, stay: true, think: true }); askCore("health.repair", { id: it.id }, function (r) { say(r && r.ok ? "Done: " + (r.note || "repaired") + ". I look again in a moment." : "It did not work: " + ((r && (r.why || r.note)) || "no answer") + ".", [C("Investigate", function () { record(it); }, true), C("Okay", close)]); }); }, true));
    if (core()) cs.push(C("Investigate", function () { record(it); }, !it.fix));
    else cs.push(C("Open it in Core", function () { openApp("core"); }, true));
    say(t, cs.concat([C("Okay", close)]), { note: "From Core's own record." });
  }
  function record(it) {
    say("Reading what happened…", [], { quiet: true, stay: true, think: true });
    askCore("health.evidence", { id: it.id }, function (r) {
      var x = r && r.ok ? r.text : "The record could not be read: " + ((r && r.why) || "no answer") + ".";
      say(x, [C("Copy", function () { copy(x); }, true)].concat(it.fix ? [C("Repair", function () { finding(it); })] : []).concat([C("Okay", close)]), { quiet: true, stay: true, note: "Read now, word for word." });
    });
  }
  function copy(x) { var done = function (ok) { say(ok ? "Copied." : "It could not be copied here.", [C("Okay", close, true)], { aside: true, quiet: true }); }; try { navigator.clipboard.writeText(x).then(function () { done(true); }, function () { done(false); }); } catch (e) { done(false); } }
  function portNow(n) {
    var tell = function (p) {
      if (!p) return say("Meridian has no port " + n + ".", [C("Okay", close, true)]);
      var up = /^(UP|BUSY|loaded)$/.test(p.health || p.state || "");
      say("Port " + n + (p.what ? ", " + String(p.what).replace(/\.$/, "") : p.role ? " (" + p.role + ")" : "") + ": " + (up ? "it answers now" + (p.health === "BUSY" ? " and is working" : "") : "it does not answer now") + "." + (p.model ? " Model: " + p.model + "." : "") + (p.why && !up ? " " + p.why : ""),
        core() ? [C("Investigate", function () { record({ id: "port:" + n, title: "Port " + n }); }, true), C("Okay", close)] : [C("Okay", close, true)], { note: "Asked just now, not a model." });
    };
    if (core()) return askCore("ports.state", {}, function (r) { tell(((r && r.ports) || []).filter(function (p) { return Number(p.port) === n; })[0]); });
    W.MeridianEngines.ask("models", "state", { port: n }, { from: "aurora" }).then(function (r) { tell(((r.output && r.output.ports) || [])[0]); }, function () { tell(null); });
  }
  function showHealth() {
    if (core()) { openSettings("health"); setTimeout(function () { var l = D.querySelector("#page .tw-find, #page .u-box") || D.getElementById("page"); if (l) spot(l); }, 400); say("Here: each item says what happened and what Repair does.", [C("Okay", close, true)]); }
    else { say("Health is in Core. Shall I open it?", [C("Open Core", function () { openApp("core"); }, true)]); }
  }
  var offered = false;   /* a plan waits for your yes */
  var RX = {
    yes: /^(yes|yeah|yep|sure|ok|okay|go|let'?s go|please|of course)$/,
    guide: /^(guide me|show me( around)?|i don'?t know|no idea|help me|where do i start|start|lead me|teach me|continue( the tour)?|let'?s continue|give me a tour|tour)\b/,
    next: /^(next|go on|continue|done|i did it|got it|and now|what'?s next)\b/,
    repeat: /^(repeat|again|say (it|that) again|what did you say)\b/,
    later: /^(no|not now|later|maybe later|stop the tour|pause)\b/,
    alone: /\b(alone|on my own|by myself|myself|i'?m (fine|good|okay)( thanks)?|thanks?,? i'?ll (go on|continue)|i got it from here)\b/,
    what: /\b(what is this|what'?s this|where am i|what am i looking at|what does this (page|screen) do|explain( this)?)\b/,
    first: /\b(what (should|can) i do( first| now)?|what now|what next|where (should|do) i (start|begin)|what would you suggest)\b/,
    ok: /\b(is everything ok(ay)?|all good)\b/,
    news: /\b(what'?s new|whats new|what is new|latest (update|release|version)|what changed|changelog|release notes)\b/,
    self: /\b(meridian|aurora|core|chat|gaming|parallel|nullcloud|repro|android lab|lab|version|release|update|feature|can (you|it|meridian) do)\b/
  };
  /* 3.0.15: Meridian's own release history, which Core puts into its Mind on every update (Refresh: context cards
     meridian-rel-<version> and meridian-whats-new, trust SOURCE): asked of Core each time, never kept here.
     3.0.31: and Aurora's manual (meridian-man-*: every part, page and control of the five apps, an answer for every problem
     Health can show, and one card per station from that station's CONTEXT.md; docs/manual, tools/gen/manual.py). For a question the manual comes first, the release notes after it. */
  function meridianHits(q, news) {
    var d = data(); if (!d || typeof d.mind !== "function") return [];
    try {
      var r = J(d.mind("query", JSON.stringify({ q: news ? "what's new Meridian latest releases" : q, limit: 12, kinds: ["ctx"] })));
      var hs = ((r && r.hits) || []).filter(function (h) { return /^meridian-(rel-|whats-new|man-)/.test(String(h.id)); });
      if (news) return hs.filter(function (h) { return h.id === "meridian-whats-new"; }).concat(hs.filter(function (h) { return /^meridian-rel-/.test(h.id); }));
      return hs.filter(function (h) { return /^meridian-man-/.test(h.id); }).concat(hs.filter(function (h) { return !/^meridian-man-/.test(h.id); }));
    } catch (e) { return []; }
  }
  function meridianDocs(q, news) { return meridianHits(q, news)[0] || null; }
  function isManual(h) { return !!h && /^meridian-man-/.test(String(h.id)); }
  /* every manual section that matches, in full. Together with the station script and the talk this stays within 65536 characters. */
  function manualFor(q) {
    var hs = meridianHits(q, false).filter(isManual);
    return hs.length ? "From Meridian's manual (the project's own documentation: prefer it to guessing): " + hs.map(function (h) { return h.title + ". " + String(h.text || ""); }).join(" | ") + " " : "";
  }
  function firstWords(t, n) { return String(t || "").split(/(?<=[.!?])\s+/).slice(0, n || 2).join(" "); }
  /* diagram / what is running / sto radi, as the whole question. "sto radi fixer" is not this. */
  function askedDiagram(text) {
    var low = String(text || "").toLowerCase().replace(/[čć]/g, "c").replace(/š/g, "s").replace(/ž/g, "z").replace(/đ/g, "dj").replace(/[.!?]+$/g, "").trim();
    var shape = /\b(class|klase|klasa|erd|dataflow|lifecycle|zivotni)\b/.test(" " + low + " ");
    var picture = /\b(picture|image|photo|icon|logo|slik\w*|graphic|video|sound|krug|kvadrat)\b/.test(" " + low + " ");
    if (picture) return "";
    if (shape && /\b(diagram|dijagram|draw|nacrtaj|show|prikazi)\b/.test(low)) return "shape";
    if (/^(?:what(?:'s| is) running|sto (?:sad )?radi|diagram|dijagram)$/.test(low)) return "run";
    if (/^(?:please |molim )?(?:show|open|draw|nacrtaj|prikazi) (?:me )?(?:a |the |mi )?(?:diagram|dijagram)$/.test(low)) return "run";
    return "";
  }
  /* what you say or write to her; true when she took it */
  /* Aurora-orchestrated Self-Test (SELFTEST-HANDOFF #6): Aurora plans the scope and explains the result; Core's SelfTest
     runner executes behind NativeConfirm (core.selftest), and deterministic checks decide PASS/FAIL/BLOCKED (never the model). */
  var ST_PARTS = ["core", "ports", "embedding", "knowledge", "chat", "fixer", "coder", "labs", "media", "aurora", "nullcloud", "gaming", "recovery", "touch", "setup"];
  function selfTestIntent(raw) {
    var low = String(raw || "").toLowerCase().replace(/[.!?]+$/, "").trim();
    if (!low) return null;
    var explicit = /\b(self[- ]?test|self[- ]?check|selftest|selfcheck|samoprovjer\w*)\b/.test(low);
    var partRe = new RegExp("\\b(" + ST_PARTS.join("|") + ")\\b", "g");
    var found = [], m;
    while ((m = partRe.exec(low)) !== null) { if (found.indexOf(m[1]) < 0) found.push(m[1]); }
    var directPart = !explicit && /^(?:please\s+)?(?:run\s+|start\s+|pokreni\s+)?(?:quick\s+|full\s+)?(?:test|check|testiraj|provjeri)\s+(?:(?:the\s+)?(?:all|everything|family|meridian|(?:core|ports|embedding|knowledge|chat|fixer|coder|labs|media|aurora|nullcloud|gaming|recovery|touch|setup)))(?:\s*(?:,|and|&|\+|i)\s*(?:core|ports|embedding|knowledge|chat|fixer|coder|labs|media|aurora|nullcloud|gaming|recovery|touch|setup))*$/.test(low);
    if (!explicit && !directPart) return null;
    var isStop = explicit && /\b(stop|abort|cancel|halt|zaustavi|prekini)\b/.test(low);
    if (isStop) return { kind: "stop", size: "quick", scope: "" };
    var isStatus = explicit && /\b(status|report|result|results|last|summary|how did|did it pass|stanje|izvje\w*)\b/.test(low) && !/\b(run|start|pokreni)\b/.test(low);
    var size = /\bfull\b/.test(low) ? "full" : "quick";
    var scope = found.length ? found.join(",") : "";
    return { kind: isStatus ? "status" : "run", size: size, scope: scope };
  }
  /* Self-Test is the Assurance engine's (assurance.selftest, update/setup): Core's own dialog asks before it starts, its
     checks decide, and what she says is their answer, word for word */
  function selfTest(q) { return W.MeridianEngines.ask("assurance", "selftest", q, { from: "aurora" }).then(function (r) { return { v: r.verdict, text: r.output ? r.output.text : "Self-Test did not answer: " + r.why + "." }; }); }
  function quickChip() { return C("Run Quick Self-Test", function () { askSelfTest({ size: "quick", scope: "" }); }); }
  function runningChips() { return [C("Stop Self-Test", stopSelfTest, true), C("Check status", reportSelfTest)]; }
  function stopSelfTest() { selfTest({ "do": "stop" }).then(function (r) { say(r.text, r.v === "stopping" ? [C("Check status", reportSelfTest)] : [quickChip()]); }); }
  function reportSelfTest() { selfTest({ "do": "state" }).then(function (r) { say(r.text, r.v === "running" ? runningChips() : [quickChip()]); }); }
  function startSelfTest(plan) {
    say("Core asks you once more before it starts.", [], { quiet: true, stay: true, think: true });
    selfTest({ "do": "start", size: plan.size, scope: plan.scope }).then(function (r) { say(r.text, r.v === "started" || r.v === "running" ? runningChips() : r.v === "declined" ? [] : [C("Open Core", function () { openApp("core"); }, true)]); });
  }
  function askSelfTest(plan) {
    say("Self-Test: " + (plan.size === "full" ? "Full, about 50 minutes" : "Quick, about 5 minutes") + (plan.scope ? ", only " + plan.scope.replace(/,/g, ", ") : ", the whole family") + ". Core opens the apps by itself and its checks decide the result. Shall I start it?",
      [C("Start Self-Test", function () { startSelfTest(plan); }, true), C("Check status", reportSelfTest), C("Cancel", function () { say("Cancelled. Self-Test was not started."); })]);
  }
  /* the run this app started has ended (meridian-selftest.js tells it once, also when you come back to the app later) */
  W.addEventListener("meridian-selftest-done", function (e) {
    var d = e.detail || {}; if (!enabled() || !d.said) return;
    say(d.said, d.result === "PASS" ? [C("Okay", close, true)] : [C("How is Health?", function () { tellHealth(); }, true), C("Okay", close)]);
  });
  /* the family's switches that have no button (core/settings Switches): the internet for the family and for Core, each app's
     helper, the Translator. She tells what is off and what waits because of it, and changes one only on your yes. */
  function switches(op, args) {
    try {
      if (core()) return J(MeridianCore.call("aurora", JSON.stringify({ op: op, args: args || {} })));
      var d = data(); return d && typeof d.auralis === "function" ? J(d.auralis(op, JSON.stringify(args || {}))) : null;
    } catch (e) { return null; }
  }
  var APPS_RE = "(core|chat|parallel|gaming|nullcloud)";
  function switchIntent(raw) {
    var low = String(raw || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\u0111/g, "d").replace(/[.!?]+$/, "").replace(/^(please|can you|molim( te)?|mozes li)\s+/, "").trim();
    if (/^(what(?:'s| is)? (?:switched |turned )?off|which switches are off|show (?:me )?the switches|(?:sta|sto) je (?:iskljuceno|ugaseno))( in meridian| u meridianu)?$/.test(low)) return { list: true };
    var m = low.match(/^(?:(?:turn|switch) (on|off)|(enable|disable|ukljuci|upali|iskljuci|ugasi))\s+(.+)$/) || low.match(/^(?:turn|switch)()()\s+(.+)\s+(on|off)$/);
    if (!m) return null;
    var word = m[1] || m[2] || m[4], on = /^(on|enable|ukljuci|upali)$/.test(word), t = m[3].replace(/^(the|meridian'?s|my)\s+/, "").trim(), h;
    if (/^(translator|translation|croatian translator|prevoditelj\w*|prevodenje|prijevod\w*)$/.test(t)) return { what: "translator", on: on };
    if (/^(internet for (the )?(meridian|(whole )?family|all( the)? apps)|(whole )?family'?s internet|internet za (meridian|sve( aplikacije)?|(cijelu )?obitelj))$/.test(t)) return { what: "internet", on: on };
    if (/^(internet for core|core'?s internet|internet (za|u) core)$/.test(t)) return { what: "core-internet", on: on };
    h = t.match(new RegExp("^" + APPS_RE + "(?:'?s)? helper$")) || t.match(new RegExp("^(?:helper|pomocnik\\w*) (?:za|for|in|u) " + APPS_RE + "$"));
    return h ? { what: "helper-" + h[1], on: on } : null;
  }
  function listSwitches() {
    var r = switches("switches"), off = r && r.ok ? r.list.filter(function (x) { return !x.on; }) : null;
    if (!off) return say("I can't read the switches: Meridian Core does not answer" + (r && r.why ? " (" + r.why + ")" : "") + ".");
    if (!off.length) return say("Nothing is switched off.");
    say(off.map(function (x) { return x.words; }).join(" "), off.slice(0, 3).map(function (x, i) { return C("Switch on: " + x.name.replace(/^The /, ""), function () { turnSwitch(x.id, true); }, i === 0); }).concat([C("Leave it", close)]));
  }
  function turnSwitch(what, on) {
    var r = switches("switch", { what: what, on: on });
    if (!r || !r.ok) return say("Not changed: " + ((r && r.why) || "Meridian Core does not answer") + ".");
    say(r.words + (what === "translator" && on ? " Core brings the Croatian pack by itself, about 30 MB, once. Write with \u010d, \u0107, \u0161, \u0111 and \u017e: without them it misreads words. It can get a detail wrong, so for code and numbers look at the English original too." : ""), [C("Okay", close, true)]);
  }
  function askSwitch(q) {
    var r = switches("switches"), x = r && r.ok ? r.list.filter(function (y) { return y.id === q.what; })[0] : null;
    if (!x) return say("I can't read the switches: Meridian Core does not answer.");
    if (x.on === q.on) return say(x.words);
    if (q.on) return turnSwitch(q.what, true);
    say(x.name + " is on now. Shall I switch it off?", [C("Switch it off", function () { turnSwitch(q.what, false); }, true), C("Leave it on", close)]);
  }
  /* how the system is (assurance.health): what is late, off or failed and the one thing to do about it */
  function tellHealth() {
    W.MeridianEngines.ask("assurance", "health", {}, { from: "aurora" }).then(function (r) {
      if (!r.output) return say("I can't read Health: " + r.why + ".");
      if (r.verdict === "healthy") return say("Yes, all good" + you() + ". " + (r.output.off.length ? r.output.text : "Nothing needs you right now."));
      var sw = r.output.todo && /^board:care\/maintenance:(.+)$/.exec(r.output.todo.id);
      if (sw) return say(r.output.text, [C("Switch it on", function () { turnSwitch(sw[1], true); }, true), C("Leave it off", close)]);
      say(r.output.text, r.verdict === "unreadable" ? [] : [C("Show me", function () { showHealth(); }, true), C("Okay", close)]);
    });
  }
  /* what is hers also when it is written in Chat: work and ways that her rules know for certain (no model is asked). Chat hands
     it over instead of only talking about it (the owner, 27 December: "who may do things, and take me there") */
  var WAY = /^(?:please |molim te |hajde |ajde )?(?:open|go to|take me to|bring me to|show me where|where (?:is|are|do i find)|otvori|odvedi me (?:u|na|do)|vodi me (?:u|na|do)|idi (?:u|na)|gdje (?:je|su|se nalazi)|pokazi gdje)\b/i,
    PLACE = /\b(core|chat|gaming|parallel|nullcloud|aurora|fixer|coder|media|labs?|console|konzol\w*|sandbox|health|zdravlj\w*|setup|self-?test|settings|postavk\w*|models?|model\w*|ports?|port\w*|monitor|governor|theme|tem[aeu]|library|knjiznic\w*|online|security|network|mrez\w*|upkeep|files|datotek\w*|battery|baterij\w*|hardware|tools|alat\w*)\b/i;
  function hers(raw) {
    var t = String(raw || "").trim(), p = t.normalize ? t.normalize("NFD").replace(/[\u0300-\u036f]/g, "") : t; if (!enabled() || !t || t.length > 160 || /[\n`]/.test(t)) return "";
    if (/^(hey\s+|ok\s+)?aurora\b[\s,:]+\S/i.test(t)) return "you called her";
    if (selfTestIntent(t)) return "Self-Test"; if (switchIntent(t)) return "a switch";
    try { var d = W.MeridianPlan && MeridianPlan.direct(t); if (d && !MeridianPlan.check(d, t)) return MeridianPlan.say(d) || "the phone"; } catch (e) { }
    return WAY.test(p) && PLACE.test(p) && p.split(/\s+/).length <= 9 ? "the way there" : "";
  }
  /* she does it, and everything she says about it for the next minutes is told to the one who handed it over */
  var tells = null;
  function take(raw, tell) { tells = { to: tell, until: Date.now() + 5 * 60000 }; return hear(raw, true); }
  function hear(raw, typed) {
    if (utter) cutSpeech();
    var text = String(raw || "").replace(/^\s*(hey\s+|ok\s+)?aurora[\s,.:!]*/i, "").trim(), low = text.toLowerCase().replace(/[.!?]+$/, "");
    if (typed) { history.push({ r: "user", t: text }); publishTalk(); keepAsked(text); }
    var s = load();
    var R = W.MeridianRoom || null;
    /* her name only: she listens */
    if (!low) { say("Yes" + you() + "?", [C("Show me around", function () { step(true); }, true), C("What should I do?", function () { suggest(); })].concat(verbChips())); return true; }
    /* a verb chip was tapped: this text goes where the verb says, nothing guessed */
    if (pendingVerb && W.MeridianDoor) { var pv = pendingVerb; pendingVerb = null; route(text, pv); return true; }
    /* Aurora-orchestrated Self-Test: runs before partFor() and name-prompt so explicit self-test commands always reach the planner */
    var sti = selfTestIntent(text);
    if (sti) { if (s.asking === "name") { s.asking = ""; save(s); } if (sti.kind === "stop") stopSelfTest(); else if (sti.kind === "status") reportSelfTest(); else askSelfTest(sti); return true; }
    var swi = switchIntent(text);
    if (swi) { if (s.asking === "name") { s.asking = ""; save(s); } if (swi.list) listSwitches(); else askSwitch(swi); return true; }
    /* your name, when she asked for it */
    if (s.asking === "name") {
      var m = low.match(/^(my name is|i'?m|i am|call me|it'?s|name'?s)\s+(.+)$/), n = setName(m ? text.slice(text.length - m[2].length) : text.split(/\s+/).slice(0, 3).join(" "));
      s.asking = ""; s.met = Date.now(); save(s);
      say("Nice to meet you, " + n + ". Would you like me to show you around, or would you rather explore on your own? Either way, I'm here.", [C("Show me around", function () { step(true); }, true), C("I'll explore myself", function () { alone(); })]);
      return true;
    }
    /* a guest's name, after "I want you to meet someone" */
    if (s.asking === "guest") {
      s.asking = ""; save(s);
      var gw = String(text || "").replace(/^(?:my name is|i am|i'm|this is|it's|it is|ovo je|ja sam)\s+/i, "").replace(/[.!?]+$/g, "").trim();
      say(R && R.welcome ? R.welcome(gw, R.hr(text), name()) : ("Hello, " + gw + "."));
      return true;
    }
    if (/\b(call me|my name is)\s+\S/.test(low)) { var nn = setName(text.replace(/^.*?\b(call me|my name is)\s+/i, "")); say("Okay, " + nn + "."); return true; }
    /* what was asked before */
    if (/^(my last (questions?|commands?)|what did i (ask|say)( you)?( last)?|history|(moje )?zadnj[eai] (komand[eaiu]|naredb[eaiu]|pitanj[ea])|sto sam (te )?(pitao|rekao)|povijest)$/.test(low.replace(/š/g, "s").replace(/[?]/g, "").trim())) { earlier(); return true; }
    /* a finding of Health, or a port, by its number or its words: answered from Core's record, no model is asked */
    var hf = foundIn(low); if (hf) { finding(hf); return true; }
    var pn = low.match(/^(?:(?:what|how|why|sto|što|zasto|zašto|kako)\b.{0,40}?)?\b(?:port\s*)?(80\d\d)\b.{0,24}$/); if (pn) { portNow(Number(pn[1])); return true; }
    /* the owner's own name: she knows it, no model is asked */
    if (/^(so )?(do you (know|remember) )?(what('?s| is) my name|who am i|my name)( again)?$|^(a )?(znas li |sjecas li se )?kako se (ja )?zovem$|^(tko|ko) sam ja$/.test(low.replace(/š/g, "s").replace(/[čć]/g, "c").replace(/\s*[?,]+\s*/g, " ").trim())) {
      var me = name(), hr = /zovem|sam ja/.test(low);
      if (me) say(hr ? "Zoveš se " + me + "." : "Your name is " + me + ".");
      else { s.asking = "name"; save(s); say(hr ? "Još mi nisi rekao. Kako se zoveš?" : "You haven't told me yet. What's your name?"); }
      return true;
    }
    if (RX.alone.test(low)) { alone(); return true; }
    /* what you know: "remember that …" becomes a card from you (the third level, next to tested and the models' unchecked
       ones); every app's model sees it as your experience. It is a card like any other: you can correct it in Find a card. */
    var kn = text.match(/^(?:please\s+)?(?:remember|note|keep in mind|for the record|fyi)[:,]?\s+(?:that\s+)?(.{8,})$/i);
    if (kn && W.MeridianLearn && MeridianLearn.save) {
      var said = kn[1].trim().replace(/\s+/g, " "), first = said.split(/(?<=[.!?])\s/)[0];
      try {
        var sv = MeridianLearn.save({ title: first.slice(0, 70), intent: said, context: "Told by the owner" + (name() ? " (" + name() + ")" : "") + " to Aurora, from his own experience.", method: said, sources: [], category: "general", grade: "OWNER", from: "owner", keys: [], confirm: true });
        say((sv && sv.merged ? "Added to the card you already had: " : "Saved as a card from you: ") + first.slice(0, 120) + ". Every model in the family uses it from now on.");
      } catch (e) { say("I could not save that: Meridian's knowledge did not take it."); }
      return true;
    }
    /* she was cut off: "nastavi", or "nema veze, oprosti, nastavi". "continue" still means the tour when nothing was cut. */
    if (R && R.resumePhrase && R.resumePhrase(text)) {
      if (held) {
        var rest = held; held = "";
        say(rest, [], { note: R.hr(text) ? "Procjena po vremenu, ne po izgovorenoj riječi: koja riječ se može ponoviti ili preskočiti." : "A timing estimate, not a word pointer: a few words may repeat or be skipped." });
        return true;
      }
      if (!R.tourWord(text)) { say(R.hr(text) ? "Tu sam završila." : "I had finished.", [], { aside: true }); return true; }
    }
    if (RX.yes.test(low)) { var g = chips.filter(function (c) { return c.go; })[0]; if (g) { g.run(); return true; } }
    /* the work she is doing now, and a plan waiting for your yes: stop and no mean them */
    if (W.MeridianPlan && MeridianPlan.running() && /^(stop|stop it|cancel|abort|enough|stani|zaustavi|prekini|stop to)$/.test(low)) { MeridianPlan.stop(); return true; }
    if (offered && /^(no|nope|don'?t|cancel|not now|leave it|ne|nemoj|odustani)\b/.test(low) && low.split(" ").length <= 4) { offered = false; say(R && R.hr && R.hr(text) ? "U redu, ništa nije pokrenuto." : "Okay, nothing was started."); return true; }
    offered = false;
    if (RX.later.test(low) && (s.tour || wait)) { pause(); return true; }
    if (R && R.cue) { var cu = R.cue(text); if (cu) { if (cu.line) say(cu.line, [], { aside: true }); return true; } }
    if (R && R.meet) {
      var mt = R.meet(text);
      if (mt) {
        if (!mt.who) { s.asking = "guest"; save(s); say(mt.hr ? "Koga da pozdravim?" : "Who should I greet?", [], { aside: true }); }
        else say(R.welcome(mt.who, mt.hr, name()));
        return true;
      }
    }
    if (RX.repeat.test(low)) { var last = history.filter(function (x) { return x.r === "aurora"; }).pop(); if (last) say(last.t, chips); return true; }
    if (RX.what.test(low)) { explain(); return true; }
    if (/^(guide|manual|help|your commands|commands|what can (i|you) (say|do)( to you)?|vodic|vodič|prirucnik|priručnik|pomoc|pomoć|komande|naredbe|(sto|što|sta|šta) (sve )?(znas|znaš|mozes|možeš)( raditi)?)$/.test(low) && guide(/guide|manual|help|vodi|priru|pomo/.test(low) ? "start" : "say")) return true;
    if (RX.first.test(low)) { suggest(); return true; }
    if (RX.ok.test(low)) { tellHealth(); return true; }
    if (RX.news.test(low)) {
      var nw = meridianDocs(text, true);
      if (nw) { say("What's new: " + String(nw.text || "").split(/\n+/).slice(0, 3).map(function (l) { return firstWords(l, 2); }).join(" "), [], { note: "From Meridian's release notes" }); return true; }
    }
    if (RX.next.test(low) && (s.tour || wait)) { step(true); return true; }
    if (RX.guide.test(low)) { say("Don't worry, it's less complicated than it looks. Let's go step by step."); setTimeout(function () { step(true); }, 1200); return true; }
    /* a diagram, or what is running: the work-steps sheet, or nothing. She does not invent a class, an ERD, a data flow or a lifecycle. */
    var dg = askedDiagram(text);
    if (dg) {
      var Ed = W.MeridianEngines;
      if (!Ed || typeof Ed.has !== "function" || !Ed.has("media", "diagram")) { say("The diagram is not on this page. Nothing was drawn.", [], { aside: true }); return true; }
      if (dg === "shape") {
        say("Nothing was invented. A class, an ERD, a data flow or a lifecycle is drawn only from lines already in hand, and this question has none.", [], { aside: true });
        return true;
      }
      var runs = [], sheet = null;
      try {
        sheet = W.MeridianPage && MeridianPage.need ? MeridianPage.need("steps.sheet") : null;
        runs = sheet && sheet.runs ? sheet.runs() : [];
      } catch (e2) { runs = []; }
      if (!runs.length) {
        say("Nothing has run. Nothing was invented.", [], { aside: true });
        return true;
      }
      try { if (typeof sheet.diagram !== "function" || !sheet.diagram(runs[0].id)) Ed.ask("media", "diagram", { run: runs[0], now: Date.now(), show: true }, { from: "aurora" }); } catch (e4) { }
      say("That is the work already recorded. Nothing was invented.", [], { aside: true });
      return true;
    }
    /* the phone, Health and the model ports by their own words: read or done through the engines (meridian-plan.js) */
    var dp = W.MeridianPlan ? MeridianPlan.direct(text) : null;
    if (dp && !MeridianPlan.check(dp, text)) { if (MeridianPlan.needsYes(dp)) offer(dp, text, ""); else work(dp, text); return true; }
    /* 3.0.32 a question about a part of Meridian: the organism and its pulse answer it, before the Deck reads it as a command */
    if (partFor(text)) { answer(text); return true; }
    /* the Deck's commands (open an app or a page, find a card, the phone, small talk) */
    try { if (MeridianPage.need("shell.deck") && MeridianPage.need("shell.deck").command) { var r = MeridianPage.need("shell.deck").command(text, { quiet: true }); if (r && r.what !== "ask") { if (r.text) say(r.text); else if (r.done) close(); return true; } } } catch (e) { }
    /* the front door (meridian-door.js): something to make, change, test, draw or read goes to its engine; a question stays hers */
    /* the door decides every text (it keeps small talk and plain questions here without waking a model); no second gate (ROUTER-REVIEW 12) */
    if (W.MeridianDoor) { route(text); return true; }
    answer(text);
    return true;
  }
  /* where a request goes: she says which engine and why, and it goes there only on the owner's yes; "Somewhere else"
     lists the others, and the owner's pick is learned (MeridianDoor.learn) so the next one like it goes right */
  var pendingVerb = null;
  /* the verb chips (Make, Fix, Test, Draw, Read, Ask): the owner says which engine, then what */
  function verbChips() {
    var Rt = W.MeridianDoor; if (!Rt) return [];
    /* one scrolling row of their own under her chips, so on a phone they never push her own chips off the screen: once she
       has drawn them, the verb buttons move into a row that scrolls sideways (the taps still reach .mau-c's handler) */
    setTimeout(function () {
      try {
        var cbox = box && box.querySelector(".mau-c"); if (!cbox || !cbox.querySelectorAll) return;
        var vb = [].slice.call(cbox.querySelectorAll("button[data-i]")).filter(function (b) { var c = chips[+b.getAttribute("data-i")]; return c && c.verb; });
        if (!vb.length) return;
        var row = D.createElement("div"); row.className = "mau-verbs";
        row.style.cssText = "display:flex;flex-wrap:wrap;gap:6px;width:100%;flex:1 0 100%";
        vb.forEach(function (b) { b.style.flex = "none"; row.appendChild(b); });
        cbox.appendChild(row);
      } catch (e) { }
    }, 0);
    return Rt.VERBS.map(function (v) { var c = C(v.label + "…", function () { pendingVerb = v.route; say(v.label + " what?", [], { aside: true }); }); c.verb = true; return c; });
  }
  /* "That was for…": a request the door kept for Chat by a guess gets one chip under her answer, so the owner can correct the
     commonest mistake too (ROUTER-REVIEW 11); it goes on the next answer she says and nowhere later */
  var reroute = null;
  function sendTo(text, to) {
    var Rt = W.MeridianDoor, g = Rt.go(to, text), N = Rt.ROUTES[to].name;
    say(!g.ok ? g.why : g.fills ? "Sent to " + N + ": it is filled in there, check it and start it." : "Opened " + N + ". It has no box for a typed request yet: pick what to do there.", [], { aside: true });
    /* where Labs is on this page, the case is opened and read at once (lab.case): what was found and the next step, nothing built or changed */
    if (to === "lab" && W.MeridianEngines.has("lab", "case")) W.MeridianEngines.ask("lab", "case", { text: text }, { from: "aurora" }).then(function (r) { var o = r.output; if (o) say("I opened a case for it in Android Lab. " + (o.findings.length ? "Found: " + o.findings.slice(0, 2).map(function (f) { return f.text + " (" + f.from + ")"; }).join("; ") + ". " : "") + o.done + " Next: " + o.next.text, [], { aside: true }); });
  }
  function elsewhere(text, not, chatToo) {
    var Rt = W.MeridianDoor;
    say("Which part should take \u201c" + (text.length > 60 ? text.slice(0, 59) + "…" : text) + "\u201d?", Object.keys(Rt.ROUTES).filter(function (k) { return k !== not && (chatToo || k !== "chat"); }).map(function (k) {
      return C(Rt.ROUTES[k].name, function () { Rt.learn(text, k); if (k === "chat") answer(text); else sendTo(text, k); });
    }));
  }
  function route(text, verb) {
    var Rt = W.MeridianDoor, P = W.MeridianPlan, pick = function (t) { return Rt.pick(t, verb ? { route: verb } : null); };
    Promise.resolve(P ? P.make(text, pick, !!verb) : pick(text).then(function (r) { return { pick: r, chat: !r || r.route === "chat" }; })).then(function (m) {
      var r = m.pick;
      if (m.chat) {
        if (r && r.by !== "rule" && r.by !== "verb") reroute = { text: text, at: Date.now() };
        answer(text); return;
      }
      /* sent by a rule and changing nothing: done at once; a route that was guessed, or work that changes something, is asked first */
      if (m.plan) { if (m.refused || P.needsYes(m.plan) || r && r.by !== "rule" && r.by !== "verb") offer(m.plan, text, r ? r.route : "", m.refused); else work(m.plan, text); return; }
      var R = Rt.ROUTES[r.route];
      say("That is for " + R.name + ", which " + R.what + (r.why ? " (" + r.why + ")" : "") + ". Send it there?",
        [C("Send it", function () { sendTo(text, r.route); }, true), C("Somewhere else", function () { elsewhere(text, r.route, true); }), C("Just answer", function () { answer(text); })],
        m.refused ? { note: "I could not make several steps of it: " + m.refused + "." } : {});
    }, function () { answer(text); });
  }
  /* a plan before it runs: its steps in words, and your yes. to: the engine's own page, where the same work can be done by hand */
  function offer(plan, text, to, refused) {
    var P = W.MeridianPlan, one = plan.steps.length === 1, cs = [C("Start it", function () { offered = false; work(plan, text); }, true)];
    if (to) cs.push(C("Send it", function () { offered = false; sendTo(text, to); }), C("Somewhere else", function () { offered = false; elsewhere(text, to, true); }));
    cs.push(to ? C("Just answer", function () { offered = false; answer(text); }) : C("No", function () { offered = false; say("Okay, nothing was started."); }));
    say(one ? "I can " + P.say(plan) + ". Shall I?" : "I would do this:\n" + P.say(plan) + "\nShall I start?", cs, refused ? { note: "Your request has several parts and I could not plan them all (" + refused + "). This is only the part I am sure of." } : to ? { note: "Send it opens " + W.MeridianDoor.ROUTES[to].name + " with it filled in, and you start it there." } : {});
    offered = true;
  }
  function openSteps() { try { var S = MeridianPage.need("steps.sheet"); if (S) S.open(); } catch (e) { } }
  function work(plan, text) {
    var P = W.MeridianPlan;
    if (P.running()) return say("I am still working on the last request.", [C("Stop it", function () { P.stop(); }, true), C("Show the steps", openSteps)]);
    say("On it: " + P.say(plan).replace(/\n/g, " ") + ".", [C("Stop", function () { P.stop(); }), C("Show the steps", openSteps)], { quiet: true, stay: true, think: true });
    P.run(plan, { text: text }).then(function (r) {
      var cs = [], to = r.handover && W.MeridianDoor ? r.handover : "";
      if (to) cs.push(C("Send it to " + W.MeridianDoor.ROUTES[to].name, function () { sendTo(text, to); }, true));
      if (r.text && r.words.indexOf(r.text) < 0) cs.push(C("Show the result", function () { say(r.text, [], { aside: true }); }, !to));
      if (plan.steps.length > 1 || !r.ok) cs.push(C("Show the steps", openSteps));
      say(r.words, cs);
    });
  }
  /* a question: a card that answers it, and Chat's model when it runs here (with the screen and the cards); otherwise said plainly */
  /* 3.0.32 a part of Meridian (bus/organism/conf/organism.json): what it does, from the table, and how it is now, from its pulse in
     Health; no model needed and nothing guessed. null when the question names no part. */
  function ago(ms) { var m = Math.round(ms / 60000); return m < 2 ? "just now" : m < 120 ? m + " minutes ago" : m < 2880 ? Math.round(m / 60) + " hours ago" : Math.round(m / 1440) + " days ago"; }
  function partFor(q) {
    var org = null; try { org = W.MeridianBus && MeridianBus.organism ? MeridianBus.organism() : null; } catch (e) { }
    if (!org || !org.nodes) return null;
    var low = String(q).toLowerCase();
    /* only a question about how a part is or what it does; "open Parallel" and the like stay commands */
    if (!/\b(what|how|is|are|does|did|status|state|working|running|ran|run|late|fail|failing|failed|broken|why|when)\b/.test(low) || /^\s*(open|go|show|start|turn|set|find|launch|play|switch)\b/.test(low)) return null;
    var t = " " + low.replace(/[^a-z0-9.]+/g, " ") + " ", best = null;
    var COMMON = { phone: 1, page: 1, data: 1, work: 1, search: 1, library: 1, client: 1, shell: 1, learn: 1, knowledge: 1, health: 1, trust: 1, mind: 1, aurora: 1 };
    org.nodes.forEach(function (n) {
      if (n.kind === "app" || n.id === "aurora") return;   /* the apps and Aurora herself are not answered from the pulse */
      var seg = String(n.id).split(".").pop();
      var names = [String(n.name).toLowerCase().replace(/\(.*?\)/g, "").trim()].concat(COMMON[seg] || seg.length < 5 ? [] : [seg]);
      names.forEach(function (w) { if (w.length >= 4 && !COMMON[w] && t.indexOf(" " + w + " ") >= 0 && (!best || w.length > best.w.length)) best = { n: n, w: w }; });
    });
    if (!best) return null;
    var n = best.n, h = health(), p = null;
    (h && h.pulse || []).forEach(function (x) { if (x.id === n.id) p = x; });
    var st = p ? p.state : n.runs === "dormant" ? "DORMANT" : "", b = p && p.beat, now;
    if (st === "LATE" || st === "FAILING" || st === "NEVER") now = p.say;
    else if (st === "DORMANT") now = "It exists in the code but does not run yet.";
    else if (st === "OFF") now = "It is switched off.";
    else if (b && b.at) now = "It last ran " + ago(Date.now() - b.at) + (b.note ? ": " + b.note : "") + (b.ok ? "." : ", and failed.") + (b.err && b.ok ? " Its last error was: " + b.err + "." : "");
    else now = n.runs === "on-demand" ? "It runs when something uses it; it has not reported a run yet." : "It has not reported a run yet.";
    return { text: n.name + ": " + n.manual + " " + now, bad: st === "LATE" || st === "FAILING" || st === "NEVER", repair: !!n.repair };
  }
  function answer(q) {
    var part = partFor(q);
    if (part) return say(part.text, part.bad ? [C(part.repair ? "Open Health (it has a repair)" : "Open Health", function () { showHealth(); }, true), C("Okay", close)] : [C("Okay", close, true)]);
    var scripted = null;
    try { scripted = W.MeridianRoom && MeridianRoom.about ? MeridianRoom.about(q) : null; } catch (e3) { scripted = null; }
    if (scripted && scripted.text) return say(scripted.text, [C("Okay", close, true)], { note: scripted.note || "" });
    say("Let me think…", [], { quiet: true, stay: true, think: true });
    lookUp(q).then(function (known) { answerWith(q, known); });
  }
  /* what the library knows about it, sized for the model that will answer (the Knowledge engine's one search) */
  function lookUp(q) {
    return seatFor(q).catch(function () { return { port: 0, b: 0 }; }).then(function (seat) {
      return W.MeridianEngines.ask("knowledge", "find", { q: q, modelB: seat.b, app: APP }, { from: "aurora" })
        .then(function (r) { return Object.assign({}, r.output || { text: "", cards: [] }, { port: seat.port }); });   /* the model the cards were sized for gets the question */
    });
  }
  function answerWith(q, known) {
    var hit = null, first = known.cards.filter(function (c) { return c.from === "library"; })[0];
    if (first) hit = { card: { id: first.id, title: first.title, body: known.text } };
    /* about Meridian itself the manual comes before the family's cards; otherwise a card first, the manual when none fits */
    var cardLine = "", about = RX.self.test(String(q).toLowerCase()), doc = meridianDocs(q, false);
    if (doc && (!hit || (about && isManual(doc)))) hit = { card: { id: doc.id, title: doc.title, body: doc.text }, doc: true, manual: isManual(doc) };
    if (hit) { var c = hit.card, am = String(c.body || "").match(/(?:^|\n)(?:Answer|A):\s*([^\n]+)/), a = (am ? am[1] : "") || (/^Problem:\s*(.+)$/m.exec(String(c.body || "")) || [])[1] || ""; cardLine = (c.title || "") + (a ? ": " + String(a).split(/(?<=[.!?])\s/)[0] : ""); }
    model(q, hit, known, function (txt, why) {
      if (txt) return say(txt, hit && !hit.doc ? [C("Open the card", function () { try { MeridianPage.need("shell.deck").card(hit.card.id); } catch (e) { } }, false)] : []);
      if (hit && hit.doc) return say((hit.manual ? "From Meridian's manual: " : "From Meridian's release notes: ") + firstWords(hit.card.body, hit.manual ? 4 : 3), [], { note: why || "" });
      if (hit) return say("From the family's cards: " + cardLine, [C("Open the card", function () { try { MeridianPage.need("shell.deck").card(hit.card.id); } catch (e) { } }, true)], { note: why || "" });
      say("I can't answer that on my own: open questions need a model running on this phone (Chat's, or another one Core can use)" + (why ? " (" + why + ")" : "") + ". Without it I can show you around, open apps and pages, find cards and tell you how the phone is.",
        [C("Show me around", function () { step(true); }), C("What should I do?", function () { suggest(); })]);
    });
  }
  /* a model through Core (job "aurora"; Core decides which running model, models.choose).
     run.model waits. Cards are sized to the model on the port Core actually routes, never assumed to be 4B.
     Chat's recent turns come with the question, and hers go back to Chat. */
  function clipTurn(t) {
    t = String(t || "").replace(/<think>[\s\S]*?<\/think>/g, " ").replace(/\s+/g, " ").trim();
    return t.length > 800 ? t.slice(0, 799) + "…" : t;
  }
  function talkNow() { return history.slice(-12).map(function (h) { return { r: h.r === "aurora" ? "aurora" : "user", t: clipTurn(h.t) }; }); }
  function publishTalk() {
    var d = data(); if (!d || !d.put || !history.length) return;
    try { d.put("aurora", "talk", JSON.stringify({ at: Date.now(), app: APP, turns: talkNow() })); } catch (e) { }
  }
  function chatSide() {
    var turns = [];
    try { var s = J(data() && data().get("chat", "talk")); if (s && s.turns) turns = s.turns.slice(-12); } catch (e2) { }
    if (!turns.length) return "";
    var block = turns.map(function (h) { return (h.r === "chat" ? "Chat" : "User") + ": " + clipTurn(h.t); }).join("\n");
    return "Recent talk in Chat (the other side, the last turns as they were said, not a one-line summary; use it when this question continues that talk, and do not repeat it): " + block + " ";
  }
  function billions(name) {
    var g = String(name || "").match(/(?:^|[^a-z0-9])(\d+(?:[._]\d+)?)\s*b(?![a-z0-9])/i);
    if (!g) return 0;
    var n = Number(g[1].replace("_", "."));
    return n > 0 && n < 1000 ? n : 0;
  }
  /* which running model will answer her: { port, b } from Core's one decision (models.choose), the size read from the name
     of the file that runs there. b 0 means unknown: the pack then gives the full set of cards, it does not pretend the model is 4B */
  function seatFor(text) {
    var E = W.MeridianEngines, q = { job: "aurora", text: String(text || "").slice(0, 8000) };
    /* Gaming's page has no Models engine: the Run engine carries the same question to Core, who decides it for every app */
    if (!E.has("models", "choose")) return E.ask("run", "job", { kind: "route", req: q }, { from: "aurora", seconds: 9 }).then(function (r) { return seatOf(r.output && r.output.ok ? r.output.route : null); });
    return E.ask("models", "choose", q, { from: "aurora" }).then(function (r) { return seatOf(r.output); });
  }
  function seatOf(r) { return { port: Number(r && r.port) || 0, b: billions(r && r.model) }; }
  function cardsFor(known, hit) {
    if (known.text) return "Cards from the family's knowledge, with their status (trust proven and tested ones; an unchecked one is a guess): " + known.text;
    return hit ? "From Meridian's own documents, it may answer it: " + hit.card.title + ". " + String(hit.card.body || "").slice(0, 900) : "";
  }
  /* manual + station script + talk + cards, at most 65536 characters. This is not the model server's context. */
  var CTX = 65536;
  function within(parts) {
    var left = CTX, out = "", i, s;
    for (i = 0; i < parts.length; i++) {
      s = parts[i] || "";
      if (!s || left <= 0) continue;
      if (s.length <= left) { out += s; left -= s.length; }
      else { out += s.slice(0, Math.max(0, left - 1)).trim() + "…"; left = 0; }
    }
    return out;
  }
  function scriptFor(q) { try { return W.MeridianRoom && MeridianRoom.forModel ? (MeridianRoom.forModel(q) || "") : ""; } catch (e) { return ""; } }
  function model(q, hit, known, done) {
    Promise.resolve().then(function () {
      var sc = screen();
      var extra = within([manualFor(q), scriptFor(q), chatSide(), cardsFor(known, hit)]);
      var sys = "You are Aurora, the Meridian Intelligence assistant of Meridian Family, five Android apps on this phone (Core, Chat, Gaming, Parallel, NullCloud). "
        + "Follow the conversation: the earlier turns come after this, so answer what is asked now in their light, and do not repeat what you already said. "
        + "Talk warmly and naturally, like a friend who knows this system well, in the language of the question. "
        + "A simple question gets two or three short sentences; when the question needs it, answer fully, step by step. "
        + "Answer only from what you were given here: the manual, the stations' own words, the cards and the screen. When they do not answer it, say plainly that you don't know or that it is not in what you have, and say where to look. Never guess, and never invent features. Say what to tap when it helps. "
        + "Screen now: " + NAMES[APP] + (sc.page ? " > " + sc.page : "") + (sc.title ? "; title: " + sc.title : "") + (sc.words ? "; it says: " + sc.words : "") + ". "
        + "Controls on screen: " + sc.controls.slice(0, 15).join(", ") + ". " + (name() ? "The user's name is " + name() + ". " : "")
        + extra;
      var msgs = [{ role: "system", content: sys }].concat(history.slice(-10).map(function (h) { return { role: h.r === "aurora" ? "assistant" : "user", content: clipTurn(h.t) }; }));
      if (!msgs.length || msgs[msgs.length - 1].content !== q) msgs.push({ role: "user", content: q });
      /* 16384 is the answer she asks for. The model server's own context is not changed; a refusal falls back to the manual.
         steps: false — her answer is not a line on whatever engine already has the steps sheet open. */
      return W.MeridianEngines.model("aurora", { messages: msgs, max_tokens: 16384, temperature: 0.4, stream: false }, 90, { from: "aurora", prefix: "aurora", steps: false, pick: known.port });
    }).then(function (r) {
      if (!r.ok) {
        var err = String(r.err || "");
        if (/^no answer in \d+ s\.?$/i.test(err)) return done(null, "Chat's model is busy");
        if (/^no-model:|refused|connect|Failed to connect|ECONNREFUSED/i.test(err)) return done(null, "no model is running");
        if (err === "Meridian Core did not take the request.") return done(null, "Core did not take it");
        if (/Core is needed/.test(err)) return done(null, core() ? "Core is still starting" : "Meridian Core did not answer");
        return done(null, err.slice(0, 80) || "no model is running");
      }
      var txt = r.words;
      return done(txt || null, txt ? "" : "the model gave no answer");
    }).catch(function () { done(null, "Core did not take it"); });
  }

  /* ---------------------------------------------------------------- what she tells Chat's model (3.0.10) */
  /* Chat asks her before the model answers: the facts of this phone that the question is about, read now, read-only.
     Nothing when the question is not about the phone (small talk gets no noise). {what: [names], lines: [facts]} */
  function facts(q) {
    var low = String(q || "").toLowerCase(), what = [], lines = [];
    var add = function (w, l) { if (l && lines.length < 8) { what.push(w); lines.push(l); } };
    if (/\b(hot|heat|temp|temperature|battery|ram|memory|slow|lag|throttl)/.test(low)) {
      /* read at once, from Core's last reading: a fact for the answer that is being written now cannot wait for an ask */
      try { var ph = W.MeridianPulse ? MeridianPulse.phone() : null; if (ph) add("phone", "Phone now: " + (ph.temp ? Math.round(ph.temp) + " °C" : "temperature unknown") + (ph.ram != null ? ", RAM " + Math.round(ph.ram * 100) + "% used" : "") + (ph.battery != null ? ", battery " + ph.battery + "%" : "") + (ph.hot ? " (hot: it slows itself down)" : "")); } catch (e) { }
    }
    if (/\b(setup|set up|install|termux|download|missing)/.test(low)) {
      var m = missingSetup(setup()); add("setup", m.length ? "Setup not finished: " + m.map(function (x) { return x.title + " (" + x.state + ")"; }).join("; ") : (setup() ? "Setup: everything is done" : ""));
    }
    if (/\b(error|broken|fail|crash|fix|repair|not work|doesn'?t work|won'?t|problem|wrong|health)/.test(low)) {
      var h = health(); if (h) add("Health", "Health: " + (h.summary || "nothing to report") + ((h.items || []).length ? ". Items: " + h.items.slice(0, 4).map(function (x) { return x.title; }).join("; ") : ""));
    }
    if (/\b(running|job|task|benchmark|bench|busy|stuck)/.test(low)) {
      var r = jobs().filter(function (j) { return j.state === "running"; }).slice(0, 4);
      add("running tasks", r.length ? "Running now: " + r.map(function (j) { return j.app.name + " " + (j.kind || "work"); }).join("; ") : "Nothing is running");
      if (benching()) add("benchmark", "A benchmark is running in Gaming");
    }
    if (/\b(this (screen|page)|here|where am i|on screen|what is this)\b/.test(low)) {
      var sc = screen(); add("screen", "Screen: " + NAMES[APP] + (sc.page ? " > " + sc.page : "") + (sc.title ? "; " + sc.title : "") + (sc.words ? "; " + sc.words : ""));
    }
    return { what: what, lines: lines };
  }

  /* ---------------------------------------------------------------- she speaks up: rarely, once per thing */
  function typing() { var a = D.activeElement; return a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && !mine(a); }
  /* someone at work is not interrupted: she waits until nothing was touched for 30 s (the owner, 26 December: she opened over
     the control he was about to tap) */
  var touched = 0;
  D.addEventListener("pointerdown", function () { touched = Date.now(); }, true);
  function notice() {
    if (D.hidden || box || typing() || Date.now() - touched < 30000) return;
    var s = load(); if (!s.met) return;
    var now = Date.now(); if (now - (s.lastNotice || 0) < 3 * 60000) return;
    var tell = function (key, text, cs) { if (s.told[key] && now - s.told[key] < 6 * 3600000) return false; s.told[key] = now; s.lastNotice = now; save(s); say(text, cs); return true; };
    var wc = waitingCards();
    if (wc && tell("merge:" + wc, (name() ? name() + ", " : "") + wc + (wc === 1 ? " pair" : " pairs") + " of look-alike cards could be merged. Want to go through them with me?", [C("Show me", function () { try { MeridianPage.need("shell.deck").review(); } catch (e) { } close(); }, true), C("Later", close)])) return;
    var h = health(); if (h && h.needYou && (h.items || [])[0] && tell("health:" + h.items[0].id, "Is everything okay? Health has something that needs you: " + h.items[0].title, [C("Show me", function () { showHealth(); }, true), C("Later", close)])) return;
    if (benching() && tell("bench:" + Math.floor(now / 3600000), "You're running a benchmark. Want me to watch the temperature and tell you when the phone starts to get hot?", [C("Yes, watch it", function () { watchHeat(); }, true), C("No thanks", close)])) return;
  }
  /* the phone's temperature through the Phone engine; null when it gave none. Only that reading: a benchmark may be running */
  function phoneHeat() {
    var E = W.MeridianEngines;
    if (!E || typeof E.ask !== "function") return Promise.resolve(null);
    return E.ask("phone", "read", { what: "temperature" }, { from: "aurora" }).then(function (r) {
      var c = r && r.state === "done" && r.output && r.output.values ? r.output.values.phoneC : null;
      return typeof c === "number" && isFinite(c) ? c : null;
    }, function () { return null; });
  }
  function stopHeat() { if (watchHeat.t && watchHeat.t.stop) watchHeat.t.stop(); watchHeat.t = 0; }
  function watchHeat() {
    say("I'm watching. I'll tell you if it gets hot.", [C("Stop watching", function () { stopHeat(); close(); })]);
    stopHeat(); var told = false;
    watchHeat.t = W.MeridianClock && W.MeridianClock.every ? W.MeridianClock.every(10, function () {
      phoneHeat().then(function (c) { if (c != null && c >= 45 && !told) { told = true; say("The phone is at " + Math.round(c) + " degrees now: from here it slows itself down. Heat Guard in Gaming can cap the load.", [C("Okay", close, true)]); } });
      if (!benching()) { stopHeat(); if (!told) say("The benchmark finished and the phone stayed cool.", [C("Good", close, true)]); }
    }, { name: "voice.heat", hidden: true }) : 0;
  }

  /* ---------------------------------------------------------------- the first meeting */
  /* 3.0.12: in whichever app opens first; on unless turned off in the Voice studio (Core data aurora/intro "off") */
  function intro() { var d = data(); try { return String((d && d.get("aurora", "intro")) || "") !== "off"; } catch (e) { return true; } }
  /* closing the first meeting is an answer too: she does not start it again at every opening of every app */
  function met() { var s = load(); if (!s.met) { s.asking = ""; s.met = Date.now(); save(s); } }
  /* the owner reads something that lies over the page (What's new): she waits until it is closed, so nothing lies over her */
  function reading() { return !!(W.MeridianWhatsNew && W.MeridianWhatsNew.open !== false && Date.now() - bornAt < 600000); }
  var bornAt = Date.now();
  function meet(asked) {
    var s = load(); if (s.met) {
      /* the tour goes on by itself only in the app he was just sent to by it; a page opened for work is not interrupted (S26, 27 December: "Tap Ports." in the middle of putting a model on a port) */
      if (s.tour && !core() && s.sent === APP && Date.now() - (s.sentAt || 0) < 90000) setTimeout(function go() { if (reading()) setTimeout(go, 1500); else { var q = load(); q.sent = ""; save(q); appTour(); } }, 2200);
      return;
    }
    if (!intro()) return;
    if (!asked && reading()) { setTimeout(function () { if (enabled()) meet(); }, 1500); return; }
    var n = name();
    if (n) { s.met = Date.now(); save(s); return say("Hi " + n + ", I'm Aurora, the Meridian Intelligence assistant. Shall I show you around, or would you rather explore on your own?", [C("Show me around", function () { step(true); }, true), C("I'll explore myself", function () { alone(); })]); }
    s.asking = "name"; save(s);
    say("Hi, I'm Aurora, the Meridian Intelligence assistant. I live in Meridian Core and help you with all five apps, on this phone, with the internet off if you like. What should I call you?", [C("Skip", function () { var s2 = load(); s2.asking = ""; s2.met = Date.now(); save(s2); say("Okay. Shall I show you around, or would you rather explore on your own?", [C("Show me around", function () { step(true); }, true), C("I'll explore myself", function () { alone(); })]); })]);
    setTimeout(function () { var i = box && box.querySelector("input"); if (i) i.placeholder = "Your name"; }, 0);
  }

  /* the Deck tells her what you opened (the tour waits for that, not for her own words) */
  ["meridian-deck-open", "meridian-deck-find", "meridian-deck-tree"].forEach(function (ev) {
    D.addEventListener(ev, function () { if (wait && (wait.ev === ev || (wait.ev === "meridian-deck-find" && ev === "meridian-deck-tree"))) { var w = wait; wait = null; setTimeout(w.then, 600); } });
  });
  /* 3.0.11: only Core checks (its data is in its own process, no waiting on another app); the other apps no longer ask
     Core every 20 s (that could freeze their screen while Core was busy), and only when the screen is idle */
  function idle(f, most) { if (W.requestIdleCallback) requestIdleCallback(f, { timeout: most || 5000 }); else setTimeout(f, 0); }
  /* 3.0.12: at start her button and one look (first meeting, a tour going on); then nothing until you tap her or say her name */
  /* 3.0.32 Aurora speaks in every app, not only in Core: what she says is in Core's shared state (aurora/state "told"), so
     a thing said in one app is not said again in another for 6 hours; Gaming's benchmark offer works again (its own page) */
  /* her master switch (Core › Aurora, Core data auralis/enabled): off means no button, no meeting, nothing that speaks up,
     in every app; looked at again whenever the page comes back to the front */
  function enabled() { var d = data(); try { return !d || String(d.get("auralis", "enabled") || "1") !== "0"; } catch (e) { return true; } }
  var started = false, timer = 0;
  function start() {
    if (!enabled()) { off(); return; }
    if (started) return; started = true;
    button(); setTimeout(function () { if (enabled()) { layout(); meet(); } }, 400);
    timer = W.MeridianClock && W.MeridianClock.every ? W.MeridianClock.every(core() ? 60 : 90, function () { if (enabled()) idle(notice); else off(); }, { name: "voice.aurora" }) : 0;
  }
  function off() {
    if (!started) return; started = false;
    try { close(); } catch (e) { }
    if (timer && timer.stop) timer.stop(); timer = 0;
    ["mau", "mau-btn", "mau-ring"].forEach(function (id) { var e = D.getElementById(id); if (e && e.parentNode) e.parentNode.removeChild(e); });
    box = btn = ring = null;
  }
  D.addEventListener("visibilitychange", function () { if (D.hidden) return; dataAt = 0; if (enabled()) start(); else off(); });
  /* 3.0.12: she starts once the page has drawn its first frame and is idle, or 0.6 s later on a page that never is (a living background
     keeps it busy, and she came after up to 7 seconds): nothing of hers asks Core before the screen shows */
  function afterPaint(f) { if (W.requestAnimationFrame) requestAnimationFrame(function () { setTimeout(function () { idle(f, 600); }, 0); }); else idle(f, 600); }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", function () { afterPaint(start); }); else afterPaint(start);

  W.MeridianAurora = { _x: function () { met(); close(); }, enabled: enabled, finding: function (it) { if (enabled() && it) finding(it); }, asked: asked,
    open: function () { if (!enabled()) return; var s = load(); if (!s.met && intro()) return meet(true); goOn(); say("Yes" + you() + "? Ask me anything, or tell me what you want to do.", [C("What should I do?", function () { suggest(); }, true), C("Earlier…", function () { earlier(); }), C("Guide", function () { guide("start"); }), C("What is this screen?", function () { explain(); }), C("Show me around", function () { step(true); })].concat(verbChips())); },
    close: close, hear: function (t) { return enabled() ? hear(t, true) : false; },   /* a spoken question (the wake word) is a turn too */ say: function (t, c) { if (enabled()) say(t, c); },
    /* Share → Ask Aurora: the shared text in her field, ready to ask about or send; a file goes to Chat instead */
    share: function (t, files) {
      if (!enabled()) return;
      if (files && !String(t || "").trim()) { say("I take shared text and links. Share a picture or a file to Meridian Chat instead.", [{ t: "Close", bye: true, run: close }]); return; }
      say("You shared this with me. Ask about it, or send it as it is.", [], { stay: true });
      var inp = box && box.querySelector("input"); if (inp) inp.value = String(t || "").slice(0, 4000);
    },
    turbo: function () { if (enabled()) turbo(); }, turboSet: function (on) { if (enabled()) turboSet(!!on); },
    tour: function () { if (enabled()) step(true); }, state: load, screen: screen, check: function () { if (enabled()) notice(); }, facts: facts, hers: hers, take: take, talk: talkNow, hold: function () { cutSpeech(); } };
  if (W.MeridianEngines) MeridianEngines.answer("aurora", "say", function (i) { if (!enabled() || !i || !i.text) return { verdict: "off" }; say(String(i.text).slice(0, 600)); return { verdict: "said" }; });
  /* test hook only (voice/aurora/test/chiptest.js): the page harness draws no chips, so a test reads her chips (their
     labels, in order) and taps one by its label as the owner would; nothing else reads or changes them */
  W.MeridianAurora._chips = function () { return chips.map(function (c) { return c.t; }); };
  W.MeridianAurora._tap = function (label) { var c = chips.filter(function (x) { return x.t === label; })[0]; if (!c) return false; if (c.say !== false) { history.push({ r: "user", t: c.t }); publishTalk(); } c.run(); return true; };
  arm();
})(window);
