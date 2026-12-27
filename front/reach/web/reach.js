/* Paints the document Java returned. Text only, so a value from Core cannot become markup. */
(function () {
  "use strict";
  var M = window.ReachModel;
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  var current = M.offlinePage();
  function paint(state) {
    current = state || current;
    document.getElementById("title").textContent = state.title || M.TITLE;
    document.getElementById("status").textContent = "";
    var app = document.getElementById("app");
    app.textContent = "";
    if (state.banner) app.appendChild(el("p", "banner", state.banner));
    if (state.lead) app.appendChild(el("p", "lead", state.lead));
    var rows = state.rows || [];
    for (var i = 0; i < rows.length; i++) {
      var row = el("div", "row");
      var dot = el("i", "dot " + (rows[i].dot || "dim"));
      row.appendChild(dot);
      row.appendChild(el("b", "name", rows[i].name || ""));
      row.appendChild(el("span", "words", rows[i].words || ""));
      if (rows[i].name === "Network") {
        var net = actionBy(state, "net");
        if (net) row.appendChild(button(net));
      }
      app.appendChild(row);
    }
    if (state.screen === "self") {
      app.appendChild(el("h2", "", "Self-Test"));
      var self = state.self || [];
      for (var s = 0; s < self.length; s++) app.appendChild(el("p", "journal", self[s]));
    }
    var journal = state.journal || [];
    if (journal.length && state.screen !== "self") {
      app.appendChild(el("h2", "", "Journal"));
      if (state.journalNote) app.appendChild(el("p", "journal", state.journalNote));
      for (var j = 0; j < journal.length; j++) {
        var line = journal[j];
        app.appendChild(el("p", "journal", (line.when || "") + " · " + (line.caller || "") + " · " + (line.host || "") + " · " + (line.up == null ? 0 : line.up) + " up · " + (line.down == null ? 0 : line.down) + " down · " + (line.result || "")));
      }
    }
    var actions = state.actions || [];
    for (var a = 0; a < actions.length; a++) {
      if (actions[a].id === "net") continue;
      var b = button(actions[a]);
      b.className = "block";
      app.appendChild(b);
    }
  }
  function actionBy(state, id) {
    var actions = state.actions || [];
    for (var i = 0; i < actions.length; i++) if (actions[i].id === id) return actions[i];
    return null;
  }
  function button(action) {
    var b = el("button", "", action.label || "");
    b.type = "button";
    b.addEventListener("click", function () {
      var args = "{}";
      if (action.id === "net") args = JSON.stringify({ on: !current.netOn });
      ask(action.id, args);
    });
    return b;
  }
  function ask(method, args) {
    document.getElementById("status").textContent = "working";
    if (!window.ReachNative) { paint(M.offlinePage()); return; }
    var raw;
    try { raw = window.ReachNative.call(method, args || "{}"); }
    catch (e) { paint(M.offlinePage()); return; }
    try { paint(JSON.parse(raw)); }
    catch (e2) { paint({ title: M.TITLE, lead: "Reach could not read its page.", rows: [], actions: [] }); }
  }
  window.reachRefresh = function () { ask("state", "{}"); };
  document.addEventListener("DOMContentLoaded", function () { ask("state", "{}"); });
})();
