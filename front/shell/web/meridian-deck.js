/* MERIDIAN_DECK  meridian-deck.js 3.0.00: one orb, the same in all five apps (pinned per app), holding what that app has.

   The orb (bottom right, drag it up or down; while Aurora's card shows she lifts it above the card, lift(px)):
     tap         the Command deck: search this screen's actions, your pinned shortcuts, the other apps; tiles for what this
                 app offers (below); "Waiting for you" when something waits for the owner
     long press  Running tasks: every job Core runs for any app (model calls, Termux, shell), live, tap to go there
     Ctrl+K      the Command deck from a keyboard; Esc and Android Back close the top layer first
   The orb's ring turns while work runs anywhere in the family, and its badge counts it (gold: something waits for you).

   Tiles, by what the app really has (checked when the deck opens, not assumed):
     an app with the knowledge (Core, Chat, Parallel, NullCloud: meridian-cards.js and the pack from Core's mirror)
       Find a card       describe it in your own words, tap it to read and change it
       Knowledge tree    the One Knowledge Tree in 3D with its own search: a branch for its cards, a card for what it says,
                         its trust and Correct, + Q&A, I tested it, Move, Evidence, Hide; + a new card on a branch
       Apps and pages · Running tasks · Flight recorder
     an app without it (Gaming)
       Apps and pages · Running tasks
     every app: Flight recorder, what the family did, in order (Core's event log, its jobs, the results of work)
   Every change to a card goes through MeridianCards and counts at once in every app with the knowledge. The daily merge
   (once a day, nothing new means nothing) runs where the learned library is. Motion off keeps everything still.

   MeridianDeck: open, tray, close, back, card, branch, tree, find, pages, evidence, daily, waiting, review, merged, graph, flow (a run, live), view */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("shell.deck", function () { return window.MeridianDeck; });
(function (W) {
  "use strict";
  if (W.MeridianDeck) return;
  var D = document, APP = String(W.MERIDIAN_APP || "core"), KEY = "meridian-deck";
  var APPS = [
    { id: "core", name: "Core", pkg: "com.meridian.core", c: "#C5CAD3" },
    { id: "chat", name: "Chat", pkg: "com.meridian.chat", c: "#8B6CFF" },
    { id: "gaming", name: "Gaming", pkg: "com.meridian.shell.gaming", c: "#FF5A1F" },
    { id: "parallel", name: "Parallel", pkg: "com.meridian.parallel", c: "#3B9EFF" },
    { id: "nullcloud", name: "NullCloud", pkg: "com.meridian.nullcloud", c: "#22D3A6" }
  ];
  var ME = APPS.filter(function (a) { return a.id === APP; })[0] || APPS[0];
  /* actions the deck never offers by itself: what cannot be undone is pressed where it lives, with its own confirmation */
  var RISKY = /\b(delete|remove|wipe|erase|reset|uninstall|revoke|flash|format|clear|forget|send|run|push|publish|sign out|log out|kill|stop|start|execute|install|download|upload|save|apply|confirm|submit|reboot|overwrite|share)\b|obriši|izbriši|ukloni|resetiraj|pokreni|instaliraj|preuzmi|spremi|primijeni|potvrdi|očisti|ponovno pokreni|zaustavi|prepiši|podijeli/i;
  var SECRET_FIELD = /\b(password|passwd|pwd|secret|token|api[\s_-]*key|access[\s_-]*key|private[\s_-]*key|key|pin|otp|passphrase|credential|auth)\b|lozinka|tajna|klju[čc]/i;

  function st() { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } }
  function save(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { } }
  function motion() { try { return String(JSON.parse(localStorage.getItem("m-prefs") || "{}").motion || ""); } catch (e) { return ""; } }
  /* the family's Motion setting: off and reduce keep everything still; system follows the phone's own setting */
  function still() {
    if (/^(off|reduce)$/.test(motion())) return true;
    try { return W.matchMedia && W.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; }
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function el(tag, cls, html) { var e = D.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function vibe(ms) { try { if (navigator.vibrate) navigator.vibrate(ms || 8); } catch (e) { } }
  /* 3.0.00: across the family. Each app's Deck tells Core its pages (deck.pages); a page of another app is opened with a
     request on that app's own port (cmd.<app>, kind "deck-go"); a question goes to Chat the same way (kind "ask"). No new
     port: cmd.<app> is every app's request port (bus/ports/conf/ports.json). 3.0.12: no wake: the tap that asked opens the app itself
     (openApp), and the app takes the request when it is in front (takeGo, askInbox); Core no longer opens it a second time. */
  function coreData() { try { var d = W.MeridianData; return d && typeof d.put === "function" && String(d.available()) === "1" ? d : null; } catch (e) { return null; } }
  function request(app, msg) {
    msg.from = APP; msg.ts = Date.now();
    try { if (W.MeridianBus && MeridianBus.send) { var r = MeridianBus.send("cmd." + app, msg); return !!(r && r.ok !== false); } } catch (e) { }
    /* 3.0.10: Core's own page has no bus: the same port through Core's data (before, a question asked in Core went nowhere) */
    try { if (W.MeridianData && typeof MeridianData.send === "function") { var r2 = JSON.parse(MeridianData.send("cmd." + app, JSON.stringify(msg)) || "{}"); return r2.ok !== false; } } catch (e) { }
    return false;
  }
  /* the other app, through MeridianPhone in Chat, Gaming, Parallel and NullCloud. Not installed or no way: said. */
  function openApp(a) {
    if (!a || a.id === APP) return false;
    var ok = false;
    try { if (W.MeridianPhone && MeridianPhone.openApp) { MeridianPhone.openApp(a.pkg); ok = true; } } catch (e) { }
    if (!ok) toast(a.name + " could not be opened from here (is it installed?)");
    return ok;
  }

  /* ---------------------------------------------------------------- style */
  var CSS = ''
    + ':root{--mdk:' + ME.c + ';--mdk-glass:rgba(16,20,30,.62);--mdk-line:rgba(255,255,255,.12);--mdk-text:#eef2f7}'
    + 'html[data-theme=light]{--mdk-glass:rgba(250,251,255,.78);--mdk-line:rgba(0,0,0,.12);--mdk-text:#141821}'
    /* depth: zero specificity, so every app's own shadows win; this only fills surfaces that had none */
    + ':where(article,.card,.x-card,.panel,.ghrow,.pmcard,.tile,.box){box-shadow:0 1px 0 rgba(255,255,255,.05) inset,0 12px 28px -14px rgba(0,0,0,.65),0 2px 6px -3px rgba(0,0,0,.45)}'
    + ':where(button,[role=button],[role=tab]):active{transform:translateY(1px) scale(.97);transition:transform 70ms ease-out}'
    + ':where(button,[role=button],[role=tab]){transition:transform 260ms cubic-bezier(.2,1.6,.4,1)}'
    + '#mdk-space{position:fixed;inset:-8%;z-index:-1;pointer-events:none;opacity:.55;mix-blend-mode:screen;'
    + 'background:radial-gradient(40% 32% at calc(50% + var(--mdk-x,0)*30%) calc(30% + var(--mdk-y,0)*20%),color-mix(in srgb,var(--mdk) 34%,transparent),transparent 70%),'
    + 'radial-gradient(30% 26% at calc(80% - var(--mdk-x,0)*24%) calc(82% - var(--mdk-y,0)*18%),rgba(90,160,255,.16),transparent 70%);'
    + 'transform:translate3d(calc(var(--mdk-x,0)*-14px),calc(var(--mdk-y,0)*-14px),0)}'
    + 'html[data-theme=light] #mdk-space{mix-blend-mode:multiply;opacity:.25}'
    /* the orb */
    + '#mdk-orb{position:fixed;right:14px;z-index:2147482000;width:54px;height:54px;border-radius:50%;border:0;padding:0;touch-action:none;'
    + 'background:var(--mdk);background:radial-gradient(circle at 34% 28%,rgba(255,255,255,.85),rgba(255,255,255,0) 26%),radial-gradient(circle at 50% 60%,var(--mdk),color-mix(in srgb,var(--mdk) 40%,#000) 78%);'
    + 'box-shadow:0 14px 30px -8px color-mix(in srgb,var(--mdk) 70%,transparent),0 2px 0 rgba(255,255,255,.35) inset,0 -6px 14px rgba(0,0,0,.35) inset;'
    + 'display:grid;place-items:center;color:#fff;font:600 13px system-ui,sans-serif;translate:0 var(--mdk-lift,0px);'
    + 'transition:transform .3s cubic-bezier(.2,1.6,.4,1),box-shadow .3s,translate .32s cubic-bezier(.2,.8,.2,1)}#mdk-orb.still{transition:transform .3s cubic-bezier(.2,1.6,.4,1),box-shadow .3s}'
    + '#mdk-orb:active{transform:scale(.9)}#mdk-orb svg{position:absolute;inset:-5px;width:64px;height:64px;pointer-events:none}'
    + '#mdk-orb .r{display:none}'
    /* 3.0.17: busy is a serpent chasing its tail along the orb's own edge: a bright head and a fading body in a conic
       gradient, cut to a 3 px rim by a mask, turned by transform only. The compositor turns it, so it stays smooth while
       Fixer keeps the page's thread busy (the old SVG ring was turned on that thread and stuttered with it) */
    + '#mdk-orb::after{content:"";position:absolute;inset:-4px;border-radius:50%;opacity:0;transition:opacity .3s;pointer-events:none;will-change:transform;'
    + 'background:conic-gradient(from 0deg,transparent 0 40%,color-mix(in srgb,var(--mdk) 25%,transparent) 62%,var(--mdk) 90%,#fff 98%,transparent 99.5%);'
    + '-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 3.5px),#000 calc(100% - 3px));mask:radial-gradient(farthest-side,transparent calc(100% - 3.5px),#000 calc(100% - 3px))}'
    + '#mdk-orb.busy::after{opacity:1;animation:mdkspin 1.6s linear infinite}'
    + '@media (prefers-reduced-motion:reduce){#mdk-orb.busy::after{animation:none;background:conic-gradient(var(--mdk) 0 100%)}}'
    + '#mdk-orb i{font-style:normal;font-size:20px;line-height:1;text-shadow:0 1px 2px rgba(0,0,0,.4)}'
    + '#mdk-orb b{position:absolute;top:-4px;right:-4px;min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:#ff4d6d;color:#fff;font:700 11px/18px system-ui;display:none}'
    + '#mdk-orb.wait b{display:block}#mdk-orb.wait b{background:linear-gradient(135deg,#ffd76a,#e8a92a);color:#2a1d00}'
    + '#m-dock{position:fixed;right:0;bottom:calc(env(safe-area-inset-bottom,0px) + 104px);z-index:2147482000;display:flex;align-items:center;transition:transform .35s cubic-bezier(.2,.8,.2,1);touch-action:manipulation}'
    + '#m-dock.shut{transform:translateX(calc(100% - 32px))}#m-dock.still{transition:none}'
    /* 3.0.30 the tab looks 11 px wide, so it never lies on a button at the edge, but takes a 32 px wide touch (the family's minimum target, tests/touchtest.js) */
    + '#m-dock .mdock-tab{width:32px;height:72px;border:0;background:transparent;color:#e8be6e;padding:0 0 0 22px;display:grid;place-items:center;font:700 11px system-ui;position:relative;isolation:isolate}'
    + '#m-dock .mdock-tab::before{content:"";position:absolute;right:0;top:8px;bottom:8px;width:11px;box-sizing:border-box;border:1px solid rgba(232,190,110,.4);border-right:0;border-radius:9px 0 0 9px;background:rgba(18,12,38,.9);z-index:-1}'
    + '#m-dock .mdock-tab::after{content:"";position:absolute;left:18px;top:6px;width:7px;height:7px;border-radius:50%;background:var(--mdk,#a35bff);opacity:0}'
    + '#m-dock.busy .mdock-tab::after{opacity:1;box-shadow:0 0 8px var(--mdk,#a35bff)}#m-dock.wait .mdock-tab::after{opacity:1;background:#ffc94a;box-shadow:0 0 8px #ffc94a}'
    + '#m-dock .mdock-well{display:flex;flex-direction:column;align-items:center;gap:12px;padding:12px 12px 12px 10px;background:rgba(14,10,30,.82);border:1px solid rgba(232,190,110,.45);border-right:0;border-radius:20px 0 0 20px}'
    + '#m-dock #mdk-orb,#m-dock #mau-btn{position:relative!important;right:auto!important;bottom:auto!important;top:auto!important;left:auto!important;translate:none!important;margin:0}'
    + '#m-dock #mau-btn{order:0}#m-dock #mdk-orb{order:1}'
    + '@keyframes mdkspin{to{transform:rotate(360deg)}}@keyframes mdkin{from{opacity:0;transform:translateY(18px) scale(.98)}to{opacity:1;transform:none}}'
    + '@keyframes mdkbar{0%{transform:translateX(-100%)}100%{transform:translateX(250%)}}'
    /* sheets */
    + '.mdk-veil{position:fixed;inset:0;z-index:2147482500;background:rgba(0,0,0,.45);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);display:flex;align-items:flex-end;justify-content:center}'
    + '.mdk-sheet{box-sizing:border-box;width:100%;max-width:560px;max-height:88vh;max-height:88dvh;display:flex;flex-direction:column;overflow:hidden;color:var(--mdk-text);'
    + 'background:var(--mdk-glass);-webkit-backdrop-filter:blur(22px) saturate(1.4);backdrop-filter:blur(22px) saturate(1.4);border:1px solid var(--mdk-line);border-bottom:0;'
    + 'border-radius:24px 24px 0 0;box-shadow:0 -24px 60px -20px color-mix(in srgb,var(--mdk) 55%,transparent),0 1px 0 rgba(255,255,255,.12) inset;'
    + 'padding:10px 14px calc(14px + env(safe-area-inset-bottom));font:15px/1.4 system-ui,-apple-system,Roboto,sans-serif;animation:mdkin .28s cubic-bezier(.2,1.2,.4,1)}'
    /* whatever a sheet holds under its header fills the rest of it and may shrink, so the list inside it is what scrolls */
    + '.mdk-sheet>:not(.mdk-grip):not(.mdk-h){display:flex;flex-direction:column;flex:1 1 auto;min-height:0}'
    + '.mdk-sheet>:not(.mdk-grip):not(.mdk-h)>:not(.mdk-list){flex:0 0 auto}'
    /* 3.0.00 premium: a hairline of the app's colour along the top, an inner light, a deeper glass */
    + '.mdk-veil.kb{align-items:flex-start;padding-top:env(safe-area-inset-top)}.mdk-veil.kb .mdk-sheet{border-radius:0 0 28px 28px;max-height:52vh;max-height:52dvh}'
    + '.mdk-sheet{position:relative;border-radius:28px 28px 0 0;background:linear-gradient(180deg,color-mix(in srgb,var(--mdk) 9%,var(--mdk-glass)),var(--mdk-glass) 38%)}'
    + '.mdk-sheet:before{content:"";position:absolute;left:18%;right:18%;top:0;height:1px;background:linear-gradient(90deg,transparent,var(--mdk),transparent);opacity:.9}'
    + '.mdk-h b{font-size:13px;letter-spacing:.22em;background:linear-gradient(90deg,var(--mdk),color-mix(in srgb,var(--mdk) 40%,#fff));-webkit-background-clip:text;background-clip:text;color:transparent}'
    + '.mdk-status{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:-4px 2px 10px;font-size:12px;letter-spacing:.02em}.mdk-status>span{opacity:.6;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
    + '.mdk-ph{display:flex;gap:5px;flex:0 0 auto;background:none;border:0;padding:0;color:inherit;cursor:pointer}'
    + '.mdk-chip{position:relative;overflow:hidden;font:600 11px/20px ui-monospace,monospace;padding:0 8px;border-radius:10px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.1);color:#cfe9ff;font-variant-numeric:tabular-nums}'
    + '.mdk-chip i{position:absolute;inset:auto auto 0 0;height:2px;width:var(--v);background:currentColor;opacity:.55}'
    + '.mdk-chip.warm{color:#ffcf4d;border-color:rgba(255,207,77,.35)}.mdk-chip.bad{color:#ff6b81;border-color:rgba(255,107,129,.45);box-shadow:0 0 12px rgba(255,77,109,.25)}.mdk-chip.dim{opacity:.5}'
    + '.pv-tr{display:flex;align-items:center;gap:8px}'
    + '.pv-brief{margin:4px 0 14px;padding:16px;border-radius:22px;background:linear-gradient(140deg,rgba(255,215,106,.16),rgba(255,255,255,.03) 55%);border:1px solid rgba(255,215,106,.28)}'
    + '.pv-brief b{display:block;font:700 20px/1.2 system-ui,sans-serif;letter-spacing:-.01em;margin-bottom:8px}.pv-brief p{margin:0;opacity:.65}'
    + '.pv-bl{display:block;width:100%;text-align:left;background:none;border:0;border-top:1px solid rgba(255,255,255,.07);color:inherit;font:14px/1.4 system-ui,sans-serif;padding:9px 0 9px 16px;position:relative;cursor:pointer}'
    + '.pv-bl:before{content:"";position:absolute;left:2px;top:15px;width:7px;height:7px;border-radius:50%;background:#ffd76a}.pv-bl.pv-radar:before{background:#6ab8ff}.pv-bl.pv-upgrades:before{background:#3ddc97}.pv-bl.pv-phone:before{background:#ff6b81}'
    + '.mdk-qwrap{position:relative}.mdk-qwrap:before{content:"⌕";position:absolute;left:14px;top:50%;transform:translateY(-52%);opacity:.5;font-size:18px;pointer-events:none}.mdk-qwrap .mdk-q{padding-left:38px}'
    + '.mdk-tiles{display:grid;gap:6px;margin:12px 0 4px}'
    + '.mdk-tile{min-width:0;display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 2px 8px;border-radius:14px;border:1px solid var(--mdk-line);color:inherit;font:inherit;font-size:10.5px;line-height:1.2;text-align:center;'
    + 'background:linear-gradient(160deg,rgba(255,255,255,.07),rgba(255,255,255,.015));box-shadow:0 1px 0 rgba(255,255,255,.08) inset}'
    + '.mdk-tile i{font-style:normal;font-size:17px;width:32px;height:32px;display:grid;place-items:center;border-radius:10px;color:#fff;'
    + 'background:radial-gradient(circle at 35% 30%,rgba(255,255,255,.45),transparent 45%),linear-gradient(145deg,var(--mdk),color-mix(in srgb,var(--mdk) 35%,#000));box-shadow:0 8px 18px -8px var(--mdk)}'
    + '.mdk-row.gold{background:linear-gradient(120deg,rgba(255,215,106,.16),rgba(232,169,42,.06));border-color:rgba(255,215,106,.38);margin:4px 0}'
    + '.mdk-chev{opacity:.6;font-size:22px;padding:0 6px}'
    + '.mdk-grip{width:42px;height:5px;border-radius:3px;background:var(--mdk-line);margin:2px auto 10px;flex:none}.mdk-grip,.mdk-h{touch-action:none}'
    + '.mdk-h{display:flex;align-items:center;gap:10px;margin-bottom:8px}.mdk-h b{flex:1;font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:var(--mdk)}'
    + '.mdk-x{background:none;border:1px solid var(--mdk-line);color:inherit;border-radius:999px;padding:6px 14px;font:inherit;font-size:13px}'
    + '.mdk-q{box-sizing:border-box;width:100%;padding:12px 14px;border-radius:14px;border:1px solid var(--mdk-line);background:rgba(0,0,0,.25);color:inherit;font:inherit;font-size:16px;outline:none}'
    + '.mdk-mic{position:absolute;right:6px;top:50%;transform:translateY(-50%);width:36px;height:36px;border-radius:12px;border:1px solid var(--mdk-line);background:rgba(255,255,255,.05);color:inherit;display:grid;place-items:center;cursor:pointer}'
    + '.mdk-qwrap .mdk-q{padding-right:48px}.mdk-mic.on{background:rgba(255,77,109,.22);border-color:#ff4d6d;color:#ff8fa3;animation:mdkmic 1.2s ease-in-out infinite}.mdk-mic.busy{opacity:.6}'
    + '@keyframes mdkmic{50%{box-shadow:0 0 0 7px rgba(255,77,109,.12)}}html[data-motion=off] .mdk-mic.on{animation:none}'
    + '.pv-read{float:right;margin-top:-30px;font:600 12px/28px system-ui,sans-serif;padding:0 12px;border-radius:14px;border:1px solid rgba(255,215,106,.4);background:rgba(255,215,106,.12);color:#ffd76a;cursor:pointer}'
    + '.mdk-q:focus{border-color:var(--mdk);box-shadow:0 0 0 3px color-mix(in srgb,var(--mdk) 30%,transparent)}'
    + '.mdk-list{overflow:auto;overscroll-behavior:contain;margin-top:10px;flex:1 1 auto;min-height:0;touch-action:pan-y;-webkit-overflow-scrolling:touch}'
    + '.mdk-sec{margin:12px 2px 6px;font-size:11px;letter-spacing:.16em;text-transform:uppercase;opacity:.6}'
    + '.mdk-row{display:flex;align-items:center;gap:12px;width:100%;box-sizing:border-box;padding:10px 10px;border-radius:14px;border:1px solid transparent;background:none;color:inherit;font:inherit;text-align:left}'
    + '.mdk-row:active,.mdk-row.on{background:rgba(255,255,255,.08);background:color-mix(in srgb,var(--mdk) 16%,transparent);border-color:color-mix(in srgb,var(--mdk) 40%,transparent)}'
    + '.mdk-ic{flex:0 0 34px;height:34px;border-radius:11px;display:grid;place-items:center;font-weight:700;font-size:14px;color:#fff;'
    + 'box-shadow:0 6px 14px -6px rgba(0,0,0,.6),0 1px 0 rgba(255,255,255,.3) inset}'
    + '.mdk-t{flex:1;min-width:0}.mdk-t small{display:block;opacity:.6;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
    + '.mdk-pin{background:none;border:0;color:inherit;opacity:.45;font-size:18px;padding:4px 6px}.mdk-pin.on{opacity:1;color:#ffcf4d}'
    + '.mdk-bar{position:relative;height:3px;border-radius:2px;background:var(--mdk-line);overflow:hidden;margin-top:6px}'
    + '.mdk-bar i{position:absolute;inset:0;width:40%;background:linear-gradient(90deg,transparent,var(--mdk),transparent);animation:mdkbar 1.2s ease-in-out infinite}'
    + '.mdk-chip{flex:0 0 auto;border:1px solid var(--mdk-line);background:rgba(255,255,255,.04);color:inherit;border-radius:999px;padding:8px 14px;font:inherit;font-size:13px}'
    /* the graph view */
    + '.mdk-gv.mdk-zoomin{animation:mdkzin .34s cubic-bezier(.2,.8,.2,1)}@keyframes mdkzin{from{opacity:0;transform:scale(1.14)}to{opacity:1;transform:none}}'
    + '.mdk-gv{position:fixed;inset:0;z-index:2147482600;background:radial-gradient(120% 90% at 50% 40%,#0d1424,#05070c);color:#eef2f7;font:14px system-ui,sans-serif;animation:mdkin .3s ease-out}'
    + '.mdk-gv canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none;z-index:0}.mdk-gv .top,.mdk-gv .legend,.mdk-gv .info{z-index:2}'
    + '.mdk-gv .top{position:absolute;left:0;right:0;top:0;display:flex;gap:10px;align-items:center;padding:calc(10px + env(safe-area-inset-top)) 14px 10px;background:linear-gradient(#05070ccc,transparent)}'
    + '.mdk-gv .top b{flex:1;font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:var(--mdk)}'
    + '.mdk-gv .info{position:absolute;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));max-height:40%;overflow:auto;padding:12px 14px;border-radius:18px;'
    + 'background:rgba(14,18,28,.72);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);border:1px solid rgba(255,255,255,.12);display:none}'
    + '.mdk-gv .info.on{display:block;animation:mdkin .22s ease-out}.mdk-gv .legend{position:absolute;right:12px;top:calc(56px + env(safe-area-inset-top));font-size:11px;opacity:.8;text-align:right}'
    + '.mdk-gv .legend span{display:inline-block;width:9px;height:9px;border-radius:50%;margin:0 4px 0 10px;vertical-align:middle}'
    + '.mdk-gv .legend{padding:8px 10px;border-radius:14px;background:rgba(8,11,20,.72);border:1px solid rgba(255,255,255,.08);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);opacity:.95;line-height:1.7}'
    + '.mdk-gv .legend span.ring{background:none;border:2px solid #5ab8ff;border-left-color:transparent;width:7px;height:7px}'
    /* the timeline */
    + '.mdk-tl{position:relative;margin:6px 0 0 8px;padding-left:18px;border-left:2px solid var(--mdk-line)}'
    + '.mdk-ev{position:relative;margin:0 0 12px;animation:mdkin .3s ease-out both}.mdk-ev:before{content:"";position:absolute;left:-25px;top:4px;width:10px;height:10px;border-radius:50%;background:var(--c,var(--mdk));box-shadow:0 0 10px var(--c,var(--mdk))}'
    + '.mdk-ev small{opacity:.6}'
    + '.mdk-kv{display:grid;gap:10px;margin:4px 2px 14px}.mdk-kv small{opacity:.55;font-size:11px;letter-spacing:.04em}.mdk-kv div div{margin-top:2px;word-break:break-word}'
    + '.mdk-stack{white-space:pre-wrap;word-break:break-all;font:11px/1.45 ui-monospace,monospace;background:rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.08);border-radius:12px;padding:10px;margin:6px 0 12px;max-height:38vh;overflow:auto}'
    + '.mdk-h b.long{font:700 17px/1.25 system-ui,sans-serif;letter-spacing:-.005em;text-transform:none;color:#eef2f7}'
    + '.mdk-src{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:6px;opacity:.75}.mdk-site{font:600 11px/18px system-ui,sans-serif;padding:0 8px;border-radius:9px;background:rgba(90,184,255,.14);color:#9fd2ff;border:1px solid rgba(90,184,255,.3)}'
    + '.mdk-fbar{display:flex;gap:6px;overflow-x:auto;padding:0 2px 10px;scrollbar-width:none;flex:0 0 auto}.mdk-fbar::-webkit-scrollbar{display:none}'
    + '.mdk-fbar button{flex:0 0 auto;font:600 12px/30px system-ui,sans-serif;padding:0 12px;border-radius:15px;border:1px solid var(--mdk-line);background:rgba(255,255,255,.04);color:inherit;opacity:.75}'
    + '.mdk-fbar button.on{opacity:1;background:color-mix(in srgb,var(--mdk) 22%,transparent);border-color:var(--mdk)}.mdk-fbar button.bad.on{background:rgba(255,77,109,.18);border-color:#ff4d6d}'
    + '.mdk-day{margin:4px 0 8px;font:700 11px/1 system-ui,sans-serif;letter-spacing:.12em;text-transform:uppercase;opacity:.5}'
    + '.mdk-evh{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.mdk-evh small{margin-left:auto;font-variant-numeric:tabular-nums}.mdk-evt{margin-top:3px;opacity:.9;word-break:break-word}'
    + '.mdk-tag{font:600 10px/16px system-ui,sans-serif;padding:0 6px;border-radius:8px;background:rgba(255,255,255,.07);opacity:.8}.mdk-tag.bad{background:rgba(255,77,109,.2);color:#ff8fa3;opacity:1}.mdk-tag.off{background:rgba(255,207,77,.16);color:#ffcf4d;opacity:1}.mdk-evo{margin-top:4px;font-size:12px;color:#ffcf4d;opacity:.85}'
    + '.mdk-ev.bad{padding:10px 12px;margin-left:-6px;border-radius:14px;background:linear-gradient(90deg,rgba(255,77,109,.12),rgba(255,77,109,.03));border:1px solid rgba(255,77,109,.25)}.mdk-ev.bad:before{left:-19px;top:14px}'
    /* Pulse: a glass bento in the app's colour */
    + '.mdk-pv{background:radial-gradient(120% 70% at 80% -10%,color-mix(in srgb,var(--mdk) 28%,transparent),transparent 60%),radial-gradient(90% 60% at -10% 110%,rgba(90,160,255,.14),transparent 60%),#05070c;display:flex;flex-direction:column;overflow:hidden}'
    + '.pv-top{display:flex;align-items:flex-start;justify-content:space-between;padding:calc(14px + env(safe-area-inset-top)) 16px 6px}.pv-top b{display:block;font:700 26px/1.1 system-ui,sans-serif;letter-spacing:-.02em}'
    + '.pv-top small{opacity:.6;font-size:12px}'
    + '.pv-tabs{display:flex;gap:6px;padding:8px 12px 10px;overflow-x:auto;scrollbar-width:none}.pv-tabs::-webkit-scrollbar{display:none}'
    + '.pv-tabs button{flex:0 0 auto;border:1px solid var(--mdk-line);background:rgba(255,255,255,.04);color:inherit;border-radius:999px;padding:8px 14px;font:600 13px system-ui,sans-serif;transition:background .25s,border-color .25s,transform .2s}'
    + '.pv-tabs button.on{background:color-mix(in srgb,var(--mdk) 30%,transparent);border-color:color-mix(in srgb,var(--mdk) 70%,transparent)}'
    + '.pv-body{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:4px 14px calc(24px + env(safe-area-inset-bottom))}'
    + '.pv-page{animation:mdkin .32s cubic-bezier(.2,1,.3,1) both;will-change:transform,opacity}'
    + '.pv-bento{display:grid;grid-template-columns:1fr 1fr;gap:10px}'
    + '.pv-card{position:relative;padding:14px;border-radius:22px;background:linear-gradient(160deg,rgba(255,255,255,.08),rgba(255,255,255,.02));border:1px solid rgba(255,255,255,.1);'
    + 'box-shadow:0 1px 0 rgba(255,255,255,.08) inset,0 18px 40px -24px rgba(0,0,0,.8);-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);overflow:hidden;cursor:pointer}'
    + '.pv-card.pv-wide{grid-column:1/-1;display:grid;grid-template-columns:1fr auto;gap:8px;align-items:center}.pv-card.pv-wide .pv-spark{grid-column:1/-1;width:100%;height:56px}'
    + '.pv-card.pv-gold{border-color:rgba(255,215,106,.4);background:linear-gradient(160deg,rgba(255,215,106,.16),rgba(232,169,42,.04))}'
    + '.pv-k span{display:block;font-size:11px;letter-spacing:.14em;text-transform:uppercase;opacity:.6}.pv-k b{display:block;font:700 34px/1.1 system-ui,sans-serif;letter-spacing:-.03em;margin:4px 0 2px}'
    + '.pv-k small{display:block;font-size:12px;opacity:.7;line-height:1.35}.pv-delta{grid-column:1/-1;display:flex;gap:12px;flex-wrap:wrap;font-size:12px;opacity:.8}.pv-delta span{color:var(--mdk)}'
    + '.pv-ring{position:relative;display:grid;place-items:center;width:96px;margin:auto}.pv-ring svg{width:96px;height:96px}.pv-ring svg circle:last-child{transition:stroke-dasharray .9s cubic-bezier(.2,1,.3,1)}'
    + '.pv-ring b{position:absolute;top:30px;font:700 18px system-ui,sans-serif}.pv-ring small{display:block;text-align:center;font-size:11px;opacity:.7;margin-top:4px;max-width:120px}'
    + '.pv-h{margin:20px 4px 8px;font:600 11px system-ui,sans-serif;letter-spacing:.16em;text-transform:uppercase;opacity:.6}'
    + '.pv-bars{display:grid;gap:8px}.pv-bar{display:grid;grid-template-columns:minmax(0,1.2fr) 2fr auto;gap:10px;align-items:center;font-size:13px}.pv-bar span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
    + '.pv-bar i{height:8px;border-radius:8px;background:rgba(255,255,255,.07);overflow:hidden}.pv-bar s{display:block;height:100%;border-radius:8px;background:var(--mdk);transform-origin:left;animation:pvgrow .8s cubic-bezier(.2,1,.3,1) both}'
    + '.pv-bar.lead b{color:var(--mdk)}@keyframes pvgrow{from{transform:scaleX(0)}to{transform:scaleX(1)}}'
    + '.pv-chips{display:flex;flex-wrap:wrap;gap:8px}.pv-chips span{padding:7px 12px;border-radius:999px;background:rgba(255,255,255,.05);border:1px solid var(--mdk-line);font-size:12px}'
    + '.pv-row{display:flex;justify-content:space-between;width:100%;padding:12px 14px;margin:6px 0;border-radius:14px;border:1px solid var(--mdk-line);background:rgba(255,255,255,.03);color:inherit;font:inherit;font-size:14px;text-align:left}.pv-row b{opacity:.7}'
    + '.pv-adv{display:grid;grid-template-columns:4px 1fr;gap:12px;padding:14px;margin:8px 0;border-radius:18px;background:linear-gradient(160deg,rgba(255,255,255,.07),rgba(255,255,255,.02));border:1px solid rgba(255,255,255,.08)}'
    + '.pv-adv i{border-radius:4px;background:var(--c)}.pv-adv b{display:block;font-size:15px;margin-bottom:4px}.pv-adv p{margin:0 0 8px;font-size:13px;opacity:.75;line-height:1.4}'
    + '.pv-go{border:1px solid color-mix(in srgb,var(--mdk) 55%,transparent);background:color-mix(in srgb,var(--mdk) 18%,transparent);color:inherit;border-radius:999px;padding:8px 14px;font:600 13px system-ui,sans-serif;margin:6px 0}'
    + '.pv-news{display:block;padding:12px 14px;margin:8px 0;border-radius:16px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);color:inherit;text-decoration:none}'
    + '.pv-news b{display:block;font-size:14px;line-height:1.35;margin:4px 0}.pv-news small{opacity:.6;font-size:12px}.pv-src{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--mdk)}.pv-src em{font-style:normal;color:#ffcf4d;margin-left:6px}'
    + '.pv-ad{display:grid;grid-template-columns:1fr 120px 52px;gap:10px;align-items:center;padding:12px 14px;margin:8px 0;border-radius:16px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08)}'
    + '.pv-ad b{display:block}.pv-ad small{opacity:.65;font-size:12px}.pv-ad p{margin:4px 0 0;font-size:12px;color:#ff9fb0}.pv-ad em{font:700 16px system-ui,sans-serif;font-style:normal;text-align:right}.pv-ad .pv-spark{width:120px;height:36px}'
    + '.pv-radar-head{display:flex;justify-content:space-between;align-items:center;gap:8px}.pv-radar-head small{opacity:.65}'
    + '.pv-empty{opacity:.65;margin:16px 4px;line-height:1.45}'
    + 'html[data-motion=off] .pv-page,html[data-motion=off] .pv-bar s{animation:none}'
    /* depth: with Motion full the cards lean with the phone (the tilt the deck already follows, --mdk-x / --mdk-y), a light
       sweeps across their glass; transform only, so it stays at the screen's refresh rate */
    + 'html[data-motion=full] .pv-card{transform:perspective(900px) rotateX(calc(var(--mdk-y,0)*-3deg)) rotateY(calc(var(--mdk-x,0)*3deg));transition:transform .12s linear}'
    + 'html[data-motion=full] .pv-card:after{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(60% 50% at calc(50% + var(--mdk-x,0)*40%) calc(20% + var(--mdk-y,0)*30%),rgba(255,255,255,.10),transparent 70%)}'
    /* the card editor */
    + '.mdk-p{margin:2px 4px 8px;line-height:1.45;white-space:pre-wrap}.mdk-was{opacity:.55;text-decoration:line-through;font-size:13px}'
    + '.mdk-trust{display:flex;gap:10px;align-items:center;padding:10px 12px;border-radius:14px;border:1px solid color-mix(in srgb,var(--c) 55%,transparent);background:color-mix(in srgb,var(--c) 12%,transparent);font-size:13px}'
    + '.mdk-trust b{color:var(--c);letter-spacing:.12em;font-size:12px}'
    + '.mdk-qa{padding:10px 12px;margin:6px 0;border-radius:14px;background:rgba(255,255,255,.04);border:1px solid var(--mdk-line)}.mdk-qa b{display:block;margin-bottom:4px}.mdk-qa small{opacity:.55;word-break:break-all}'
    + '.mdk-acts{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0 4px}'
    + '.mdk-acts button,.mdk-go{border:1px solid color-mix(in srgb,var(--mdk) 45%,var(--mdk-line));background:color-mix(in srgb,var(--mdk) 14%,transparent);color:inherit;border-radius:14px;padding:12px 10px;font:inherit;font-size:14px;text-align:left}'
    + '.mdk-go{width:100%;text-align:center;font-weight:600;margin:10px 0 6px;background:linear-gradient(135deg,color-mix(in srgb,var(--mdk) 70%,transparent),color-mix(in srgb,var(--mdk) 30%,transparent))}'
    + '.mdk-lab{display:block;margin:8px 2px;font-size:12px;letter-spacing:.08em;opacity:.85}.mdk-lab .mdk-q{margin-top:6px;letter-spacing:0;opacity:1}.mdk-form textarea{resize:vertical;min-height:80px}'
    + '.mdk-err{color:#ff6b81;margin:6px 4px;font-size:13px}'
    + '.mdk-why{margin-top:6px;border:1px solid rgba(255,107,129,.45);background:rgba(255,107,129,.12);color:inherit;border-radius:999px;padding:5px 12px;font:inherit;font-size:12px}'
    + '.mdk-pct{float:right;color:var(--mdk);font-weight:700}'
    + '.mdk-selchip{position:fixed;left:50%;transform:translateX(-50%);z-index:2147482400;display:flex;gap:6px;padding:6px;border-radius:999px;background:var(--mdk-glass);'
    + '-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);border:1px solid color-mix(in srgb,var(--mdk) 50%,transparent);box-shadow:0 12px 30px -10px rgba(0,0,0,.7);animation:mdkin .2s ease-out}'
    + '.mdk-selchip button{border:0;background:color-mix(in srgb,var(--mdk) 22%,transparent);color:var(--mdk-text);border-radius:999px;padding:9px 14px;font:600 13px system-ui,sans-serif}'
    + '.mdk-app{margin:2px 0 8px}.mdk-pages{display:flex;flex-wrap:wrap;gap:6px;padding:2px 6px 6px 58px}'
    + '.mdk-pages button{border:1px solid color-mix(in srgb,var(--c) 45%,transparent);background:color-mix(in srgb,var(--c) 12%,transparent);color:inherit;border-radius:999px;padding:6px 12px;font:inherit;font-size:12.5px}'
    + '.mdk-vfind{position:absolute;left:12px;right:12px;top:calc(64px + env(safe-area-inset-top));z-index:3}.mdk-vres{max-height:46vh;overflow:auto;margin-top:6px;border-radius:16px;background:rgba(10,14,24,.86);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px)}'
    + '.mdk-vres:empty{display:none}.mdk-gv .legend{top:calc(124px + env(safe-area-inset-top))}'
    + '.mdk-quote{border-left:3px solid #5ab8ff;padding-left:10px;opacity:.85;font-style:italic;font-size:13px}'
    + '.mdk-heard{position:fixed;left:50%;bottom:calc(84px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147482690;max-width:86vw;padding:10px 16px;border-radius:18px;background:rgba(20,14,34,.88);border:1px solid rgba(199,125,255,.45);color:#efe3ff;font:500 14px/1.35 system-ui,sans-serif;pointer-events:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
    + '.mdk-toast{position:fixed;left:50%;bottom:calc(24px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147482700;padding:12px 18px;border-radius:999px;background:var(--mdk-glass);'
    + '-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);border:1px solid color-mix(in srgb,var(--mdk) 50%,transparent);color:var(--mdk-text);font:14px system-ui,sans-serif;animation:mdkin .25s ease-out;transition:opacity .35s}'
    + '.mdk-toast.out{opacity:0}';

  function style() { if (D.getElementById("mdk-css")) return; var s = el("style"); s.id = "mdk-css"; s.textContent = CSS; (D.head || D.documentElement).appendChild(s); }

  /* ---------------------------------------------------------------- depth: the light layer follows the tilt */
  function space() {
    if (D.getElementById("mdk-space") || !D.body) return;
    /* outside the body: the apps watch the body for their own elements, and the deck's two permanent ones must not wake them */
    var s = el("div"); s.id = "mdk-space"; s.setAttribute("aria-hidden", "true"); D.documentElement.insertBefore(s, D.body);
    var tx = 0, ty = 0, cx = 0, cy = 0, raf = 0;
    function set(x, y) { tx = Math.max(-1, Math.min(1, x)); ty = Math.max(-1, Math.min(1, y)); if (!raf && !still()) raf = requestAnimationFrame(tick); }
    function tick() {
      raf = 0; cx += (tx - cx) * 0.08; cy += (ty - cy) * 0.08;
      D.documentElement.style.setProperty("--mdk-x", cx.toFixed(3)); D.documentElement.style.setProperty("--mdk-y", cy.toFixed(3));
      if (Math.abs(tx - cx) > 0.002 || Math.abs(ty - cy) > 0.002) raf = requestAnimationFrame(tick);
    }
    /* the phone's movement moves the light only with Motion: full, as it does the scene */
    W.addEventListener("deviceorientation", function (e) { if (e.gamma != null && motion() === "full") set(e.gamma / 35, (e.beta - 45) / 35); }, { passive: true });
    W.addEventListener("pointermove", function (e) { if (e.pointerType === "mouse") set(e.clientX / W.innerWidth * 2 - 1, e.clientY / W.innerHeight * 2 - 1); }, { passive: true });
  }

  /* ---------------------------------------------------------------- work across the family (multitask) */
  /* what Core runs for each app, kept here and brought up to date with only the rows that changed ("since": a few bytes
     when nothing changed). Before, every open app read the last 100 results of all five apps every 4 seconds, whole (a
     result can be up to 900 KB), to count what runs. "list" is only for a Core without "since". */
  var jobRows = {}, jobCur = {};
  function jobRow(a, k, v, t) {
    if (/^voice-/.test(k)) return;
    try {
      var env = JSON.parse(v), d = env && env.data; if (!d || !d.state) return;
      jobRows[a.id][k] = { app: a, id: k, state: d.state, kind: d.kind || "", text: String(d.text || d.err || "").replace(/\s+/g, " ").slice(0, 140), at: d.at || env.at || t || 0, ms: d.ms || 0 };
    } catch (x) { }
  }
  function jobs() {
    var out = [], M = W.MeridianData;
    try { if (!M || String(M.available()) !== "1") return out; } catch (e) { return out; }
    APPS.forEach(function (a) {
      var ns = "port.tlm.work." + a.id; jobRows[a.id] = jobRows[a.id] || {};
      var r = null; try { r = typeof M.since === "function" ? JSON.parse(M.since(ns, jobCur[a.id] || "") || "null") : null; } catch (e) { r = null; }
      if (r && Array.isArray(r.rows)) {
        for (var n = 0; r && n < 20; n++) {
          r.rows.forEach(function (x) { jobRow(a, x.k, x.v, x.t); });
          if (r.next) jobCur[a.id] = r.next;
          if (!r.more) break;
          try { r = JSON.parse(M.since(ns, jobCur[a.id]) || "null"); } catch (e) { r = null; }
        }
        /* Core keeps the newest 100: so does this */
        var ks = Object.keys(jobRows[a.id]); if (ks.length > 100) ks.sort(function (x, y) { return jobRows[a.id][y].at - jobRows[a.id][x].at; }).slice(100).forEach(function (k) { delete jobRows[a.id][k]; });
      } else {
        var o = {}; try { o = JSON.parse(M.list(ns) || "{}"); } catch (e) { o = {}; }
        jobRows[a.id] = {}; Object.keys(o).forEach(function (k) { jobRow(a, k, o[k], 0); });
      }
      Object.keys(jobRows[a.id]).forEach(function (k) { out.push(jobRows[a.id][k]); });
    });
    return out.sort(function (x, y) { return (x.state === "running" ? 0 : 1) - (y.state === "running" ? 0 : 1) || (y.at || 0) - (x.at || 0); });
  }
  function running() { return jobs().filter(function (j) { return j.state === "running"; }).length; }

  /* ---------------------------------------------------------------- the orb */
  var orb = null, pressT = 0, moved = false, held = false, y0 = 0, b0 = 0, byFinger = 0, lifted = 0, want = 0;
  /* 3.0.17: the dock. Aurora's button and the Deck's orb live in one drawer on the right edge, always at the same height,
     in every app and on every page: they no longer move with a scroll, a sheet, her card or a finger. Its tab opens and
     closes it (kept, one setting for the family); closed, the tab shows a dot while work runs or something waits. */
  var dock = null;
  function dockOpen() { try { return localStorage.getItem("m-dock") === "open"; } catch (e) { return false; } }   /* closed until you open it: the page stays clear */
  function makeDock() {
    if (dock || !D.body) return dock;
    style();
    dock = el("div", "", '<button type="button" class="mdock-tab" aria-label="Aurora and the Deck">‹</button><div class="mdock-well"></div>');
    dock.id = "m-dock"; if (!dockOpen()) dock.classList.add("shut"); if (still()) dock.classList.add("still");
    var tab = dock.querySelector(".mdock-tab");
    function paintTab() { var sh = dock.classList.contains("shut"); tab.textContent = sh ? "‹" : "›"; tab.setAttribute("aria-expanded", sh ? "false" : "true"); }
    tab.onclick = function () { var sh = dock.classList.toggle("shut"); try { localStorage.setItem("m-dock", sh ? "shut" : "open"); } catch (e) { } paintTab(); try { D.dispatchEvent(new Event("meridian-dock")); } catch (e) { } };
    W.addEventListener("storage", function (e) { if (e.key === "m-dock") { dock.classList.toggle("shut", e.newValue === "shut"); paintTab(); } });
    paintTab(); D.documentElement.appendChild(dock);
    return dock;
  }
  function adopt(e) { var d = makeDock(); if (d && e && e.parentNode !== d.lastChild) d.lastChild.appendChild(e); }
  function makeOrb() {
    if (orb || !D.body) return;
    orb = el("button", "", '<svg viewBox="0 0 64 64"><circle class="r" cx="32" cy="32" r="29"/></svg><i>✦</i><b>0</b>');
    orb.id = "mdk-orb"; orb.type = "button"; orb.setAttribute("aria-label", "Command deck (hold for running tasks)");
    orb.addEventListener("pointerdown", function (e) {
      moved = false; y0 = e.clientY; b0 = (parseFloat(orb.style.bottom) || 96) + lifted;   /* from where you see it */
      try { orb.setPointerCapture(e.pointerId); } catch (x) { }
      clearTimeout(pressT); pressT = setTimeout(function () { if (!moved) { pressT = -1; vibe(14); tray(); } }, 460);
    });
    orb.addEventListener("pointermove", function (e) {
      if (Math.abs(e.clientY - y0) > 8) { moved = true; clearTimeout(pressT); }   /* 3.0.17: it stays in the dock; a slide is no tap */
    });
    /* a tap opens the deck in its click, the last event of the tap. Android picks the click's target where the finger is,
       after the finger is up: a deck opened earlier (at pointerup) was already under the finger then, and the click pressed
       one of its rows. A drag (moving the orb) or a long press (running tasks) ends without opening it. A keyboard (Enter,
       Space) or a screen reader presses the orb with the same click */
    orb.addEventListener("pointerup", function () {
      if (moved) { byFinger = Date.now(); return; }
      if (pressT === -1) { byFinger = Date.now(); return; }   /* the long press already opened running tasks */
      clearTimeout(pressT); byFinger = 0;
    });
    /* Android took the touch (a system gesture, a scroll): no long press, no tap */
    orb.addEventListener("pointercancel", function () { clearTimeout(pressT); pressT = 0; moved = held = false; byFinger = Date.now(); });
    orb.addEventListener("click", function () { if (Date.now() - byFinger < 600) return; vibe(); open(); });
    adopt(orb);
  }
  /* 3.0.12: Aurora lifts the orb above her card while it shows (px up; 0: back to its own place): by translate only, so
     nothing is laid out again, at once with Motion off; its own place (bottom) and what is kept of it do not change. While
     you move the orb it waits, then takes the last lift asked */
  function lift(px) {
    if (dock) return;   /* 3.0.17: in the dock nothing lifts it; her card keeps clear of the dock instead */
    want = Math.max(0, Math.round(+px || 0));
    if (!orb || held || want === lifted) return;
    lifted = want; orb.classList.toggle("still", still());
    if (lifted) orb.style.setProperty("--mdk-lift", -lifted + "px"); else orb.style.removeProperty("--mdk-lift");
  }
  function pulse() {
    if (!orb) return;
    var n = running(), b = orb.querySelector("b"), w = waiting().count, bd = !w && briefDue(), t = String(w || (bd ? "☀" : ""));
    if (orb.classList.contains("busy") !== n > 0) orb.classList.toggle("busy", n > 0);
    if (orb.classList.contains("wait") !== (w > 0 || bd)) orb.classList.toggle("wait", w > 0 || bd);
    if (b.textContent !== t) b.textContent = t;   /* written only when it changes: no work for anyone watching */
    if (dock) { if (dock.classList.contains("busy") !== n > 0) dock.classList.toggle("busy", n > 0); if (dock.classList.contains("wait") !== (w > 0 || bd)) dock.classList.toggle("wait", w > 0 || bd); }
  }

  /* ---------------------------------------------------------------- sheets */
  var veil = null;
  function voiceOk() { try { return !!(W.MeridianVoice && MeridianVoice.ready()); } catch (e) { return false; } }
  var MIC = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
  function close() { if (veil) { veil.remove(); veil = null; } D.removeEventListener("keydown", keys, true); phoneWatch(); covered(); }
  /* while a sheet or a live view of the deck covers the page, the app's living background stays on its last picture: drawing
     it 60 to 120 times a second under a blurred veil is work nobody sees. It goes on when the last one closes.
     3.0.12: the page is told too (meridian-deck-cover, detail.on): Aurora places her words by it, without a timer */
  var bgHeld = false;
  function covered() {
    setTimeout(function () {
      var G = W.MfxGL, on = !!(veil || D.querySelector(".mdk-gv"));
      try { D.dispatchEvent(new CustomEvent("meridian-deck-cover", { detail: { on: on } })); } catch (e) { }
      if (!G || typeof G.show !== "function") return;
      if (on && !bgHeld && G.shown) { bgHeld = true; G.show(false); }
      else if (!on && bgHeld) { bgHeld = false; G.show(true); }
    }, 0);
  }

  /* ---------------------------------------------------------------- the phone and the morning brief
     The phone's readings come from Meridian Core (tlm.phone): Core is the suite's one reader. The Deck asks Core to read only
     while a view that shows them is open (the Command deck, Pulse), as owner "deck", so it never stops a page's own readings.
     The chips are the same in both views; a tap opens Pulse's Morning page. */
  var phTimer = 0, phHooked = false;
  function phoneNow() { try { return W.MeridianPulse ? MeridianPulse.phone() : null; } catch (e) { return null; } }
  function phoneChips(ph) {
    if (!ph) return '<span class="mdk-chip dim" title="The readings come from Meridian Core">phone · —</span>';
    var c = [];
    if (ph.temp) c.push('<span class="mdk-chip' + (ph.hot ? " bad" : ph.temp >= 40 ? " warm" : "") + '" title="Phone temperature (its skin sensor)">' + Math.round(ph.temp) + '°</span>');
    if (ph.ram != null) c.push('<span class="mdk-chip' + (ph.tight ? " bad" : ph.ram > 0.78 ? " warm" : "") + '" title="Memory used"><i style="--v:' + Math.round(ph.ram * 100) + '%"></i>' + Math.round(ph.ram * 100) + '%</span>');
    if (ph.at && Date.now() - ph.at > 120000) c.push('<span class="mdk-chip dim" title="Last reading">' + esc(ago2(ph.at)) + '</span>');
    return c.join("") || '<span class="mdk-chip dim">phone · —</span>';
  }
  function phonePaint() { var h = phoneChips(phoneNow()); D.querySelectorAll(".mdk-ph").forEach(function (x) { if (x.innerHTML !== h) x.innerHTML = h; }); }
  function phoneWatch() {
    var on = !!(veil && veil.querySelector(".mdk-ph")) || !!(pvEl && pvEl.querySelector(".mdk-ph")), T = W.MeridianTelemetry;
    try { if (T) { if (on && !phHooked) { phHooked = true; T.on(function () { if (phTimer) phonePaint(); }); } T.want(on, "deck"); } } catch (e) { }
    if (phTimer && phTimer.stop) phTimer.stop();
    phTimer = on ? W.MeridianClock.every(5, function () { phonePaint(); }, { name: "deck.phone" }) : 0;
    if (on) phonePaint();
  }
  var bdAt = 0, bdVal = false;
  /* the orb looks at most once a minute; opening the Command deck (fresh) always looks now, so it never shows an old answer */
  function briefDue(fresh) {
    var now = Date.now(); if (!fresh && now - bdAt < 60000) return bdVal; bdAt = now;
    if (fresh) return briefLook();
    /* the orb never holds a drawing for it: it looks when the page has nothing else to do and paints itself then */
    var was = bdVal, go = function () { if (briefLook() !== was) pulse(); };
    if (W.requestIdleCallback) W.requestIdleCallback(go, { timeout: 8000 }); else setTimeout(go, 1500);
    return bdVal;
  }
  function briefLook() {
    try { var P = W.MeridianPulse; bdVal = !!(P && (P.due ? P.due() : P.brief().due)); } catch (e) { bdVal = false; }
    return bdVal;
  }
  function sheet(title, body) {
    close(); style();
    veil = el("div", "mdk-veil"); var sh = el("div", "mdk-sheet");
    sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true"); sh.setAttribute("aria-label", title);
    sh.innerHTML = '<div class="mdk-grip"></div><div class="mdk-h"><b' + (String(title).length > 30 ? ' class="long"' : '') + '>' + esc(title) + '</b><button type="button" class="mdk-x">Close</button></div>';
    sh.appendChild(body); veil.appendChild(sh); D.body.appendChild(veil); covered();
    /* a field in the sheet: the sheet goes to the top while it has the keyboard (the apps draw edge to edge, so Android lays
       the keyboard over the page instead of making it shorter) */
    veil.addEventListener("focusin", function (e) { if (e.target.matches && e.target.matches("input,textarea")) veil.classList.add("kb"); });
    veil.addEventListener("focusout", function () { setTimeout(function () { if (veil && !(D.activeElement && veil.contains(D.activeElement) && D.activeElement.matches("input,textarea"))) veil.classList.remove("kb"); }, 0); });
    veil.addEventListener("click", function (e) { if (e.target === veil || e.target.classList.contains("mdk-x")) closeSheet(); });
    if (W.MeridianPage && W.MeridianPage.pull) W.MeridianPage.pull(sh, ".mdk-grip,.mdk-h", closeSheet);
    D.addEventListener("keydown", keys, true);
    return sh;
  }
  function keys(e) { if (e.key === "Escape") { e.preventDefault(); closeSheet(); } }
  /* Close on a sheet: one step back, as Android Back does (back()): to the Command deck when the deck opened it, else to the page */
  function closeSheet() { var h = veil && veil._mdkHome; close(); if (h && !D.querySelector(".mdk-gv")) open(); }
  /* Close on a live view or Pulse: the same, for the layer it shuts */
  function shutBack(v, shut) { return function () { var h = v._mdkHome; shut(); if (h && !D.querySelector(".mdk-gv") && !veil) open(); }; }

  /* ---------------------------------------------------------------- the Command deck */
  function label(e) {
    var t = e.getAttribute("aria-label") || e.getAttribute("title") || e.textContent || "";
    return t.replace(/\s+/g, " ").trim();
  }
  function shown(e) { if (!e.offsetParent && getComputedStyle(e).position !== "fixed") return false; var r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
  /* what this screen offers right now: its tabs, buttons and links, by the words on them */
  function discover() {
    var seen = {}, out = [];
    D.querySelectorAll('button,[role=button],[role=tab],a[href],[data-tab],[data-xopen],[data-nav]').forEach(function (e) {
      if (e.closest("#mdk-orb,.mdk-veil,.mdk-gv") || e.disabled || !shown(e)) return;
      var t = label(e); if (t.length < 2 || t.length > 42 || RISKY.test(t) || seen[t.toLowerCase()]) return;
      seen[t.toLowerCase()] = 1;
      /* a page: in a nav or a tab list, or a control that opens a page (data-xopen, data-nav, data-tab, a tab) */
      var page = !!(e.closest("nav,[role=tablist]") || (e.matches && e.matches("[data-xopen],[data-nav],[data-tab],[role=tab]")));
      out.push({ label: t, hint: page ? "Go to" : "On this screen", run: function () { press(t); } });
    });
    return out;
  }
  function press(t) {
    if (!t || RISKY.test(String(t))) return false;
    var hit = null;
    D.querySelectorAll('button,[role=button],[role=tab],a[href],[data-tab],[data-xopen],[data-nav]').forEach(function (e) { if (!hit && !e.closest("#mdk-orb,.mdk-veil,.mdk-gv") && label(e) === t) hit = e; });
    if (!hit || RISKY.test(label(hit))) return false;
    try { hit.scrollIntoView({ block: "center", behavior: still() ? "auto" : "smooth" }); } catch (e) { }
    hit.click(); return true;
  }
  function score(q, t) {
    q = q.toLowerCase(); t = t.toLowerCase(); if (!q) return 1;
    var i = t.indexOf(q); if (i >= 0) return 100 - i;
    var j = 0, s = 0; for (var k = 0; k < t.length && j < q.length; k++) if (t[k] === q[j]) { j++; s += (k === 0 || t[k - 1] === " ") ? 3 : 1; }
    return j === q.length ? s : 0;
  }
  /* the Command deck. Fixed at the top: the title, what runs and waits, the search, one row of tiles (what this app has).
     Under it one list that scrolls, in sections: Waiting for you, Pinned, this app's pages and actions, the other apps.
     While searching: the best matches from all of them, and cards from a few words. */
  var GONE = /^(family map|knowledge graph|knowledge tree|flight recorder|running tasks|port map.*)$/i;   /* pins of things that are tiles now or no longer exist */
  function open() {
    style();
    var nRun = running(), wt = waiting(), knows = hasKnowledge();
    var TILES = [["Pulse", "◉", function () { pulseView(); }]].concat(knows ? [["Find a card", "⌕", findCard], ["Knowledge tree", "✦", function () { knowledgeMap(); }]] : [])
      .concat([["Apps and pages", "▦", pagesSheet], ["Running tasks", "↻", tray], ["Flight recorder", "≋", recorder]]);
    var body = el("div", "", '<div class="mdk-status"><span>' + esc(ME.name + " · " + (nRun ? nRun + " running" : "nothing running") + (wt.count ? " · " + wt.count + " waiting for you" : "")) + '</span><button type="button" class="mdk-ph" aria-label="Phone: open Pulse">' + phoneChips(phoneNow()) + '</button></div>'
      + '<div class="mdk-qwrap"><input class="mdk-q" type="search" placeholder="' + (knows ? "Search actions, apps, cards…" : "Search actions and apps…") + '" aria-label="Search">'
      + (voiceOk() ? '<button type="button" class="mdk-mic" aria-label="Speak instead of typing">' + MIC + '</button>' : '') + '</div>'
      + '<div class="mdk-tiles" style="grid-template-columns:repeat(' + (TILES.length <= 4 ? TILES.length : 3) + ',1fr)">' + TILES.map(function (t, i) { return '<button type="button" class="mdk-tile" data-tile="' + i + '"><i>' + t[1] + '</i><span>' + esc(t[0]) + '</span></button>'; }).join("") + '</div>'
      + '<div class="mdk-list"></div>');
    var sh = sheet("Command deck", body), q = body.querySelector(".mdk-q"), list = body.querySelector(".mdk-list"), mic = body.querySelector(".mdk-mic");
    if (mic) mic.onclick = function () {
      vibe(8);
      var st2 = MeridianVoice.listen(function (text, err) {
        mic.classList.remove("on", "busy"); q.placeholder = knows ? "Search actions, apps, cards…" : "Search actions and apps…";
        if (err || !text) { toast(err ? "Not heard: " + String(err).slice(0, 80) : "Nothing heard"); return; }
        var r = command(text);
        if (!r.done && r.what !== "risky") { q.value = text; sel = 0; paint(); }
      });
      mic.classList.toggle("on", st2 === "listening"); mic.classList.toggle("busy", st2 === "thinking");
      q.placeholder = st2 === "listening" ? "Listening… tap the microphone when you are done" : "Writing down what you said…";
    };
    body.querySelector(".mdk-ph").onclick = function () { close(); vibe(); pulseView("morning"); };
    phoneWatch();
    body.querySelector(".mdk-tiles").onclick = function (e) { var t = e.target.closest("[data-tile]"); if (t) { var f = TILES[+t.getAttribute("data-tile")][2]; close(); vibe(); f(); fromDeck(); } };

    /* pins: kept per app; a pin of something that is a tile now or no longer exists is dropped once */
    var o0 = st(); o0.pins = o0.pins || {}; var pins = (o0.pins[APP] || []).filter(function (x) { return !GONE.test(x); });
    if (pins.length !== (o0.pins[APP] || []).length) { o0.pins[APP] = pins; save(o0); }

    var here = discover();
    /* this app's pages (its tabs and menus) and, for an app without tabs, its main actions: what another app's Deck can open */
    var pagesHere = here.filter(function (a) { return a.hint === "Go to"; }).map(function (a) { return a.label; });
    var actsHere = here.filter(function (a) { return a.hint !== "Go to"; }).map(function (a) { return a.label; });
    var cd0 = coreData(); if (cd0 && (pagesHere.length || actsHere.length)) try { cd0.put("deck.pages", APP, JSON.stringify({ at: Date.now(), pages: pagesHere.slice(0, 24), actions: actsHere.slice(0, 12) })); } catch (e) { }
    var waitA = [];
    jobs().filter(function (j) { return j.state === "running"; }).slice(0, 6).forEach(function (j) {
      var min = j.at ? Math.round((Date.now() - j.at) / 60000) : 0, old = min >= 10;
      waitA.push({ label: j.app.name + " · " + (j.kind || "work"), sec: "Running now", c: old ? "#e8a92a" : j.app.c, go: true, run: tray,
        sub: (old ? "No news for " + min + " min · " : (min ? "for " + min + " min · " : "just started · ")) + (j.text || "tap to see it") });
    });
    crashes().filter(function (c) { return c.at > crashSeen(); }).slice(0, 3).forEach(function (c) {
      waitA.push({ label: crashText(c), sec: "Waiting for you", c: "#ff4d6d", go: true, sub: new Date(c.at).toLocaleString() + " · tap to see what happened", run: function () { crashSheet(c); } });
    });
    if (briefDue(true)) waitA.push({ label: "Morning brief: what changed overnight", sec: "Waiting for you", c: "#e8a92a", run: function () { pulseView("morning"); }, gold: true });
    if (wt.pairs) waitA.push({ label: wt.pairs + (wt.pairs === 1 ? " pair of similar cards" : " pairs of similar cards") + " to review", sec: "Waiting for you", c: "#e8a92a", run: review, gold: true });
    if (wt.merged.length) waitA.push({ label: wt.merged.length + " merged by themselves today", sec: "Waiting for you", c: "#e8a92a", run: mergedSheet, gold: true });
    var voiceA = voiceOk() ? [
      { label: "Speak answers: " + (MeridianVoice.speaks() ? "on" : "off"), sec: "Voice", c: "#c77dff", go: true, sub: "Chat's answers and the morning brief, out loud, in every app", run: function () { MeridianVoice.setSpeaks(!MeridianVoice.speaks()); toast("Speak answers: " + (MeridianVoice.speaks() ? "on" : "off")); open(); } },
      { label: "Voice studio", sec: "Voice", c: "#c77dff", go: true, sub: "Her voice, how she says words, and A or B to make her better", run: function () { if (W.MeridianVoiceStudio) MeridianVoiceStudio.open(); } },
      { label: "Hear Aurora", sec: "Voice", c: "#c77dff", go: true, sub: "Her voice, made on this phone by Meridian Core", run: function () { MeridianVoice.say("Hello" + (ownerName() ? " " + ownerName() : " there") + ". I'm Aurora. Everything I say is made on this phone."); } }
    ] : [];
    var appsA = APPS.filter(function (a) { return a.id !== APP; }).map(function (a) { return { label: "Open " + a.name, sec: "Other Meridian apps", c: a.c, run: function () { openApp(a); } }; });
    function actions() {
      var pinA = [], rest = [];
      here.forEach(function (a) { var x = { label: a.label, sec: a.hint === "Go to" ? "Pages of " + ME.name : "On this screen", run: a.run }; (pins.indexOf(a.label) >= 0 ? pinA : rest).push(x); });
      appsA.forEach(function (a) { if (pins.indexOf(a.label) >= 0) pinA.push(a); });
      pinA = pinA.map(function (a) { return { label: a.label, sec: "Pinned", c: a.c, run: a.run }; });
      pinA.sort(function (x, y) { return pins.indexOf(x.label) - pins.indexOf(y.label); });
      var order = ["Pages of " + ME.name, "On this screen"];
      rest.sort(function (x, y) { return order.indexOf(x.sec) - order.indexOf(y.sec); });
      /* 3.0.10: Aurora, the assistant, after what waits for you and your pins */
      var aurA = W.MeridianAurora ? [{ label: "Talk to Aurora", sec: "Aurora", c: "#c77dff", go: true, sub: "Ask anything, or let her show you around", run: function () { close(); MeridianAurora.open(); } }] : [];
      return waitA.concat(pinA, aurA, rest, appsA.filter(function (a) { return pins.indexOf(a.label) < 0; }), voiceA);
    }
    var sel = 0, shown = [];
    function paint() {
      var v = q.value.trim(), rows;
      if (!v) rows = actions();
      else {
        /* a question (a few words, or a question mark) can be asked in Chat, through Chat's own system */
        var asks = (v.length >= 8 && (/\?\s*$/.test(v) || v.split(/\s+/).length >= 4)) ? [{ label: "Ask Chat: " + v, sub: APP === "chat" ? "asks it here" : "opens Chat and asks it", sec: "Ask", c: (byApp("chat") || ME).c, run: function () { askChat(v); }, card: true }] : [];
        rows = asks.concat(actions().filter(function (a) { return !a.go; }).map(function (a) { return { a: a, s: score(v, a.label) }; }).filter(function (r) { return r.s > 0; })
          .sort(function (x, y) { return y.s - x.s; }).slice(0, 40).map(function (r) { return r.a; }));
        /* a few words about a card find it (its questions, its answer, what it is also asked as), no exact name needed */
        if (v.length >= 3 && knows) try {
          MeridianCards.find(v, 6).forEach(function (c) { rows.push({ label: c.title || c.id, sub: word(c.status), sec: "Cards", c: ST[c.status] || "#9aa4b8", run: function () { cardSheet(c.id); }, card: true }); });
        } catch (e) { }
      }
      shown = rows; if (sel >= shown.length) sel = 0;
      var last = "";
      list.innerHTML = rows.map(function (a, i) {
        var head = a.sec !== last ? '<div class="mdk-sec">' + esc(a.sec) + '</div>' : ""; last = a.sec;
        var c = a.c || ME.c, pinned = pins.indexOf(a.label) >= 0, sub = a.gold ? "Tap to look" : a.sub || "";
        return head + '<div class="mdk-row' + (i === sel ? " on" : "") + (a.gold ? " gold" : "") + '" data-i="' + i + '" role="button" tabindex="0">'
          + '<span class="mdk-ic" style="background:' + c + ';background:linear-gradient(145deg,' + c + ',color-mix(in srgb,' + c + ' 45%,#000))">' + esc(a.label.replace(/^Open /, "").charAt(0).toUpperCase()) + '</span>'
          + '<span class="mdk-t">' + esc(a.label) + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span>'
          + (a.gold || a.card || a.go ? '<span class="mdk-chev">›</span>' : '<button type="button" class="mdk-pin' + (pinned ? " on" : "") + '" data-pin="' + i + '" aria-label="' + (pinned ? "Unpin" : "Pin") + '">★</button>') + '</div>';
      }).join("") || '<p class="mdk-p" style="opacity:.6">Nothing matches. Try other words.</p>';
    }
    list.onclick = function (e) {
      var p = e.target.closest("[data-pin]");
      if (p) {
        var a = shown[+p.getAttribute("data-pin")], o = st(); o.pins = o.pins || {}; var l = (o.pins[APP] || []).slice();
        var k = l.indexOf(a.label); if (k >= 0) l.splice(k, 1); else l.unshift(a.label);
        o.pins[APP] = l.slice(0, 8); save(o); pins = o.pins[APP]; vibe(); paint();
        return;
      }
      var r = e.target.closest("[data-i]"); if (r) { var a2 = shown[+r.getAttribute("data-i")]; close(); a2.run(); fromDeck(); }
    };
    q.addEventListener("input", function () { sel = 0; paint(); });
    q.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") { sel = Math.min(shown.length - 1, sel + 1); paint(); e.preventDefault(); }
      else if (e.key === "ArrowUp") { sel = Math.max(0, sel - 1); paint(); e.preventDefault(); }
      else if (e.key === "Enter" && shown[sel]) { var a = shown[sel]; close(); a.run(); fromDeck(); }
    });
    paint();
    if (W.matchMedia && W.matchMedia("(pointer:fine)").matches) setTimeout(function () { q.focus(); }, 60);
    try { D.dispatchEvent(new Event("meridian-deck-open")); } catch (e) { }   /* Aurora's tour waits for this */
    return sh;
  }

  /* ---------------------------------------------------------------- the Task tray */
  function ago(t) { if (!t) return ""; var s = Math.max(0, (Date.now() - t) / 1000); return s < 60 ? Math.round(s) + " s ago" : s < 3600 ? Math.round(s / 60) + " min ago" : Math.round(s / 3600) + " h ago"; }
  function tray() {
    style();
    var body = el("div", "mdk-list", ""), sh = sheet("Running tasks · the whole family", body), timer = 0;
    function paint() {
      if (!D.body.contains(sh)) { if (timer && timer.stop) timer.stop(); return; }
      var all = jobs().filter(function (j) { return j.state === "running" || Date.now() - (j.at || 0) < 30 * 60 * 1000; }).slice(0, 40);
      body.innerHTML = all.length ? all.map(function (j, i) {
        var col = j.state === "running" ? j.app.c : j.state === "done" ? "#3ddc97" : j.state === "cancelled" ? "#8a93a6" : "#ff4d6d";
        return '<div class="mdk-row" data-app="' + j.app.id + '" role="button" tabindex="0"><span class="mdk-ic" style="background:' + j.app.c + ';background:linear-gradient(145deg,' + j.app.c + ',color-mix(in srgb,' + j.app.c + ' 45%,#000))">' + esc(j.app.name.charAt(0)) + '</span>'
          + '<span class="mdk-t">' + esc(j.app.name + " · " + (j.kind || "work") + " · " + j.state) + '<small>' + esc((j.text || j.id) + (j.at ? " · " + ago(j.at) : "")) + '</small>'
          + (j.state === "running" ? '<span class="mdk-bar"><i style="background:linear-gradient(90deg,transparent,' + col + ',transparent)"></i></span>' : '') + '</span></div>';
      }).join("") : '<p style="opacity:.65;margin:14px 4px">Nothing is running in the family. Work you start in any app shows here while it runs, so you can go on with something else.</p>';
    }
    body.onclick = function (e) { var r = e.target.closest("[data-app]"); if (!r) return; var a = APPS.filter(function (x) { return x.id === r.getAttribute("data-app"); })[0]; close(); if (a) openApp(a); };
    paint(); timer = W.MeridianClock.every(1, paint, { name: "deck.tray" });
    return sh;
  }

  /* ---------------------------------------------------------------- the live 3D graph */
  /* data: {nodes: [{id, label, group, color, size, info}], links: [{source, target}]}; opts: {onPick(node), rotate}
     A node may also say active (a slow halo: work is happening there) or dim (not reached yet). opts.flowOnly: the
     travelling light only on links that say flow (a run's view), not on every link (the tree). flash(a, b): one light
     from ball a to ball b, once (something just moved from a to b). */
  function graph(host, data, opts) {
    opts = opts || {};
    var cv = el("canvas"); host.appendChild(cv);
    var ctx = cv.getContext("2d"), dpr = Math.min(2, W.devicePixelRatio || 1), Wd = 0, Ht = 0;
    var N = [], L = [], byId = {}, yaw = opts.flowOnly ? 0 : 0.4, pitch = opts.flowOnly ? -0.12 : -0.25, zoom = 1, spin = opts.rotate !== false && !still(), pick = null, heat = 1, raf = 0, parts = [], flashes = [];
    function size() { var r = host.getBoundingClientRect(); Wd = r.width; Ht = r.height; cv.width = Wd * dpr; cv.height = Ht * dpr; }
    function set(d) {
      /* a node that was there keeps its place (opening a branch does not reshuffle the tree); a new one starts at its seed
         (its parent's place) or on a golden spiral: no overlaps, quick to settle */
      var was = byId, now = {};
      N = (d.nodes || []).slice(0, 600).map(function (n, i) {
        var a = i * 2.399963, r = 60 * Math.sqrt(i + 1), o = was[n.id], sd = typeof n.seed === "string" ? (was[n.seed] || now[n.seed] || null) : null, sv = Array.isArray(n.seed) ? n.seed : null;
        var x = o ? o.x : sd ? sd.x + (Math.random() - 0.5) * 20 : sv ? sv[0] : Math.cos(a) * r * 0.6,
            y = o ? o.y : sd ? sd.y + (Math.random() - 0.5) * 20 : sv ? sv[1] : (Math.random() - 0.5) * r * 0.6,
            z = o ? o.z : sd ? sd.z + (Math.random() - 0.5) * 20 : sv ? sv[2] : Math.sin(a) * r * 0.6;
        return (now[n.id] = { id: n.id, label: n.label || n.id, color: n.color || "#7aa2ff", size: n.size || 5, group: n.group || "", info: n.info || "", raw: n, ring: n.ring || null,
          x: x, y: y, z: z, vx: 0, vy: 0, vz: 0, deg: 0, old: !!o });
      });
      byId = {}; N.forEach(function (n) { byId[n.id] = n; });
      L = (d.links || []).map(function (l) { return { s: byId[l.source], t: byId[l.target], k: l.kind || "", f: !!l.flow }; }).filter(function (l) { return l.s && l.t && l.s !== l.t; });
      L.forEach(function (l) { l.s.deg++; l.t.deg++; });
      parts = still() ? [] : L.filter(function (l) { return !opts.flowOnly || l.f; }).slice(0, 160).map(function (l) { return { l: l, p: Math.random(), v: 0.0022 + Math.random() * 0.003 }; });
      var kept = N.length && N.every(function (n) { return n.old || n.raw.seed; }) && Object.keys(was).length > 0;
      heat = kept ? 0.35 : 1; for (var i = 0; i < (kept ? 60 : 220); i++) step();
      if (!kept && N.length) {   /* the tree in the middle of the screen: its centre of mass at the origin */
        var cx = 0, cy = 0, cz = 0; N.forEach(function (p) { cx += p.x; cy += p.y; cz += p.z; }); cx /= N.length; cy /= N.length; cz /= N.length;
        N.forEach(function (p) { p.x -= cx; p.y -= cy; p.z -= cz; });
      }
      if (opts.fit && N.length && !kept) { var R = 1; N.forEach(function (p) { R = Math.max(R, Math.sqrt(p.x * p.x + p.y * p.y + p.z * p.z)); }); zoom = Math.max(0.3, Math.min(2.5, Math.min(Wd || 360, Ht || 640) * 0.44 / R));
        if (opts.flowOnly) { var ex = 30, ey = 30; N.forEach(function (p) { ex = Math.max(ex, Math.abs(p.x)); ey = Math.max(ey, Math.abs(p.y)); }); zoom = Math.max(0.45, Math.min(1.7, (Wd || 340) * 0.4 / ex, (Ht || 190) * 0.29 / ey)); } }
    }
    function step() {
      var n = N.length, i, j, a, b, dx, dy, dz, d2, f, k = heat;
      var sample = n > 260 ? 0.35 : 1;
      for (i = 0; i < n; i++) {
        a = N[i];
        for (j = i + 1; j < n; j++) {
          if (sample < 1 && Math.random() > sample) continue;
          b = N[j]; dx = a.x - b.x; dy = a.y - b.y; dz = a.z - b.z; d2 = dx * dx + dy * dy + dz * dz + 0.01;
          if (d2 > 90000) continue;
          f = 900 * k / (d2 * sample); a.vx += dx * f / Math.sqrt(d2); a.vy += dy * f / Math.sqrt(d2); a.vz += dz * f / Math.sqrt(d2);
          b.vx -= dx * f / Math.sqrt(d2); b.vy -= dy * f / Math.sqrt(d2); b.vz -= dz * f / Math.sqrt(d2);
        }
      }
      L.forEach(function (l) {
        dx = l.t.x - l.s.x; dy = l.t.y - l.s.y; dz = l.t.z - l.s.z; var d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1, rest = 46 + 4 * Math.min(10, l.s.deg + l.t.deg);
        f = (d - rest) * 0.02 * k; l.s.vx += dx / d * f; l.s.vy += dy / d * f; l.s.vz += dz / d * f; l.t.vx -= dx / d * f; l.t.vy -= dy / d * f; l.t.vz -= dz / d * f;
      });
      N.forEach(function (p) { if (p.raw.at) { p.vx += (p.raw.at[0] - p.x) * 0.45; p.vy += (p.raw.at[1] - p.y) * 0.45; p.vz += (p.raw.at[2] - p.z) * 0.3; } p.vx -= p.x * 0.004 * k; p.vy -= p.y * 0.004 * k; p.vz -= p.z * 0.004 * k; p.x += p.vx; p.y += p.vy; p.z += p.vz; p.vx *= 0.6; p.vy *= 0.6; p.vz *= 0.6; });
      heat = Math.max(0.02, heat * 0.985);
    }
    function proj(p) {
      var cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      var x = p.x * cy - p.z * sy, z = p.x * sy + p.z * cy, y = p.y * cp - z * sp; z = p.y * sp + z * cp;
      var f = lens(z) * zoom; return { x: Wd / 2 + x * f, y: Ht / 2 + y * f, f: f, z: z };
    }
    var nbr = {}, nbrN = 0;
    /* ---- the look, drawn once and reused: that is what keeps it at the screen's refresh rate.
       A ball and its glow are a small picture per colour (sharp, and soft for the far ones: depth of field); the sky
       (stars and a faint nebula in the families' colours) is one picture that only shifts as the tree turns. Before, every
       ball built its gradient and blur in every frame. If frames still get slow, the extras switch off by themselves. */
    var SPR = {}, sky = null, skyW = 0, skyH = 0, q = 1, ft = 16, tLast = 0, pickAt = 0;
    function sprite(c, soft, glow) {
      var k = c + (soft ? "s" : "") + (glow ? "g" : ""); if (SPR[k]) return SPR[k];
      /* polished glass, lit from the upper left: the colour keeps its body, one soft light, one small shine, a shade that turns
         the edge away and a thin light coming back from below. No neon: it is looked at for minutes */
      var S = 192, cv2 = D.createElement("canvas"); cv2.width = cv2.height = S; var g2 = cv2.getContext("2d"), m = S / 2, r = S / 4, lx = m - r * 0.36, ly = m - r * 0.42;
      if (glow) { var h = g2.createRadialGradient(m, m, r * 0.9, m, m, m); h.addColorStop(0, c); h.addColorStop(1, "rgba(0,0,0,0)"); g2.globalAlpha = 0.2; g2.fillStyle = h; g2.fillRect(0, 0, S, S); g2.globalAlpha = 1; }
      if (soft) g2.filter = "blur(4px)";
      g2.fillStyle = c; g2.beginPath(); g2.arc(m, m, r, 0, 6.283); g2.fill(); g2.filter = "none";
      g2.save(); g2.globalCompositeOperation = "source-atop";
      var sd = g2.createRadialGradient(lx, ly, r * 0.25, lx, ly, r * 1.62); sd.addColorStop(0, "rgba(5,8,16,0)"); sd.addColorStop(0.5, "rgba(5,8,16,.2)"); sd.addColorStop(1, "rgba(5,8,16,.8)");
      g2.fillStyle = sd; g2.beginPath(); g2.arc(m, m, r + 1, 0, 6.283); g2.fill();
      var lt = g2.createRadialGradient(lx, ly, 0, lx, ly, r * 0.95); lt.addColorStop(0, "rgba(255,255,255,.42)"); lt.addColorStop(0.55, "rgba(255,255,255,.1)"); lt.addColorStop(1, "rgba(255,255,255,0)");
      g2.fillStyle = lt; g2.beginPath(); g2.arc(m, m, r, 0, 6.283); g2.fill();
      if (!soft) {
        var bk = g2.createRadialGradient(m - r * 0.28, m - r * 0.3, r * 0.98, m - r * 0.1, m - r * 0.12, r * 1.24); bk.addColorStop(0, "rgba(255,255,255,0)"); bk.addColorStop(1, "rgba(214,232,255,.4)");
        g2.fillStyle = bk; g2.beginPath(); g2.arc(m, m, r, 0, 6.283); g2.fill();
        g2.filter = "blur(1.6px)"; g2.fillStyle = "rgba(255,255,255,.82)"; g2.beginPath(); g2.ellipse(m - r * 0.4, m - r * 0.5, r * 0.2, r * 0.11, -0.7, 0, 6.283); g2.fill(); g2.filter = "none";
      }
      g2.restore();
      if (!soft) { g2.lineWidth = 1; g2.strokeStyle = "rgba(255,255,255,.16)"; g2.beginPath(); g2.arc(m, m, r - 0.5, 0, 6.283); g2.stroke(); }
      return (SPR[k] = cv2);
    }
    function makeSky() {
      skyW = Math.round(Wd * 1.3); skyH = Math.round(Ht * 1.3);
      sky = D.createElement("canvas"); sky.width = Math.round(skyW * dpr); sky.height = Math.round(skyH * dpr);
      var g2 = sky.getContext("2d"); g2.scale(dpr, dpr);
      var fam = N.filter(function (n) { return n.raw.top; }).slice(0, 5);
      fam.forEach(function (n, i) {
        var x = skyW * (0.2 + 0.6 * ((i * 0.618) % 1)), y = skyH * (0.25 + 0.5 * ((i * 0.382) % 1)), R = Math.max(skyW, skyH) * 0.45;
        var h = g2.createRadialGradient(x, y, 0, x, y, R); h.addColorStop(0, n.raw.family || n.color); h.addColorStop(1, "rgba(0,0,0,0)");
        g2.globalAlpha = 0.07; g2.fillStyle = h; g2.fillRect(0, 0, skyW, skyH);
      });
      var seed = 7; function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
      for (var i = 0; i < 260; i++) { var z = rnd(); g2.globalAlpha = 0.15 + z * 0.55; g2.fillStyle = z > 0.92 ? "#cfe3ff" : "#ffffff"; g2.beginPath(); g2.arc(rnd() * skyW, rnd() * skyH, 0.3 + z * 1.1, 0, 6.283); g2.fill(); }
      g2.globalAlpha = 1;
    }
    function draw() {
      raf = 0; if (!D.body.contains(cv)) return;
      var now = performance.now(); if (tLast) ft = ft * 0.92 + Math.min(100, now - tLast) * 0.08; tLast = now;
      if (q && ft > 22) q = 0; else if (!q && ft < 13) q = 1;   /* slow frames: drop the sky, the soft balls and the small glows */
      if (heat > 0.03) step();
      if (spin && !drag) { if (opts.flowOnly) yaw += (0.3 * Math.sin(now / 5200) - yaw) * 0.02; else yaw += 0.0022; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, Wd, Ht);
      if (q && opts.sky !== false) {
        if (!sky || skyW !== Math.round(Wd * 1.3)) makeSky();
        var ox = -(Wd * 0.15) + Math.sin(yaw) * Wd * 0.12, oy = -(Ht * 0.15) + pitch * Ht * 0.08;
        ctx.drawImage(sky, ox, oy, skyW, skyH);
      }
      var P = N.map(function (n) { var p = proj(n); p.n = n; n._p = p; return p; });
      ctx.lineWidth = 1;
      L.forEach(function (l) {
        var a = l.s._p, b = l.t._p, on = pick && (l.s === pick || l.t === pick);
        var al = Math.max(0.05, Math.min(0.5, (a.f + b.f) / 2 - 0.55)) * (pick ? (on ? 2.2 : 0.35) : 1);
        if (N.length < 60) {   /* a run: rods between the balls, as in a model of a molecule */
          var wide = Math.max(1.6, 2.6 * (a.f + b.f) / 2), rod = ctx.createLinearGradient(a.x, a.y, b.x, b.y), lit = l.f || on ? 0.95 : 0.6; rod.addColorStop(0, l.s.color); rod.addColorStop(1, l.t.color);
          ctx.lineCap = "round"; ctx.globalAlpha = pick && !on ? 0.2 : lit; ctx.lineWidth = wide + 1.6; ctx.strokeStyle = "rgba(4,7,14,.9)"; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          ctx.lineWidth = wide; ctx.strokeStyle = rod; ctx.stroke();
          ctx.globalAlpha *= 0.42; ctx.lineWidth = Math.max(0.6, wide * 0.24); ctx.strokeStyle = "#ffffff"; ctx.beginPath(); ctx.moveTo(a.x, a.y - wide * 0.24); ctx.lineTo(b.x, b.y - wide * 0.24); ctx.stroke();
          ctx.globalAlpha = 1; ctx.lineWidth = 1; return;
        }
        ctx.strokeStyle = on ? pick.color : (l.s.raw.family || l.s.color); ctx.globalAlpha = on ? 0.9 : al * 0.8;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.globalAlpha = 1;
      });
      parts.forEach(function (o) {
        o.p += o.v; if (o.p > 1) o.p -= 1; var a = o.l.s._p, b = o.l.t._p, x = a.x + (b.x - a.x) * o.p, y = a.y + (b.y - a.y) * o.p;
        ctx.fillStyle = o.l.s.raw.family || o.l.s.color; ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.arc(x, y, 1.6 * (a.f + b.f) / 2, 0, 6.283); ctx.fill(); ctx.globalAlpha = 1;
      });
      /* flash: one light along a link that just carried something; spent ones are dropped */
      if (flashes.length) {
        flashes = flashes.filter(function (o) { return now - o.at < 1100 && byId[o.a.id] === o.a && byId[o.b.id] === o.b; });
        flashes.forEach(function (o) {
          var t = (now - o.at) / 900; if (t < 0 || t > 1 || !o.a._p || !o.b._p) return;
          ctx.globalAlpha = 0.95 * (1 - t * 0.5); ctx.drawImage(sprite(o.a.color, false, true), o.a._p.x + (o.b._p.x - o.a._p.x) * t - 6, o.a._p.y + (o.b._p.y - o.a._p.y) * t - 6, 12, 12);
        });
        ctx.globalAlpha = 1;
      }
      /* a tap sends light from the picked ball along its links, to what it is connected with */
      var pulseOn = pick && pickAt && now - pickAt < 1600 && !still();
      if (pulseOn) {
        var k0 = (now - pickAt) / 1600;
        L.forEach(function (l) {
          if (l.s !== pick && l.t !== pick) return;
          var a = pick._p, b = (l.s === pick ? l.t : l.s)._p;
          for (var j = 0; j < 3; j++) {
            var t = k0 * 1.6 - j * 0.18; if (t < 0 || t > 1) continue;
            ctx.globalAlpha = (1 - t) * 0.95; ctx.drawImage(sprite("#ffffff", false, true), a.x + (b.x - a.x) * t - 5, a.y + (b.y - a.y) * t - 5, 10, 10);
          }
        });
        ctx.globalAlpha = 1;
      }
      P.sort(function (a, b) { return b.z - a.z; });
      var want = [];
      P.forEach(function (p) {
        var n = p.n, r = Math.max(1.5, (n.size + Math.min(6, n.deg * 0.4)) * p.f), dim = pick && n !== pick && !nbr[n.id];
        /* a tested branch breathes, slowly: what works is alive */
        if (n.raw.breathe && !still()) r *= 1 + 0.05 * Math.sin(now / 650 + (n.id.length * 1.7));
        p.r = r;
        var far = q && p.f < 0.78 && n !== pick, glow = !dim && (n === pick || nbr[n.id] || (q && r > 6));
        ctx.globalAlpha = dim ? 0.18 : Math.max(0.35, Math.min(1, p.f)) * (n.raw.dim ? 0.45 : 1);
        /* the sprite is the ball (radius S/4) with room for its glow (S/2): drawn at 4r */
        ctx.drawImage(sprite(n.color, far, glow), p.x - 2 * r, p.y - 2 * r, 4 * r, 4 * r);
        /* active: work is happening here, a slow halo (Motion off: a still one) */
        if (n.raw.active && !dim) {   /* one ring that leaves the ball and is gone, then the next */
          var wv = still() ? 0.35 : (now / 2600) % 1; ctx.lineWidth = 1.4; ctx.strokeStyle = n.color; ctx.globalAlpha = 0.7 * (1 - wv) * Math.min(1, wv * 6 + (still() ? 1 : 0)); ctx.beginPath(); ctx.arc(p.x, p.y, r * (1.12 + wv * 0.85), 0, 6.283); ctx.stroke(); ctx.lineWidth = 1;
        }
        if (n === pick) { ctx.globalAlpha = 0.85; ctx.lineWidth = 1.4; ctx.strokeStyle = "#e6edf8"; ctx.beginPath(); ctx.arc(p.x, p.y, r + 4, 0, 6.283); ctx.stroke(); ctx.lineWidth = 1; }
        /* a branch's centre: its cards by status, as a small pie over the ball */
        var pie = n.raw.pie;
        if (pie && !dim && r > 3) {
          var pa = -1.5708, pr = r * 0.62;
          pie.forEach(function (seg) { if (!(seg[0] > 0)) return; ctx.fillStyle = seg[1]; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.arc(p.x, p.y, pr, pa, pa + seg[0] * 6.283); ctx.closePath(); ctx.fill(); pa += seg[0] * 6.283; });
          ctx.strokeStyle = "rgba(6,8,16,.55)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(p.x, p.y, pr, 0, 6.283); ctx.stroke();
        }
        /* its orbit: blue, as long as the share tested or checked, turning like a snake whose tail fades (still with Motion off) */
        if (n.raw.orbit > 0 && !dim && r > 3) {
          var len = Math.max(0.04, Math.min(1, n.raw.orbit)) * 6.283, head = -1.5708 + (still() ? 0 : (now / 1800 + n.id.length * 0.37) % 6.283), rr2 = r + Math.max(2, r * 0.3);
          ctx.lineWidth = Math.max(1.5, r * 0.2); ctx.lineCap = "round"; ctx.strokeStyle = ST.verified;
          for (var si = 0; si < 10; si++) { ctx.globalAlpha = (dim ? 0.18 : 1) * (0.15 + 0.85 * (si + 1) / 10); ctx.beginPath(); ctx.arc(p.x, p.y, rr2, head - len + len * si / 10, head - len + len * (si + 1) / 10); ctx.stroke(); }
          ctx.globalAlpha = dim ? 0.18 : Math.max(0.35, Math.min(1, p.f)); ctx.lineWidth = 1;
        }
        /* a ring: how much of a branch is tested or checked (the share, in the branch's own status colours) */
        if (n.ring && !dim && r > 3) {
          ctx.lineWidth = Math.max(1.5, r * 0.22); ctx.lineCap = "round"; var a0 = -1.5708;
          n.ring.forEach(function (seg) { if (!(seg[0] > 0)) return; ctx.strokeStyle = seg[1]; ctx.beginPath(); ctx.arc(p.x, p.y, r + ctx.lineWidth, a0, a0 + seg[0] * 6.283); ctx.stroke(); a0 += seg[0] * 6.283; });
          ctx.lineWidth = 1;
        }
        if (!dim && (n === pick || (nbr[n.id] && (!n.raw.quiet || nbrN <= 12)) || (!n.raw.quiet && (r > 7.5 || N.length < 40)))) want.push(p);
        ctx.globalAlpha = 1;
      });
      /* labels last, the most important first (the picked one, its neighbours, the big balls, then the nearest): one that would cover
         another is left out, so nothing is ever written over something else */
      want.sort(function (a, b) { return (b.n === pick) - (a.n === pick) || (b.n.told ? 1 : 0) - (a.n.told ? 1 : 0) || (nbr[b.n.id] ? 1 : 0) - (nbr[a.n.id] ? 1 : 0) || (b.n.raw.top ? 1 : 0) - (a.n.raw.top ? 1 : 0) || b.f - a.f; });
      var boxes = [], told = {};
      /* a name that stands stays until another one really covers it, and comes and goes softly: chosen anew in every frame, names
         that were about as near blinked while the tree turned (the owner, 30 December) */
      want.forEach(function (p) {
        var n = p.n, big = n === pick, t = String(n.label).slice(0, 34);
        ctx.font = (big ? "600 13px" : n.raw.top ? "600 12.5px" : "11.5px") + " Inter,system-ui,sans-serif";
        var w = ctx.measureText(t).width, x = p.x + p.r + 5, y = p.y + 4;
        if (n.raw.at) { x = Math.max(6, Math.min(Wd - 6 - w, p.x - w / 2)); y = n.raw.at[1] > (n.raw.up || 0) ? p.y + p.r + 17 : Math.max(16, p.y - p.r - 8); }   /* a stage: its name over or under its ball, never on the way */
        else if (x + w > Wd - 6 || (n.left && x + w > Wd - 46)) { x = Math.max(6, p.x - p.r - 5 - w); n.left = true; } else n.left = false;   /* no room on the right: on the left, never cut off */
        var bx = { x: x - 5, y: y - 13, w: w + 10, h: 18 };
        var give = n.told ? 5 : 0;
        if (!big && boxes.some(function (o) { return bx.x + give < o.x + o.w && o.x < bx.x + bx.w - give && bx.y + give < o.y + o.h && o.y < bx.y + bx.h - give; })) return;
        boxes.push(bx); told[n.id] = 1; n.told = still() ? 1 : Math.min(1, (n.told || 0) + 0.06); var soft = big ? 1 : n.told;
        /* words in the colour of words, on a quiet ground: the ball beside them has the colour */
        ctx.globalAlpha = (big || n.raw.top ? 0.78 : 0.6) * soft; ctx.fillStyle = "#080d18"; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(bx.x, bx.y, bx.w, bx.h, 6); else ctx.rect(bx.x, bx.y, bx.w, bx.h); ctx.fill();
        ctx.globalAlpha = (n.raw.dim ? 0.55 : 1) * soft; ctx.fillStyle = big || n.raw.top ? "#eaf0f9" : "#aab6cb"; ctx.fillText(t, x, y); ctx.globalAlpha = 1;
      });
      N.forEach(function (n) { if (!told[n.id]) n.told = 0; });
      if (spin || heat > 0.03 || parts.length || flashes.length || pulseOn || pick || (!still() && N.some(function (n) { return n.raw.breathe || n.raw.orbit > 0 || n.raw.active; }))) raf = requestAnimationFrame(draw);
    }
    function kick() { if (!raf) raf = requestAnimationFrame(draw); }
    function select(n) {
      pick = n; nbr = {}; pickAt = n ? performance.now() : 0;
      if (n) L.forEach(function (l) { if (l.s === n) nbr[l.t.id] = 1; if (l.t === n) nbr[l.s.id] = 1; });
      nbrN = Object.keys(nbr).length;
      if (opts.onPick) opts.onPick(n ? n.raw : null, n ? Object.keys(nbr).map(function (k) { return byId[k].raw; }) : []);
      kick();
    }
    /* touch: drag orbits, two fingers zoom, a tap picks */
    var drag = false, pts = {}, sx = 0, sy = 0, dist0 = 0, z0 = 1, tapOk = true;
    cv.addEventListener("pointerdown", function (e) { pts[e.pointerId] = e; try { cv.setPointerCapture(e.pointerId); } catch (x) { } sx = e.clientX; sy = e.clientY; tapOk = true; drag = true;
      var k = Object.keys(pts); if (k.length === 2) { var a = pts[k[0]], b = pts[k[1]]; dist0 = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); z0 = zoom; } });
    cv.addEventListener("pointermove", function (e) {
      if (!pts[e.pointerId]) return; var k = Object.keys(pts);
      if (k.length === 2) { pts[e.pointerId] = e; var a = pts[k[0]], b = pts[k[1]]; zoom = Math.max(0.3, Math.min(4, z0 * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / (dist0 || 1))); tapOk = false; kick(); return; }
      var dx = e.clientX - pts[e.pointerId].clientX, dy = e.clientY - pts[e.pointerId].clientY; pts[e.pointerId] = e;
      if (Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) > 6) tapOk = false;
      yaw += dx * 0.008; pitch = Math.max(-1.3, Math.min(1.3, pitch + dy * 0.008)); kick();
    });
    function up(e) {
      delete pts[e.pointerId]; if (Object.keys(pts).length) return; drag = false;
      if (tapOk) {
        var r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, best = null, bd = 26 * 26;
        N.forEach(function (n) { if (!n._p) return; var d = (n._p.x - x) * (n._p.x - x) + (n._p.y - y) * (n._p.y - y); if (d < bd) { bd = d; best = n; } });
        select(best === pick ? null : best);
      }
      kick();
    }
    cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
    cv.addEventListener("wheel", function (e) { e.preventDefault(); zoom = Math.max(0.3, Math.min(4, zoom * (e.deltaY < 0 ? 1.1 : 0.9))); kick(); }, { passive: false });
    function resized() { if (!D.body.contains(cv)) { W.removeEventListener("resize", resized); return; } size(); kick(); }
    W.addEventListener("resize", resized);
    size(); set(data || {}); kick();
    return { setData: function (d) { set(d); kick(); }, select: function (id) { select(byId[id] || null); }, stop: function () { spin = false; parts = []; heat = 0; }, nodes: function () { return N.length; },
      flash: function (a, b) { if (still() || !byId[a] || !byId[b]) return; flashes.push({ a: byId[a], b: byId[b], at: performance.now() + flashes.length * 90 }); kick(); } };
  }

  /* ---- a run, drawn as it goes: the knowledge tree's graph with the run's phases as the big balls in a chain and what
     each phase holds (files, ranked lines, candidates, tests, the card) around it. One view for every engine that runs
     in phases: the Coder first; the Fixer, Lab and Media hand in the same spec. Lower stations reach it through the
     page (MeridianPage.need("shell.deck").flow), not by depending on the shell.
       spec: { phases: [{id, label, kind: "system" | "model", state: "idle" | "active" | "waiting" | "done" | "failed", info}],
               items:  [{id, phase, label, state: "plain" | "ok" | "bad" | "warm" | "hot" | "wait", info}],
               links:  [{from, to}] (an item or phase id each: something that went back, such as a new card into the knowledge) }
       flow(host, spec, {onPick(node)}) -> { update(spec), select(id), stop() }
     update keeps every ball where it is. A phase that turns active pulls light from its items and from the phase before;
     a new link sends one light along itself. Teal: the system decided (no model); violet: a model did. Motion off: still. */
  var FLOWC = { system: "#4aa595", model: "#8f88d8", plain: "#8794ad", ok: "#6fae86", bad: "#d56a69", warm: "#d6a25a", hot: "#cb7a52", wait: "#d3bb68" };
  function flowData(spec) {
    /* the stages in their order: a slow wave from left to right, in rows of six when there are many */
    function at(i, n) { var per = Math.min(4, n), row = Math.floor(i / per), rows = Math.ceil(n / per), x = i % per; if (row % 2) x = per - 1 - x; return [(x - (per - 1) / 2) * 78, (row - (rows - 1) / 2) * 104 + (i % 2 ? 17 : -17), Math.cos(i * 1.35) * 16]; }
    var nodes = [], links = [], ph = (spec && spec.phases) || [], items = ((spec && spec.items) || []).slice(0, 150), has = {};
    ph.forEach(function (p, i) {
      var st = p.state || "idle", c = FLOWC[p.kind] || FLOWC.system;
      has[p.id] = "p:" + p.id;
      nodes.push({ id: "p:" + p.id, label: p.label || p.id, color: st === "failed" ? FLOWC.bad : st === "waiting" ? FLOWC.wait : c, family: c, top: true,
        size: st === "active" || st === "waiting" ? 13 : 10.5, at: at(i, ph.length), up: at(i, ph.length)[1] - (i % 2 ? 1 : -1), active: st === "active" || st === "waiting", dim: st === "idle", info: p.info || "", seed: i ? "p:" + ph[i - 1].id : null, state: st, kind: p.kind });
      if (i) links.push({ source: "p:" + ph[i - 1].id, target: "p:" + p.id, flow: st !== "idle" });
    });
    var live = {}; ph.forEach(function (p) { live[p.id] = p.state === "active" || p.state === "waiting"; });
    items.forEach(function (it) {
      if (!has[it.phase]) return;
      has[it.id] = has[it.id] || "i:" + it.id;
      nodes.push({ id: "i:" + it.id, label: it.label || it.id, color: FLOWC[it.state] || FLOWC.plain, size: 4.6, info: it.info || "", seed: "p:" + it.phase, quiet: items.length > 30, state: it.state || "plain", phase: it.phase });
      links.push({ source: "i:" + it.id, target: "p:" + it.phase, flow: !!live[it.phase] });
    });
    ((spec && spec.links) || []).forEach(function (l) { if (has[l.from] && has[l.to]) links.push({ source: has[l.from], target: has[l.to], flow: true, kind: "back" }); });
    return { nodes: nodes, links: links };
  }
  /* how much nearer things look bigger; one that flew behind the eye stays in front of it (a size below nothing ends the drawing) */
  function lens(z) { return 520 / Math.max(80, 520 + z); }
  function flow(host, spec, opts) {
    opts = opts || {};
    host.style.position = host.style.position || "relative";
    var cur = spec || {}, g = graph(host, flowData(cur), { fit: true, sky: false, flowOnly: true, rotate: opts.rotate, onPick: opts.onPick });
    var cv = host.querySelector("canvas"); if (cv) cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;touch-action:none";
    function key(l) { return l.from + ">" + l.to; }
    return {
      update: function (s) {
        var was = {}, back = {}; (cur.phases || []).forEach(function (p) { was[p.id] = p.state; }); (cur.links || []).forEach(function (l) { back[key(l)] = 1; });
        cur = s || {}; var d = flowData(cur); g.setData(d);
        var ph = cur.phases || [];
        ph.forEach(function (p, i) {
          var on = p.state === "active" || p.state === "waiting";
          if (!on || was[p.id] === "active" || was[p.id] === "waiting") return;
          if (i) g.flash("p:" + ph[i - 1].id, "p:" + p.id);
          (cur.items || []).forEach(function (it) { if (it.phase === p.id) g.flash("i:" + it.id, "p:" + p.id); });
        });
        d.links.forEach(function (l) { if (l.kind !== "back") return; var f = l.source.slice(2), t = l.target.slice(2); if (!back[f + ">" + t]) g.flash(l.source, l.target); });
      },
      select: function (id) { g.select(id); }, stop: function () { g.stop(); }, data: function () { return flowData(cur); }
    };
  }

  function view(title, data, opts) {
    style(); opts = opts || {};
    var v = el("div", "mdk-gv"); v.setAttribute("role", "dialog"); v.setAttribute("aria-label", title);
    v.innerHTML = (opts.search ? '<div class="mdk-vfind"><input class="mdk-q" type="search" placeholder="Find a card: describe it in your words…" aria-label="Find a card"><div class="mdk-vres"></div></div>' : '') + '<div class="top"><b>' + esc(title) + '</b>' + (opts.buttons || []).map(function (x, i) { return '<button type="button" class="mdk-x" style="color:#eef2f7" data-vb="' + i + '">' + esc(x.label) + '</button>'; }).join("") + '<button type="button" class="mdk-x" style="color:#eef2f7">Close</button></div><div class="legend">' + (opts.legend || []).map(function (g) { return (g[1] === "ring" ? '<span class="ring"></span>' : g[1] === "pie" ? '<span style="background:conic-gradient(#3ddc97 0 25%,#5ab8ff 0 70%,#ffcf4d 0 88%,#b48cff 0)"></span>' : '<span style="background:' + g[1] + '"></span>') + esc(g[0]); }).join("<br>") + '</div><div class="info"></div>';
    D.body.appendChild(v); covered();
    var info = v.querySelector(".info");
    if (opts.search) {
      var fq = v.querySelector(".mdk-vfind .mdk-q"), fr = v.querySelector(".mdk-vres");
      fq.addEventListener("input", function () { paintFound(fr, fq.value); });
      fr.onclick = function (e) { var r = e.target.closest("[data-c]"); if (r) cardSheet(r.getAttribute("data-c")); };
    }
    function shut() { v.remove(); D.removeEventListener("keydown", k2, true); covered(); if (opts.onClose) try { opts.onClose(); } catch (e) { } }
    /* 3.0.33 opened from Core's black hole: the page comes in as the end of the zoom (Motion off: at once) */
    if (opts.enter && !still()) v.classList.add("mdk-zoomin");
    v._mdkClose = shut;
    v.querySelector(".mdk-x:not([data-vb])").onclick = shutBack(v, shut);
    v.querySelector(".top").addEventListener("click", function (e) { var x = e.target.closest("[data-vb]"); if (x) opts.buttons[+x.getAttribute("data-vb")].run(); });
    function k2(e) { if (e.key === "Escape") { e.preventDefault(); shutBack(v, shut)(); } }
    D.addEventListener("keydown", k2, true);
    var g = graph(v, data, { fit: !!opts.fit, onPick: function (n, near) {
      if (!n) { info.classList.remove("on"); return; }
      info.innerHTML = '<b style="color:' + esc(n.color || "#fff") + '">' + esc(n.label || n.id) + '</b><div style="opacity:.8;margin-top:4px;white-space:pre-wrap">' + esc(n.info || "") + '</div>'
        + (near.length ? '<div style="opacity:.6;margin-top:8px;font-size:12px">Touches ' + near.length + ': ' + esc(near.slice(0, 12).map(function (x) { return x.label || x.id; }).join(" · ")) + (near.length > 12 ? " …" : "") + '</div>' : "")
        + (opts.onOpen ? '<button type="button" class="mdk-chip" style="margin-top:10px;color:#eef2f7" data-open>' + esc(opts.openLabel ? opts.openLabel(n) : "Open") + '</button>' : "");
      var b = info.querySelector("[data-open]"); if (b) b.onclick = function () { opts.onOpen(n); };
      info.classList.add("on");
    } });
    return { el: v, graph: g };
  }

  /* ---------------------------------------------------------------- the built-in views */
  function byApp(id) { return APPS.filter(function (a) { return a.id === id; })[0]; }
  var TOPNAME = { 1: "Foundations of Knowledge", 2: "Natural and Formal Sciences", 3: "Life and Health Sciences", 4: "Engineering and Technology",
    5: "Computing and AI", 6: "Human and Social Sciences", 7: "Humanities and Languages", 8: "Arts, Design and Creative Practice",
    9: "Business, Economics and Finance", 10: "Law, Governance and Ethics", 11: "Practical and Vocational Skills", 12: "Emerging and Interdisciplinary",
    13: "Universal Operating Principles" };
  /* thirteen hues around the wheel, the same lightness: no top branch shouts over another */
  function hue(t, l) { return "hsl(" + Math.round(((+t || 0) * 137.5) % 360) + " 78% " + Math.round((l || 0.7) * 100) + "%)"; }
  var ST = { proven: "#3ddc97", verified: "#5ab8ff", inbox: "#ffcf4d", method: "#b48cff", learned: "#22d3ee" };
  /* what a status means, in words: what the owner reads everywhere instead of proven / verified / inbox */
  var WORD = { proven: "Tested, works", verified: "Checked against a source", inbox: "Not reviewed yet", method: "A way of working", learned: "Learned on this phone", source: "Source given, not checked yet", owner: "Your own words" };
  function word(st) { return WORD[String(st || "").toLowerCase()] || String(st || ""); }
  function cards() { var K = W.MERIDIAN_KNOWLEDGE_DATA; return K && Array.isArray(K.cards) ? K.cards : []; }
  function branchOf(c) { var m = String(c.body || "").match(/\*\*Branch:\*\*\s*([0-9]+\.[0-9]+)\s*([^\n]*)/); return m ? { id: m[1], name: m[1] + " " + m[2].trim() } : null; }
  /* 3.0.00: the Knowledge tree, live and editable. The tree's top branches and their branches float in 3D; tap a branch and
     its cards come out around it; tap a card for what it says, its trust, its questions, and what you can do with it.
     Everything you change goes through MeridianCards and counts at once, here and in every app with the pack. */
  /* 3.0.33 ko (from Core's black hole): extra() adds Core's learning systems as their own constellation of particles beside the
     tree, onSystem(id) opens one of them, onClose() is told when the page closes, enter plays the end of the zoom */
  function knowledgeMap(focusBranch, ko) {
    var C = W.MeridianCards; ko = ko || {};
    try { D.dispatchEvent(new Event("meridian-deck-tree")); } catch (e) { }
    if (!C || !cards().length) {
      /* the pack is in Meridian Core only; this app reads it from Core's mirror (Gaming does not search it) */
      var here = APP === "core" || APP === "gaming";
      var body = el("div", "mdk-list", '<p style="opacity:.75;margin:14px 4px">' + (APP === "gaming" ? "The knowledge tree is in Core, Chat, Parallel and NullCloud: they read it from Core." : "The knowledge pack is in Meridian Core. It shows here as soon as Core is running.") + '</p>'
        + (here && APP === "core" ? "" : '<button type="button" class="mdk-chip" data-go="core">Open Core</button>'));
      body.onclick = function (e) { if (e.target.closest("[data-go]")) { close(); openApp(byApp("core")); } };
      return sheet("Knowledge tree", body);
    }
    var open = {}; if (focusBranch) open[focusBranch] = 1;
    /* each branch's status mix, counted once per change */
    var mix = {}, mixAt = -1;
    function mixes() {
      var sig = C.cards().length; if (sig === mixAt) return mix; mixAt = sig; mix = {};
      C.cards().forEach(function (c) { var b = C.branchOf(c); if (!b) return; var m = mix[b.id] = mix[b.id] || { n: 0 }; m.n++; m[c.status] = (m[c.status] || 0) + 1; });
      return mix;
    }
    function data() {
      var nodes = [], links = [], tops = {}, mx = mixes(), bs = C.branches(), nTop = 0;
      bs.forEach(function (b) { if (!tops[b.top]) { tops[b.top] = { n: 0, cards: 0 }; nTop++; } tops[b.top].n++; tops[b.top].cards += b.cards; });
      var ti = 0;
      Object.keys(tops).sort(function (a, b) { return a - b; }).forEach(function (t) {
        /* the top branches spread on a sphere (a Fibonacci lattice), so no two start on each other */
        var k = ti++, yy = 1 - (k + 0.5) / nTop * 2, rr = Math.sqrt(1 - yy * yy), ph = k * 2.399963, R = 150;
        nodes.push({ id: "t:" + t, top: true, label: TOPNAME[t] || "Branch " + t, color: "#f4f6fb", family: hue(t), size: 11 + Math.min(5, Math.sqrt(tops[t].cards) / 6),
          info: (TOPNAME[t] ? t + " · " : "") + tops[t].n + " branches · " + num(tops[t].cards) + " cards", seed: [Math.cos(ph) * rr * R, yy * R, Math.sin(ph) * rr * R] });
      });
      bs.forEach(function (b) {
        var m = mx[b.id] || { n: 0 }, n = m.n || 1;
        var most = ["proven", "verified", "inbox", "method"].reduce(function (x, k) { return (m[k] || 0) > (m[x] || 0) ? k : x; }, "verified");
        /* 3.0.10: a branch is its family's colour; its centre shows its cards by status (a small pie); a blue orbit as long
           as its share tested or checked turns around it. Before, almost every branch was blue (most cards are checked). */
        nodes.push({ id: "b:" + b.id, label: b.name, color: m.n ? hue(b.top) : "#9aa4b8", breathe: most === "proven" && m.n > 0, size: 6 + Math.min(6, Math.sqrt(b.cards)), branch: b.id, quiet: true, seed: "t:" + b.top, family: hue(b.top),
          pie: m.n ? [[(m.proven || 0) / n, ST.proven], [(m.verified || 0) / n, ST.verified], [(m.inbox || 0) / n, ST.inbox], [(m.method || 0) / n, ST.method]] : null,
          orbit: ((m.proven || 0) + (m.verified || 0)) / n,
          info: b.cards + " cards · " + Math.round(((m.proven || 0) + (m.verified || 0)) / n * 100) + "% tested or checked · tap Show cards" });
        links.push({ source: "t:" + b.top, target: "b:" + b.id });
      });
      /* an open branch shows its 40 most telling cards around it (yours first, then proven, verified, the rest); a big branch
         (802 cards in 5.6) is read in full from its list, so the graph stays something you can touch */
      var RANK = { proven: 0, verified: 1, inbox: 2, method: 3 }, per = {};
      C.cards().filter(function (c) { var b = C.branchOf(c); return b && open[b.id]; })
        .sort(function (x, y) { return (y.edited ? 1 : 0) - (x.edited ? 1 : 0) || (RANK[x.status] == null ? 9 : RANK[x.status]) - (RANK[y.status] == null ? 9 : RANK[y.status]); })
        .forEach(function (c) {
        var b = C.branchOf(c); per[b.id] = (per[b.id] || 0) + 1; if (per[b.id] > 40) return;
        nodes.push({ id: "c:" + c.id, label: (c.edited ? "✎ " : "") + (c.title || c.id), color: ST[c.status] || "#9aa4b8", size: 3.4, info: word(c.status) + " · " + C.question(c).slice(0, 240), card: c.id, quiet: true, seed: "b:" + b.id });
        links.push({ source: "b:" + b.id, target: "c:" + c.id });
      });
      nodes.forEach(function (n) { if (n.branch && per[n.branch] > 40) n.info = per[n.branch] + " cards · the 40 most telling are shown · the list has them all"; });
      if (ko.extra) try { var ex = ko.extra() || {}; nodes = nodes.concat(ex.nodes || []); links = links.concat(ex.links || []); } catch (e) { }
      return { nodes: nodes, links: links };
    }
    var v = view("Knowledge tree", data(), {
      fit: true, enter: !!ko.enter, onClose: ko.onClose,
      buttons: [{ label: "Branches", run: branchList }],
      legend: [[WORD.proven, ST.proven], [WORD.verified, ST.verified], [WORD.inbox, ST.inbox], [WORD.method, ST.method], ["Top branch (its name in its family's colour)", "#f4f6fb"], ["Centre of a branch: its cards by status", "pie"], ["Blue orbit: share tested or checked", "ring"]],
      search: true,
      openLabel: function (n) { return n.system ? "Open " + (n.label || "it") : n.card ? "Open card" : n.branch ? (open[n.branch] ? "Branch · cards and + new" : "Show cards") : "Open"; },
      onOpen: function (n) {
        if (n.system && ko.onSystem) { v.el._mdkClose(); return ko.onSystem(n.system); }
        if (n.card) return cardSheet(n.card);
        if (!n.branch) return;
        if (!open[n.branch]) { open[n.branch] = 1; v.graph.setData(data()); v.graph.select("b:" + n.branch); return; }
        branchSheet(n.branch);
      }
    });
    C.on(function () { if (D.body.contains(v.el)) v.graph.setData(data()); });
    if (focusBranch) v.graph.select("b:" + focusBranch);
    return v;
  }
  /* the results of a card search, as rows a person reads: title, what its status means, how many questions it answers */
  function paintFound(box, q) {
    var C = W.MeridianCards; q = String(q || "").trim();
    if (!C || !cards().length) { box.innerHTML = '<p class="mdk-p" style="opacity:.7">The knowledge is in Meridian Core. It shows here as soon as Core is running.</p>'; return; }
    if (q.length < 3) { box.innerHTML = q ? "" : '<p class="mdk-p" style="opacity:.6">Write a few words about what the card is for, in Croatian or English. You do not need its name.</p>'; return; }
    var found = C.find(q, 20);
    box.innerHTML = found.length ? found.map(function (c) {
      return '<div class="mdk-row" role="button" tabindex="0" data-c="' + esc(c.id) + '"><span class="mdk-ic" style="background:' + (ST[c.status] || "#9aa4b8") + '">' + (c.edited ? "✎" : "✦") + '</span><span class="mdk-t">' + esc(c.title || c.id)
        + '<small>' + esc(word(c.status) + " · " + (c.qa || []).length + " questions") + '</small></span><span class="mdk-chev">›</span></div>';
    }).join("") : '<p class="mdk-p" style="opacity:.7">No card for that. Try other words, or add one from its branch in the Knowledge tree.</p>';
  }
  function findCard() {
    var body = el("div", "", '<div class="mdk-qwrap"><input class="mdk-q" type="search" placeholder="What is the card about?" aria-label="Find a card"></div><div class="mdk-list"></div>');
    var sh = sheet("Find a card", body), q = body.querySelector(".mdk-q"), list = body.querySelector(".mdk-list");
    paintFound(list, "");
    q.addEventListener("input", function () { paintFound(list, q.value); });
    list.onclick = function (e) { var r = e.target.closest("[data-c]"); if (r) cardSheet(r.getAttribute("data-c")); };
    try { D.dispatchEvent(new Event("meridian-deck-find")); } catch (e) { }   /* Aurora's tour waits for this */
    return sh;   /* the keyboard comes when you tap the field, not by itself over the cards */
  }
  function askChat(q) {
    q = String(q || "").trim(); if (!q) return;
    if (request("chat", { kind: "ask", text: q.slice(0, 4000) })) { if (APP !== "chat") openApp(byApp("chat")); else toast("Asked"); }
    else toast("Asking needs Meridian Core running");
  }
  function goPage(app, page) {
    if (!page || RISKY.test(String(page))) return false;
    if (app === APP) return press(page);
    if (request(app, { kind: "deck-go", page: String(page).slice(0, 60) })) { var a = byApp(app); if (a) openApp(a); }
    else { var b = byApp(app); if (b) openApp(b); }
    return true;
  }
  /* a page asked for by another app's Deck: the newest one, once this page is ready */
  function takeGo() {
    var B = W.MeridianBus; if (!B || !B.inbox) return;
    var want = null;
    try { B.inbox("cmd." + APP).forEach(function (e) { if (e && e.data && e.data.kind === "deck-go" && e.data.page) { want = e.data.page; B.take("cmd." + APP, e.key); } }); } catch (e) { }
    if (want) {
      if (RISKY.test(String(want))) { toast("That one you press yourself."); return; }
      setTimeout(function () {
        if (APP === "core") { var go = W.MeridianPage && MeridianPage.need("app.go"); if (typeof go === "function") { if (!go(want)) toast("That page is not here: " + want); return; } }
        if (!press(want)) toast("That page is not here: " + want);
      }, 500);
    }
  }
  /* the five apps and this app's own pages, in plain words: a tap goes there */
  function pagesSheet() {
    var known = {}; try { var cd = coreData(), o = cd ? JSON.parse(cd.list("deck.pages") || "{}") : {}; Object.keys(o).forEach(function (k) { try { var x = JSON.parse(o[k]); known[k] = x.pages || [];   /* 3.0.10: pages only; an app's buttons (Copy, Add…) are not places to go */ } catch (e) { } }); } catch (e) { }
    var h = APPS.map(function (a) {
      var mine = a.id === APP, pages = mine ? [] : (known[a.id] || []);
      return '<div class="mdk-app"><div class="mdk-row"' + (mine ? '' : ' role="button" tabindex="0" data-app="' + a.id + '"') + '><span class="mdk-ic" style="background:linear-gradient(145deg,' + a.c + ',color-mix(in srgb,' + a.c + ' 45%,#000))">' + esc(a.name.charAt(0)) + '</span><span class="mdk-t">' + esc(a.name)
        + '<small>' + (mine ? "You are here: its pages are in the Command deck" : pages.length ? pages.length + " places to go" : "Open it once and its pages show here") + '</small></span>' + (mine ? '' : '<span class="mdk-chev">›</span>') + '</div>'
        + (pages.length ? '<div class="mdk-pages">' + pages.map(function (pg) { return '<button type="button" data-pg-app="' + a.id + '" data-pg="' + esc(pg) + '" style="--c:' + a.c + '">' + esc(pg) + '</button>'; }).join("") + '</div>' : '') + '</div>';
    }).join("");
    var body = el("div", "mdk-list", h), sh = sheet("Apps and pages", body);
    body.onclick = function (e) {
      var g = e.target.closest("[data-pg]"); if (g) { close(); goPage(g.getAttribute("data-pg-app"), g.getAttribute("data-pg")); return; }
      var a = e.target.closest("[data-app]"); if (a) { var x = byApp(a.getAttribute("data-app")); if (x && x.id !== APP) { close(); openApp(x); } }
    };
    return sh;
  }
  /* every branch as a list: the quick way in when you know where you are going */
  function branchList() {
    var C = W.MeridianCards; if (!C) return null;
    var body = el("div", "mdk-list", C.branches().map(function (b) {
      return '<div class="mdk-row" role="button" tabindex="0" data-b="' + esc(b.id) + '"><span class="mdk-ic" style="background:#4b5d8f">' + esc(b.top) + '</span><span class="mdk-t">' + esc(b.name) + '<small>' + b.cards + ' cards</small></span></div>';
    }).join(""));
    var sh = sheet("Branches · " + C.branches().length, body);
    body.onclick = function (e) { var r = e.target.closest("[data-b]"); if (r) branchSheet(r.getAttribute("data-b")); };
    return sh;
  }
  /* ---------------------------------------------------------------- Aurora: what you say, done
     A sentence (spoken or typed) becomes one action with what the Deck already has: open a page or a sheet in any app,
     find a card, press a control on the screen by its words, set a field, read the brief, say how the phone is, be
     quiet. What is not an action is a question: it goes to Chat (and Chat's answer is read when Speak answers is on).
     A control that deletes, sends, resets or the like (RISKY) is never pressed by voice: she says so. Nothing is guessed:
     a target that matches poorly is not pressed; she says she did not find it. */
  var NUMW = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
    fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100, thousand: 1000 };
  function words(t) { return String(t || "").toLowerCase().replace(/[^\w\s.%-]/g, " ").replace(/\b(the|a|an|my|please|page|tab|screen|for me|can you|could you|would you)\b/g, " ").replace(/\s+/g, " ").trim(); }
  function spokenNum(t) {
    var m = String(t).replace(/,/g, "").match(/-?\d+(\.\d+)?\s*(k)?/i); if (m) return parseFloat(m[0]) * (m[2] ? 1000 : 1);
    var w = words(t).split(" "), v = 0, cur = 0, any = false;
    w.forEach(function (x) { if (!(x in NUMW)) return; any = true; var n = NUMW[x]; if (n === 100 || n === 1000) { cur = (cur || 1) * n; if (n === 1000) { v += cur; cur = 0; } } else cur += n; });
    return any ? v + cur : NaN;
  }
  /* how well a spoken phrase names a target: whole words in common, the target's words weigh most */
  function match(q, t) {
    q = words(q); t = words(t); if (!q || !t) return 0;
    if (q === t) return 1;
    var qs = q.split(" "), ts = t.split(" "), hit = 0;
    ts.forEach(function (w) { if (qs.some(function (x) { return x === w || (x.length > 3 && w.length > 3 && (x.indexOf(w) === 0 || w.indexOf(x) === 0)); })) hit++; });
    var f = hit / ts.length;
    return f * (0.75 + 0.25 * Math.min(1, hit / qs.length));
  }
  function best(q, items, min) {
    var top = null, sc = 0;
    items.forEach(function (it) { var v = Math.max.apply(null, [it.label].concat(it.also || []).map(function (l) { return match(q, l); })); if (v > sc) { sc = v; top = it; } });
    return sc >= (min || 0.6) ? top : null;
  }
  /* what she calls you: Core data auralis/name (the Voice studio sets it); "" when not set */
  function ownerName() { try { return String((W.MeridianData && MeridianData.get("auralis", "name")) || "").trim().slice(0, 40); } catch (e) { return ""; } }
  function smallTalk(low, you) {
    var n = you ? ", " + you : "";
    if (/^(hi|hello|hey|hiya|good (morning|afternoon|evening))( there)?$/.test(low)) return "Hi" + n + ". What can I do for you?";
    if (/\bhow are (you|things)\b|\bhow('s| is) it going\b|\bhow do you feel\b/.test(low)) {
      var ph = phoneNow(); return "I'm good, thanks" + n + "." + (ph && ph.temp ? " The phone is at " + Math.round(ph.temp) + " degrees" + (ph.hot ? ", a bit hot." : ", all calm.") : "");
    }
    if (/^(thanks|thank you|thank you very much|cheers)$/.test(low)) return "You're welcome" + n + ".";
    if (/\b(who are you|what are you|what('s| is) your name)\b/.test(low)) return "I'm Aurora, Meridian's voice. I live in Core, on this phone, and I work with the internet off.";
    if (/\bwhat can you do\b|^help$/.test(low)) return "I open apps and pages, find cards, read the morning brief, tell you how the phone is, and pass your questions to Chat.";
    if (/^(bye|goodbye|good night|see you)$/.test(low)) return "Bye" + n + ".";
    return "";
  }
  /* 3.0.10: Aurora asks quietly: the words come back to her panel instead of a toast */
  var quietOut = null;
  function reply(t) { if (quietOut) { quietOut.push(t); return; } toast(t); try { if (voiceOk()) MeridianVoice.say(t); } catch (e) { } }
  /* the fields on this screen with the words that name them (their label, or the text just before them) */
  function fields() {
    var out = [];
    D.querySelectorAll("input,select,textarea").forEach(function (e) {
      if (e.closest("#mdk-orb,.mdk-veil,.mdk-gv,.mdk-pv") || e.disabled || e.type === "hidden" || !shown(e)) return;
      var l = e.getAttribute("aria-label") || (e.id && D.querySelector('label[for="' + e.id + '"]') || {}).textContent || (e.closest("label") || {}).textContent || "";
      for (var p = e.parentElement, k = 0; !l.trim() && p && k < 3; p = p.parentElement, k++) {
        var tx = Array.prototype.slice.call(p.querySelectorAll("b,strong,span,div,p,h3,h4,label")).filter(function (x) { return !x.contains(e) && x.textContent.trim() && x.textContent.trim().length < 40; })[0];
        if (tx) l = tx.textContent;
      }
      l = String(l).replace(/\s+/g, " ").trim(); if (l) out.push({ label: l, el: e });
    });
    return out;
  }
  function riskyField(f) {
    var e = f && f.el;
    if (!e) return false;
    var type = String((e.getAttribute && e.getAttribute("type")) || e.type || "").toLowerCase();
    if (type === "password") return true;
    var ac = String((e.getAttribute && e.getAttribute("autocomplete")) || "").toLowerCase();
    if (/\b(current-password|new-password|one-time-code)\b/.test(ac)) return true;
    var meta = [
      f.label || "",
      (e.getAttribute && e.getAttribute("placeholder")) || e.placeholder || "",
      (e.getAttribute && e.getAttribute("name")) || e.name || "",
      e.id || "",
      (e.getAttribute && e.getAttribute("aria-label")) || ""
    ].join(" ");
    var norm = meta.replace(/[_-]+/g, " ");
    return RISKY.test(norm) || SECRET_FIELD.test(norm);
  }
  function setField(f, val) {
    if (riskyField(f)) return null;
    var e = f.el, v = String(val).trim();
    if (e.type === "checkbox" || e.type === "radio") { var on = !/^(off|no|false|disable|disabled)$/i.test(v); if (e.checked !== on) e.click(); return on ? "on" : "off"; }
    if (e.tagName === "SELECT") {
      var o = best(v, Array.prototype.map.call(e.options, function (x) { return { label: x.textContent, v: x.value }; }), 0.5); if (!o) return null;
      e.value = o.v;
    } else if (e.type === "range" || e.type === "number") {
      var n = spokenNum(v); if (isNaN(n)) return null;
      var mn = e.min !== "" ? +e.min : -Infinity, mx = e.max !== "" ? +e.max : Infinity;
      /* a slider whose steps stand for values (1, 5, 10 … 5k): the step whose label is nearest the number */
      var ticks = e.parentElement && Array.prototype.map.call(e.parentElement.querySelectorAll("span,small,i"), function (x) { return spokenNum(x.textContent); }).filter(function (x) { return !isNaN(x); });
      if (e.type === "range" && ticks && ticks.length >= 3 && ticks.length === Math.round((mx - mn) / (+e.step || 1)) + 1) {
        var bi = 0; ticks.forEach(function (t, i) { if (Math.abs(t - n) < Math.abs(ticks[bi] - n)) bi = i; }); e.value = mn + bi * (+e.step || 1); v = String(ticks[bi]);
      } else e.value = Math.max(mn, Math.min(mx, n));
    } else e.value = v;
    e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true }));
    return v;
  }
  function command(raw, opt) {
    if (opt && opt.quiet) { quietOut = []; try { var qr = command(raw, { noAsk: true }); qr.text = quietOut.join(" "); return qr; } finally { quietOut = null; } }
    var text = String(raw || "").replace(/^\s*(hey\s+|ok\s+)?aurora[\s,.:!]*/i, "").trim(), low = text.toLowerCase().replace(/[.!?]+$/, "");
    if (!low) { reply("Yes?"); return { done: true, what: "listen" }; }
    /* 3.0.10: small talk is hers to answer, on the phone (before, "hi" went to Chat as a question) */
    var you = ownerName(), talk = smallTalk(low, you);
    if (talk) { reply(talk); return { done: true, what: "talk" }; }
    var m;
    if (/^(stop|quiet|be quiet|stop talking|silence|shush|enough)\b/.test(low) && low.split(" ").length <= 3) { try { MeridianVoice.stop(); } catch (e) { } return { done: true, what: "quiet" }; }
    if (/\b(read|tell)\b.*\b(brief|morning|news|overnight)\b/.test(low)) {
      var br = W.MeridianPulse && MeridianPulse.brief ? MeridianPulse.brief() : { lines: [] };
      reply(br.lines.length ? br.lines.map(function (x) { return x.text; }).join(" ") : "Nothing changed since yesterday."); return { done: true, what: "brief" };
    }
    if (/\b(temperature|how hot|battery|memory|ram)\b/.test(low) && /\b(phone|how|what)\b/.test(low) || /\bhow('s| is) (the )?phone( doing)?$/.test(low)) {
      var ph = phoneNow();
      reply(ph ? "The phone is at " + Math.round(ph.temp) + " degrees, memory " + Math.round(ph.ram * 100) + " percent used." + (ph.hot ? " It is hot." : "") : "Core has no reading of the phone yet."); return { done: true, what: "phone" };
    }
    /* find: a card, by what it is about */
    if ((m = low.match(/^(find|search|look up|look for|search for)\s+(?:the\s+|a\s+)?(?:knowledge\s+)?(?:cards?\s+)?(?:about|on|for|with)?\s*(.+)$/)) && hasKnowledge()) {
      close(); findCard(); var fq = D.querySelector(".mdk-veil .mdk-q"); if (fq) { fq.value = m[2]; fq.dispatchEvent(new Event("input")); }
      reply("Cards about " + m[2] + "."); return { done: true, what: "find" };
    }
    /* set a field on this screen */
    if ((m = low.match(/^(?:set|change|put|make)\s+(.+?)\s+(?:to|at|on)\s+(.+)$/))) {
      var f = best(m[1], fields(), 0.5);
      if (!f) { reply("I don't see " + m[1] + " on this screen."); return { done: false, what: "set" }; }
      if (riskyField(f)) { reply("That one you change yourself."); return { done: false, what: "risky" }; }
      var got = setField(f, m[2]);
      if (got == null) { reply("I could not set " + f.label + " to " + m[2] + "."); return { done: false, what: "set" }; }
      close(); reply(f.label + ": " + got + "."); return { done: true, what: "set" };
    }
    /* open: a sheet, a Pulse page, an app, a page of an app, a page of this one */
    if ((m = low.match(/^(?:open|show(?: me)?|go to|take me to|switch to|bring up|pull up)\s+(.+)$/))) {
      var q = m[1], knows = hasKnowledge();
      var sheets = [{ label: "Pulse", run: function () { pulseView("morning"); } }, { label: "Flight recorder", also: ["recorder", "log", "flight log"], run: recorder },
        { label: "Running tasks", also: ["tasks", "what is running"], run: tray }, { label: "Apps and pages", run: pagesSheet }, { label: "Command deck", also: ["deck"], run: open }];
      if (knows) sheets.push({ label: "Knowledge tree", also: ["tree"], run: function () { knowledgeMap(); } }, { label: "Find a card", also: ["cards"], run: findCard });
      ["morning", "knowledge", "models", "adapters", "radar", "upgrades"].forEach(function (t) { sheets.push({ label: t, also: [t + " in pulse", "pulse " + t], run: function () { pulseView(t); } }); });
      var s1 = best(q, sheets, 0.75);
      if (s1) { close(); s1.run(); reply("Opening " + s1.label.toLowerCase() + "."); return { done: true, what: "open" }; }
      var appHit = null; APPS.forEach(function (a) { if (new RegExp("\\b" + a.name.toLowerCase() + "\\b").test(q)) appHit = a; });
      if (appHit) {
        var rest = q.replace(new RegExp("\\b" + appHit.name.toLowerCase() + "('s)?\\b"), " ").replace(/\b(in|on|of|app)\b/g, " ").trim();
        if (!rest) { if (appHit.id === APP) reply("You are in " + appHit.name + "."); else { close(); openApp(appHit); reply("Opening " + appHit.name + "."); } return { done: true, what: "app" }; }
        if (appHit.id !== APP) { if (RISKY.test(rest)) { reply("That one you press yourself."); return { done: false, what: "risky" }; } close(); goPage(appHit.id, rest.replace(/\b\w/g, function (c) { return c.toUpperCase(); })); reply(appHit.name + ", " + rest + "."); return { done: true, what: "page" }; }
        q = rest;
      }
      var here = best(q, discover(), 0.7);
      if (here) { close(); press(here.label); reply(here.label + "."); return { done: true, what: "page" }; }
      reply("I did not find " + q + "."); return { done: false, what: "open" };
    }
    /* press a control on this screen */
    if ((m = low.match(/^(?:press|tap|click|hit|start|run|turn on|turn off|enable|disable|toggle|switch on|switch off)\s+(.+)$/)) || /^(start|stop|run|go|connect|reset)$/.test(low)) {
      var target = m ? m[1] : low, verb = low.split(" ")[0];
      if (RISKY.test(target) || RISKY.test(low)) { reply("That one you press yourself."); return { done: false, what: "risky" }; }
      var all = []; D.querySelectorAll('button,[role=button],[role=tab],[role=switch],a[href],[data-tab],[data-xopen],[data-nav],input[type=checkbox]').forEach(function (e) {
        if (e.closest("#mdk-orb,.mdk-veil,.mdk-gv,.mdk-pv") || e.disabled || !shown(e)) return; var l = label(e) || (e.closest("label") || {}).textContent || ""; if (l.trim()) all.push({ label: l.replace(/\s+/g, " ").trim(), el: e });
      });
      var hit = best(/^(start|stop|run|go|connect|reset)$/.test(target) ? target : target, all, 0.7) || (/^(start|run)\b/.test(low) && best(low, all, 0.7));
      if (!hit) { reply("I don't see " + target + " on this screen."); return { done: false, what: "press" }; }
      if (RISKY.test(hit.label)) { reply("That one you press yourself."); return { done: false, what: "risky" }; }
      var sw = hit.el.matches("input[type=checkbox],[role=switch]") ? hit.el : hit.el.querySelector && hit.el.querySelector("input[type=checkbox]");
      if (sw && /^(turn|switch|enable|disable)/.test(verb)) { var want = !/off|disable/.test(low.split(" ").slice(0, 2).join(" ")); var isOn = sw.checked != null ? sw.checked : sw.getAttribute("aria-checked") === "true"; if (isOn === want) { reply(hit.label + " is already " + (want ? "on" : "off") + "."); return { done: true, what: "press" }; } }
      close(); hit.el.click(); reply(hit.label + "."); return { done: true, what: "press" };
    }
    /* anything else is a question for Chat */
    if (opt && opt.noAsk) return { done: false, what: "ask" };
    askChat(text); return { done: true, what: "ask" };
  }

  function toast(t) {
    var e = el("div", "mdk-toast", esc(t)); D.documentElement.appendChild(e);
    setTimeout(function () { e.classList.add("out"); setTimeout(function () { e.remove(); }, 400); }, 1800);
  }
  /* one form for every edit: the first row says it, the second takes a source link */
  function form(title, rows, onSave) {
    var body = el("div", "", '<div class="mdk-list mdk-form">' + rows.map(function (r, i) {
      return '<label class="mdk-lab">' + esc(r.label) + (r.textarea ? '<textarea class="mdk-q mdk-in" data-k="' + i + '" rows="' + (r.rows || 3) + '" placeholder="' + esc(r.ph || "") + '">' + esc(r.value || "") + '</textarea>'
        : '<input class="mdk-q mdk-in" data-k="' + i + '" type="' + (r.type || "text") + '" placeholder="' + esc(r.ph || "") + '" value="' + esc(r.value || "") + '">') + '</label>';
    }).join("") + '<p class="mdk-err" hidden></p><button type="button" class="mdk-go">Save</button></div>');
    var sh = sheet(title, body), err = body.querySelector(".mdk-err");
    body.querySelector(".mdk-go").onclick = function () {
      var vals = [].map.call(body.querySelectorAll(".mdk-in"), function (x) { return x.value; });
      var r = onSave(vals) || {};
      if (!r.ok) { err.textContent = r.why || "Not saved"; err.hidden = false; vibe(30); return; }
      vibe(); toast(r.merged ? "Saved · joined the same edit you made before" : "Saved · it counts now, in every app");
      if (r.then) r.then(); else close();
    };
    var f = body.querySelector(".mdk-in"); if (f) setTimeout(function () { try { f.focus(); } catch (e) { } }, 80);
    return sh;
  }
  function srcLine(src) {
    src = String(src || ""); var m = src.match(/https?:\/\/([^\/\s)]+)[^\s)]*/), rest = m ? src.replace(m[0], "").replace(/^[\s(·,-]+|[\s)·,-]+$/g, "").replace(/\(\s*/, "").replace(/(?<!\s)\s*\)$/, "") : src;
    return '<small class="mdk-src">' + (m ? '<span class="mdk-site" title="' + esc(m[0]) + '">' + esc(m[1].replace(/^www\./, "")) + '</span>' : '') + esc(rest) + '</small>';
  }
  function cardSheet(id) {
    var C = W.MeridianCards, c = C && C.card(id); if (!c) return null;
    var tr = C.trustOf(id) || { level: "", why: [] }, b = C.branchOf(c), hidden = C.hidden().some(function (x) { return x.id === id; });
    var ans = C.field(c.body, "Answer") || c.problem || "", was = C.field(c.body, "Was");
    var qa = (c.qa || []).map(function (x) { return '<div class="mdk-qa"><b>' + esc(x.q) + '</b><div>' + esc(x.a) + '</div>' + (x.src ? srcLine(x.src) : '') + '</div>'; }).join("");
    var body = el("div", "", '<div class="mdk-list">'
      + '<div class="mdk-trust" style="--c:' + (ST[String(tr.level).toLowerCase()] || "#9aa4b8") + '"><b>' + esc(word(tr.level)) + '</b>' + esc(tr.why.join(" · ")) + '</div>'
      + '<div class="mdk-sec">Question</div><p class="mdk-p">' + esc(C.question(c)) + '</p>'
      + '<div class="mdk-sec">Answer</div><p class="mdk-p">' + esc(ans) + '</p>' + (was ? '<p class="mdk-p mdk-was">Was: ' + esc(was) + '</p>' : '')
      + (c.corrected && c.corrected.quote ? '<p class="mdk-p mdk-quote">“' + esc(c.corrected.quote) + '”</p>' : '')
      + (c.corrected && c.corrected.link && c.corrected.trust !== "VERIFIED" ? '<button type="button" class="mdk-go" data-a="check">Check the source now</button>' : '')
      + '<div class="mdk-sec">' + (c.qa || []).length + ' questions and answers</div>' + (qa || '<p class="mdk-p" style="opacity:.6">None yet: add the first.</p>')
      + '<div class="mdk-sec">' + esc(b ? b.name : "No branch") + '</div>'
      + '<div class="mdk-acts">'
      + '<button type="button" data-a="correct">✎ Correct</button><button type="button" data-a="qa">＋ Q&amp;A</button>'
      + '<button type="button" data-a="tested">✓ I tested it</button><button type="button" data-a="move">⇄ Move</button>'
      + '<button type="button" data-a="evidence">◎ Evidence</button><button type="button" data-a="' + (hidden ? "unhide" : "hide") + '">' + (hidden ? "↺ Show again" : "⊘ Hide") + '</button>'
      + '</div></div>');
    var sh = sheet((c.edited ? "✎ " : "") + (c.title || c.id), body);
    veil._mdkCard = id;   /* a later redraw (the source check) knows this sheet is still this card */
    body.onclick = function (e) {
      var a = e.target.closest("[data-a]"); if (!a) return; a = a.getAttribute("data-a");
      if (a === "correct") form("Correct · " + (c.title || c.id), [{ label: "What is wrong, or what is right", textarea: true, rows: 4, ph: "In your own words" }, { label: "Source link (optional)", type: "url", ph: "https://…" }],
        function (v) {
          var r = C.correct(id, v[0], v[1]);
          /* with a link, the page is checked right after the save: VERIFIED with the quote, or the reason it is not */
          r.then = function () { cardSheet(id); if (C.okLink && C.okLink(v[1])) setTimeout(function () { checkNow(id, true); }, 900); };
          return r;
        });
      else if (a === "qa") form("Add Q&A · " + (c.title || c.id), [{ label: "Question", ph: "How would someone ask it?" }, { label: "Answer", textarea: true, rows: 3 }, { label: "Source link (optional)", type: "url", ph: "https://…" }],
        function (v) { var r = C.addQA(id, v[0], v[1], v[2]); r.then = function () { cardSheet(id); }; return r; });
      else if (a === "move") {
        var lb = el("div", "mdk-list", C.branches().map(function (x) { return '<div class="mdk-row" role="button" tabindex="0" data-b="' + esc(x.id) + '"><span class="mdk-t">' + esc(x.name) + '<small>' + x.cards + ' cards</small></span></div>'; }).join(""));
        sheet("Move to a branch", lb);
        lb.onclick = function (e2) { var r = e2.target.closest("[data-b]"); if (!r) return; var res = C.move(id, r.getAttribute("data-b")); if (res.ok) { toast("Moved · it counts now"); cardSheet(id); } };
      }
      else if (a === "tested") { var r = C.tested(id); if (r.ok) { vibe(); toast("PROVEN · tested by you"); cardSheet(id); } }
      else if (a === "hide") { if (W.confirm && !W.confirm("Hide this card everywhere? You can show it again from its branch.")) return; var r2 = C.hide(id); if (r2.ok) { toast("Hidden · Show again from its branch"); close(); } }
      else if (a === "unhide") { C.unhide(id); toast("Shown again"); cardSheet(id); }
      else if (a === "evidence") { close(); evidence(id); }
      else if (a === "check") checkNow(id, false);
    };
    return sh;
  }
  function checkNow(id, quiet) {
    var C = W.MeridianCards; if (!C || !C.checkSource) return;
    var r = C.checkSource(id);
    function show(r) {
      r = r || {};
      if (r.verified) { vibe(); toast("VERIFIED · the source says it"); }
      else if (!quiet || !/^Not checked: (The app is offline|Offline)/i.test(r.why || "")) toast(r.why || "Not verified");
      if (veil && veil._mdkCard === id) cardSheet(id);   /* only this card, still open: never over a form you are filling in */
    }
    if (r && typeof r.then === "function") { if (!quiet) toast("Checking the source through Meridian Core…"); r.then(show); }   /* 3.0.30: opened through Core */
    else show(r);
  }
  function branchSheet(bid) {
    var C = W.MeridianCards; if (!C) return null;
    var b = C.branches().filter(function (x) { return x.id === bid; })[0]; if (!b) return null;
    var cs = C.cards().filter(function (c) { var x = C.branchOf(c); return x && x.id === bid; }), hid = C.hidden().filter(function (c) { var x = C.branchOf(c); return x && x.id === bid; });
    function row(c, h) { return '<div class="mdk-row" role="button" tabindex="0" data-c="' + esc(c.id) + '"><span class="mdk-ic" style="background:' + (ST[c.status] || "#9aa4b8") + '">' + (h ? "⊘" : c.edited ? "✎" : esc(String(c.status || "?").charAt(0).toUpperCase())) + '</span><span class="mdk-t">' + esc(c.title || c.id) + '<small>' + esc((h ? "hidden · " : "") + word(c.status) + " · " + (c.qa || []).length + " Q&A") + '</small></span></div>'; }
    var body = el("div", "mdk-list", '<button type="button" class="mdk-go" data-new>＋ New card on this branch</button>'
      + cs.map(function (c) { return row(c, false); }).join("") + (hid.length ? '<div class="mdk-sec">Hidden</div>' + hid.map(function (c) { return row(c, true); }).join("") : ""));
    var sh = sheet(b.name + " · " + cs.length, body);
    body.onclick = function (e) {
      if (e.target.closest("[data-new]")) return form("New card · " + b.name, [{ label: "Title, or the question it answers" }, { label: "Answer", textarea: true, rows: 4 }, { label: "Source link (optional)", type: "url", ph: "https://…" }],
        function (v) { var r = C.add(bid, v[0], v[1], v[2]); r.then = function () { branchSheet(bid); }; return r; });
      var r = e.target.closest("[data-c]"); if (r) cardSheet(r.getAttribute("data-c"));
    };
    return sh;
  }
  /* the evidence behind one card: the work on this phone that used it (Core's episodes), how each ended, and its trust */
  function evidence(cardId) {
    var c = cards().filter(function (x) { return x.id === cardId; })[0], nodes = [], links = [], rows = [];
    var q = c ? (c.title + " " + (c.problem || "")).slice(0, 400) : String(cardId);
    try { var r = W.MeridianMind && MeridianMind.episodes({ q: q, limit: 40 }); rows = r && r.ok && Array.isArray(r.rows) ? r.rows : []; } catch (e) { rows = []; }
    nodes.push({ id: "card", label: c ? c.title : cardId, color: c ? (ST[c.status] || "#fff") : "#fff", size: 14, info: c ? (c.status + "\n" + (c.problem || "")) : "" });
    var pass = 0, fail = 0, open = 0;
    rows.forEach(function (e, i) {
      var ok = e.reward >= 0.999, bad = e.reward >= 0 && e.reward <= 0.001; if (ok) pass++; else if (bad) fail++; else open++;
      var col = ok ? "#3ddc97" : bad ? "#ff4d6d" : "#ffcf4d", appN = "app:" + e.app;
      if (!nodes.some(function (n) { return n.id === appN; })) { var a = byApp(e.app); nodes.push({ id: appN, label: a ? a.name : e.app, color: a ? a.c : "#9aa4b8", size: 8, info: "work from " + e.app }); links.push({ source: "card", target: appN }); }
      nodes.push({ id: "e" + i, label: (ok ? "pass" : bad ? "fail" : "open") + " · " + String(e.prompt || "").replace(/\s+/g, " ").slice(0, 40), color: col, size: 4.5,
        info: (e.trust || "") + " · " + (e.model || "") + (e.evidence ? "\nevidence: " + e.evidence : "") + "\n" + String(e.prompt || "").slice(0, 300) });
      links.push({ source: appN, target: "e" + i });
    });
    var head = rows.length ? pass + " passed · " + fail + " failed · " + open + " open, on this phone" : "No work on this phone used it yet";
    nodes[0].info = head + "\n" + nodes[0].info;
    return view("Evidence · " + head, { nodes: nodes, links: links }, { legend: [["passed", "#3ddc97"], ["failed", "#ff4d6d"], ["no result yet", "#ffcf4d"]] });
  }
  /* what the family did, in order: the event log, Core's jobs, the episodes; one timeline */
  /* why an app of the family stopped: written by the app itself (Crash.java) from what Android and its own code know */
  function crashes() {
    var out = [];
    try {
      var cd = coreData(), o = cd ? JSON.parse(cd.list("crash") || "{}") : {};
      Object.keys(o).forEach(function (k) { try { var c = JSON.parse(o[k]); if (c && c.at) { c.key = k; out.push(c); } } catch (e) { } });
    } catch (e) { }
    return out.sort(function (a, b) { return b.at - a.at; });
  }
  function crashText(c) { var a = byApp(c.app); return (a ? a.name : c.app) + " " + c.what + "."; }
  /* seen once is seen in all five apps and in Core's Health (Core data health/crashSeen); older than 3 days is not news */
  function crashSeen() {
    var o = st(), shared = 0; try { var cd = coreData(); shared = cd ? Number(cd.get("health", "crashSeen")) || 0 : 0; } catch (e) { }
    return Math.max(o.crashSeen || 0, shared, Date.now() - 3 * 864e5);
  }
  function crashSeenNow(at) {
    var o = st(); if ((o.crashSeen || 0) < at) { o.crashSeen = at; save(o); }
    try { var cd = coreData(); if (cd && (Number(cd.get("health", "crashSeen")) || 0) < at) cd.put("health", "crashSeen", String(at)); } catch (e) { }
    waitCache = null;
  }
  function crashSheet(c) {
    var a = byApp(c.app) || { name: c.app };
    var rows = [["When", new Date(c.at).toLocaleString()], ["What happened", crashText(c)]];
    if (c.android) rows.push(["Android's words", c.android]);
    if (c.visible != null) rows.push(["On screen", c.visible ? "yes, you could see it" : "no, it was in the background"]);
    if (c.pssMB) rows.push(["Memory it used", c.pssMB + " MB"]);
    if (c.freeMB != null && c.totalMB) rows.push(["Phone's free memory then", c.freeMB + " of " + c.totalMB + " MB" + (c.lowMemory ? " (Android: low)" : "")]);
    if (c.priority != null && c.renderer) rows.push(["Page priority when it ended", ["waived (Android may end it first)", "bound", "important"][c.priority] || String(c.priority)]);
    var gw = guardWhy(c); if (gw) rows.push(["Memory guard then", gw.row]);
    var tp = topList(c); if (tp) rows.push(["Who held the memory", tp]);
    if (c.thread) rows.push(["Thread", c.thread]);
    var body = el("div", "mdk-list", '<div class="mdk-kv">' + rows.map(function (r) { return '<div><small>' + esc(r[0]) + '</small><div>' + esc(r[1]) + '</div></div>'; }).join("") + '</div>'
      + (c.stack ? '<small style="opacity:.6">Where in the code</small><pre class="mdk-stack">' + esc(c.stack) + '</pre>' : '')
      + '<button type="button" class="mdk-why" data-why="1">Why did it fail?</button>');
    body.onclick = function (x) { if (x.target.closest("[data-why]")) whyFailed({ app: c.app, family: "crash", what: crashText(c), text: crashText(c) + "\n" + (c.android || "") + "\n" + String(c.stack || "").slice(0, 900), crash: c }); };
    crashSeenNow(c.at);
    waitCache = null; pulse();
    return sheet(a.name + " stopped", body);
  }
  function journalEvents(lines) {
    return (lines || []).map(function (l) {
      var moved = l.from || l.to ? " (" + (l.from || "?") + " → " + (l.to || "?") + ")" : "";
      return { at: Number(l.last || l.at) || 0, app: "core", kind: "journal", failed: l.kind === "failure", family: String(l.subject || ""),
        what: String(l.words || l.subject || "") + moved + (Number(l.count) > 1 ? " · " + l.count + " times" : ""),
        text: String(l.words || "") + "\n" + String(l.subject || "") + moved + "\n" + String(l.detail || "").slice(0, 900) };
    });
  }
  function journalLines() {
    try {
      var d = W.MeridianData; if (!d || typeof d.call !== "function") return [];
      var r = JSON.parse(d.call("journal.find", JSON.stringify({ limit: 200 })) || "null");
      return r && r.ok === true && Array.isArray(r.lines) ? r.lines : [];
    } catch (e) { return []; }
  }
  function recorder() {
    var ev = [];
    crashes().forEach(function (c) { ev.push({ at: c.at, app: c.app, what: crashText(c), kind: "crash", failed: true, family: "crash", text: crashText(c) + "\n" + (c.android || "") + "\n" + String(c.stack || "").slice(0, 900), crash: c }); });
    try { (W.MeridianBus ? MeridianBus.inbox("evr.log") : []).forEach(function (e) { ev.push({ at: e.at, app: e.from, what: (e.data && e.data.what) || "", kind: "event" }); }); } catch (e) { }
    jobs().forEach(function (j) { ev.push({ at: j.at, app: j.app.id, what: (j.kind || "work") + " " + j.state + (j.text ? ": " + j.text : ""), kind: "job", failed: j.state === "failed" || j.state === "error", family: j.kind || "work", text: j.text || "" }); });
    try { var r = W.MeridianMind && MeridianMind.episodes({ since: 0, limit: 200 }); ((r && r.rows) || []).forEach(function (e) { ev.push({ at: e.at, app: e.app, failed: e.reward >= 0 && e.reward <= 0.001, family: e.slot || "work", text: String(e.prompt || "").slice(0, 600) + (e.evidence ? "\n" + e.evidence : ""), what: e.slot + " · " + (e.reward >= 0.999 ? "passed" : e.reward >= 0 && e.reward <= 0.001 ? "failed" : "no result yet") + " · " + String(e.prompt || "").replace(/\s+/g, " ").slice(0, 90), kind: "episode" }); }); } catch (e) { }
    /* Core's Journal (core/ledger, read through Core: journal.find): the Board's changes, restarts, refusals, trends, each
       with how many times it happened; a failure line counts as failed. Read only, on this phone. */
    journalEvents(journalLines()).forEach(function (e) { ev.push(e); });
    ev = ev.filter(function (e) { return e.at; }).sort(function (a, b) { return b.at - a.at; }).slice(0, 200);
    ev.forEach(function (e) {
      if (!e.failed) return;
      var t = String(e.what || "") + " " + String(e.text || ""), port = (t.match(/127\.0\.0\.1:(\d{4})/) || [])[1];
      if (/ConnectException|ECONNREFUSED|Failed to connect|Connection refused/i.test(t)) { e.failed = false; e.offline = "The model" + (port ? " on port " + port : "") + " was not running. Nothing was wrong with the request."; }
      else if (/Loading model|unavailable_error|"code"\s*:\s*503/i.test(t)) { e.failed = false; e.offline = "The model was still loading. A request a little later goes through."; }
    });
    var nFail = ev.filter(function (e) { return e.failed; }).length, appsIn = [];
    ev.forEach(function (e) { if (appsIn.indexOf(e.app) < 0) appsIn.push(e.app); });
    var KIND = { job: "work", event: "event", episode: "result", crash: "stopped", journal: "journal" }, filt = "all";
    function dayOf(t) { var d = new Date(t), n = new Date(), y = new Date(n.getTime() - 86400000); return d.toDateString() === n.toDateString() ? "Today" : d.toDateString() === y.toDateString() ? "Yesterday" : d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }); }
    function when(t) { var s2 = (Date.now() - t) / 1000; return s2 < 60 ? "just now" : s2 < 3600 ? Math.round(s2 / 60) + " min ago" : new Date(t).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }); }
    function paint() {
      var day = "", shown = ev.map(function (e, i) { return [e, i]; }).filter(function (x) { return filt === "all" || (filt === "failed" ? x[0].failed : x[0].app === filt); });
      list.innerHTML = shown.length ? '<div class="mdk-tl">' + shown.map(function (x, k) {
        var e = x[0], i = x[1], a = byApp(e.app) || { name: e.app || "?", c: "#9aa4b8" }, d = dayOf(e.at), h = "";
        if (d !== day) { day = d; h += '<div class="mdk-day">' + esc(d) + '</div>'; }
        return h + '<div class="mdk-ev' + (e.failed ? ' bad' : '') + '" style="--c:' + (e.failed ? "#ff4d6d" : a.c) + ';animation-delay:' + Math.min(400, k * 14) + 'ms">'
          + '<div class="mdk-evh"><b>' + esc(a.name) + '</b><span class="mdk-tag">' + esc(KIND[e.kind] || e.kind) + '</span>' + (e.failed ? '<span class="mdk-tag bad">failed</span>' : '') + (e.offline ? '<span class="mdk-tag off">model offline</span>' : '') + '<small>' + esc(when(e.at)) + '</small></div>'
          + '<div class="mdk-evt">' + esc(e.what) + '</div>' + (e.offline ? '<div class="mdk-evo">' + esc(e.offline) + '</div>' : '')
          + (e.crash ? '<button type="button" class="mdk-why" data-crash="' + i + '">What happened</button>' : '')
          + (e.failed ? '<button type="button" class="mdk-why" data-why="' + i + '">Why did it fail?</button>' : '') + '</div>';
      }).join("") + '</div>' : '<p style="opacity:.65;margin:14px 4px">' + (filt === "failed" ? "Nothing failed. Every step went through." : "Nothing here for this filter.") + '</p>';
      bar.querySelectorAll("[data-f]").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-f") === filt); });
    }
    if (!ev.length) return sheet("Flight recorder", el("div", "mdk-list", '<p style="opacity:.65;margin:14px 4px">Nothing recorded yet. Work, events and results from every app land here as they happen.</p>'));
    var body = el("div", "", '<div class="mdk-fbar">' + [["all", "All · " + ev.length]].concat(nFail ? [["failed", "Failed · " + nFail]] : [])
      .concat(appsIn.length > 1 ? appsIn.map(function (a) { var x = byApp(a); return [a, x ? x.name : a]; }) : [])
      .map(function (f) { return '<button type="button" data-f="' + esc(f[0]) + '"' + (f[0] === "failed" ? ' class="bad"' : '') + '>' + esc(f[1]) + '</button>'; }).join("") + '</div><div class="mdk-list"></div>');
    var bar = body.querySelector(".mdk-fbar"), list = body.querySelector(".mdk-list");
    bar.onclick = function (x) { var f = x.target.closest("[data-f]"); if (f) { vibe(4); filt = f.getAttribute("data-f"); paint(); list.scrollTop = 0; } };
    list.onclick = function (x) {
      var d = x.target.closest("[data-crash]"); if (d) { crashSheet(ev[+d.getAttribute("data-crash")].crash); return; }
      var w = x.target.closest("[data-why]"); if (w) whyFailed(ev[+w.getAttribute("data-why")]);
    };
    paint();
    return sheet("Flight recorder · " + ev.length + " steps", body);
  }
  /* 3.0.00 Why it failed: Core's Reasoner (no model) on the failed step: the most likely explanations, how sure, and the
     one check that tells them apart; plus the cards that may help. Core decides; the Deck only asks and shows. */
  function reasonAsk(c) {
    try { if (W.MeridianMind && MeridianMind.reason) return MeridianMind.reason(c); } catch (e) { }
    try { var d = W.MeridianData; if (d && typeof d.mind === "function") return JSON.parse(d.mind("reason", JSON.stringify(Object.assign({ op: "solve" }, c))) || "null"); } catch (e) { }
    return null;
  }
  /* 3.0.16: a page Android ended (its renderer killed, not crashed) or an app ended for memory is not a code error: no
     guess from the Reasoner (it matched unrelated cases such as a Python SyntaxError), the facts Android gave instead */
  function systemEnded(c) { return !!c && (c.renderer === "killed" || /ended by Android because the phone was low on memory|stopped by Android \(the WebView/.test(String(c.what || ""))); }
  /* 3.0.30 what Core's Memory Governor knew when the page ended (record "guard", MemoryGovernor.forRecord()): which reading
     put it above normal, with the limits, so the explanation names the real cause instead of the general rule */
  function guardWhy(c) {
    var g = c && c.guard; if (!g || typeof g !== "object" || g.valid === false) return null;
    var st = String(g.state || "").toLowerCase(), mb = Number(g.pssMB), pct = Number(g.availPct);
    if (g.by === "core") return { st: st, row: st + ": Core held " + mb + " MB (low from " + g.coreLowMB + " MB, critical from " + g.coreCriticalMB + " MB)",
      cause: "Core itself held " + mb + " MB, past its own limit (low from " + g.coreLowMB + " MB, critical from " + g.coreCriticalMB + " MB)",
      help: "Core's own page is what grew. Motion level Mid or Low keeps its drawing smaller; a page Core is not showing drops its pictures by itself. If Core passes " + g.coreLowMB + " MB again in ordinary use, its Flight recorder keeps every case with these numbers." };
    if (g.by === "phone") return { st: st, row: st + ": the phone had " + pct + "% free (low below " + g.lowPct + "%, critical below " + g.criticalPct + "%)",
      cause: "the phone had only " + pct + "% of its memory free (low below " + g.lowPct + "%, critical below " + g.criticalPct + "%)",
      help: "Fewer models loaded at once (each takes its size in memory), or the other family apps closed while a big model runs." };
    if (g.by === "android") return { st: st, row: st + ": Android had asked apps to free memory",
      cause: "Android had just asked apps to free memory (" + String(g.reason || "").slice(0, 80) + ")",
      help: "Something else on the phone needed memory: fewer models loaded at once, or other apps closed." };
    return { st: "normal", row: "normal: " + (g.availMB >= 0 ? g.availMB + " of " + g.totalMB + " MB free, " : "") + "Core " + mb + " MB", normal: true };
  }
  /* 3.0.30 Android's own per-process list (dumpsys meminfo through Core's helper, read when the guard left normal) */
  function topList(c) {
    var g = c && c.guard, t = g && Array.isArray(g.top) ? g.top : [];
    if (!t.length) return "";
    var age = g.topAt && c.at ? Math.max(0, Math.round((c.at - g.topAt) / 60000)) : -1;
    return t.slice(0, 8).map(function (p) { return String(p.name || "?").slice(0, 60) + " " + Math.round(Number(p.mb) || 0) + " MB"; }).join(", ")
      + " (Android's " + (g.topKind || "PSS") + " list" + (age >= 0 ? ", " + (age ? age + " min" : "less than a minute") + " before the page ended" : "") + ")";
  }
  function endedSheet(e) {
    var c = e.crash, a = byApp(c.app) || { name: c.app }, mem = c.freeMB != null && c.totalMB ? c.freeMB + " of " + c.totalMB + " MB were free" + (c.lowMemory ? " and Android itself called memory low" : "") : "";
    var h = '<p class="mdk-p" style="opacity:.75">' + esc(String(e.what || "").slice(0, 300)) + '</p>'
      + '<div class="mdk-sec">What happened</div><p class="mdk-p">Android ended ' + esc(a.name) + '\'s page to get memory back for other apps (the page runs in its own process, the WebView renderer). It did not crash: nothing in the page\'s code failed' + (mem ? '. At that moment ' + esc(mem) : '') + '.</p>'
      + '<div class="mdk-sec">Why this page went first</div><p class="mdk-p">' + esc(firstWhy(c, a)) + '</p>'
      + (topList(c) ? '<div class="mdk-sec">Who held the memory</div><p class="mdk-p">' + esc(topList(c)) + '</p>' : '')
      + '<div class="mdk-sec">What Meridian does about it</div><p class="mdk-p">Core\'s Memory Governor watches the phone\'s memory and Core\'s own (Core › tlm.mem). Core\'s page is kept as important as Core itself at every level: Meridian is never offered to Android first. Above normal, the pages drop what they can rebuild (pictures off screen, idle drawings), and Core reads which processes hold the memory. If Android still ends the page, Core brings it back by itself (at most twice in two minutes, then Safe Mode).</p>'
      + '<div class="mdk-sec">What helps</div><p class="mdk-p">' + esc((guardWhy(c) || {}).help || "Fewer models loaded at once (each takes its size in memory), the other family apps closed while a big model runs, or Motion level Mid or Low.") + '</p>';
    return sheet("Why it stopped", el("div", "mdk-list", h));
  }
  function firstWhy(c, a) {
    var g = guardWhy(c), waived = c.priority === 0;
    if (g && !g.normal) return (waived ? a.name + " had let Android end its page first (older rule): its memory guard was at " + g.st + " because " : a.name + " kept its page as important as itself; Android ended it anyway. Its memory guard was at " + g.st + " because ") + g.cause + ".";
    if (g && g.normal) return a.name + "'s memory guard was at normal" + (waived ? ", yet the page's priority was waived; this record does not show why the two differ" : ", so the page was as important as " + a.name + " itself") + "; Android ended it because the phone needed the memory.";
    return "This record has no reading of the memory guard (it is from before 3.0.30, or from an app that has none), so why the page was let go first is not known." + (waived ? " Its priority was waived: Android was allowed to end it first." : "");
  }
  function whyFailed(e) {
    if (!e) return null;
    if (systemEnded(e.crash)) return endedSheet(e);
    var text = String(e.text || e.what || "").slice(0, 2000), r = reasonAsk({ family: String(e.family || "work").slice(0, 64), text: text }) || {};
    var top = Array.isArray(r.top) ? r.top : [], C = W.MeridianCards, help = [];
    try { if (C && hasKnowledge()) help = C.find(text, 3); } catch (x) { }
    var h = '<p class="mdk-p" style="opacity:.75">' + esc(String(e.what || "").slice(0, 300)) + '</p>';
    if (r.off) h += '<p class="mdk-p">Core\'s Reasoner is switched off (Core › Helpers).</p>';
    else if (!top.length) h += '<p class="mdk-p">' + (r.ok === false || !r.status ? "Core did not answer: is Meridian Core running?" : "Nothing on this phone explains it yet. When it is fixed, the fix teaches the Reasoner.") + '</p>';
    else h += '<div class="mdk-sec">Most likely</div>' + top.slice(0, 3).map(function (t) {
      var what = Array.isArray(t.what) ? t.what.join(", ") : String(t.what || "");
      return '<div class="mdk-qa"><b>' + esc(what || t.kind) + ' <span class="mdk-pct">' + Math.round((t.p || 0) * 100) + '%</span></b><div>' + esc(t.why || "") + '</div>' + (t.check ? '<small>Check: ' + esc(t.check) + '</small>' : '') + '</div>';
    }).join("") + (r.next ? '<div class="mdk-sec">The check that tells them apart</div><p class="mdk-p">' + esc(r.next.id + (r.next.component ? " (" + r.next.component + ")" : "")) + '</p>' : '');
    if (help.length) h += '<div class="mdk-sec">Cards that may help</div>' + help.map(function (c) { return '<div class="mdk-row" role="button" tabindex="0" data-c="' + esc(c.id) + '"><span class="mdk-ic" style="background:' + (ST[c.status] || "#9aa4b8") + '">✦</span><span class="mdk-t">' + esc(c.title || c.id) + '<small>' + esc(word(c.status)) + '</small></span><span class="mdk-chev">›</span></div>'; }).join("");
    var body = el("div", "mdk-list", h), sh = sheet("Why it failed", body);
    body.onclick = function (x) { var r2 = x.target.closest("[data-c]"); if (r2) cardSheet(r2.getAttribute("data-c")); };
    return sh;
  }

  /* 3.0.00 A card from any text: select text anywhere in an app with the knowledge (an answer, an error, a log) and a chip
     offers to make a new card from it or to correct the card it is about. Nothing is saved until the form is saved. */
  var selChip = null, selText = "", selT = 0;
  function selectionWatch() {
    D.addEventListener("selectionchange", function () {
      clearTimeout(selT);
      selT = setTimeout(function () {
        var sel = W.getSelection ? W.getSelection() : null, t = sel ? String(sel).trim() : "";
        var inDeck = sel && sel.anchorNode && sel.anchorNode.parentElement && sel.anchorNode.parentElement.closest(".mdk-veil,.mdk-gv,#mdk-orb,input,textarea");
        if (!hasKnowledge() || t.length < 12 || inDeck) { if (selChip) { selChip.remove(); selChip = null; } return; }
        selText = t.slice(0, 2000);
        if (!selChip) {
          selChip = el("div", "mdk-selchip", '<button type="button" data-s="new">✦ Make a card</button><button type="button" data-s="fix">✎ Correct a card</button>');
          selChip.addEventListener("mousedown", function (x) { x.preventDefault(); });
          selChip.onclick = function (x) { var b = x.target.closest("[data-s]"); if (!b) return; var k = b.getAttribute("data-s"); selChip.remove(); selChip = null; if (k === "new") cardFromText(selText); else correctFromText(selText); };
          D.documentElement.appendChild(selChip);
        }
        try { var rc = sel.getRangeAt(0).getBoundingClientRect(); selChip.style.top = Math.max(8, Math.min(W.innerHeight - 60, rc.bottom + 10)) + "px"; } catch (x) { selChip.style.top = "40%"; }
      }, 260);
    });
  }
  function cardFromText(t) {
    var C = W.MeridianCards; if (!C) return null;
    var found = C.find(t, 1)[0], b = found ? C.branchOf(found) : null, first = t.split(/\n/)[0].slice(0, 110);
    return form("New card" + (b ? " · " + b.name : ""), [{ label: "Title, or the question it answers", value: first }, { label: "Answer", textarea: true, rows: 5, value: t }, { label: "Source link (optional)", type: "url", ph: "https://…" }],
      function (v) { return C.add(b ? b.id : "", v[0], v[1], v[2]); });
  }
  function correctFromText(t) {
    var C = W.MeridianCards; if (!C) return null;
    var found = C.find(t, 8);
    var body = el("div", "mdk-list", found.length ? '<p class="mdk-p" style="opacity:.7">Which card is it about?</p>' + found.map(function (c) { return '<div class="mdk-row" role="button" tabindex="0" data-c="' + esc(c.id) + '"><span class="mdk-ic" style="background:' + (ST[c.status] || "#9aa4b8") + '">✎</span><span class="mdk-t">' + esc(c.title || c.id) + '<small>' + esc(word(c.status)) + '</small></span><span class="mdk-chev">›</span></div>'; }).join("") : '<p class="mdk-p">No card is about this text. Make a new card from it instead.</p>');
    var sh = sheet("Correct a card", body);
    body.onclick = function (x) {
      var r = x.target.closest("[data-c]"); if (!r) return; var id = r.getAttribute("data-c"), c = C.card(id);
      form("Correct · " + (c.title || id), [{ label: "What is wrong, or what is right", textarea: true, rows: 5, value: t }, { label: "Source link (optional)", type: "url", ph: "https://…" }],
        function (v) { var res = C.correct(id, v[0], v[1]); res.then = function () { cardSheet(id); }; return res; });
    };
    return sh;
  }

  /* the knowledge is here when this app has the card layer and a pack (from Core's mirror) */
  function hasKnowledge() { return !!W.MeridianCards && cards().length > 0; }

  /* ---------------------------------------------------------------- the daily merge (3.0.00) */
  /* Once a day, in whichever app opens first: if nothing new came into the learned library since the last pass, nothing
     happens. Otherwise pairs that are clearly the same knowledge (score 0.92 or more) are merged by themselves, each one
     kept for Undo (MeridianLearn.restore puts both cards back as they were), and the pairs that only look alike wait for
     the owner: a gold badge on the orb and "Waiting for you" at the top of the Command deck. The owner's own card edits
     (corrections, Q&A) are never merged by themselves, and a pair the owner kept apart is not asked again. */
  var DAILY = "meridian-daily", DAY = 24 * 3600 * 1000, AUTO = 0.92, LOOK = 0.75, waitCache = null, waitAt = 0;
  function dstate() { try { return JSON.parse(localStorage.getItem(DAILY) || "{}") || {}; } catch (e) { return {}; } }
  function dsave(o) { try { localStorage.setItem(DAILY, JSON.stringify(o)); } catch (e) { } }
  function learnSig() { var l = W.MeridianLearn; if (!l) return ""; var cs = l.all(), m = 0; cs.forEach(function (c) { m = Math.max(m, c.upd || 0); }); return cs.length + ":" + m; }
  function byIdL(id) { return (W.MeridianLearn ? MeridianLearn.all() : []).filter(function (c) { return c.id === id; })[0] || null; }
  function pairs() {
    var l = W.MeridianLearn; if (!l || !l.duplicates) return [];
    try { return l.duplicates(LOOK).filter(function (p) { var a = byIdL(p.a), b = byIdL(p.b); return a && b && !a.target && !b.target; }); } catch (e) { return []; }
  }
  function daily(force) {
    var l = W.MeridianLearn; if (!l || !l.merge) return null;
    var st0 = dstate(), now = Date.now(), sig = learnSig();
    if (!force && st0.at && now - st0.at < DAY) return null;
    if (!force && st0.sig === sig) { st0.at = now; dsave(st0); return { merged: 0, waiting: st0.waiting || 0, quiet: true }; }
    var merged = [], today = new Date(now).toDateString();
    pairs().forEach(function (p) {
      if (p.score < AUTO) return;
      var a = byIdL(p.a), b = byIdL(p.b); if (!a || !b || a.deleted || b.deleted) return;
      var snap = [JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b))];
      if (l.merge(a.id, b.id)) merged.push({ a: a.id, b: b.id, titles: [a.title, b.title], score: p.score, snap: snap, at: now });
    });
    var log = (st0.day === today ? st0.log || [] : []).concat(merged).slice(-60);
    var wait = pairs().filter(function (p) { return p.score < AUTO; }).length;
    dsave({ at: now, sig: learnSig(), day: today, log: log, waiting: wait });
    waitCache = null;
    return { merged: merged.length, waiting: wait };
  }
  function waiting() {
    /* what the last pass found (comparing every pair is work for once a day, not for the orb's 4-second look) */
    var now = Date.now(); if (waitCache && now - waitAt < 15000) return waitCache;
    var st0 = dstate(), today = new Date(now).toDateString();
    var nc = 0; try { var seenC = crashSeen(); crashes().forEach(function (c) { if (c.at > seenC) nc++; }); } catch (e) { }
    waitCache = { count: (st0.waiting || 0) + nc, pairs: st0.waiting || 0, merged: st0.day === today ? (st0.log || []).filter(function (x) { return !x.undone; }) : [] };
    waitAt = now; return waitCache;
  }
  function review() {
    var l = W.MeridianLearn, ps = pairs().filter(function (p) { return p.score < AUTO; });
    /* the count on the deck is the daily pass's; what is really there now is this list: the count follows it at once */
    var d0 = dstate(); if ((d0.waiting || 0) !== ps.length) { d0.waiting = ps.length; dsave(d0); waitCache = null; setTimeout(pulse, 0); }
    var body = el("div", "mdk-list", ps.length ? ps.map(function (p, i) {
      return '<div class="mdk-qa"><b>' + esc(p.titles[0]) + '</b><div style="opacity:.75">' + esc(p.titles[1]) + '</div><small>' + Math.round(p.score * 100) + '% alike</small>'
        + '<div class="mdk-acts"><button type="button" data-m="' + i + '">Merge</button><button type="button" data-k="' + i + '">Keep both</button></div></div>';
    }).join("") : '<p style="opacity:.65;margin:14px 4px">Nothing waits for you. New look-alikes show here once a day.</p>');
    var sh = sheet("Similar cards · " + ps.length, body);
    body.onclick = function (e) {
      var m = e.target.closest("[data-m]"), k = e.target.closest("[data-k]"), p = ps[+((m || k || {}).getAttribute ? (m || k).getAttribute(m ? "data-m" : "data-k") : -1)];
      if (!p) return;
      if (m) { l.merge(p.a, p.b); toast("Merged"); } else { l.keepBoth(p.a, p.b); toast("Kept both · not asked again"); }
      var o = dstate(); o.waiting = Math.max(0, (o.waiting || 0) - 1); o.sig = learnSig(); dsave(o);
      waitCache = null; pulse(); review();
    };
    return sh;
  }
  function mergedSheet() {
    var st0 = dstate(), log = (st0.log || []);
    var body = el("div", "mdk-list", log.filter(function (x) { return !x.undone; }).map(function (x) {
      var i = log.indexOf(x);
      return '<div class="mdk-qa"><b>' + esc(x.titles[0]) + '</b><div style="opacity:.75">+ ' + esc(x.titles[1]) + '</div><small>' + Math.round(x.score * 100) + '% alike · ' + new Date(x.at).toLocaleTimeString() + '</small>'
        + '<div class="mdk-acts"><button type="button" data-u="' + i + '">↺ Undo</button></div></div>';
    }).join("") || '<p style="opacity:.65;margin:14px 4px">Nothing was merged today.</p>');
    var sh = sheet("Merged by themselves today", body);
    body.onclick = function (e) {
      var u = e.target.closest("[data-u]"); if (!u) return;
      var o = dstate(), x = (o.log || [])[+u.getAttribute("data-u")]; if (!x || !W.MeridianLearn || !MeridianLearn.restore) return;
      MeridianLearn.restore(x.snap); x.undone = true; o.sig = learnSig(); dsave(o); waitCache = null;
      try { MeridianLearn.keepBoth(x.a, x.b); } catch (e2) { }
      toast("Both cards are back · not merged again"); pulse(); mergedSheet();
    };
    return sh;
  }

  /* ---------------------------------------------------------------- Pulse: the suite watching itself and the world */
  /* A full-screen glass view in tabs. Every number comes from meridian-pulse.js (Core's record, the Mind's arms, Core's
     telemetry); nothing here measures or stores by itself. Drawn as SVG (rings, sparklines, bars), moved only by transform
     and opacity, so it stays at the screen's refresh rate; Motion off keeps it still. */
  var PTABS = [["morning", "Morning"], ["knowledge", "Knowledge"], ["models", "Models"], ["adapters", "Adapters"], ["radar", "Radar"], ["upgrades", "Upgrades"]];
  function spark(vals, w, h, col) {
    var pts = vals.map(function (v, i) { return v == null ? null : [i / Math.max(1, vals.length - 1) * w, h - 3 - v * (h - 6)]; }).filter(Boolean);
    if (pts.length < 2) return '<svg class="pv-spark" viewBox="0 0 ' + w + ' ' + h + '"><line x1="0" y1="' + (h - 3) + '" x2="' + w + '" y2="' + (h - 3) + '" stroke="var(--mdk-line)" stroke-dasharray="3 4"/></svg>';
    var d = pts.map(function (p, i) { return (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1); }).join(" ");
    return '<svg class="pv-spark" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none"><defs><linearGradient id="pvg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="' + col + '" stop-opacity=".35"/><stop offset="1" stop-color="' + col + '" stop-opacity="0"/></linearGradient></defs>'
      + '<path d="' + d + ' L' + w + ' ' + h + ' L0 ' + h + 'Z" fill="url(#pvg)"/><path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }
  function ring(frac, col, label, sub) {
    var r = 30, c = 2 * Math.PI * r, f = Math.max(0, Math.min(1, frac || 0));
    return '<div class="pv-ring"><svg viewBox="0 0 76 76"><circle cx="38" cy="38" r="' + r + '" fill="none" stroke="var(--mdk-line)" stroke-width="7"/>'
      + '<circle cx="38" cy="38" r="' + r + '" fill="none" stroke="' + col + '" stroke-width="7" stroke-linecap="round" stroke-dasharray="' + (c * f).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 38 38)"/></svg>'
      + '<b>' + esc(label) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</div>';
  }
  function num(n) { return n == null ? "—" : n >= 10000 ? (n / 1000).toFixed(1) + "k" : String(n); }
  function signed(n) { return n == null ? "" : n > 0 ? "+" + n : n < 0 ? String(n) : "±0"; }
  function ago2(t) { if (!t) return ""; var s2 = Math.max(0, (Date.now() - t) / 1000); return s2 < 3600 ? Math.round(s2 / 60) + " min" : s2 < 86400 ? Math.round(s2 / 3600) + " h" : Math.round(s2 / 86400) + " d"; }
  function goTo(g) {
    if (!g) return;
    if (g.app) { var a = byApp(g.app); if (a && a.id !== APP) { closePulse(); openApp(a); } else toast("You are in " + ME.name); }
    else if (g.tree) { closePulse(); knowledgeMap(g.tree); }
    else if (g.tray) { closePulse(); tray(); }
    else if (g.url) { try { W.open(g.url, "_blank"); } catch (e) { } }
  }
  var pvEl = null;
  function closePulse() { if (pvEl && pvEl._mdkClose) pvEl._mdkClose(); }
  function pulseView(tab) {
    style();
    var P = W.MeridianPulse; if (!P) return null;
    closePulse();
    var v = el("div", "mdk-gv mdk-pv"); v.setAttribute("role", "dialog"); v.setAttribute("aria-label", "Pulse");
    var knows = hasKnowledge(), tabs = PTABS.filter(function (t) { return knows || (t[0] !== "knowledge"); });
    v.innerHTML = '<div class="pv-top"><div><b>Pulse</b><small>' + esc(ME.name + " · " + new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })) + '</small></div><div class="pv-tr"><button type="button" class="mdk-ph" aria-label="Phone">' + phoneChips(phoneNow()) + '</button><button type="button" class="mdk-x pv-x">Close</button></div></div>'
      + '<div class="pv-tabs" role="tablist">' + tabs.map(function (t) { return '<button type="button" role="tab" data-pt="' + t[0] + '">' + esc(t[1]) + '</button>'; }).join("") + '</div><div class="pv-body"></div>';
    D.body.appendChild(v); pvEl = v;
    function shut() { v.remove(); if (pvEl === v) pvEl = null; phoneWatch(); D.removeEventListener("keydown", k3, true); W.removeEventListener("meridian-radar", onRadar); }
    function k3(e) { if (e.key === "Escape") { e.preventDefault(); shutBack(v, shut)(); } }
    function onRadar() { if (cur === "radar" || cur === "morning") show(cur); }
    v._mdkClose = shut; D.addEventListener("keydown", k3, true); W.addEventListener("meridian-radar", onRadar);
    v.querySelector(".pv-x").onclick = shutBack(v, shut);
    v.querySelector(".mdk-ph").onclick = function () { show("morning"); };
    var body = v.querySelector(".pv-body"), cur = "";
    function show(t) {
      cur = t; v.querySelectorAll("[data-pt]").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-pt") === t); b.setAttribute("aria-selected", b.getAttribute("data-pt") === t); });
      body.innerHTML = '<div class="pv-page">' + (PAGES[t] ? PAGES[t](P, knows) : "") + '</div>';
      if (t === "radar") P.radarSeen();
      if (t === "morning" && P.briefSeen) {
        var b0 = P.brief ? P.brief() : null;
        /* the first look of the day: with Speak answers on, she reads the brief */
        if (b0 && b0.due && voiceOk() && MeridianVoice.speaks()) MeridianVoice.say((new Date().getHours() < 12 ? "Good morning. " : "") + b0.lines.map(function (x) { return x.text; }).join(" "));
        P.briefSeen(); bdAt = 0; pulse();
      }
    }
    v.querySelector(".pv-tabs").onclick = function (e) { var b = e.target.closest("[data-pt]"); if (b) { vibe(6); show(b.getAttribute("data-pt")); } };
    body.onclick = function (e) {
      if (e.target.closest("[data-read]")) {
        /* Read it to me: Aurora reads the brief (Core speaks it). What went wrong is said on screen, never nothing */
        try {
          var br2 = P.brief(), rr = MeridianVoice.say((new Date().getHours() < 12 ? "Good morning. " : "") + br2.lines.map(function (x) { return x.text; }).join(" "));
          if (!rr || rr.ok === false) toast("Aurora could not read it: " + ((rr && rr.why) || "Meridian Core did not answer. Open Core once, then try again."));
          else { toast("Aurora is reading the brief."); setTimeout(function () { var w = MeridianVoice.sayWhy ? MeridianVoice.sayWhy() : ""; if (w) toast("Aurora stopped: " + w); }, 2500); }
        } catch (x) { toast("Aurora could not read it: " + (x && x.message || x)); }
        return;
      }
      var g = e.target.closest("[data-go]"); if (g) { try { goTo(JSON.parse(g.getAttribute("data-go"))); } catch (x) { } return; }
      var t = e.target.closest("[data-tab]"); if (t) show(t.getAttribute("data-tab"));
      var r = e.target.closest("[data-radar-now]"); if (r) { try { if (W.MeridianStudio && MeridianStudio.radar) { MeridianStudio.radar("now"); toast("Radar is reading its sources…"); } else { goTo({ app: "nullcloud" }); } } catch (x) { } }
    };
    show(tab || "morning");
    return { el: v };
  }
  function goAttr(g) { return g ? " data-go='" + esc(JSON.stringify(g)) + "'" : ""; }
  function adviceCard(a) {
    var K = { knowledge: "#5ab8ff", adapters: "#b48cff", models: ME.c, radar: "#ffcf4d", phone: "#ff6b81" };
    return '<div class="pv-adv" style="--c:' + (K[a.kind] || ME.c) + '"><i></i><div><b>' + esc(a.title) + '</b><p>' + esc(a.why) + '</p>'
      + (a.go ? '<button type="button" class="pv-go"' + goAttr(a.go) + '>' + esc(a.go.label || "Go") + ' ›</button>' : '') + '</div></div>';
  }
  function radarRow(r) {
    return '<a class="pv-news" href="' + esc(r.url) + '" target="_blank" rel="noopener"><span class="pv-src">' + esc(r.src || "Radar") + (r.isNew ? ' <em>new</em>' : '') + '</span>'
      + '<b>' + esc(r.title) + '</b><small>' + esc((r.branch ? r.branch.name + " · " : "") + ago2(r.at) + (r.stack ? " · your stack" : "")) + '</small></a>';
  }
  var PAGES = {
    morning: function (P, knows) {
      var m = P.morning(), g = m.growth, w = waiting(), br = P.brief ? P.brief() : { lines: [] }, h = "", hr = new Date().getHours();
      h += '<div class="pv-brief"><b>' + (hr < 5 ? "Tonight" : hr < 12 ? "Good morning" : hr < 18 ? "Today" : "This evening") + '</b>'
        + (voiceOk() && br.lines.length ? '<button type="button" class="pv-read" data-read="1">▶ Read it to me</button>' : '')
        + (br.lines.length ? br.lines.map(function (x) { return '<button type="button" class="pv-bl pv-' + x.kind + '" data-tab="' + x.tab + '">' + esc(x.text) + '</button>'; }).join("") : '<p>Nothing changed since yesterday.</p>') + '</div>';
      h += '<div class="pv-bento">';
      if (knows && g) {
        var k = g.now, cov = k.cards ? k.qaAny / k.cards : 0;
        h += '<div class="pv-card pv-wide" data-tab="knowledge"><div class="pv-k"><span>Knowledge</span><b>' + num(k.cards) + '</b><small>cards · ' + num((k.by || {}).proven || 0) + ' tested, works</small></div>'
          + '<div class="pv-delta"><span>' + esc(signed(g.day && g.day.learned)) + ' learned today</span><span>' + esc(signed(g.week && g.week.qa3)) + ' fully answered this week</span></div>'
          + ring(cov, ME.c, Math.round(cov * 100) + "%", "with questions") + '</div>';
      }
      h += '<div class="pv-card" data-tab="upgrades"><div class="pv-k"><span>Upgrades</span><b>' + m.advice.length + '</b><small>' + (m.advice[0] ? esc(m.advice[0].title) : "nothing to do now") + '</small></div></div>';
      if (w.pairs || w.merged.length) h += '<div class="pv-card pv-gold"><div class="pv-k"><span>Waiting for you</span><b>' + (w.pairs + w.merged.length) + '</b><small>similar cards and today\'s merges: in the Command deck</small></div></div>';
      h += '</div>';
      h += '<h3 class="pv-h">Radar this morning</h3>' + (m.radar.length ? m.radar.slice(0, 3).map(radarRow).join("") : '<p class="pv-empty">No news yet. NullCloud reads its sources every morning' + (m.radarState && m.radarState.offline ? ": the internet is switched off." : ".") + '</p>');
      if (m.advice.length) h += '<h3 class="pv-h">What to do next</h3>' + m.advice.slice(0, 3).map(adviceCard).join("");
      return h;
    },
    knowledge: function (P) {
      var g = P.growth(); if (!g) return '<p class="pv-empty">The knowledge is in Meridian Core. It shows here as soon as Core is running.</p>';
      var k = g.now, by = k.by || {}, hist = P.history(30), total = k.cards || 1, h = '';
      var rows = [["proven", WORD.proven], ["verified", WORD.verified], ["inbox", WORD.inbox], ["method", WORD.method]];
      h += '<div class="pv-bento"><div class="pv-card pv-wide"><div class="pv-k"><span>Cards</span><b>' + num(k.cards) + '</b><small>' + num(k.learned) + ' learned on this phone · ' + num(k.corrections) + ' corrected by you</small></div>'
        + spark(hist.map(function (x) { return x.cards; }).map(function (v, i, a) { var mn = Math.min.apply(null, a), mx = Math.max.apply(null, a); return mx > mn ? (v - mn) / (mx - mn) : 0.5; }), 220, 56, ME.c) + '</div>'
        + '<div class="pv-card">' + ring(k.qa3 / total, "#3ddc97", Math.round(k.qa3 / total * 100) + "%", "3 questions answered") + '</div>'
        + '<div class="pv-card">' + ring((k.provenByWork + k.tested) / Math.max(1, by.proven || 1), "#ffcf4d", num(k.provenByWork + k.tested), "proven by work and by you") + '</div></div>';
      h += '<h3 class="pv-h">Status</h3><div class="pv-bars">' + rows.map(function (r) { var n = by[r[0]] || 0; return '<div class="pv-bar"><span>' + esc(r[1]) + '</span><i><s style="width:' + (n / total * 100).toFixed(1) + '%;background:' + (ST[r[0]] || ME.c) + '"></s></i><b>' + num(n) + '</b></div>'; }).join("") + '</div>';
      if (g.week) h += '<h3 class="pv-h">This week</h3><div class="pv-chips">' + [["learned", "learned"], ["qa3", "fully answered"], ["corrections", "corrected"], ["sourced", "source checked"], ["provenByWork", "proven by work"]].map(function (x) { return '<span>' + esc(signed(g.week[x[0]])) + " " + esc(x[1]) + '</span>'; }).join("") + '</div>';
      var thin = (k.branches || []).filter(function (b) { return b.noQa > 0; }).sort(function (a, b) { return b.noQa - a.noQa; }).slice(0, 6);
      if (thin.length) h += '<h3 class="pv-h">Where questions are missing</h3>' + thin.map(function (b) { return '<button type="button" class="pv-row"' + goAttr({ tree: b.id }) + '><span>' + esc(b.name) + '</span><b>' + b.noQa + ' of ' + b.cards + '</b></button>'; }).join("");
      return h;
    },
    models: function (P) {
      var md = P.models(), ks = Object.keys(md);
      if (!ks.length) return '<p class="pv-empty">No model measured on this phone yet. Run the tests in Chat · Model Lab: every result lands here.</p><button type="button" class="pv-go"' + goAttr({ app: "chat", label: "Open Chat · Model Lab" }) + '>Open Chat · Model Lab ›</button>';
      return ks.map(function (t) {
        var l = md[t], top = l[0].score || 1;
        return '<h3 class="pv-h">' + esc(P.TEST[t] || t) + '</h3><div class="pv-bars">' + l.slice(0, 6).map(function (x, i) {
          return '<div class="pv-bar' + (i ? "" : " lead") + '"><span>' + esc(x.name) + '</span><i><s style="width:' + (x.score / Math.max(top, 0.01) * 100).toFixed(1) + '%"></s></i><b>' + Math.round(x.score * 100) + '%</b></div>';
        }).join("") + '</div>';
      }).join("");
    },
    adapters: function (P) {
      P.fold(); var ad = P.adapters();
      if (!ad.length) return '<p class="pv-empty">No adapter has worked yet. When an app uses one, its days show here, kept in Core.</p>';
      return ad.map(function (s) {
        var col = s.rate7 == null ? "#9aa4b8" : s.rate7 >= 0.8 ? "#3ddc97" : s.rate7 >= 0.6 ? "#ffcf4d" : "#ff6b81";
        return '<div class="pv-ad"><div><b>' + esc(s.slot) + '</b><small>' + s.used7 + ' uses · ' + (s.pass7 + s.fail7) + ' jobs in 7 days' + (s.missing7 ? ' · missing ' + s.missing7 + '×' : '') + '</small>'
          + (s.errs[0] ? '<p>' + esc(s.errs[0]) + '</p>' : '') + '</div>' + spark(s.series, 120, 36, col) + '<em style="color:' + col + '">' + (s.rate7 == null ? "—" : Math.round(s.rate7 * 100) + "%") + '</em></div>';
      }).join("") + '<button type="button" class="pv-go"' + goAttr({ app: "chat", label: "Open Chat · Adapters" }) + '>Every detail in Chat · Adapters ›</button>';
    },
    radar: function (P) {
      var r = P.radar(40), st = P.radarState(), h = '<div class="pv-radar-head"><small>' + (st && st.at ? "Read " + ago2(st.at) + " ago · " + (st.added || 0) + " new" + (st.failed && st.failed.length ? " · " + st.failed.length + " sources failed" : "") : "Not read yet") + '</small>'
        + '<button type="button" class="pv-go" data-radar-now="1">' + (W.MeridianStudio && MeridianStudio.radar ? "Read now" : "Read now in NullCloud") + ' ›</button></div>';
      if (st && st.offline) h += '<p class="pv-empty">The internet is switched off, so nothing was read.</p>';
      return h + (r.length ? r.map(radarRow).join("") : '<p class="pv-empty">Nothing yet. NullCloud reads its sources every morning, or now with Read now.</p>');
    },
    upgrades: function (P) {
      var a = P.advice();
      return a.length ? a.map(adviceCard).join("") : '<p class="pv-empty">Nothing to upgrade now: every measure on this phone is fine.</p>';
    }
  };

  /* ---------------------------------------------------------------- Android Back */
  /* Back closes the deck's top layer (a live view, then a sheet) and nothing else. Until 3.0.00 no app's back knew the deck:
     Back went to the screen under it (or left Chat) while the deck stayed half open, and the next tap pressed what was
     under it. Each app's own handler (meridianBack) is kept as it
     is and runs when the deck has nothing open: the deck wraps whatever the app assigns, before or after this file loads. */
  function back() {
    /* the diagram lies over everything, the work steps over the page: Back closes them first, one at a time */
    if (W.MeridianDiagram && W.MeridianDiagram.isOpen && W.MeridianDiagram.isOpen()) return W.MeridianDiagram.back();
    if (W.MeridianSteps && W.MeridianSteps.isOpen && W.MeridianSteps.isOpen()) { W.MeridianSteps.close(); return true; }
    var gv = D.querySelectorAll(".mdk-gv");
    if (gv.length) { var top = gv[gv.length - 1], home = top._mdkHome; if (top._mdkClose) top._mdkClose(); else top.remove(); if (home && !D.querySelector(".mdk-gv") && !veil) open(); return true; }
    if (veil) { var h = veil._mdkHome; close(); if (h) open(); return true; }
    var w = topWindow(); if (w) { w.click(); return true; }
    return false;
  }
  /* any other window that lies on top (Licenses, the Recipe library, Report a problem, Aurora, Voice studio, the phones'
     sheets): its own Close button, or null. No app's Back knew them: until 4.0.8 Back changed the page under an open
     window, or left the app with it still open */
  function topWindow() {
    var l = D.querySelectorAll('[role="dialog"]:not(.pw-win),dialog[open]');   /* a port window (Chat) is part of the page: it stays */
    for (var i = l.length - 1; i >= 0; i--) {
      var e = l[i], r = e.getBoundingClientRect(), cs = W.getComputedStyle(e), b = null;
      if (r.width < 2 || r.height < 2 || cs.visibility === "hidden" || cs.display === "none") continue;
      var bs = e.querySelectorAll("button");
      for (var j = 0; j < bs.length && !b; j++) if (/^(close|done|cancel|not now|back|×|✕)$/i.test((bs[j].getAttribute("aria-label") || bs[j].textContent || "").trim()) && bs[j].getClientRects().length) b = bs[j];
      if (!b) continue;
      var at = D.elementFromPoint(Math.min(W.innerWidth - 2, Math.max(1, r.left + r.width / 2)), Math.min(W.innerHeight - 2, Math.max(1, r.top + Math.min(r.height / 2, 60))));
      if (at && e.contains(at)) return b;
    }
    return null;
  }
  /* what a tile of the Command deck opened (its top layer) knows where Back goes: to the Command deck, as on any phone */
  function fromDeck() {
    var gv = D.querySelectorAll(".mdk-gv"), top = gv.length ? gv[gv.length - 1] : veil;
    if (top) top._mdkHome = true;
  }
  function hookBack(name, yes, no) {
    var inner = W[name];
    try {
      Object.defineProperty(W, name, { configurable: true, enumerable: true,
        get: function () { return function () { if (back()) return yes; return typeof inner === "function" ? inner.apply(this, arguments) : no; }; },
        set: function (f) { inner = f; } });
    } catch (e) { }
  }
  hookBack("meridianBack", "true", "false");

  /* Android 13+'s predictive back (front/shell BackGesture): the page says whether Back has something to do here (a deck
     layer, or what the app's own meridianCanBack names: an open sheet, a screen below the first). At the first screen it
     says no, so Android shows its own back-to-home preview. Said again after a change on the page, only when it differs. */
  function canBack() {
    if (D.querySelector(".mdk-gv") || veil || topWindow()) return true;
    if ((W.MeridianDiagram && W.MeridianDiagram.isOpen && W.MeridianDiagram.isOpen()) || (W.MeridianSteps && W.MeridianSteps.isOpen && W.MeridianSteps.isOpen())) return true;
    try { return typeof W.meridianCanBack === "function" && !!W.meridianCanBack(); } catch (e) { return false; }
  }
  var backSaid = null, backT = 0;
  function sayBack() {
    backT = 0;
    var B = W.MeridianBackState; if (!B || typeof B.can !== "function") return;
    var c = canBack(); if (c === backSaid) return;
    backSaid = c; try { B.can(c); } catch (e) { }
  }
  function backSoon() { if (!backT) backT = setTimeout(sayBack, 120); }
  function watchBack() {
    if (!D.body) return;
    try { if (W.MutationObserver) new W.MutationObserver(backSoon).observe(D.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] }); } catch (e) { }
    D.addEventListener("click", backSoon, true);
    backSoon();
  }
  if (D.body) watchBack(); else D.addEventListener("DOMContentLoaded", watchBack);

  /* ---------------------------------------------------------------- start */
  /* the Auto feed keeps the app awake like every other run (front/steps keepOn) */
  function leaseWatch() { try { if (W.MeridianSteps && W.MeridianSteps.keepOn) W.MeridianSteps.keepOn(); } catch (e) { } }
  /* 3.0.00 Auralis: what you say to Aurora, as Core's ears heard it (auralis/heard). The page in front shows it live and runs
     the final text as a command; pages in the back ignore it, and nothing said before the page came to the front is run. */
  var heardId = null, heardCap = null;
  function caption(t, force) {
    if (!t && !force && Date.now() < wakeUntil) return;   /* "Aurora is listening…" stays until her time is up or words come */
    if (!t) { if (heardCap) { heardCap.remove(); heardCap = null; } return; }
    if (!heardCap) { heardCap = el("div", "mdk-heard", ""); D.documentElement.appendChild(heardCap); }
    heardCap.textContent = t;
  }
  var wakeSeen = 0, wakeT = 0, wakeUntil = 0;
  /* 3.0.12: Core's microphone on (auralis/state, which Core writes as its ears start and stop): looked at once in 5 s;
     with it off nothing is asked of Core once a second, there is nothing to hear */
  var micAt = 0, micOn = false;
  function micLive(M) {
    var now = Date.now();
    if (now - micAt > 5000) { micAt = now; try { var st = JSON.parse(M.get("auralis", "state") || "null"); micOn = !!(st && st.on); } catch (e) { micOn = false; } }
    return micOn;
  }
  function heardWatch() {
    var M = W.MeridianData, h = null;
    if (!M || !M.get) return;
    /* not in front: no call to Core (twice a second in every app); back in front, the first look takes what was said meanwhile as heard */
    if (D.hidden) { heardId = null; micAt = 0; return; }
    if (!micLive(M)) { heardId = null; caption(""); return; }
    /* 3.0.10: her name heard: she says so on the screen (Core buzzes the phone), so the wake is never silent */
    try { var wk = Number(M.get("auralis", "wake")) || 0; if (wk > wakeSeen) { var fresh = wakeSeen > 0 && Date.now() - wk < 4000; wakeSeen = wk; if (fresh) { wakeUntil = Date.now() + 5000; caption("Aurora is listening…"); clearTimeout(wakeT); wakeT = setTimeout(function () { caption("", true); }, 5000); } } } catch (e) { }
    try { h = JSON.parse(M.get("auralis", "heard") || "null"); } catch (e) { return; }
    if (!h) return;
    /* in the back, or the first look: what is final now was not said to this page; a sentence still being said can be */
    if (D.hidden || (D.hasFocus && !D.hasFocus())) { heardId = h.final ? h.id : null; caption(""); return; }
    if (heardId === null) { heardId = h.final ? h.id : -1; if (h.final) return; }
    /* the microphone button is waiting for this sentence: it runs it itself */
    if (W.MeridianVoice && MeridianVoice.busy && MeridianVoice.busy()) { if (h.final) heardId = h.id; caption(""); return; }
    if (!h.final) { if (h.addressed && Date.now() - h.at < 4000) caption("… " + h.text); return; }
    if (h.id === heardId && h.final) { caption(""); return; }
    heardId = h.id; caption("");
    /* only what was said to her (her name, the sentence after it, push to talk): Core decides, the page obeys */
    if (h.addressed && h.text && Date.now() - h.at < 8000) { try { if (W.MeridianAurora) MeridianAurora.hear(h.text); else command(h.text, { noAsk: true }); } catch (e) { } }
  }
  /* 3.0.12: f once the page has drawn its first frame and is idle (at most 2 s later): what asks Core waits for the screen */
  function afterPaint(f) {
    var go = function () { if (W.requestIdleCallback) requestIdleCallback(f, { timeout: 2000 }); else setTimeout(f, 200); };
    if (W.requestAnimationFrame) requestAnimationFrame(function () { setTimeout(go, 0); }); else setTimeout(go, 0);
  }
  /* the orb and the keys at once; Core (the orb's count, Core's ears, the tasks, what other apps sent) after the first frame */
  function start() {
    style(); space(); makeOrb();
    D.addEventListener("keydown", function (e) { if ((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "K")) { e.preventDefault(); open(); } });
    selectionWatch();
    afterPaint(withCore);
  }
  function withCore() {
    pulse();
    /* the lease keeps Parallel working after you leave this page, so it runs while hidden */
    W.MeridianClock.every(20, leaseWatch, { name: "deck.lease", hidden: true });
    W.MeridianClock.every(1, heardWatch, { name: "deck.heard" });
    var lw = 0; D.addEventListener("meridian-autofeed", function () { if (Date.now() - lw > 5000) { lw = Date.now(); leaseWatch(); } });
    try { if (W.MeridianBus) APPS.forEach(function (a) { MeridianBus.subscribe("tlm.work." + a.id, pulse); }); } catch (e) { }
    W.MeridianClock.every(4, function () { pulse(); }, { name: "deck.pulse" });
    try { if (W.MeridianBus && MeridianBus.subscribe) MeridianBus.subscribe("cmd." + APP, takeGo); } catch (e) { }
    setTimeout(takeGo, 1200);
    D.addEventListener("visibilitychange", function () { if (!D.hidden) setTimeout(takeGo, 400); });
    /* the daily merge: a moment after the app opens (not while it starts), and again when it comes back after a day */
    setTimeout(function () { try { daily(false); pulse(); } catch (e) { } }, 6000);
    D.addEventListener("visibilitychange", function () { if (!D.hidden) setTimeout(function () { try { if (daily(false)) pulse(); } catch (e) { } }, 1500); });
  }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", start); else start();

  W.MeridianDeck = { _lens: lens, open: open, tray: tray, close: close, back: back, card: cardSheet, branch: branchSheet, tree: knowledgeMap, pulse: pulseView, ask: askChat, go: goPage, why: whyFailed, crash: crashSheet, command: command, cardFromText: cardFromText, correctFromText: correctFromText, find: findCard, pages: pagesSheet, evidence: evidence, recorder: recorder, journal: function () { return journalEvents(journalLines()); }, daily: daily, waiting: waiting, review: review, merged: mergedSheet, graph: graph, flow: flow, flowData: flowData, view: view, jobs: jobs, discover: discover, lift: lift, adopt: adopt, dock: function () { return dock; } };
})(window);
