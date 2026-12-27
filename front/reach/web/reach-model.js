/* The page's pure part: what a state document becomes as lines. No network, no sample rows. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.ReachModel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var TITLE = "Reach";
  function offlinePage() {
    return { screen: "need", title: TITLE, banner: "", lead: "This page only runs inside Meridian Reach.", rows: [], journal: [], self: [], actions: [], launch: "", netOn: true };
  }
  function lines(state) {
    var out = [];
    if (!state || typeof state !== "object") return ["Reach could not read its page."];
    out.push(state.title || TITLE);
    if (state.banner) out.push(state.banner);
    if (state.lead) out.push(state.lead);
    var rows = state.rows || [];
    for (var i = 0; i < rows.length; i++) out.push((rows[i].name || "") + " " + (rows[i].words || ""));
    var journal = state.journal || [];
    if (state.journalNote) out.push(state.journalNote);
    for (var j = 0; j < journal.length; j++) {
      var line = journal[j];
      out.push((line.when || "") + " " + (line.caller || "") + " " + (line.host || "") + " " + (line.up == null ? "" : line.up) + " " + (line.down == null ? "" : line.down) + " " + (line.result || ""));
    }
    if (state.screen === "self") {
      var self = state.self || [];
      for (var s = 0; s < self.length; s++) out.push(self[s]);
    }
    var actions = state.actions || [];
    for (var a = 0; a < actions.length; a++) out.push(actions[a].label || "");
    return out;
  }
  return { TITLE: TITLE, lines: lines, offlinePage: offlinePage };
});
