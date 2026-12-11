/* Chat · Adapters (3.0.00): the monitor for the 14 LoRA adapters on Chat's model server.
   Per adapter: status (trained file on the phone, loaded on the running model, or missing so the base answers), uses in the
   last 7 days and by which app, success rate (commands, files and Parallel's code tasks that passed or failed), a
   14-day trend, where it breaks (the newest failures with their error), and what it knows (the training data it was built
   from: rows, items, cards, top branches, from Download/meridian-train/knowledge_<slot>.json).
   Events: every app logs to Core's evr.adapter (MeridianAdapters.note/outcome); Core keeps the newest 100, so this page
   folds them into Chat's own history (localStorage, a year at most, 20 000 events at most) each time it opens.
   Chat's own events also land here directly (window.__adapterNote), so the page works without Core too.
   Uses Chat's globals: X, esc, paint, termuxRun, trainAll, meshModels, toast. */
(function (W) {
  "use strict";
  var KEY = "meridian-adapter-hist", SEEN = "meridian-adapter-seen", DAY = 86400000;
  var V = { sort: "weak", open: "", know: null, knowAsked: false };

  function load() { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch (e) { return []; } }
  function save(a) { var cut = Date.now() - 365 * DAY; a = a.filter(function (e) { return e.at > cut; }).slice(-20000); try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) { } return a; }
  W.__adapterNote = function (slot, kind, job, err) { var a = load(); a.push({ at: Date.now(), slot: slot, kind: kind, job: job || "", err: err || "", app: "chat" }); save(a); };
  /* Core's newest 100 from the other apps, each once (Chat's own are already here) */
  function fold() {
    var a = load(), seen = {}; try { seen = JSON.parse(localStorage.getItem(SEEN) || "{}"); } catch (e) { }
    var inbox = []; try { inbox = W.MeridianBus ? W.MeridianBus.inbox("evr.adapter") : []; } catch (e) { inbox = []; }
    var added = 0;
    inbox.forEach(function (e) {
      var id = (e.from || "?") + ":" + (e.seq || e.key); if (seen[id] || e.from === "chat" || !e.data) return;
      seen[id] = 1; added++;
      a.push({ at: e.data.at || e.at || Date.now(), slot: e.data.slot, kind: e.data.kind, job: e.data.job || "", err: e.data.err || "", app: e.from || "?" });
    });
    if (added) { a.sort(function (x, y) { return x.at - y.at; }); save(a); }
    var ks = Object.keys(seen); if (ks.length > 600) ks.slice(0, ks.length - 600).forEach(function (k) { delete seen[k]; });
    try { localStorage.setItem(SEEN, JSON.stringify(seen)); } catch (e) { }
    return load();
  }
  function knowLoad() {
    V.knowAsked = true;
    W.termuxRun('for f in "$HOME/storage/downloads/meridian-train"/knowledge_*.json "$HOME/meridian-train"/knowledge_*.json; do [ -f "$f" ] && { cat "$f"; echo; }; done; echo KN_END', 40).then(function (r) {
      var k = {}; String(r.out || "").split("\n").forEach(function (l) { try { var o = JSON.parse(l); if (o && o.slot) k[o.slot] = o; } catch (e) { } });
      V.know = k; W.paint();
    });
  }

  function stats(ev) {
    var now = Date.now(), S = {};
    Object.keys(W.MeridianAdapters ? W.MeridianAdapters.SLOTS : {}).forEach(function (s) { S[s] = { used: 0, missing: 0, pass: 0, fail: 0, apps: {}, days: [], fails: [], last: 0 }; for (var i = 0; i < 14; i++) S[s].days.push([0, 0]); });
    ev.forEach(function (e) {
      var s = S[e.slot]; if (!s) return;
      var age = now - e.at, d = Math.floor(age / DAY);
      if (e.kind === "pass" || e.kind === "fail") { if (d < 14) s.days[13 - d][e.kind === "pass" ? 0 : 1]++; if (age < 30 * DAY) s[e.kind]++; if (e.kind === "fail") s.fails.push(e); }
      else if (age < 7 * DAY) { s[e.kind]++; s.apps[e.app] = (s.apps[e.app] || 0) + 1; }
      s.last = Math.max(s.last, e.at);
    });
    Object.keys(S).forEach(function (k) { var s = S[k]; s.n = s.pass + s.fail; s.rate = s.n ? s.pass / s.n : null; s.fails = s.fails.slice(-3).reverse(); });
    return S;
  }
  function files() {
    var have = {}, loaded = {};
    (X.mesh && X.mesh.adapters || []).forEach(function (a) { have[a.slot] = (have[a.slot] || []).concat(a.file); });
    var lm = (W.meshModels ? meshModels() : []).filter(function (m) { return m.id === X.mesh.loaded; })[0];
    if (lm && lm.loraIds) Object.keys(lm.loraIds).forEach(function (f) { var s = W.MeridianAdapters ? W.MeridianAdapters.slotOf(f) : ""; if (s) loaded[s] = true; });
    return { have: have, loaded: loaded, model: lm ? lm.name : "" };
  }
  function ring(rate) {
    var r = 22, c = 2 * Math.PI * r, p = rate == null ? 0 : rate, col = rate == null ? "rgba(127,127,127,.35)" : rate >= .8 ? "#3ecf8e" : rate >= .5 ? "#f5b544" : "#ff6b6b";
    return '<svg class="ad-ring" viewBox="0 0 56 56"><circle cx="28" cy="28" r="' + r + '" fill="none" stroke="rgba(127,127,127,.18)" stroke-width="6"/>'
      + '<circle cx="28" cy="28" r="' + r + '" fill="none" stroke="' + col + '" stroke-width="6" stroke-linecap="round" stroke-dasharray="' + (c * p).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 28 28)"/>'
      + '<text x="28" y="32" text-anchor="middle" font-size="13" fill="currentColor">' + (rate == null ? "–" : Math.round(rate * 100) + "%") + '</text></svg>';
  }
  function spark(days) {
    var max = Math.max(1, Math.max.apply(null, days.map(function (d) { return d[0] + d[1]; })));
    return '<svg class="ad-spark" viewBox="0 0 140 30" preserveAspectRatio="none">' + days.map(function (d, i) {
      var x = i * 10 + 1, hp = d[0] / max * 28, hf = d[1] / max * 28;
      return '<rect x="' + x + '" y="' + (30 - hp - hf) + '" width="8" height="' + hf + '" fill="#ff6b6b" rx="1"/><rect x="' + x + '" y="' + (30 - hp) + '" width="8" height="' + hp + '" fill="#3ecf8e" rx="1"/>';
    }).join("") + '</svg>';
  }
  function ago(t) { var m = Math.round((Date.now() - t) / 60000); return m < 60 ? m + " min" : m < 1440 ? Math.round(m / 60) + " h" : Math.round(m / 1440) + " d"; }

  function body() {
    var A = W.MeridianAdapters; if (!A) return '<p class="x-muted">meridian-adapters.js is missing.</p>';
    if (!V.knowAsked) knowLoad();
    var ev = fold(), S = stats(ev), F = files(), K = V.know || {}, tr = {};
    try { (MeridianPage.need("learn.trainAll") ? MeridianPage.need("learn.trainAll")() : []).forEach(function (r) { tr[r.role] = (tr[r.role] || 0) + (r.outcome === "fail" || r.outcome == null ? 0 : 1); }); } catch (e) { }
    var slots = Object.keys(A.SLOTS), trained = slots.filter(function (s) { return F.have[s]; }).length, loaded = slots.filter(function (s) { return F.loaded[s]; }).length;
    var tot = slots.reduce(function (a, s) { a.u += S[s].used + S[s].missing; a.p += S[s].pass; a.f += S[s].fail; return a; }, { u: 0, p: 0, f: 0 });
    var h = '<div class="ad-top">'
      + '<div class="ad-kpi"><b>' + trained + '<small>/' + slots.length + '</small></b><span>trained on the phone</span></div>'
      + '<div class="ad-kpi"><b>' + loaded + '</b><span>loaded' + (F.model ? " on " + W.esc(F.model) : "") + '</span></div>'
      + '<div class="ad-kpi"><b>' + tot.u + '</b><span>requests, 7 days</span></div>'
      + '<div class="ad-kpi"><b>' + (tot.p + tot.f ? Math.round(tot.p / (tot.p + tot.f) * 100) + "%" : "–") + '</b><span>jobs passed, 30 days</span></div></div>';
    /* 3.0.00: the adapters are made for one base only; say so, and say it louder when another model is loaded */
    var base = A.BASE || "Qwen3.5-4B", other = F.model && A.forBase && !A.forBase(F.model);
    h += '<p class="x-muted"><b>Made only for ' + W.esc(base) + '.</b> All ' + slots.length + ' adapters were trained on ' + W.esc(base)
      + ' and load only with a ' + W.esc(base) + ' model (any quant of it, such as Q4_K_M). With another model they stay off and that model answers on its own.'
      + (other ? ' <b>Loaded now: ' + W.esc(F.model) + ', so no adapter is in use.</b>' : '') + '</p>';
    /* the teacher (Chat › Instructions › Teacher) writes 50 Q&A items for the weakest slot that learns from items:
       the lowest pass rate, then the fewest training rows; qa_review.py collect and verify check them before training */
    var tslots = (MeridianPage.need("chat.teacherItemSlots") || []).filter(function (s) { return A.SLOTS[s]; }), weak = "";
    if (tslots.length && MeridianPage.need("chat.teacherReady") && MeridianPage.need("chat.teacherReady")()) weak = tslots.slice().sort(function (a, b) {
      var ra = S[a].rate == null ? 1 : S[a].rate, rb = S[b].rate == null ? 1 : S[b].rate;
      return ra !== rb ? ra - rb : ((K[a] || {}).rows || 0) - ((K[b] || {}).rows || 0);
    })[0];
    h += '<div class="ad-sort">' + [["weak", "Weakest first"], ["strong", "Strongest first"], ["name", "By name"]].map(function (o) { return '<button type="button" class="st-chip' + (V.sort === o[0] ? " on" : "") + '" data-adsort="' + o[0] + '">' + o[1] + '</button>'; }).join("")
      + '<button type="button" class="st-chip" id="ad-ref">Refresh</button>'
      + (weak ? '<button type="button" class="st-chip" data-adteach="' + W.esc(weak) + '"' + (V.teach ? " disabled" : "") + '>' + (V.teach ? "Teacher writing for " + W.esc(V.teach) + "…" : "Ask the teacher for 50 items · " + W.esc(weak)) + '</button>' : "") + '</div>';
    var order = slots.slice().sort(function (a, b) {
      if (V.sort === "name") return a < b ? -1 : 1;
      var ra = S[a].rate, rb = S[b].rate; ra = ra == null ? (V.sort === "weak" ? 2 : -1) : ra; rb = rb == null ? (V.sort === "weak" ? 2 : -1) : rb;
      return V.sort === "weak" ? ra - rb : rb - ra;
    });
    h += '<div class="ad-grid">' + order.map(function (s) {
      var st = S[s], k = K[s], status = F.loaded[s] ? ["on", "loaded"] : F.have[s] ? ["mid", "on the phone, not loaded"] : ["off", "not trained · the base answers"];
      var apps = Object.keys(st.apps).map(function (a) { return a + " " + st.apps[a]; }).join(" · ");
      var c = '<div class="ad-card' + (V.open === s ? " open" : "") + '" data-adopen="' + s + '"><div class="ad-h"><div><b>' + W.esc(s) + '</b><small>' + W.esc(A.SLOTS[s]) + '</small></div>' + ring(st.rate) + '</div>'
        + '<div class="ad-pill ' + status[0] + '">' + status[1] + '</div>'
        + '<div class="ad-row"><span>' + (st.used + st.missing) + ' requests (7 d)' + (st.missing ? ", " + st.missing + " without it" : "") + '</span><span>' + st.pass + ' ✓ · ' + st.fail + ' ✗ (30 d)</span></div>'
        + spark(st.days);
      if (V.open === s) {
        c += '<div class="ad-more">'
          + '<p><b>Used by</b> ' + (apps || "no app yet") + (st.last ? ' · last ' + ago(st.last) + ' ago' : '') + '</p>'
          + '<p><b>Where it breaks</b></p>' + (st.fails.length ? st.fails.map(function (e) { return '<p class="ad-err">' + ago(e.at) + ' ago · ' + W.esc(e.app) + (e.job ? " · " + W.esc(e.job) : "") + '<br>' + W.esc(e.err || "(no error text)") + '</p>'; }).join("") : '<p class="x-muted">No failures recorded.</p>')
          + '<p><b>What it knows</b></p>' + (k ? '<p class="x-muted">' + k.rows + ' training rows from ' + k.items + ' verified items' + (k.cards ? ', ' + k.cards + ' cards' : '') + ' · built ' + W.esc(k.built) + '</p>'
            + Object.keys(k.branches || {}).map(function (b) { var n = k.branches[b], w = Math.round(n / k.rows * 100); return '<div class="ad-br"><span>' + W.esc(b) + '</span><i style="width:' + w + '%"></i><em>' + n + '</em></div>'; }).join("")
            : '<p class="x-muted">No training data summary yet (tools/qa_to_train.py writes Download/meridian-train/knowledge_' + W.esc(s) + '.json).</p>')
          + '<p class="x-muted">From Chat\'s own use, ready to export: ' + (tr[s] || 0) + ' answers.</p>'
          + (tslots.indexOf(s) >= 0 && MeridianPage.need("chat.teacherReady") && MeridianPage.need("chat.teacherReady")() ? '<div class="ad-sort"><button type="button" class="st-chip" data-adteach="' + W.esc(s) + '"' + (V.teach ? " disabled" : "") + '>' + (V.teach === s ? "Teacher writing…" : "Ask the teacher for 50 items") + '</button></div>' : "")
          + (F.have[s] ? '<p class="x-muted" style="word-break:break-all">' + W.esc(F.have[s].join(", ")) + '</p>' : '<p class="x-muted">Put <i>&lt;base&gt;.' + W.esc(s) + '.lora.gguf</i> in the models folder and scan.</p>')
          + '</div>';
      }
      return c + '</div>';
    }).join("") + '</div>';
    return h;
  }
  function wire() {
    document.querySelectorAll("[data-adsort]").forEach(function (b) { b.onclick = function () { V.sort = b.getAttribute("data-adsort"); W.paint(); }; });
    document.querySelectorAll("[data-adopen]").forEach(function (b) { b.onclick = function () { var s = b.getAttribute("data-adopen"); V.open = V.open === s ? "" : s; W.paint(); }; });
    var r = document.getElementById("ad-ref"); if (r) r.onclick = function (e) { e.stopPropagation(); knowLoad(); W.paint(); };
    document.querySelectorAll("[data-adteach]").forEach(function (b) {
      b.onclick = function (e) {
        e.stopPropagation(); if (V.teach || !MeridianPage.need("rescue.teacherItems")) return;
        V.teach = b.getAttribute("data-adteach"); W.paint();
        Promise.resolve(MeridianPage.need("rescue.teacherItems")(V.teach)).catch(function () { }).then(function () { V.teach = ""; W.paint(); });
      };
    });
  }
  var css = document.createElement("style");
  css.textContent = ".ad-top{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:6px 0 10px}.ad-kpi{border-radius:14px;padding:10px 12px;background:linear-gradient(160deg,rgba(127,127,127,.12),rgba(127,127,127,.04));border:1px solid rgba(127,127,127,.18)}"
    + ".ad-kpi b{display:block;font-size:22px}.ad-kpi b small{font-size:13px;opacity:.6}.ad-kpi span{font-size:12px;opacity:.7}.ad-sort{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 10px}"
    + ".ad-grid{display:grid;grid-template-columns:1fr;gap:10px}.ad-card{border-radius:16px;padding:12px;border:1px solid rgba(127,127,127,.2);background:rgba(127,127,127,.06);cursor:pointer}"
    + ".ad-h{display:flex;justify-content:space-between;align-items:center;gap:10px}.ad-h small{display:block;font-size:12px;opacity:.7;margin-top:2px}.ad-ring{width:56px;height:56px;flex:none}"
    + ".ad-pill{display:inline-block;font-size:11px;border-radius:10px;padding:2px 8px;margin:6px 0}.ad-pill.on{background:rgba(62,207,142,.2);color:#3ecf8e}.ad-pill.mid{background:rgba(245,181,68,.2);color:#f5b544}.ad-pill.off{background:rgba(127,127,127,.18);opacity:.8}"
    + ".ad-row{display:flex;justify-content:space-between;font-size:12px;opacity:.8;margin:2px 0 6px}.ad-spark{width:100%;height:30px;display:block}.ad-spark rect{stroke:none!important}.ad-more{margin-top:8px;font-size:13px}.ad-more p{margin:6px 0}"
    + ".ad-err{border-left:3px solid #ff6b6b;padding-left:8px;font-size:12px;word-break:break-word}.ad-br{display:grid;grid-template-columns:1fr 80px 32px;gap:6px;align-items:center;font-size:12px;margin:3px 0}"
    + ".ad-br i{display:block;height:6px;border-radius:3px;background:var(--accent,#7aa2ff)}.ad-br em{font-style:normal;opacity:.7;text-align:right}";
  (document.head || document.documentElement).appendChild(css);
  W.MeridianAdapterPage = { body: body, wire: wire, stats: function () { return stats(fold()); } };
})(window);
