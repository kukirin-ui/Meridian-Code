/* Core's Heat Guard page: one rule for all heavy work, and beside each work a small slider for a limit of its own.
   window.CoreHeat
     page(s)        the page for heat.state's answer (hardware/memory-guard Heat.state); no reading is said, never guessed
     tap(b, s)      what a tapped button asks: the arguments of heat.set, or null when it is not one of this page's
     slide(e, end)  a slider moves: its words follow the finger; at the end the arguments of heat.set, else null */
(function (W) {
  "use strict";
  var LOW = 30, TOP = 60;
  function T() { return W.MeridianTW; }
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function deg(v) { return Math.round(v) + " °C"; }
  function tile(label, value, key, note) {
    return '<div class="tw-tile"><span>' + esc(label) + "</span><b>" + esc(value) + "</b>"
      + (key ? '<div class="tw-pm"><button type="button" data-heat="' + key + '|-1" aria-label="Lower: ' + esc(label) + '">−</button><button type="button" data-heat="' + key + '|1" aria-label="Higher: ' + esc(label) + '">+</button></div>' : "<small>" + esc(note || "") + "</small>") + "</div>";
  }
  function words(x, on) {
    if (!on) return "Heat Guard is off";
    if (x.held) return "Paused for heat";
    if (x.stopsInSec != null) return x.stopsInSec > 60 ? "Hot: pauses in " + Math.ceil(x.stopsInSec / 60) + " min" : "Hot: pauses within a minute";
    return x.own ? "Its own limit" : "As Heat Guard";
  }
  function work(x, on) {
    return '<div class="u-hw' + (x.held ? " held" : "") + '"><b>' + esc(x.name) + "</b><small>" + esc(words(x, on)) + "</small>"
      + '<input type="range" min="' + LOW + '" max="' + TOP + '" step="1" value="' + Math.round(x.limit) + '" data-heat-own="' + esc(x.id) + '" aria-label="Limit for ' + esc(x.name) + '"' + (on ? "" : " disabled") + ">"
      + "<output>" + deg(x.limit) + "</output>"
      + '<button type="button" data-heat-as="' + esc(x.id) + '" aria-label="' + esc(x.name) + ': as Heat Guard"' + (x.own ? "" : " disabled") + ">↺</button></div>";
  }
  function page(s) {
    var on = s.on === true, held = (s.work || []).filter(function (x) { return x.held; }).length;
    return T().title("Heat Guard", "one rule for all heavy work", T().toggle('data-heat-on="1"', on))
      + '<div class="tw-tiles' + (on ? "" : " off") + '">' + tile("Battery now", s.now == null ? "no reading" : (Math.round(s.now * 10) / 10).toFixed(1) + " °C", "", s.now == null ? "" : held ? "cooling" : s.now >= s.limit ? "hot" : "fine")
      + tile("Pause at", deg(s.limit), "limit") + tile("After", Math.round(s.waitMin) + " min", "wait") + tile("Go on at", deg(s.cool), "cool") + "</div>"
      + '<p class="tw-note">' + (on ? "Work finishes the step it is on, then stands still and goes on by itself. At " + deg(s.top) + " it stops without the wait."
        : "Off: Core still pauses heavy work at 45 °C and models at 52 °C.") + "</p>"
      + T().title("Each work", "slide for a limit of its own, ↺ for the common one")
      + '<div class="u-heat">' + (s.work || []).map(function (x) { return work(x, on); }).join("") + "</div>";
  }
  function tap(b, s) {
    if (!b || !b.hasAttribute || !s) return null;
    if (b.hasAttribute("data-heat-as")) return { work: b.getAttribute("data-heat-as"), own: 0 };
    if (!b.hasAttribute("data-heat")) return null;
    var p = b.getAttribute("data-heat").split("|"), now = Math.round(p[0] === "wait" ? s.waitMin : s[p[0]]), a = {};
    a[p[0]] = p[0] === "wait" ? Math.max(0, Math.min(15, now + Number(p[1]))) : p[0] === "cool" ? Math.max(25, Math.min(58, now + Number(p[1]))) : Math.max(LOW, Math.min(TOP, now + Number(p[1])));
    return a;
  }
  function slide(e, end) {
    if (!e || !e.hasAttribute) return null;
    if (e.hasAttribute("data-heat-on")) return end ? { on: !!e.checked } : null;
    if (!e.hasAttribute("data-heat-own")) return null;
    var o = e.parentNode && e.parentNode.querySelector ? e.parentNode.querySelector("output") : null; if (o) o.textContent = deg(e.value);
    return end ? { work: e.getAttribute("data-heat-own"), own: Number(e.value) } : null;
  }
  W.CoreHeat = { page: page, tap: tap, slide: slide };
  if (typeof module !== "undefined" && module.exports) module.exports = W.CoreHeat;
})(typeof window !== "undefined" ? window : globalThis);
