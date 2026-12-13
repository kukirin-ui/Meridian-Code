/* Meridian Family design layer (2.4.4): one look for Gaming, Parallel, NullCloud and Chat.
   The live scene behind every page stays fully visible: pages have no fill and no blur, only a light rim that travels
   round them; text carries a soft shadow so it reads on any part of the scene.
   Meridian Glass (2.5.2): every window of the family (settings, sheets, menus, drawers, dialogs, popups, toasts) is the same
   glass: a tint over the living scene, blurred, with a lit edge, one radius, one shadow and one scrim behind it.
   One field style, one chip style, one floating tab bar with the same travelling light as the pages.
   Works in dark and light theme; the accent comes from the user's settings. */
(function () {
  'use strict';
  if (window.__mfxDesign) return; window.__mfxDesign = 1;
  var D = document, R = D.documentElement;
  R.classList.add('mfx-q');
  var A = 'var(--mfx-a, var(--accent, var(--x-a, #a78bfa)))';
  var Q = 'html.mfx-q:root body ';
  var LIGHT = function (sel) { return 'html.mfx-q.mfx-light:root body ' + sel + ',html.mfx-q[data-theme="light"]:root body ' + sel; };
  /* a rim of light that travels round its box (pages and the tab bar) */
  var RIM = 'content:"";position:absolute;inset:0;border-radius:inherit;padding:1.2px;pointer-events:none;z-index:3;' +
    'background:conic-gradient(from var(--q-ang),transparent 0 14%,color-mix(in srgb,' + A + ' 90%,#fff) 22%,transparent 34%,transparent 58%,' + A + ' 68%,transparent 80%,transparent);' +
    '-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0);' +
    'animation:qspin 16s steps(240) infinite;opacity:.85';   /* 15 small steps a second: the same slow sweep, a quarter of the repaints of a 60 Hz animation */
  var LINE = 'height:1px;box-shadow:none!important;opacity:1!important;background:linear-gradient(90deg,transparent,#fff,transparent) 22% 0/18% 100% no-repeat,linear-gradient(90deg,transparent,#fff,transparent) 78% 0/18% 100% no-repeat,color-mix(in srgb,' + A + ' 55%,transparent)!important;animation:qlights 7s steps(105) infinite alternate';
  /* framed cells: every tile, icon, file, folder and list card of the family */
  var CELL = '.ico,.tile,.nmtile,.pmst,.nmst,.accordion,details.pmcat,.studio-card,.docrow,.tunecat,details.v16grp,.sugitem,.coregate,.pack,.idea';
  var CARD = '.plate,.hero,.readings>.plate';
  /* fields that draw their own box around an inner input: the inner input stays bare */
  var WRAP = '.x-search,.x-composer,.pmsearch';
  var FIELD = 'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file]):not(:is(' + WRAP + ') *),select:not(:is(' + WRAP + ') *),textarea:not(:is(' + WRAP + ') *)';
  /* Meridian Glass: the windows, by role */
  var GLASS = {
    panel: '.sheet,.setmenu,#v16drawer .v16sheet,.mfam-sheet,.cheatcard,.mf-dlg,.mcc-sheet,.mcs-sheet,#mkb,#g4agent,#mshell-drawer,.g4drawer',
    chat: '.x-sheet,.x-drawer,#xhelp .x-hpop',
    chatScrim: '.x-dim,.x-dim2',
    chip: '.toast,.x-undo',
    scrim: '.mf-veil,.mcc-veil,.mcs-veil,#mshell-veil,.g4scrim,#cheat,#xhelp .x-hdim'
  };
  function all(list, pre) { return list.split(',').map(function (x) { return (pre || Q) + x; }).join(','); }
  function chat(list) { return all(list, 'html.mfx-q[data-family="chat"] '); }
  var css = [
    '@property --q-ang{syntax:"<angle>";inherits:false;initial-value:0deg}',
    '@keyframes qspin{to{--q-ang:360deg}}',
    '@keyframes qsweep{0%{transform:translateX(-120%)}100%{transform:translateX(120%)}}',
    '@keyframes qbreath{0%,100%{opacity:.55}50%{opacity:1}}',
    /* a framed cell breathes: its edge glow swells and settles */
    '@keyframes qglow{0%,100%{box-shadow:inset 0 1px 0 var(--q-shine),0 0 3px -2px ' + A + '}50%{box-shadow:inset 0 1px 0 var(--q-shine),0 0 14px -2px ' + A + '}}',
    /* a section line carries two lights that cross from opposite ends */
    '@keyframes qlights{0%{background-position:0% 0,100% 0,0 0}100%{background-position:100% 0,0% 0,0 0}}',
    'html.mfx-q{--q-edge:rgba(255,255,255,.085);--q-edge2:rgba(255,255,255,.15);--q-shine:rgba(255,255,255,.07);--q-text:#eef1f8;--q-mut:rgba(226,232,245,.66);--q-ink:0 1px 2px rgba(0,0,0,.9),0 0 10px rgba(0,0,0,.6);--q-field:rgba(8,10,16,.55);--q-bar:linear-gradient(180deg,rgba(10,12,20,.62),rgba(6,7,12,.78));--q-bar-sh:rgba(0,0,0,.75);--q-comp:linear-gradient(180deg,rgba(12,14,24,.62),rgba(7,8,14,.8));--q-me:rgba(12,14,24,.6);--q-me2:rgba(8,9,15,.7)}',
    'html.mfx-q.mfx-light,html.mfx-q[data-theme="light"]{--q-edge:rgba(20,24,40,.09);--q-edge2:rgba(20,24,40,.17);--q-shine:rgba(255,255,255,.7);--q-text:#141826;--q-mut:rgba(30,36,56,.66);--q-ink:0 1px 2px rgba(255,255,255,.85);--q-field:rgba(255,255,255,.72);--q-bar:linear-gradient(180deg,rgba(252,252,255,.74),rgba(238,240,248,.86));--q-bar-sh:rgba(20,24,40,.28);--q-comp:linear-gradient(180deg,rgba(252,252,255,.8),rgba(238,240,248,.9));--q-me:rgba(255,255,255,.7);--q-me2:rgba(238,240,248,.8)}',
    /* Meridian Glass tokens: the same in every app and every window */
    'html.mfx-q{--g-fill:linear-gradient(180deg,rgb(20 22 42 / var(--win-g1,.46)),rgb(8 9 20 / var(--win-g2,.58)));--g-blur:blur(20px) saturate(1.6);--g-edge:rgba(255,255,255,.13);--g-hi:rgba(255,255,255,.16);' +
      '--g-shadow:0 28px 70px -24px rgba(0,0,0,.8);--g-r:18px;--g-r-chip:14px;--g-scrim:rgba(4,5,12,.42);--g-inner:rgba(255,255,255,.045)}',
    'html.mfx-q.mfx-light,html.mfx-q[data-theme="light"]{--g-fill:linear-gradient(180deg,rgb(252 252 255 / var(--win-l1,.62)),rgb(238 240 248 / var(--win-l2,.72)));--g-edge:rgba(20,24,40,.12);--g-hi:rgba(255,255,255,.9);' +
      '--g-shadow:0 28px 70px -28px rgba(20,24,40,.35);--g-scrim:rgba(20,24,40,.22);--g-inner:rgba(20,24,40,.04)}',

    /* first frame: the page appears only once this style is in force, so it never opens at another size and jumps */
    'html.mfx-q:not(.mfx-on) body{opacity:0}',
    'html.mfx-q.mfx-on body{transition:opacity .14s ease-out}',

    /* scene */
    'html.mfx-q.mfx-gl body,html.mfx-q.mfx-gl{background:transparent!important}',
    '#mfx-gl{position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:-2;pointer-events:none}',
    Q + '{--frame-c:var(--q-frame);--frame-w:1px;--line:var(--q-edge);--accent-border:var(--q-frame)}',
    'html.mfx-q{--q-frame:color-mix(in srgb,' + A + ' 46%,var(--q-edge2))}',

    /* pages: no fill, no blur, the scene shows through; a rim of light travels round the edge */
    Q + '.win{background:transparent!important;border:0!important;border-radius:var(--g-r)!important;overflow:hidden;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;box-shadow:none!important;isolation:isolate}',
    Q + '.win::after{' + RIM + '}',
    Q + '.winbody{text-shadow:var(--q-ink)}',
    Q + '.winbody .btn,' + Q + '.winbody code,' + Q + '.winbody pre,' + Q + '.winbody input,' + Q + '.winbody textarea,' + Q + '.winbody select{text-shadow:none}',
    /* title: lit text; the header line is a beam of light that fades at both ends */
    Q + '.wintop>b,' + Q + '.wintop b{background:linear-gradient(180deg,#fff,color-mix(in srgb,' + A + ' 70%,#fff));-webkit-background-clip:text;background-clip:text;color:transparent!important;letter-spacing:.04em;text-shadow:none;filter:drop-shadow(0 0 12px color-mix(in srgb,' + A + ' 45%,transparent)) drop-shadow(0 1px 2px rgba(0,0,0,.8))}',
    LIGHT('.wintop>b') + '{background:linear-gradient(180deg,#141826,color-mix(in srgb,' + A + ' 80%,#141826));-webkit-background-clip:text;background-clip:text}',
    Q + '.wintop::after{height:1px!important;background:linear-gradient(90deg,transparent,color-mix(in srgb,' + A + ' 70%,transparent) 30%,#fff 50%,color-mix(in srgb,' + A + ' 70%,transparent) 70%,transparent)!important;opacity:.5!important;box-shadow:0 0 14px ' + A + '!important;animation:qbreath 4s ease-in-out infinite!important}',
    /* section lines run edge to edge in the accent, with two lights that mirror each other (they cross when Motion is on, rest when it is off) */
    Q + '.kv::before,' + Q + '.stack>.sec::before,' + Q + '.desk>.sec::before,' + Q + '.rowline::after,' + Q + '.setrow::before,' + Q + '.deskfoot::before,' + Q + '.bend{' + LINE + '}',
    /* a framed card or folder has its own border: a light line drawn on top of that border crossed it */
    'html.mfx-q:root .stack>.plate+.plate::before,' + Q + '.accordion::before{display:none!important}',
    Q + '.kv{border-top-color:transparent!important;border-bottom-color:transparent!important}',
    /* cards and tiles: a thin tint and a lit edge, no blur, so the scene stays visible behind them */
    all(CELL) + '{background:linear-gradient(180deg,rgba(255,255,255,.06),rgba(255,255,255,.015))!important;border:1px solid var(--q-frame)!important;border-radius:var(--fam-r)!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;box-shadow:inset 0 1px 0 var(--q-shine),0 0 9px -3px ' + A + ';animation:qglow 3.6s steps(27) infinite}',
    all(CARD) + '{background:linear-gradient(180deg,rgba(255,255,255,.05),rgba(255,255,255,.012))!important;border:1px solid color-mix(in srgb,' + A + ' 26%,var(--q-edge2))!important;border-radius:var(--fam-r)!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;box-shadow:inset 0 1px 0 var(--q-shine)!important}',
    all('.ico:active,.tile:active,.nmtile:active') + '{transform:scale(.97);filter:brightness(1.2)}',

    /* buttons: glowing capsules; a chosen option carries the accent */
    Q + '.btn,' + Q + 'button.btn{border:0!important;border-radius:999px!important;color:#0b0d14!important;font-weight:700;text-shadow:none!important;background:linear-gradient(180deg,color-mix(in srgb,' + A + ' 70%,#fff),' + A + ')!important;box-shadow:0 10px 26px -10px ' + A + ',inset 0 1px 0 rgba(255,255,255,.55),inset 0 -2px 6px rgba(0,0,0,.18)!important;position:relative;overflow:hidden}',
    Q + '.btn::after{content:"";position:absolute;top:0;bottom:0;width:40%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.35),transparent);transform:translateX(-120%);animation:qsweep 4.5s ease-in-out infinite;pointer-events:none}',
    Q + '.ghost,' + Q + '.iconbtn{background:linear-gradient(180deg,rgba(255,255,255,.08),rgba(255,255,255,.025))!important;border:1px solid var(--q-edge2)!important;border-radius:999px!important;color:var(--q-text)!important;box-shadow:inset 0 1px 0 var(--q-shine)}',
    Q + '.ghost.on,' + Q + '.ghost[aria-pressed="true"],' + Q + '.ghost[aria-selected="true"],' + Q + '.ghost[aria-checked="true"],' + Q + '.seg .on,' + Q + '.cpbtn.solid{background:linear-gradient(180deg,color-mix(in srgb,' + A + ' 36%,transparent),color-mix(in srgb,' + A + ' 18%,transparent))!important;border-color:color-mix(in srgb,' + A + ' 85%,transparent)!important;color:#fff!important;box-shadow:0 0 0 1px color-mix(in srgb,' + A + ' 45%,transparent),0 0 20px -6px ' + A + '!important;font-weight:650}',
    LIGHT('.ghost.on') + ',' + LIGHT('.ghost[aria-pressed="true"]') + '{color:#141826!important}',
    Q + '.ghost:active,' + Q + '.btn:active{transform:scale(.97);filter:brightness(1.15)}',

    /* fields: one style; a wrapper that draws the box keeps its inner input bare */
    Q + ':is(' + FIELD + '){background:var(--q-field)!important;border:1px solid var(--q-edge2)!important;border-radius:14px!important;color:var(--q-text);text-shadow:none}',
    Q + ':is(' + FIELD + '):focus{outline:0;box-shadow:0 0 0 3px color-mix(in srgb,' + A + ' 30%,transparent),0 0 24px -6px ' + A + '!important;border-color:color-mix(in srgb,' + A + ' 60%,transparent)!important}',
    Q + ':is(' + WRAP + ') :is(input,textarea){background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;outline:0!important}',
    Q + ':is(.x-search,.pmsearch){background:var(--q-field)!important;border:1px solid var(--q-edge2)!important;border-radius:14px!important;transition:box-shadow .2s,border-color .2s}',
    Q + ':is(.x-search,.pmsearch):focus-within{border-color:color-mix(in srgb,' + A + ' 60%,transparent)!important;box-shadow:0 0 0 3px color-mix(in srgb,' + A + ' 26%,transparent),0 0 24px -6px ' + A + '!important}',

    /* header floats over the scene; the link pill never squeezes its text */
    Q + 'header{background:transparent!important;border:0!important;box-shadow:none!important}',
    Q + 'header .iconbtn{border-radius:14px!important}',
    Q + 'header #link{width:auto!important;min-width:44px;max-width:none!important;padding:0 14px!important;white-space:nowrap;overflow:visible!important;text-overflow:clip!important}',

    /* tab bar: a floating bar with the pages' travelling light; every tab sits centred inside it. The owner's scheme
       (N, 2026-12-13): rounded a little and raised (the theme's radius, 8 px by default), the current tab a dark ground
       with a glowing line at its start, standing highest (front/theme meridian-nav.css has the same look outside this mode) */
    Q + 'nav[aria-label="Main"]{box-sizing:border-box;background:var(--q-bar)!important;-webkit-backdrop-filter:blur(14px) saturate(1.3);backdrop-filter:blur(14px) saturate(1.3);border-radius:calc(var(--th-r,8px) + 4px)!important;padding:2px!important;gap:4px!important;align-items:stretch!important;isolation:isolate;box-shadow:0 18px 50px -14px var(--q-bar-sh),inset 0 1px 0 var(--q-shine)!important}',
    Q + 'nav[aria-label="Main"]::after{' + RIM + ';animation-duration:20s}',
    Q + 'nav[aria-label="Main"] button{box-sizing:border-box;flex:1 1 0;min-width:0;height:auto!important;min-height:0!important;margin:0!important;align-self:stretch;display:flex!important;flex-direction:column;align-items:center;justify-content:center;gap:2px;border:1px solid color-mix(in srgb,' + A + ' 24%,transparent)!important;background:transparent!important;border-radius:var(--th-r,8px)!important;color:var(--q-mut)!important;box-shadow:none!important;transition:color .25s,background .35s;position:relative}',
    '@media (max-width:719px) and (orientation:portrait){html.mfx-q:root body nav[aria-label="Main"]{gap:3px!important;padding:2px!important}html.mfx-q:root body nav[aria-label="Main"] button{font-size:10px!important;letter-spacing:-.01em;padding-left:0!important;padding-right:0!important;overflow:visible!important}}',
    Q + 'nav[aria-label="Main"] button.on{border-color:var(--q-frame)!important;color:#fff!important;background:rgba(0,0,0,.45)!important;text-shadow:0 0 12px ' + A + '}',
    LIGHT('nav[aria-label="Main"] button.on') + '{color:#141826!important}',
    Q + 'nav[aria-label="Main"] button.on svg{filter:drop-shadow(0 0 6px ' + A + ')}',
    Q + 'nav[aria-label="Main"] button::before{display:none!important}',
    Q + 'nav[aria-label="Main"] button.on::before{display:block!important;content:"";position:absolute;left:0;top:0;width:3px;height:70%;border-radius:0 2px 2px 0;transform:none;background:' + A + ';box-shadow:0 0 10px ' + A + ',0 0 18px ' + A + '}',

    /* Meridian Glass: every window is the same glass over the living scene */
    all(GLASS.panel) + ',' + chat(GLASS.chat) + '{background:var(--g-fill)!important;-webkit-backdrop-filter:var(--g-blur)!important;backdrop-filter:var(--g-blur)!important;' +
      'border:1px solid var(--g-edge)!important;border-radius:var(--g-r)!important;box-shadow:var(--g-shadow),inset 0 1px 0 var(--g-hi)!important;color:var(--q-text)!important;text-shadow:none!important}',
    all(GLASS.chip) + '{background:var(--g-fill)!important;-webkit-backdrop-filter:var(--g-blur)!important;backdrop-filter:var(--g-blur)!important;border:1px solid var(--g-edge)!important;' +
      'border-radius:var(--g-r-chip)!important;box-shadow:var(--g-shadow),inset 0 1px 0 var(--g-hi)!important;color:var(--q-text)!important;text-shadow:none!important}',
    all(GLASS.scrim) + ',' + chat(GLASS.chatScrim) + '{background:var(--g-scrim)!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}',
    /* a window that fills the screen keeps square outer corners, a sheet from the bottom rounds only its top, a drawer only its open side */
    Q + '.sheet,' + Q + '#mkb,' + Q + '#g4agent{border-radius:0!important;border-width:0!important}',
    chat('.x-sheet') + '{border-radius:var(--g-r) var(--g-r) 0 0!important;border-bottom:0!important}',
    /* a model's settings panel is fixed to the screen from inside the sheet: a blurred sheet would anchor it to the sheet
       instead (off screen), so while that panel is open the sheet is plain glass without the blur */
    chat('.x-sheet:has(details.x-mset[open])') + '{-webkit-backdrop-filter:none!important;backdrop-filter:none!important;background:linear-gradient(180deg,rgba(20,22,42,.94),rgba(8,9,20,.96))!important}',
    'html.mfx-q.mfx-light[data-family="chat"] .x-sheet:has(details.x-mset[open]){background:linear-gradient(180deg,rgba(252,252,255,.96),rgba(238,240,248,.97))!important}',
    Q + '#mshell-drawer,' + Q + '.g4drawer,' + chat('.x-drawer') + '{border-radius:0 var(--g-r) var(--g-r) 0!important;border-left:0!important}',
    /* inside the glass: cards are a faint tint, buttons and fields use the family look */
    /* the page window: a calm window behind the text and data of every page (Showcase on = the full picture instead) */
    'html.mfx-q:root:not(.mfx-show) body .win{background:linear-gradient(180deg,rgb(14 16 34 / var(--win-a,.85)),rgb(6 7 16 / var(--win-a,.85)))!important;box-shadow:inset 0 0 0 1px var(--g-edge),inset 0 1px 0 var(--g-hi),var(--g-shadow)!important}',   /* no blur and no border: cheap to draw, and the page keeps its own measures */
    'html.mfx-q.mfx-light:root:not(.mfx-show) body .win{background:linear-gradient(180deg,rgb(252 252 255 / var(--win-a,.85)),rgb(238 240 248 / var(--win-a,.85)))!important}',
    'html.mfx-q:root:not(.mfx-show) body .winbody{text-shadow:none}',
    /* Back on inner pages: one labelled button at the top of the page */
    Q + '.winbackpill{align-self:flex-start;display:inline-flex;align-items:center;gap:8px;width:auto;min-height:40px;margin:0 0 10px;padding:0 16px 0 12px}',
    Q + '.winbackpill::before{content:"";width:8px;height:8px;border-left:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(45deg);margin-left:4px}',
    /* a page ends inside its window: the last lines fade out at the bottom edge instead of running into it */
    Q + '.winbody{padding-bottom:26px!important;-webkit-mask-image:linear-gradient(180deg,#000 calc(100% - 26px),transparent);mask-image:linear-gradient(180deg,#000 calc(100% - 26px),transparent)}',
    /* a section title is a title, not a dark bar */
    Q + '.deskbar{background:transparent!important;border:0!important;padding-left:2px!important;padding-right:2px!important;min-height:0!important}',
    /* About: this app's part and the family part follow each other with no empty screen between */
    Q + '.about-screen{min-height:0!important;flex:none!important}',
    /* sheets and menus open at the same size as the pages */
    'html.mfx-q:root[data-family="parallel"] body .sheet>*,html.mfx-q:root[data-family="gaming"] body .sheet>*,html.mfx-q:root[data-family="parallel"] body .v16sheet>*,html.mfx-q:root[data-family="gaming"] body .setmenu>*,html.mfx-q:root[data-family="parallel"] body .setmenu>*{zoom:.8}',
    /* the Console line: a prompt sign, inside the window's width, lifted off the page */
    '@media (max-width:719px) and (orientation:portrait){html.mfx-q:root body #dock{left:18px!important;right:18px!important}}',
    Q + '#dock{--dock-pad:13px}','@media (min-width:720px),(orientation:landscape) and (min-width:560px){html.mfx-q:root body #dock{--dock-pad:10px}}',
    Q + '#dock .dollar{position:absolute;left:16px;top:calc(var(--dock-pad) + 1px);z-index:2;font:var(--term-size,13px)/1.45 ui-monospace,"JetBrains Mono","Fira Code",monospace;color:' + A + ';pointer-events:none}',
    Q + '#dock textarea#line{padding:var(--dock-pad) 14px var(--dock-pad) 32px!important;border-width:1px!important;border-radius:14px!important;background:rgb(8 9 20 / .94)!important;box-shadow:0 14px 34px -10px rgba(0,0,0,.85),inset 0 1px 0 var(--g-hi)!important}',
    'html.mfx-q.mfx-light:root body #dock textarea#line{background:rgb(252 252 255 / .96)!important}',
    /* the readings speak for themselves: no file-path lines under them */
    'html.mfx-q .x-src{display:none!important}',
    /* no grey box on a press, and none behind the Meridian logo */
    'html.mfx-q *{-webkit-tap-highlight-color:transparent}',
    Q + '[data-mshell-logo]{background:transparent!important;border:0!important;box-shadow:none!important;outline-offset:2px;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}',
    /* recipe library: a card is a rounded card, its status a small pill */
    all('#mkb button.mkit') + '{border-radius:18px!important;padding:12px 14px!important;background:var(--g-inner)!important;border:1px solid var(--g-edge)!important;box-shadow:none!important;white-space:normal!important;height:auto!important}',
    all('#mkb .mkit .mkbadge') + '{display:inline-block!important;width:auto!important;margin:0 0 6px!important}',
    all('#mkb .mkit .mkid') + '{display:inline!important;overflow-wrap:anywhere}',
    /* settings rows sit on the living picture: their plates are the same glass as every window, so they stay readable */
    Q + '.plate:has(.setrow){background:var(--g-fill)!important;-webkit-backdrop-filter:var(--g-blur)!important;backdrop-filter:var(--g-blur)!important;border:1px solid var(--g-edge)!important;border-radius:var(--g-r)!important;box-shadow:inset 0 1px 0 var(--g-hi),var(--g-shadow)!important}',
    all('.sheet .plate,.setmenu .plate,.mf-dlg .plate,.mcs-card,#mkb .mkcard pre,.cheatcard .plate') + '{background:var(--g-inner)!important;border:1px solid var(--g-edge)!important;border-radius:calc(var(--g-r) - 8px)!important}',
    all('.mf-btn,.mcc-btn,.mcs-btn,#mkb button,#g4agent button') + '{background:linear-gradient(180deg,rgba(255,255,255,.08),rgba(255,255,255,.025))!important;border:1px solid var(--q-edge2)!important;border-radius:999px!important;color:var(--q-text)!important;box-shadow:inset 0 1px 0 var(--q-shine)}',
    all('.mf-yes,#mkb button.on') + '{border:0!important;color:#0b0d14!important;background:linear-gradient(180deg,color-mix(in srgb,' + A + ' 70%,#fff),' + A + ')!important;box-shadow:0 10px 26px -10px ' + A + ',inset 0 1px 0 rgba(255,255,255,.55)!important}',
    all('.mf-danger') + '{border:0!important;color:#fff!important;background:linear-gradient(180deg,#f87171,#dc2626)!important}',
    all('.mf-in,.mcs-in,#mkb input,#g4agent input,#g4agent textarea') + '{background:var(--q-field)!important;border:1px solid var(--q-edge2)!important;border-radius:14px!important;color:var(--q-text)!important}',

    /* Chat */
    'html.mfx-q .x-floor{display:none!important}',
    'html.mfx-q[data-family="chat"] .x-top{background:linear-gradient(180deg,rgba(5,6,10,.5),transparent)!important;border:0!important;box-shadow:none!important}',
    'html.mfx-q[data-family="chat"] .x-composer{background:var(--q-comp)!important;border:1px solid var(--q-edge)!important;box-shadow:0 18px 50px -16px rgba(0,0,0,.75),inset 0 1px 0 var(--q-shine)!important;-webkit-backdrop-filter:blur(16px) saturate(1.3);backdrop-filter:blur(16px) saturate(1.3);transition:box-shadow .2s,border-color .2s}',
    'html.mfx-q[data-family="chat"] .x-composer:focus-within{border-color:color-mix(in srgb,var(--x-a) 60%,transparent)!important;box-shadow:0 18px 50px -16px rgba(0,0,0,.75),inset 0 1px 0 var(--q-shine),0 0 0 3px color-mix(in srgb,var(--x-a) 22%,transparent),0 0 30px -8px var(--x-a)!important}',
    'html.mfx-q[data-family="chat"] .x-chip,html.mfx-q[data-family="chat"] .x-card,html.mfx-q[data-family="chat"] .x-memrow,html.mfx-q[data-family="chat"] .x-sug button,html.mfx-q[data-family="chat"] .x-ib{background:linear-gradient(180deg,rgba(255,255,255,.06),rgba(255,255,255,.015))!important;border:1px solid var(--q-frame)!important;box-shadow:inset 0 1px 0 var(--q-shine)!important}',
    'html.mfx-q[data-family="chat"] .x-empty b,html.mfx-q[data-family="chat"] .x-empty p{text-shadow:var(--q-ink)}',
    'html.mfx-q[data-family="chat"] .x-msg.me .x-bubble,html.mfx-q[data-family="chat"] .x-me{background:linear-gradient(180deg,color-mix(in srgb,var(--x-a) 34%,var(--q-me)),color-mix(in srgb,var(--x-a) 18%,var(--q-me2)))!important;border:0!important;box-shadow:inset 0 1px 0 rgba(255,255,255,.12),0 10px 30px -14px var(--x-a)!important}',
    'html.mfx-q[data-family="chat"] #send,html.mfx-q[data-family="chat"] .x-send{box-shadow:0 0 26px -4px var(--x-a),inset 0 1px 0 rgba(255,255,255,.5)!important}',

    /* 2.5.0 look: one corner radius and one 8 px gap for every app, round gauges that fill with the value, no grid backgrounds */
    'html.mfx-q{--fam-r:14px;--fam-gap:8px;--fs-r:var(--fam-r);--frame-r:var(--fam-r);--fs-gap:var(--fam-gap);--cell-gap:var(--fam-gap)}',
    'html.mfx-q body::before{background-image:none!important}',
    'html.mfx-q .ambient-scan,html.mfx-q .x-floor{display:none!important}',
    Q + '.mark{background-image:none!important}',
    /* 2026-11-17: dial rings run from the accent to violet with a soft halo; the centre is a raised glass disc */
    /* the ring is made of ticks: the lit ones run from the accent to violet up to the value, the rest stay faint; a thin
       chrome circle sits around it */
    Q + '.gauge{position:relative;background:none!important;border:0!important;border-radius:50%!important;box-shadow:0 0 22px -6px color-mix(in srgb,' + A + ' 60%,transparent),inset 0 0 0 1px rgba(255,255,255,.07)!important}',
    Q + '.gauge::before{content:"";position:absolute;inset:0;border-radius:50%;background:conic-gradient(' + A + ',#b45cff calc(var(--p, 0) * 1%),rgba(255,255,255,.13) 0);-webkit-mask:repeating-conic-gradient(#000 0 5.5deg,transparent 5.5deg 7.5deg),radial-gradient(farthest-side,transparent 79%,#000 80.5%);-webkit-mask-composite:source-in;mask:repeating-conic-gradient(#000 0 5.5deg,transparent 5.5deg 7.5deg) intersect,radial-gradient(farthest-side,transparent 79%,#000 80.5%);filter:drop-shadow(0 0 5px color-mix(in srgb,' + A + ' 75%,transparent))}',
    Q + '.gauge::after{content:"";position:absolute;inset:-5px;border-radius:50%;border:1px solid rgba(255,255,255,.10);box-shadow:0 0 12px -4px rgba(180,92,255,.45);pointer-events:none}',
    Q + '.gauge b{position:relative;z-index:1;border-radius:50%!important;background:radial-gradient(circle at 50% 22%,rgba(255,255,255,.14),rgba(12,16,32,.92) 58%,#060914 100%)!important;box-shadow:inset 0 1px 0 rgba(255,255,255,.18),inset 0 -6px 12px rgba(0,0,0,.55),0 4px 10px rgba(0,0,0,.45)!important}',
    /* the dashboard card glows at its edge and has a light streak on top; a violet card is violet */
    Q + '.hero{border-color:color-mix(in srgb,' + A + ' 45%,transparent)!important;box-shadow:0 0 26px -6px color-mix(in srgb,' + A + ' 60%,transparent),0 0 2px rgba(180,92,255,.5),inset 0 1px 0 rgba(255,255,255,.08)!important}',
    Q + '.tile.virt{background:linear-gradient(150deg,rgba(255,255,255,.04) 30%,rgba(180,92,255,.22))!important;border-color:rgba(180,92,255,.45)!important}',
    LIGHT('.gauge') + '{background:conic-gradient(' + A + ' calc(var(--p, 0) * 1%),rgba(20,24,40,.12) 0)!important}', LIGHT('.gauge b') + '{background:rgba(255,255,255,.92)!important}',
    Q + '.stack>.plate+.plate,' + Q + '.stack>article+article,' + Q + '.page>.plate+.plate,' + Q + '.page>article+article{margin-top:var(--fam-gap)!important}',
    Q + '.stack{row-gap:var(--fam-gap)}',
    /* a framed box keeps its content off the frame: 16 px at the sides, 14 px top and bottom */
    Q + ':is(.plate,.tile,.studio-card,.docrow,.tunecat,details.v16grp,.sugitem,.coregate){padding:14px 16px}',
    /* a row of choices that wraps keeps its rows centred */
    Q + '.seg{justify-content:center}',
    /* a row of choices that wraps keeps its rows centred */
    Q + '.seg{justify-content:center}',
    Q + 'canvas.g4g,' + Q + '.g4metric,' + Q + '.g4live,' + Q + '.g4cl,' + Q + '.g4ctl,' + Q + '.g4catlive{border-radius:var(--fam-r)!important}',
    Q + 'canvas.g4g,' + Q + 'svg.spark{border-radius:calc(var(--fam-r) - 8px)!important;overflow:hidden}',
    Q + '.sheet .panel,' + Q + '#sheet .panel{border-radius:var(--fam-r)!important}',

    /* motion off: nothing moves */
    '@media (prefers-reduced-motion: reduce){html.mfx-q:root:not([data-motion="full"]) body .win::after,html.mfx-q:root:not([data-motion="full"]) body .wintop::after,html.mfx-q:root:not([data-motion="full"]) body nav[aria-label="Main"]::after,html.mfx-q:root:not([data-motion="full"]) body nav[aria-label="Main"] button.on::after,html.mfx-q:root:not([data-motion="full"]) body :is(' + CELL + ',.kv,.sec,.rowline,.accordion,.setrow,.deskfoot,.bend,.plate)::before,html.mfx-q:root:not([data-motion="full"]) body :is(.rowline,.bend)::after,html.mfx-q:root:not([data-motion="full"]) body :is(' + CELL + ',.bend),html.mfx-q .btn::after{animation:none!important}}',
    'html.mfx-q:root[data-motion="reduce"] body .win::after,html.mfx-q:root[data-motion="reduce"] body .wintop::after,html.mfx-q:root[data-motion="reduce"] body nav[aria-label="Main"]::after,html.mfx-q:root[data-motion="reduce"] body nav[aria-label="Main"] button.on::after,html.mfx-q:root[data-motion="reduce"] body :is(.kv,.sec,.rowline,.accordion,.setrow,.deskfoot,.bend,.plate)::before,html.mfx-q:root[data-motion="reduce"] body :is(.rowline,.bend)::after,html.mfx-q:root[data-motion="reduce"] body :is(' + CELL + ',.bend),html.mfx-q:root[data-motion="reduce"] body .btn::after{animation:none!important}'
  ].join('\n');
  function put() {
    if (D.getElementById('mfx-design')) return;
    var st = D.createElement('style'); st.id = 'mfx-design'; st.textContent = css;
    (D.head || R).appendChild(st);
  }
  put();
  /* keep this style last, so the apps' own styles further down the page do not undo it, then show the page */
  function last() {
    var st = D.getElementById('mfx-design');
    if (st && st.parentNode && st.parentNode.lastElementChild !== st) st.parentNode.appendChild(st);
    R.classList.add('mfx-on');
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', last); else last();
  window.addEventListener('load', last);
  setTimeout(function () { R.classList.add('mfx-on'); }, 1500);
})();
