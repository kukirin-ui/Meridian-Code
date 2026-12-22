/* MERIDIAN_HEALTH  meridian-health.js (care/health): the ask assurance.health, in all five apps, and the record of an engine
   that did not answer.

     MeridianEngines.ask("assurance", "health", {}) -> output { verdict, text, todo, late, failed, off, items, at }
       verdict  healthy | worth-a-look | needs-you | unreadable
       todo     { id, title, do, where }: the one thing to do about it, taken from the finding itself, or null
       late, failed, off   the parts (name, words) whose own pulse says so
   Core decides what is wrong (care/health SelfCheck, care/maintenance Maintenance); this only reads its record and says it.

   An engine that does not answer: MeridianEngines tells the outcome of every ask here (watch). One that ran out of its whole
   time is kept in Core's data "engines.down" (one row for an app and an ask) and Health shows it; the row goes when the same
   ask answers again. An asker that gave too little time, or a page Android had put to sleep, says nothing about the engine. */
(function (W) {
  "use strict";
  var E = W.MeridianEngines; if (!E) return;
  var APP = String(W.MERIDIAN_APP || "core"), NS = "engines.down", down = null;
  function J(s) { try { return JSON.parse(String(s == null ? "null" : s)); } catch (e) { return null; } }
  function data() { var d = W.MeridianData; try { return d && typeof d.get === "function" && (APP === "core" || String(d.available()) === "1") ? d : null; } catch (e) { return null; } }

  /* Core's record. In Core's own page it is asked for now (the page's copy may be older than what just changed) */
  function record(ctx) {
    var C = W.MeridianCore, d = data();
    if (APP !== "core" || !C || typeof C.start !== "function") return Promise.resolve(d ? J(d.get("health", "maint")) : null);
    return new Promise(function (done) {
      var cb = "__mHealthAsk_" + Date.now().toString(36), t = setTimeout(function () { end(d ? J(d.get("health", "maint")) : null); }, Math.max(1, ctx.left() - 1) * 1000);
      function end(r) { clearTimeout(t); try { delete W[cb]; } catch (e) { W[cb] = undefined; } done(r); }
      W[cb] = function (out) { end(J(out)); };
      try { C.start("health.state", "{}", cb); } catch (e) { end(null); }
    });
  }
  function nodes() { var o = {}; try { (W.MeridianBus.organism().nodes || []).forEach(function (n) { o[n.id] = n; }); } catch (e) { } return o; }
  function ago(ms) { var m = Math.round(ms / 60000); return m < 2 ? "just now" : m < 120 ? m + " minutes ago" : m < 2880 ? Math.round(m / 60) + " hours ago" : Math.round(m / 1440) + " days ago"; }
  function stop(s) { return String(s || "").trim().replace(/[.\s]+$/, ""); }

  function health(input, ctx) {
    return record(ctx).then(function (h) {
      if (!h || h.ok === false) return { verdict: "unreadable", text: h && h.why ? "Core could not read Health: " + stop(h.why) + "." : "I can't read Health: Meridian Core does not answer. Install or open Core.", todo: null, late: [], failed: [], off: [], items: [], at: 0, evidence: "" };
      var now = Date.now(), tab = nodes(), late = [], failed = [], off = [];
      (h.pulse || []).forEach(function (p) {
        var n = tab[p.id] || {}, name = n.name || p.id, b = p.beat || {}, every = Number(n.every) || 0;
        if (p.state === "OFF") off.push({ id: p.id, name: name, words: name + " is switched off" });
        else if (p.state === "FAILING") failed.push({ id: p.id, name: name, words: name + " failed " + ago(now - b.at) + (b.err ? ": " + stop(b.err) : "") });
        else if ((n.runs === "daily" || n.runs === "weekly") && every > 0 && b.at && now - b.at > every * 90000) late.push({ id: p.id, name: name, words: name + " last ran " + ago(now - b.at) + " and should run " + n.runs });
      });
      var items = (h.items || []).slice().sort(function (a, b) { return (b.level || 0) - (a.level || 0); }), first = items[0] || null;
      var todo = first ? { id: first.id, title: first.title, do: first.fix ? "Core, Health, Repair: " + first.fix : first.where || "Core, Health: read what it says there", where: first.where || "" } : null;
      /* a beat's own finding is among the items already: a part is not said twice */
      var said = items.map(function (i) { return String(i.id); }), more = failed.concat(late).filter(function (p) { return said.indexOf("beat:" + p.id) < 0; });
      var text = [stop(h.summary) || (items.length ? items.length + " things to look at" : "All good")];
      items.slice(0, 3).forEach(function (i) { text.push(stop(i.title)); });
      if (items.length > 3) text.push("And " + (items.length - 3) + " more, listed in Core, Health");
      more.slice(0, 3).forEach(function (p) { text.push(p.words); });
      if (off.length) text.push("Switched off by you: " + off.map(function (p) { return p.name; }).join(", "));
      if (todo) text.push("What to do first: " + stop(todo.do));
      return { verdict: h.needYou ? "needs-you" : items.length || more.length ? "worth-a-look" : "healthy", text: text.join(". ") + ".", todo: todo, late: late, failed: failed, off: off, items: items, at: h.at || 0,
        evidence: h.at ? "Core's Health of " + ago(now - h.at) : "Core's Health" };
    });
  }
  W.MeridianEngines.answer("assurance", "health", health);

  /* ---------- an engine that does not answer ---------- */
  function rows() { var d = data(); down = down || (d && d.list ? J(d.list(NS)) : null) || {}; return down; }
  function told(e) {
    var d = data(); if (!d || !d.put || APP === "core") return;
    var ask = e.engine + "." + e.ask, k = APP + ":" + ask, was = rows()[k];
    try {
      if (e.state === "done" && was) { delete down[k]; if (d.del) d.del(NS, k); return; }
      if (e.state !== "failed" || !/^no answer in /.test(e.why)) return;
      if (e.seconds < E.ASKS[ask][2] * 0.8 || e.ms > (e.seconds + 5) * 1000) return;
      var x = J(was) || { n: 0 };
      down[k] = JSON.stringify({ ask: ask, app: APP, why: e.why, at: Date.now(), n: x.n + 1 }); d.put(NS, k, down[k]);
    } catch (er) { }
  }
  if (typeof E.listen === "function") E.listen(told);
})(typeof window !== "undefined" ? window : globalThis);
