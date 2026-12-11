/* meridian-mem.js (3.0.16): what a page does when the phone runs short of memory, before Android has to end it.

   From the owner's Meridian Core Runtime v3.2.2 (meridian-mem.js). The state comes from Core's Memory Governor
   (MemoryGovernor.kt): in Core's own page as window.MeridianMem(state, meta) from Core, in the family apps from the
   tlm.mem port (MeridianBus). NORMAL, LOW or CRITICAL; meta = { availPct, availMB, totalMB, pssMB, valid, source, reason }.

   LOW:      registered caches are cleared (registerCache), pictures with data-src that are off screen let go of their
             pixels (they come back when scrolled to).
   CRITICAL: also everything marked data-meridian-discardable="true" is emptied, canvases marked the same way are cleared
             (and redrawn on recovery through registerCanvasRecovery), and the living background (MfxGL) holds its last
             still frame instead of drawing.
   back to LOW or NORMAL: pictures in view come back, canvas recovery runs, the background draws again.

   Changed from v3.2.2: canvases are cleared only when they are marked discardable (v3.2.2 cleared every canvas without a
   keep-alive mark, which would blank the apps' charts and tools that never registered a redraw); the state also comes from
   the tlm.mem port, so the four apps need no receiver of their own. Nothing here lowers quality while memory is NORMAL.

   window.MeridianMemory = { currentState, lastMeta, onStateChange(fn) -> off, registerCache(name, fn),
                             registerCanvasRecovery(name, fn) -> off, handleState(state, meta) } */
(function () {
  'use strict';
  var W = window, D = document;
  if (W.MeridianMemory) return;

  var M = {
    currentState: 'NORMAL',
    lastMeta: null,
    listeners: [],
    caches: {},
    canvasRecovery: {},
    imageObserver: null,

    onStateChange: function (fn) {
      if (typeof fn !== 'function') return function () { };
      M.listeners.push(fn);
      /* a late subscriber in LOW or CRITICAL gets NORMAL as the previous state, so its own "changed?" check fires */
      try { fn(M.currentState, M.currentState !== 'NORMAL' ? 'NORMAL' : M.currentState, M.lastMeta); } catch (e) { console.error('[MeridianMem] listener failed:', e); }
      return function () { M.listeners = M.listeners.filter(function (f) { return f !== fn; }); };
    },
    registerCache: function (name, clearFn) { if (typeof clearFn === 'function') M.caches[name] = clearFn; return function () { delete M.caches[name]; }; },
    registerCanvasRecovery: function (name, redrawFn) { if (typeof redrawFn === 'function') M.canvasRecovery[name] = redrawFn; return function () { delete M.canvasRecovery[name]; }; },

    initImageObserver: function () {
      if (!('IntersectionObserver' in W) || M.imageObserver) return;
      M.imageObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          var img = entry.target;
          if (entry.isIntersecting) { img.dataset.meridianIsVisible = 'true'; if (!img.getAttribute('src') && img.dataset.src) img.setAttribute('src', img.dataset.src); }
          else img.dataset.meridianIsVisible = '';
        });
      }, { rootMargin: '500px 0px' });
      Array.prototype.forEach.call(D.querySelectorAll('img[data-src]'), function (img) { M.imageObserver.observe(img); });
    },

    handleState: function (state, meta) {
      if (state !== 'NORMAL' && state !== 'LOW' && state !== 'CRITICAL') return;
      M.lastMeta = meta || null;
      if (state === M.currentState) return;
      var prev = M.currentState; M.currentState = state;
      try { console.info('[MeridianMem] ' + prev + ' -> ' + state, meta && meta.reason ? meta.reason : ''); } catch (e) { }
      if (state === 'LOW') M.lowCleanup();
      else if (state === 'CRITICAL') M.criticalCleanup();
      if (state === 'LOW' || state === 'NORMAL') {
        M.restoreViewportImages();
        Object.keys(M.canvasRecovery).forEach(function (k) { try { M.canvasRecovery[k](state); } catch (e) { } });
      }
      try { if (MeridianPage.need("theme.gl") && typeof MeridianPage.need("theme.gl").memory === 'function') MeridianPage.need("theme.gl").memory(state); } catch (e) { }
      M.listeners.slice().forEach(function (fn) { try { fn(state, prev, meta); } catch (e) { console.error('[MeridianMem] listener failed:', e); } });
    },

    lowCleanup: function () {
      Object.keys(M.caches).forEach(function (k) { try { M.caches[k]('LOW'); } catch (e) { } });
      Array.prototype.forEach.call(D.querySelectorAll('img[data-src]'), function (img) {
        if (img.getAttribute('src') && !img.dataset.meridianIsVisible) { img.removeAttribute('src'); if (M.imageObserver) M.imageObserver.observe(img); }
      });
    },
    restoreViewportImages: function () {
      Array.prototype.forEach.call(D.querySelectorAll('img[data-src]'), function (img) {
        if (!img.getAttribute('src') && img.dataset.meridianIsVisible) img.setAttribute('src', img.dataset.src);
      });
    },
    criticalCleanup: function () {
      M.lowCleanup();
      Object.keys(M.caches).forEach(function (k) { try { M.caches[k]('CRITICAL'); } catch (e) { } });
      Array.prototype.forEach.call(D.querySelectorAll('[data-meridian-discardable="true"]'), function (el) {
        if (el.tagName === 'CANVAS') { var cx = null; try { cx = el.getContext('2d'); } catch (e) { } if (cx) cx.clearRect(0, 0, el.width, el.height); el.dataset.meridianNeedsRedraw = 'true'; }
        else el.innerHTML = '';
      });
    }
  };

  /* Core's page: Core calls this (MemoryGovernor.notifyPage) */
  W.MeridianMem = function (state, meta) { M.handleState(state, meta); };
  W.MeridianMemory = M;

  /* the family apps: the same state from Core's tlm.mem port */
  function subscribe() {
    try { if (W.MeridianBus && typeof MeridianBus.subscribe === 'function') MeridianBus.subscribe('tlm.mem', function (d) { if (d && d.state) M.handleState(d.state, d); }); } catch (e) { }
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', function () { M.initImageObserver(); subscribe(); }, { once: true });
  else { M.initImageObserver(); subscribe(); }
})();
