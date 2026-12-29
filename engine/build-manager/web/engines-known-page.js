/* Tweaks › llama.cpp › Build › Every engine: what else runs models on a phone, what it is best at, and whether a port can have it.
   One that builds with known switches is set into Mine with one tap (and taken back with one); the others say why not.
   The data is window.ENGINES_KNOWN (engine/build-manager/conf/engines-known.json). A project's own words about its speed are
   shown as its words, with its page.
   window.MeridianEnginesKnown
     find(g, q)   the engines of a group, or for a word in all of them
     use(id)      Build > Mine is set to this source; undo() gives back what was there
     body(g)      the inside of the panel */
(function (W) {
  "use strict";
  var S = { q: "", at: 0, open: "", undo: null, msg: "" }, PER = 4;
  var GROUPS = [["here", "Build here"], ["server", "Runs in Termux"], ["apps", "For apps"], ["no", "Not allowed"]];
  function L() { return (W.ENGINES_KNOWN || { list: [] }).list; }
  function e(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function by(id) { return L().filter(function (r) { return r.id === id; })[0] || null; }
  function find(g, q) {
    var w = String(q || "").toLowerCase().split(/\s+/).filter(Boolean);
    if (!w.length) return L().filter(function (r) { return r.group === g; });
    return L().filter(function (r) { var t = [r.name, r.id, r.best, r.licence].concat(r.reads, r.on).join(" ").toLowerCase(); return w.every(function (x) { return t.indexOf(x) >= 0; }); });
  }
  function use(id) {
    var r = by(id); if (!r || !r.set || !W.TweaksPro) return false;
    var b = W.TweaksPro.cfg(), old = {}; Object.keys(r.set).forEach(function (k) { old[k] = b[k]; b[k] = r.set[k]; });
    S.undo = { name: r.name, set: old }; S.msg = r.name + " is set in Mine. Choose Mine on the Build page, then Build now."; saveX(); return true;
  }
  function undo() { var u = S.undo; if (!u) return false; Object.assign(W.TweaksPro.cfg(), u.set); S.undo = null; S.msg = "Mine is as it was before " + u.name + "."; saveX(); return true; }
  function card(r) {
    var o = S.open === r.id, h = '<div class="tw-pr ph-m"><div><b>' + e(r.name) + "</b><span>" + e(r.best) + '</span></div><button type="button" class="tw-b" data-enopen="' + e(r.id) + '" aria-expanded="' + o + '">' + (o ? "Close" : "Details") + "</button></div>";
    if (!o) return h;
    return h + '<div class="tw-find ph-d"><b>' + e(r.best) + "</b><span>Reads " + e(r.reads.join(", ")) + ".</span><span>" + e((r.version ? "Version " + r.version + ". " : "") + "Licence " + r.licence + ". Last change " + r.last + ".") + "</span>"
      + (r.why ? "<span>" + e(r.why) + "</span>" : "") + (r.claim ? "<span>Its makers say, not measured here: " + e(r.claim) + "</span>" : "")
      + '<div class="tw-acts"><button type="button" class="tw-b" data-mlink="' + e(r.claimLink || r.link) + '">' + (r.claimLink ? "Their numbers" : "Its page") + "</button>" + (r.set ? '<button type="button" class="tw-b pri" data-enuse="' + e(r.id) + '">Use in Mine</button>' : "") + "</div></div>";
  }
  function body(g) {
    var A = find(g, S.q), n = Math.max(1, Math.ceil(A.length / PER)); S.at = Math.max(0, Math.min(S.at, n - 1));
    return '<div class="tw-save"><input id="enq" class="tw-in" maxlength="40" value="' + e(S.q) + '" placeholder="Engine, chip part or file type" autocapitalize="off" spellcheck="false" aria-label="Find an engine"></div>'
      + (A.length ? '<div class="tw-list">' + A.slice(S.at * PER, S.at * PER + PER).map(card).join("") + "</div>" : '<div class="tw-find"><b>No engine for this word</b><span>Try a shorter one.</span></div>')
      + (n > 1 ? '<div class="tw-acts ph-pg"><button type="button" class="tw-b" data-engo="-1"' + (S.at ? "" : " disabled") + ">Back</button><span>" + (S.at + 1) + " of " + n + '</span><button type="button" class="tw-b" data-engo="1"' + (S.at < n - 1 ? "" : " disabled") + ">More</button></div>" : "")
      + (S.msg ? '<p class="tw-note">' + e(S.msg) + (S.undo ? ' <button type="button" class="tw-b" data-enundo="1">Undo</button>' : "") + "</p>" : "");
  }
  function wire(again) {
    function on(ev, s, fn) { document.addEventListener(ev, function (x) { var t = x.target && x.target.closest && x.target.closest(s); if (t && t.closest(".tw-page")) fn(t); }, true); }
    on("click", "[data-enopen]", function (t) { var i = t.getAttribute("data-enopen"); S.open = S.open === i ? "" : i; again(); });
    on("click", "[data-engo]", function (t) { S.at += Number(t.getAttribute("data-engo")); S.open = ""; again(); });
    on("click", "[data-enuse]", function (t) { use(t.getAttribute("data-enuse")); again(); });
    on("click", "[data-enundo]", function () { undo(); again(); });
    on("click", "[data-tlfpg]", function () { S.q = ""; S.at = 0; S.open = ""; });
    on("change", "#enq", function (t) { S.q = String(t.value || "").trim(); S.at = 0; S.open = ""; again(); });
  }
  MeridianPage.provide("build.enginesknown", function () { return W.MeridianEnginesKnown; });
  W.MeridianEnginesKnown = { GROUPS: GROUPS, list: L, find: find, use: use, undo: undo, body: body, wire: wire, state: S };
})(window);
