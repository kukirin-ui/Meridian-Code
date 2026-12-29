/* Tweaks › llama.cpp › Phones: what people measured on their phones, this phone's chip first. A measurement whose settings are all
   known, on this very chip, can be taken over by the model on the port in work, and taken back with one tap.
   The data is window.PHONE_SETTINGS (hardware/cpu-clusters/conf/phone-settings.json). Settings go through TweaksPro.clean and
   TweaksPro.apply, like every preset. Nobody's speed is promised here: it is the author's, on his phone and at its heat.
   window.MeridianPhones
     chipOf(hay)   the chips a phone's own names match (Core's facts and the graphics chip's name)
     find(q)       the measurements for a word: a phone, a chip, a model
     plan(r, m)    { may, why, was, change: [[name, old, new]], run } for one measurement and a model
     page(m, port) the page */
(function (W) {
  "use strict";
  var P = { chip: "", q: "", at: 0, open: -1, undo: null, msg: "" }, PER = 4;
  var NAME = { backend: "Runs on", threads: "Threads", ngl: "Layers on the graphics chip", b: "Batch", ub: "Physical batch", fa: "Flash attention", ctk: "Chat memory", cores: "Cores" };
  function D() { return W.PHONE_SETTINGS || { chips: [], list: [] }; }
  function e(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function hay() {
    var d = {}, g = ""; try { d = MeridianPage.need("bench.autotune").parseDetect("") || {}; } catch (x) { d = {}; } try { g = localStorage.getItem("m-gpu") || ""; } catch (x) { g = ""; }   /* Core's facts, as Auto-tweak reads them */
    return [d.soc, d.hw, d.plat, d.maker, "|", g].filter(Boolean).join(" ");
  }
  function chipOf(h) { h = String(h || "").toLowerCase(); return h.replace(/[|\s]/g, "") ? D().chips.filter(function (c) { return new RegExp(c.match).test(h); }) : []; }
  function own() { return chipOf(hay()); }
  function chip(id) { return D().chips.filter(function (c) { return c.id === id; })[0] || null; }
  function sort(L) { return L.slice().sort(function (a, b) { return (b.apply ? 1 : 0) - (a.apply ? 1 : 0) || b.write - a.write; }); }
  function of(ids) { return sort(D().list.filter(function (r) { return ids.indexOf(r.chip) >= 0; })); }
  function find(q) { var w = String(q || "").toLowerCase().split(/\s+/).filter(Boolean); return sort(D().list.filter(function (r) { var t = ((r.phone || "") + " " + (chip(r.chip) || {}).name + " " + r.model + " " + r.quant + " " + r.engine).toLowerCase(); return w.every(function (x) { return t.indexOf(x) >= 0; }); })); }
  function word(k, v) { if (v == null || v === "") return "as Meridian picks"; if (k === "backend") return v === "gpu" ? "graphics chip" : v === "cpu" ? "processor" : String(v); return String(v); }
  function plan(r, m) {
    var mine = own().some(function (c) { return c.id === r.chip; }), o = { may: false, why: "", was: {}, change: [], run: null };
    o.why = !mine ? "Measured on another chip: its settings do not fit this phone." : !r.apply ? (r.engine !== "llama.cpp" ? "Measured with " + r.engine + ", another engine." : "The author does not name every setting.") : !m ? "No model on this port yet." : "";
    if (o.why) return o;
    var c = W.TweaksPro.clean({ name: r.phone || r.model, run: r.run }), t = m.tune || {}; o.run = c && c.run ? c.run : {};
    Object.keys(o.run).forEach(function (k) { if (String(t[k] == null ? "" : t[k]) !== String(o.run[k])) { o.change.push([NAME[k] || k, word(k, t[k]), word(k, o.run[k])]); } });
    o.may = o.change.length > 0; if (!o.may) o.why = "The model on this port has these settings already."; return o;
  }
  function speed(r) { return r.write + " t/s written" + (r.read ? ", " + r.read + " read" : ""); }
  function said(r) {
    var u = r.run || {}, out = []; if (r.on) out.push(r.on); if (u.threads) out.push(u.threads + " threads"); if (u.cores) out.push("cores " + u.cores); if (u.ngl) out.push(u.ngl + " layers on the graphics chip"); if (r.ctx) out.push(r.ctx + " tokens of chat");
    if (u.b || u.ub) out.push("batch " + [u.b, u.ub].filter(Boolean).join(" / ")); if (u.fa) out.push("flash attention " + u.fa); if (u.ctk) out.push("chat memory " + u.ctk); return out.join(", ");
  }
  function card(r, i, m) {
    var openNow = P.open === i, h = '<div class="tw-pr ph-m"><div><b>' + e(r.model) + (r.quant ? " · " + e(r.quant) : "") + "</b><span>" + e(speed(r)) + "</span><span>" + e(r.phone || "phone not named") + (r.ram ? ", " + e(r.ram) + " GB" : "") + "</span></div>"
      + '<button type="button" class="tw-b" data-phopen="' + i + '" aria-expanded="' + openNow + '">' + (openNow ? "Close" : "Details") + "</button></div>";
    if (!openNow) return h;
    var pl = plan(r, m), s = said(r);
    return h + '<div class="tw-find ph-d"><b>' + e(s ? s : "The author does not name his settings") + "</b><span>" + e(r.engine + (r.version ? " " + r.version : "")) + (r.note ? ". " + e(r.note) : "") + "</span>"
      + (pl.may ? "<span>" + pl.change.map(function (c) { return e(c[0]) + ": " + e(c[1]) + " → " + e(c[2]); }).join("<br>") + "</span>" : "<span>" + e(pl.why) + "</span>")
      + '<div class="tw-acts"><button type="button" class="tw-b" data-mlink="' + e(r.link) + '">Measured by ' + e(r.by) + (r.date ? ", " + e(r.date) : "") + "</button>"
      + (pl.may ? '<button type="button" class="tw-b pri" data-phapply="' + i + '">Apply</button>' : "") + "</div></div>";
  }
  function shown() { return P.q ? find(P.q) : P.chip ? of([P.chip]) : of(own().map(function (c) { return c.id; })); }
  function page(m) {
    var me = own(), L = shown(), all = D(), pages = Math.max(1, Math.ceil(L.length / PER)); P.at = Math.max(0, Math.min(P.at, pages - 1));
    var head = P.q ? "Found: " + L.length : P.chip ? (chip(P.chip) || {}).name : me.length ? "This phone: " + me.map(function (c) { return c.name; }).join(", ") : "This phone";
    var h = '<div class="tw-t"><b>' + e(head) + "</b><span>" + all.list.length + " measurements, " + all.chips.length + " chips</span></div>"
      + '<div class="tw-save"><input id="phq" class="tw-in" maxlength="40" value="' + e(P.q) + '" placeholder="Phone, chip or model" autocapitalize="off" spellcheck="false" aria-label="Find a phone, a chip or a model">'
      + '<select class="tw-sel" data-phchip aria-label="Chip"><option value="">' + (me.length ? "This phone" : "Choose a chip") + "</option>" + all.chips.map(function (c) { return '<option value="' + c.id + '"' + (P.chip === c.id && !P.q ? " selected" : "") + ">" + e(c.name) + "</option>"; }).join("") + "</select></div>";
    if (L.length) h += '<div class="tw-list">' + L.slice(P.at * PER, P.at * PER + PER).map(function (r, k) { return card(r, P.at * PER + k, m); }).join("") + "</div>";
    else h += '<div class="tw-find"><b>' + (P.q ? "Nothing measured for this" : "Nobody has published settings for this chip yet") + "</b><span>" + (P.q ? "Try a shorter word, or choose a chip." : "Meridian can find its own on this phone.") + "</span>" + (P.q ? "" : '<div class="tw-acts"><button type="button" class="tw-b pri" data-phtune="1">Auto-tweak</button></div>') + "</div>";
    if (pages > 1) h += '<div class="tw-acts ph-pg"><button type="button" class="tw-b" data-phgo="-1"' + (P.at ? "" : " disabled") + '>Back</button><span>' + (P.at + 1) + " of " + pages + '</span><button type="button" class="tw-b" data-phgo="1"' + (P.at < pages - 1 ? "" : " disabled") + ">More</button></div>";
    return h + '<p class="tw-note">' + e(P.msg || "Speeds are the author's, on his phone and at its heat.") + (P.undo ? ' <button type="button" class="tw-b" data-phundo="1">Undo</button>' : "") + "</p>";
  }
  function apply(i, m) {
    var r = shown()[i], pl = r && plan(r, m); if (!pl || !pl.may) return false;
    P.undo = { id: m.id, tune: JSON.stringify(m.tune || {}) }; W.TweaksPro.apply({ run: pl.run }, m); P.msg = "Applied to " + m.name + ". It counts from the model's next start."; return true;
  }
  function undo() {
    var u = P.undo, m = u && X.mesh.models.filter(function (x) { return x.id === u.id; })[0]; P.undo = null; if (!m) { P.msg = "That model is gone; nothing was changed back."; return false; }
    m.tune = JSON.parse(u.tune); if (X.mesh.loaded === m.id) m.dirty = true; saveX(); P.msg = "Back to what " + m.name + " had."; return true;
  }
  /* port(): the port in work; model(): its model; again(): draw the page */
  function wire(model, again) {
    function on(ev, s, fn) { document.addEventListener(ev, function (x) { var t = x.target && x.target.closest && x.target.closest(s); if (t && t.closest(".tw-page")) fn(t); }, true); }
    on("click", "[data-phopen]", function (t) { var i = Number(t.getAttribute("data-phopen")); P.open = P.open === i ? -1 : i; again(); });
    on("click", "[data-phgo]", function (t) { P.at += Number(t.getAttribute("data-phgo")); P.open = -1; again(); });
    on("click", "[data-phapply]", function (t) { if (apply(Number(t.getAttribute("data-phapply")), model())) again(); });
    on("click", "[data-phundo]", function () { undo(); again(); });
    on("click", "[data-phtune]", function () { var g = MeridianPage.need("chat.phonepage"); if (g) { g.section("auto"); again(); } });
    on("change", "[data-phchip]", function (t) { P.chip = t.value; P.q = ""; P.at = 0; P.open = -1; again(); });
    on("change", "#phq", function (t) { P.q = String(t.value || "").trim(); P.at = 0; P.open = -1; again(); });
  }
  W.MeridianPhones = { chipOf: chipOf, find: find, plan: plan, page: page, wire: wire, apply: apply, undo: undo, state: P };
})(window);
