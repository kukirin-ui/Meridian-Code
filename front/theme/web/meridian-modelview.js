/* The models, drawn: what they really ran at, answer by answer, and how the phone's memory is filled right now.
   One picture for every app (Core > Boot, Chat > Models). It draws only what was measured: Core's record of the answers
   (tlm.answers), the phone's own memory readings, and what each model server holds (its numbers.json).
     MeridianModelView.html(key, { answers, memory: { totalMb, freeMb, ports: [{port, model, ownMb, heldMb}] } }) -> html
   A tap is answered here: the switch, a model's name, a layer of the memory, a point of the graph. */
(function (W) {
  "use strict";
  var S = {}, SHOWN = 48, D = W.document;
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : "&quot;"; }); }
  function num(v) { v = Number(v); return isFinite(v) ? v : 0; }
  function gb(mb) { return mb >= 1000 ? (mb / 1024).toFixed(1) + " GB" : Math.round(mb) + " MB"; }
  function name(m) { return String(m || "").replace(/^.*\//, "").replace(/\.(gguf|litertlm)$/i, "").replace(/[-_.](MTP|UD|it|Instruct)?-?(I?Q\d\w*|F16|BF16|MXFP4)$/i, ""); }
  /* a colour belongs to a model, whatever else is shown; the small helpers share the quiet one */
  function slot(m) { m = String(m || "").toLowerCase(); return /minicpm/.test(m) ? 1 : /gpt-?oss/.test(m) ? 2 : /35b/.test(m) ? 3 : /(^|[^.\d])4b/.test(m) ? 4 : 0; }
  function st(key) { return S[key] || (S[key] = { tab: "memory", part: "", model: "", at: -1, data: {} }); }

  /* ---- memory: layers, the free part above them */
  function layers(m) {
    var total = num(m.totalMb), free = Math.max(0, num(m.freeMb)), out = [], own = 0, file = 0;
    if (total <= 0) return null;
    (m.ports || []).forEach(function (p) {
      var o = num(p.ownMb), f = Math.max(0, num(p.heldMb) - o); if (o + f < 1) return;
      own += o; file += f; out.push({ id: String(p.port), port: p.port, model: name(p.model), slot: slot(p.model), own: o, file: f, mb: o + f });
    });
    /* the model file's pages count as free for Android (it may take them back), so they come out of the free part, not out of the rest */
    var open = Math.max(0, free - file), rest = Math.max(0, total - open - own - file);
    out.sort(function (a, b) { return b.mb - a.mb; });
    return { total: total, open: open, all: [{ id: "rest", model: m.asked ? "Android, apps and " + name(m.asked) : "Android and apps", slot: -1, own: rest, file: 0, mb: rest }].concat(out) };
  }
  function edge(y, seed, w, amp) {   /* a calm hand-drawn line, always the same for the same layer */
    var a = Math.sin(seed * 1.7) * amp, b = Math.cos(seed * 2.3) * amp;
    return "M0 " + (y + a * 0.4).toFixed(1) + " C" + (w * 0.22).toFixed(0) + " " + (y - a).toFixed(1) + " " + (w * 0.36).toFixed(0) + " " + (y + b).toFixed(1) + " " + (w * 0.54).toFixed(0) + " " + (y + a * 0.3).toFixed(1) + " S" + (w * 0.86).toFixed(0) + " " + (y - b).toFixed(1) + " " + w + " " + (y + b * 0.4).toFixed(1);
  }
  function memory(key, s) {
    var L = layers(s.data.memory || {}), w = 340, h = 214;
    if (!L) return '<div class="mv-none"><b>The memory was not read yet</b><span>Core reads it from the phone; it stands here a moment after the page opens.</span></div>';
    var y = h, svg = "", defs = "", px = h / L.total;
    L.all.forEach(function (l, i) {
      var top = y - Math.max(l.mb * px, l.port ? 9 : 0), t = y - top, amp = Math.min(4.5, t / 5), seed = l.port ? num(l.port) % 97 : 5, id = "mvg" + key + l.id, on = s.part === l.id, c = l.slot < 0 ? "var(--mvr)" : "var(--mv" + l.slot + ")";
      defs += '<linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + c + '" stop-opacity="' + (l.slot < 0 ? ".5" : ".62") + '"/><stop offset="1" stop-color="' + c + '" stop-opacity="' + (l.slot < 0 ? ".22" : ".3") + '"/></linearGradient>';
      svg += '<g class="mv-l' + (on ? " on" : s.part ? " dim" : "") + '" data-mv-part="' + esc(l.id) + '" role="button" tabindex="0" aria-label="' + esc(l.model + ", " + gb(l.mb)) + '">'
        + '<path class="mv-base" d="' + edge(top, seed, w, amp) + " V" + (y + 6) + ' H0 Z"/><path d="' + edge(top, seed, w, amp) + " V" + (y + 6) + ' H0 Z" fill="url(#' + id + ')"/>';
      for (var k = 1; k <= 3 && k * 11 < t - 4; k++) svg += '<path class="mv-c" d="' + edge(top + k * 11, seed + k * 0.35, w, amp * (1 - k * 0.2)) + '" stroke="' + c + '" stroke-opacity="' + (0.34 - k * 0.08).toFixed(2) + '"/>';
      svg += '<path class="mv-e" d="' + edge(top, seed, w, amp) + '" stroke="' + c + '"/>';
      /* touched: where its own memory ends and its file begins */
      if (on && l.port && l.file > 1 && l.own > 1 && t > 40) svg += '<path class="mv-e" d="' + edge(top + l.file / l.mb * t, seed + 1, w, amp * 0.6) + '" stroke="' + c + '" stroke-dasharray="3 5" style="stroke-width:1.2"/>';
      if (t >= 20) svg += '<text x="13" y="' + (top + t / 2 + 4.5).toFixed(1) + '">' + esc(l.model) + '</text><text class="n" x="' + (w - 13) + '" y="' + (top + t / 2 + 4.5).toFixed(1) + '">' + gb(l.mb) + "</text>";
      svg += "</g>"; y = top;
    });
    if (y > 18) svg = '<text class="f" x="13" y="' + Math.max(15, y / 2 + 4).toFixed(1) + '">Free</text><text class="n f" x="' + (w - 13) + '" y="' + Math.max(15, y / 2 + 4).toFixed(1) + '">' + gb(L.open) + "</text>" + svg;
    var p = L.all.filter(function (l) { return l.id === s.part; })[0], say = "Tap a layer. " + gb(L.total) + " in all, " + gb(L.open) + " free.";
    if (p && p.port) say = p.model + " on " + p.port + ": " + gb(p.own) + " its own" + (p.file >= 1 ? ", " + gb(p.file) + " of its file, which Android may take back at any time" : "") + ".";
    else if (p && s.data.memory && s.data.memory.asked) say = name(s.data.memory.asked) + " is being measured on a place of its own; its memory is counted here.";
    else if (p) say = "Everything that is not a model: Android, the open apps and what the graphics chip holds.";
    return '<svg class="mv-m" viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="Memory of the phone"><defs>' + defs + "</defs>" + svg + '</svg><p class="mv-say">' + esc(say) + "</p>";
  }

  /* ---- speed: one point an answer, a line for each model */
  function nice(v) { var s = [5, 10, 15, 20, 30, 40, 60, 80, 120, 160, 240, 400, 800, 1600]; for (var i = 0; i < s.length; i++) if (v <= s[i]) return s[i]; return Math.ceil(v / 1000) * 1000; }
  function series(list) {
    var by = {}, order = [];
    list.forEach(function (a, i) { var n = name(a.model); if (!by[n]) { by[n] = { model: n, slot: slot(n), pts: [] }; order.push(by[n]); } by[n].pts.push({ i: i, a: a }); });
    return order.sort(function (a, b) { return (a.slot || 9) - (b.slot || 9) || b.pts.length - a.pts.length; });
  }
  function line(p) {   /* smooth and never above or below its points */
    var d = "M" + p[0][0].toFixed(1) + " " + p[0][1].toFixed(1);
    for (var i = 1; i < p.length; i++) { var mx = ((p[i - 1][0] + p[i][0]) / 2).toFixed(1); d += " C" + mx + " " + p[i - 1][1].toFixed(1) + " " + mx + " " + p[i][1].toFixed(1) + " " + p[i][0].toFixed(1) + " " + p[i][1].toFixed(1); }
    return d;
  }
  function when(at) { var d = new Date(num(at)), z = function (n) { return (n < 10 ? "0" : "") + n; }; return z(d.getDate()) + "." + z(d.getMonth() + 1) + ". " + z(d.getHours()) + ":" + z(d.getMinutes()); }
  function speed(key, s) {
    var list = (s.data.answers || []).filter(function (a) { return a && num(a.tps) > 0; }).slice(-SHOWN), w = 340, h = 176, x0 = 30, x1 = w - 12, y0 = h - 10, y1 = 12;
    if (!list.length) return '<div class="mv-none"><b>No answer measured yet</b><span>Every answer of a model on this phone adds a point here, whichever app asked for it.</span></div>';
    var all = series(list), max = nice(Math.max.apply(null, list.map(function (a) { return num(a.tps); }))), step = list.length > 1 ? (x1 - x0) / (list.length - 1) : 0;
    var X = function (i) { return list.length > 1 ? x0 + i * step : (x0 + x1) / 2; }, Y = function (v) { return y0 - v / max * (y0 - y1); }, svg = "";
    if (s.model && !all.some(function (g) { return g.model === s.model; })) s.model = "";
    [0, 0.5, 1].forEach(function (k) { svg += '<path class="mv-g" d="M' + x0 + " " + Y(max * k).toFixed(1) + " H" + x1 + '"/><text class="ax" x="' + (x0 - 7) + '" y="' + (Y(max * k) + 3.5).toFixed(1) + '">' + (max * k % 1 ? (max * k).toFixed(1) : max * k) + "</text>"; });
    var at = s.at >= 0 && s.at < list.length ? s.at : -1;
    if (at >= 0) svg += '<path class="mv-x" d="M' + X(at).toFixed(1) + " " + y1 + " V" + y0 + '"/>';
    all.forEach(function (g) {
      var c = "var(--mv" + g.slot + ")", p = g.pts.map(function (q) { return [X(q.i), Y(num(q.a.tps))]; });
      svg += '<g class="' + (s.model && s.model !== g.model ? "mv-dim" : "") + '">';
      if (p.length > 1) svg += '<path class="mv-s" d="' + line(p) + '" stroke="' + c + '"/>';
      g.pts.forEach(function (q, k) { svg += '<circle class="mv-p" cx="' + p[k][0].toFixed(1) + '" cy="' + p[k][1].toFixed(1) + '" r="' + (q.i === at ? 6 : 4) + '" fill="' + c + '"/>'; });
      svg += "</g>";
    });
    var chips = '<div class="mv-k">' + all.map(function (g) {
      var last = g.pts[g.pts.length - 1].a, sum = 0, n = 0; g.pts.forEach(function (q) { var z = num(q.a.wrote) || 1; n += z; sum += z / num(q.a.tps); });
      return '<button type="button" data-mv-model="' + esc(g.model) + '" aria-pressed="' + (s.model === g.model) + '"' + (s.model && s.model !== g.model ? ' class="dim"' : "") + '><i style="background:var(--mv' + g.slot + ')"></i><b>' + esc(g.model) + "</b><span>" + num(last.tps).toFixed(1) + " now \u00b7 " + (n / sum).toFixed(1) + " average</span></button>";
    }).join("") + "</div>";
    var a = at >= 0 ? list[at] : null, say = a ? name(a.model) + ": " + num(a.tps).toFixed(1) + " tokens a second, " + Math.round(num(a.wrote)) + " written" + (num(a.pps) > 0 ? ", read at " + Math.round(num(a.pps)) : "") + " \u00b7 " + (a.app ? a.app.charAt(0).toUpperCase() + a.app.slice(1) + ", " : "") + when(a.at)
      : "Tokens a second, the last " + (list.length === 1 ? "answer" : list.length + " answers") + ". Touch the graph for one of them.";
    return '<svg class="mv-v" viewBox="0 0 ' + w + " " + h + '" data-mv-graph="' + list.length + "|" + x0 + "|" + x1 + '" role="img" aria-label="Tokens a second, answer by answer">' + svg + '</svg><p class="mv-say">' + esc(say) + "</p>" + chips;
  }

  function inner(key) {
    var s = st(key), t = function (id, word) { return '<button type="button" role="tab" data-mv-tab="' + id + '" aria-selected="' + (s.tab === id) + '" class="' + (s.tab === id ? "on" : "") + '">' + word + "</button>"; };
    return '<div class="tw-tabs mv-t" role="tablist">' + t("memory", "Memory") + t("speed", "Speed") + "</div>" + (s.tab === "speed" ? speed(key, s) : memory(key, s));
  }
  function html(key, data) { st(key).data = data || {}; return '<div class="mv" data-mv="' + esc(key) + '">' + inner(key) + "</div>"; }
  function tap(e) {
    var t = e.target && e.target.closest ? e.target : null, box = t && t.closest("[data-mv]"); if (!box) return;
    var key = box.getAttribute("data-mv"), s = st(key), b = t.closest("[data-mv-tab],[data-mv-part],[data-mv-model],[data-mv-graph]"); if (!b) return;
    if (b.hasAttribute("data-mv-tab")) s.tab = b.getAttribute("data-mv-tab");
    else if (b.hasAttribute("data-mv-part")) { var p = b.getAttribute("data-mv-part"); s.part = s.part === p ? "" : p; }
    else if (b.hasAttribute("data-mv-model")) { var m = b.getAttribute("data-mv-model"); s.model = s.model === m ? "" : m; s.at = -1; }
    else { var g = b.getAttribute("data-mv-graph").split("|").map(Number), r = b.getBoundingClientRect(), x = (e.clientX - r.left) / (r.width || 1) * 340, i = g[0] > 1 ? Math.round((x - g[1]) / (g[2] - g[1]) * (g[0] - 1)) : 0;
      i = Math.max(0, Math.min(g[0] - 1, i)); i = near(s, i); s.at = s.at === i ? -1 : i; }
    e.stopPropagation(); box.innerHTML = inner(key);
  }
  /* with one model chosen, the touch goes to that model's nearest answer */
  function near(s, i) {
    if (!s.model) return i;
    var list = (s.data.answers || []).filter(function (a) { return a && num(a.tps) > 0; }).slice(-SHOWN), best = i, far = 1e9;
    list.forEach(function (a, k) { if (name(a.model) === s.model && Math.abs(k - i) < far) { far = Math.abs(k - i); best = k; } }); return best;
  }
  if (D && D.addEventListener) {
    D.addEventListener("click", tap, true);
    D.addEventListener("keydown", function (e) { if ((e.key === "Enter" || e.key === " ") && e.target && e.target.getAttribute && e.target.getAttribute("data-mv-part") != null) { e.preventDefault(); tap(e); } }, true);
  }
  W.MeridianModelView = { html: html, name: name, slot: slot, layers: layers, tap: tap, _s: S };
})(typeof window === "undefined" ? globalThis : window);
