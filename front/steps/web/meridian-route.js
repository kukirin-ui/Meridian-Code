/* MERIDIAN_ROUTE  meridian-route.js: the way of a piece of work, shown while the owner waits for it. When a run (front/steps
   meridian-steps.js) takes longer than a moment, this opens by itself where the pill stood: every place the work has been to,
   from the ask to where it is now, with a light that travels to the working place, what is done there in words, what the place before gave it, and the time.
   It draws only what the run said; a place it has not reached is not drawn. It never holds the owner up: a touch anywhere else,
   typing or its × folds it into the pill again, and it goes away soon after the end.

   window.MeridianRoute
     show(run, meta, more) -> bool   more: the other runs that work now, one line each; a tap brings that one up. run: the run the pill would show; meta: { icon(kind), word(kind), secs(ms), stays(run) }.
                               true: it is on the screen, so the pill is not
     html(run, meta, t)        the drawing as a string, for a page that has its own place for it (Chat's waiting answer)
     places(run)               [{ kind, label, n, state, ms }] what is drawn
     fold(id)                  the pill again for this run */
(function (W) {
  "use strict";
  if (W.MeridianRoute) return;
  var D = W.document || null, WAIT = 1200, MOST = 4, el = null, sig = "", folded = {}, chosen = "", styled = false, opened = 0;
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  /* neighbouring steps of one kind are one place; the last few places are drawn, and the ask they all come from */
  function places(r, meta, t) {
    var out = []; t = t || Date.now();
    (r && r.steps || []).forEach(function (s) {
      var p = out[out.length - 1]; if (!p || p.kind !== s.kind) out.push(p = { kind: s.kind, n: 0, t0: s.t0, t1: s.t0, on: false, bad: false });
      p.n++; if (!s.end) p.on = true; else p.bad = s.ok === false; p.t1 = Math.max(p.t1, s.end || t);
    });
    return out.map(function (p, i) {
      var last = i === out.length - 1, here = !r.end && last;
      return { kind: p.kind, label: (meta && meta.word ? meta.word(p.kind) : p.kind) + (p.n > 1 ? " ×" + p.n : ""), n: p.n, ms: p.t1 - p.t0, state: here ? "on" : p.bad || last && r.ok === false ? "bad" : "ok", key: i };
    });
  }
  /* what the last place gave to the one that works now: the first line of its own words, as the step said them */
  function got(r, meta) {
    for (var i = r.steps.length - 1; i >= 0; i--) {
      var s = r.steps[i], w = s.end && !s.cut ? String(s.out || s.detail || "").split("\n").map(function (l) { return l.trim(); }).filter(Boolean)[0] : "";
      if (w) return { from: meta.word(s.kind), words: w.slice(0, 160), ok: s.ok !== false };
    }
    return null;
  }
  function gotHtml(r, meta) { var g = got(r, meta); return g ? "<b>" + esc(g.from) + (g.ok ? " gave" : " found") + "</b> " + esc(g.words) : ""; }
  function html(r, meta, t) {
    t = t || Date.now(); var p = places(r, meta, t), cut = Math.max(0, p.length - MOST), show = p.slice(cut), last = r.steps[r.steps.length - 1];
    var now = last ? last.title : r.title, live = last && !last.end ? last.live || "" : "";
    var h = '<div class="mrt-say"><b>' + esc(r.end ? (r.ok === false ? "Stopped" : "Done") : now) + '</b><time>' + esc(meta.secs((r.end || t) - r.t0)) + '</time><span>' + esc(r.end ? r.summary || r.title : live || r.title) + "</span></div>";
    h += '<div class="mrt-way"><div class="mrt-place ok"><i class="mrt-from"></i><b>' + (cut ? "+" + cut : "You") + "</b></div>";
    show.forEach(function (x) {
      h += '<div class="mrt-road ' + x.state + '"><i></i></div><div class="mrt-place ' + x.state + (x.kind === "model" ? " mind" : "") + '"><i>' + meta.icon(x.state === "bad" ? "note" : x.kind) + "</i><b>" + esc(x.label) + "</b><small>" + (x.state === "on" ? "" : esc(meta.secs(x.ms))) + "</small></div>";
    });
    return h + '</div><p class="mrt-got' + ((got(r, meta) || { ok: true }).ok ? "" : " bad") + '">' + gotHtml(r, meta) + "</p>";
  }
  var CSS = ".mrt{position:fixed;left:12px;right:12px;top:74px;z-index:2147482500;max-width:560px;margin:0 auto;padding:12px 14px 10px;border-radius:16px;color:var(--st-fg);background:var(--st-bg);border:1px solid var(--st-line2);"
    + "box-shadow:0 14px 40px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.07);font:400 13px/1.35 system-ui,sans-serif;animation:mrt-in .28s cubic-bezier(.2,.8,.2,1)}"
    + "@keyframes mrt-in{from{opacity:0;transform:translateY(-10px) scale(.97)}to{opacity:1;transform:none}}"
    + ".mrt-x{position:absolute;right:2px;top:2px;width:40px;height:40px;border:0;background:none;color:var(--st-mut);font-size:18px}"
    + ".mrt-say{display:grid;grid-template-columns:1fr auto;gap:1px 10px;padding-right:26px}.mrt-say b{font-weight:600;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
    + ".mrt-say time{color:var(--st-mut);font-variant-numeric:tabular-nums}.mrt-say span{grid-column:1/-1;color:var(--st-mut);font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-height:1.35em}"
    + ".mrt-way{display:flex;align-items:flex-start;margin-top:10px}"
    + ".mrt-place{flex:none;width:52px;text-align:center;position:relative;--k:var(--st-a)}.mrt-place.mind{--k:#a78bfa}.mrt-place.bad{--k:var(--st-bad)}"
    + ".mrt-place>i{display:grid;place-items:center;width:30px;height:30px;margin:0 auto;border-radius:50%;position:relative;border:1.5px solid color-mix(in srgb,var(--k) 55%,transparent);background:color-mix(in srgb,var(--k) 12%,transparent);font-style:normal}"
    + ".mrt-place svg{width:15px;height:15px;fill:none;stroke:var(--k);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}"
    + ".mrt-place>b{display:block;margin-top:5px;font-weight:500;font-size:11px;white-space:nowrap}.mrt-place>small{display:block;color:var(--st-mut);font-size:10.5px;min-height:1.3em;font-variant-numeric:tabular-nums}"
    + ".mrt-place>i.mrt-from{width:12px;height:12px;margin:9px auto;background:var(--k);border:0}"
    + ".mrt-place.on>i{border-color:var(--k);animation:mrt-pop .3s ease-out}.mrt-place.on>i::after{content:'';position:absolute;inset:-2px;border-radius:50%;border:1.5px solid var(--k);animation:mrt-ring 1.6s ease-out infinite}"
    + "@keyframes mrt-pop{from{transform:scale(.6)}to{transform:none}}@keyframes mrt-ring{from{transform:scale(1);opacity:.8}to{transform:scale(1.75);opacity:0}}"
    + ".mrt-got{margin:8px 0 0;padding:7px 10px;border-radius:9px;background:color-mix(in srgb,var(--st-a) 8%,transparent);font-size:12.5px;line-height:1.4;color:var(--st-mut);max-height:2.9em;overflow:hidden}.mrt-got:empty{display:none}.mrt-got b{color:var(--st-fg);font-weight:600}.mrt-got.bad{background:color-mix(in srgb,var(--st-bad) 12%,transparent)}"
    + ".mrt-more{display:flex;align-items:center;gap:8px;width:100%;min-height:40px;padding:0 2px;border:0;border-top:1px solid var(--st-line);background:none;color:inherit;font:inherit;font-size:13px;text-align:left}.mrt-got+.mrt-all{margin-top:8px}.mrt-more b{font-weight:600}.mrt-more span{flex:1;min-width:0;color:var(--st-mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mrt-more time{color:var(--st-mut);font-variant-numeric:tabular-nums}.mrt-rest{margin:4px 0 0;color:var(--st-mut);font-size:12px}"
    + ".mrt-road{flex:1;min-width:10px;height:2px;margin:15px -8px 0;overflow:hidden;background:color-mix(in srgb,var(--st-a) 45%,transparent);border-radius:2px}.mrt-road.on{background:color-mix(in srgb,var(--st-a) 18%,transparent)}.mrt-road.bad{background:color-mix(in srgb,var(--st-bad) 45%,transparent)}"
    + ".mrt-road.on i{display:block;height:100%;width:60%;background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--st-a) 60%,#fff));transform:translateX(-100%);animation:mrt-go 1.1s cubic-bezier(.45,0,.4,1) infinite}"
    + "@keyframes mrt-go{to{transform:translateX(170%)}}"
    + "@media (prefers-reduced-motion:reduce){.mrt,.mrt *,.mrt *::after{animation:none!important}.mrt-road.on i{transform:none;width:100%}}"
    + "html[data-mglow=off] .mrt *,html[data-mglow=off] .mrt *::after{animation:none!important}";
  function style() { if (styled || !D) return; styled = true; var s = D.createElement("style"); s.id = "meridian-route-css"; s.textContent = CSS; (D.head || D.documentElement).appendChild(s); }
  function away() { if (el) { el.remove(); el = null; sig = ""; } }
  function fold(id) { folded[id] = 1; away(); }
  function typing() { var a = D && D.activeElement; return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName || "")) || !!(a && a.isContentEditable); }

  /* several works at once: each has its line, and the owner picks whose way he sees */
  function others(more, meta, t) {
    return more.slice(0, 3).map(function (x) { var l = x.steps[x.steps.length - 1]; return '<button type="button" class="mrt-more" data-mrt-run="' + esc(x.id) + '"><b>' + esc(x.engine) + "</b><span>" + esc(l ? l.live || l.title : x.title) + "</span><time>" + esc(meta.secs(t - x.t0)) + "</time></button>"; }).join("")
      + (more.length > 3 ? '<p class="mrt-rest">and ' + (more.length - 3) + " more</p>" : "");
  }
  function show(r, meta, more) {
    var t = Date.now(); more = (more || []).slice();
    if (r && chosen && chosen !== r.id) { var pick = more.filter(function (x) { return x.id === chosen; })[0]; if (pick) { more[more.indexOf(pick)] = r; r = pick; if (more[0] && more[0].end) more = more.filter(function (x) { return !x.end; }); } else chosen = ""; }
    if (!D || !D.body || !r || folded[r.id] || (r.end ? !el || el.__run !== r.id : t - r.t0 < WAIT || typing())) { away(); return false; }
    style();
    if (!el) {
      el = D.createElement("div"); el.className = "mst mrt"; el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite"); opened = t;
      el.addEventListener("click", function (e) {
        var x = e.target && e.target.closest && e.target.closest(".mrt-x"), o = e.target && e.target.closest && e.target.closest("[data-mrt-run]"), id = el && el.__run; if (!id) return;
        if (o) { chosen = o.getAttribute("data-mrt-run"); if (W.MeridianSteps && W.MeridianSteps.repaint) W.MeridianSteps.repaint(); return; }
        fold(id); if (!x && W.MeridianSteps) W.MeridianSteps.open(id);
      });
      D.body.appendChild(el);
    }
    el.__run = r.id;
    /* the drawing is made again only when a place is reached or left: in between the words and the time change in it, so the light runs on */
    var s = r.id + "|" + (r.end ? "end" : "") + places(r, meta, t).map(function (p) { return p.kind + p.n + p.state; }).join(",");
    if (s !== sig) { sig = s; el.innerHTML = html(r, meta, t) + '<div class="mrt-all"></div><button type="button" class="mrt-x" aria-label="Make it small">×</button>'; }
    else {
      var last = r.steps[r.steps.length - 1], b = el.querySelector(".mrt-say b"), c = el.querySelector(".mrt-say time"), d = el.querySelector(".mrt-say span");
      if (b && !r.end && last) b.textContent = last.title; if (c) c.textContent = meta.secs((r.end || t) - r.t0); if (d && !r.end) d.textContent = last && !last.end && last.live || r.title;
      var g = el.querySelector(".mrt-got"), gh = gotHtml(r, meta); if (g && g.__was !== gh) { g.__was = gh; g.innerHTML = gh; }
    }
    var all = el.querySelector(".mrt-all"), ah = others(more, meta, t);
    if (all && all.__was !== ah) {
      /* only the words change while the same works go on, so a tap on a line is never lost to a redraw */
      var ids = more.slice(0, 3).map(function (x) { return x.id; }).join(); if (all.__ids === ids && all.children) { var tmp = D.createElement("div"); tmp.innerHTML = ah; for (var i = 0; i < all.children.length; i++) if (tmp.children[i] && all.children[i].innerHTML !== tmp.children[i].innerHTML) all.children[i].innerHTML = tmp.children[i].innerHTML; } else all.innerHTML = ah;
      all.__ids = ids; all.__was = ah;
    }
    return true;
  }
  /* the owner does something else: it is out of his way at once. The touch that started the work is over before it opens */
  if (D && D.addEventListener) D.addEventListener("pointerdown", function (e) { if (el && !el.contains(e.target) && Date.now() - opened > 250) { fold(el.__run); if (W.MeridianSteps && W.MeridianSteps.repaint) W.MeridianSteps.repaint(); } }, true);
  W.MeridianRoute = { show: show, html: html, places: function (r) { return places(r); }, got: got, fold: fold };
  if (typeof module !== "undefined" && module.exports) module.exports = W.MeridianRoute;
})(typeof window !== "undefined" ? window : globalThis);
